import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, MoreVertical, Plus, Trash2, Trophy, X } from 'lucide-react';
import type { Exercise, Workout, WorkoutSet } from '../../types';
import { useApp } from '../../store/app';
import { useRest } from '../../store/rest';
import {
  addExerciseToWorkout,
  addSet,
  deleteSet,
  deleteWorkout,
  finishWorkout,
  getBestBefore,
  getExercises,
  getLastPerformance,
  getWorkout,
  getWorkoutSets,
  removeExerciseFromWorkout,
  updateSet,
  updateWorkoutMeta,
  type Performance,
} from '../../db/training';
import { e1rm, formatSet, isPersonalRecord, type SetLike } from '../../lib/strength';
import { MUSCLE_LABEL } from '../../lib/muscles';
import { formatDayShort, formatDuration, relativeDayLabel } from '../../lib/dates';
import { fmt1, fmtInt } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { ensureNotificationPermission } from '../../lib/notifications';
import { Button, IconButton, NumberField, Screen, Spinner, TextField, cx } from '../../components/ui';
import { RestTimerBar } from '../../components/RestTimer';
import { Sheet } from '../../components/Sheet';
import { confirmAction } from '../../components/Confirm';
import { DatePickerSheet } from '../../components/DatePickerSheet';
import { celebrate } from '../../components/Celebrate';

interface Group {
  exOrder: number;
  exercise: Exercise;
  sets: WorkoutSet[];
}

export function WorkoutScreen({ id }: { id: string }) {
  const settings = useApp((s) => s.settings);
  const updateSettings = useApp((s) => s.updateSettings);
  const push = useApp((s) => s.push);
  const pop = useApp((s) => s.pop);
  const bump = useApp((s) => s.bump);
  const toast = useApp((s) => s.toast);
  const startRest = useRest((s) => s.start);
  const stopRest = useRest((s) => s.stop);

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [exMap, setExMap] = useState<Map<string, Exercise>>(new Map());
  const [prev, setPrev] = useState<Map<string, Performance | null>>(new Map());
  const [history, setHistory] = useState<Map<string, SetLike[]>>(new Map());
  const [now, setNow] = useState(Date.now());
  const [menu, setMenu] = useState(false);
  const [exMenu, setExMenu] = useState<Group | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [note, setNote] = useState('');
  const [metaOpen, setMetaOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const saveTimers = useRef(new Map<string, { s: WorkoutSet; t: ReturnType<typeof setTimeout> }>());

  const isActive = workout ? workout.endedAt == null : false;

  const loadAux = async (list: WorkoutSet[], before: number) => {
    const ids = [...new Set(list.map((s) => s.exerciseId))];
    const [pp, hh] = await Promise.all([
      Promise.all(ids.map((e) => getLastPerformance(e, id, before))),
      Promise.all(ids.map((e) => getBestBefore(e, id, before))),
    ]);
    setPrev(new Map(ids.map((e, i) => [e, pp[i]])));
    setHistory(new Map(ids.map((e, i) => [e, hh[i]])));
  };

  const refreshSets = async () => {
    await flushPending();
    setSets(await getWorkoutSets(id));
  };

  const reload = async () => {
    await flushPending();
    const [w, s, ex] = await Promise.all([getWorkout(id), getWorkoutSets(id), getExercises(true)]);
    setWorkout(w);
    setSets(s);
    setExMap(new Map(ex.map((e) => [e.id, e])));
    setNote(w?.note ?? '');
    await loadAux(s, w?.startedAt ?? Number.MAX_SAFE_INTEGER);
  };

  useEffect(() => {
    void reload();
    void ensureNotificationPermission();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!isActive) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [isActive]);

  // Sauvegarde différée par série (évite d'écrire à chaque frappe), vidée à la fermeture de l'écran
  const persist = (st: WorkoutSet, immediate = false) => {
    const pending = saveTimers.current;
    const cur = pending.get(st.id);
    if (cur) clearTimeout(cur.t);
    if (immediate) {
      pending.delete(st.id);
      void updateSet(st);
      return;
    }
    pending.set(st.id, {
      s: st,
      t: setTimeout(() => {
        pending.delete(st.id);
        void updateSet(st);
      }, 400),
    });
  };
  const flushPending = async () => {
    const pending = [...saveTimers.current.values()];
    saveTimers.current.clear();
    for (const p of pending) {
      clearTimeout(p.t);
      await updateSet(p.s);
    }
  };
  useEffect(() => {
    return () => {
      void flushPending();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patchSet = (sid: string, patch: Partial<WorkoutSet>, immediate = false) => {
    setSets((list) =>
      list.map((s) => {
        if (s.id !== sid) return s;
        const n = { ...s, ...patch };
        persist(n, immediate);
        return n;
      }),
    );
  };

  const groups: Group[] = useMemo(() => {
    const m = new Map<number, Group>();
    for (const s of sets) {
      const ex = exMap.get(s.exerciseId);
      if (!ex) continue;
      const g = m.get(s.exOrder) ?? { exOrder: s.exOrder, exercise: ex, sets: [] };
      g.sets.push(s);
      m.set(s.exOrder, g);
    }
    return [...m.values()].sort((a, b) => a.exOrder - b.exOrder);
  }, [sets, exMap]);

  const doneSets = sets.filter((s) => s.done);
  const tonnage = doneSets.reduce((a, s) => a + (s.weight ?? 0) * (s.reps ?? 0), 0);
  const prCount = doneSets.filter((s) => s.isPr).length;

  const toggleDone = (g: Group, s: WorkoutSet) => {
    if (s.done) {
      patchSet(s.id, { done: 0, doneAt: null, isPr: 0 }, true);
      haptic.tap();
      return;
    }
    if (!s.reps) {
      toast('Indique au moins le nombre de répétitions.', { tone: 'warning' });
      return;
    }
    // Historique = séances précédentes + séries déjà validées dans cette séance
    const earlier = sets.filter((x) => x.exerciseId === s.exerciseId && x.done && x.id !== s.id);
    const hist = [...(history.get(s.exerciseId) ?? []), ...earlier];
    const pr = isPersonalRecord(s, hist);
    patchSet(s.id, { done: 1, doneAt: Date.now(), isPr: pr ? 1 : 0 }, true);
    if (pr) {
      haptic.heavy();
      celebrate(`Record sur ${g.exercise.name} !`, '🏆');
      toast(`1RM estimé : ${fmt1(e1rm(s.weight, s.reps, s.rir))} kg`, { tone: 'success' });
    } else haptic.success();
    if (isActive) {
      const remaining = g.sets.filter((x) => !x.done && x.id !== s.id).length;
      const nextGroup = groups[groups.indexOf(g) + 1];
      const label = remaining > 0 ? g.exercise.name : nextGroup ? nextGroup.exercise.name : 'Fin de séance';
      if (remaining > 0 || nextGroup) startRest(s.restSec || settings.restSeconds, label, settings.restNotifications);
    }
  };

  const addExercise = () =>
    push({
      name: 'exercisePicker',
      onPick: async (exerciseId) => {
        await addExerciseToWorkout(id, exerciseId, settings.restSeconds);
        await reload();
      },
    });

  if (!workout) {
    return (
      <Screen title="Séance">
        <div className="grid h-40 place-items-center">
          <Spinner />
        </div>
      </Screen>
    );
  }

  const elapsedMin = ((workout.endedAt ?? now) - workout.startedAt) / 60000;

  return (
    <Screen
      title={
        <button className="press text-left" onClick={() => { setNameDraft(workout.name); setMetaOpen(true); }}>
          {workout.name}
        </button>
      }
      subtitle={
        <span className="num">
          {isActive ? `En cours · ${formatDuration(elapsedMin)}` : `${relativeDayLabel(workout.date)} · ${formatDuration(elapsedMin)}`} ·{' '}
          {doneSets.length} série{doneSets.length > 1 ? 's' : ''} · {fmtInt(tonnage)} kg
          {prCount > 0 ? ` · ${prCount} PR` : ''}
        </span>
      }
      right={
        <IconButton label="Options de la séance" onClick={() => setMenu(true)}>
          <MoreVertical className="h-5 w-5" />
        </IconButton>
      }
      footer={
        <div className="space-y-2">
          {isActive && <RestTimerBar />}
          {isActive ? (
            <Button variant="accent" size="lg" full onClick={() => setFinishOpen(true)}>
              Terminer la séance
            </Button>
          ) : (
            <Button size="lg" full onClick={() => { bump(); pop(); }}>
              Fermer
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-3 pt-4">
        {groups.map((g) => {
          const p = prev.get(g.exercise.id);
          const best = Math.max(0, ...(history.get(g.exercise.id) ?? []).map((h) => e1rm(h.weight, h.reps, h.rir)));
          return (
            <div key={g.exOrder} className="rounded-3xl border border-line bg-surface p-3">
              <div className="flex items-start gap-2 px-1">
                <button className="press min-w-0 flex-1 text-left" onClick={() => push({ name: 'exercise', id: g.exercise.id })}>
                  <div className="truncate text-[16px] font-semibold">{g.exercise.name}</div>
                  <div className="text-xs text-muted">
                    {MUSCLE_LABEL[g.exercise.primaryMuscle]}
                    {g.exercise.secondary.length ? ` + ${g.exercise.secondary.map((m) => MUSCLE_LABEL[m]).join(', ')}` : ''}
                  </div>
                </button>
                <IconButton label="Options de l'exercice" className="h-9 w-9 text-muted" onClick={() => setExMenu(g)}>
                  <MoreVertical className="h-4 w-4" />
                </IconButton>
              </div>
              {p ? (
                <div className="num mx-1 mt-2 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
                  <span className="text-faint">Dernière fois ({formatDayShort(p.date)}) :</span>{' '}
                  <span className="text-ink">{p.sets.map(formatSet).join(' · ')}</span>
                  {best > 0 && <span className="text-faint"> · 1RM est. {fmt1(best)} kg</span>}
                </div>
              ) : (
                <div className="mx-1 mt-2 text-xs text-faint">Première fois : établis ta référence.</div>
              )}

              <div className="mt-2 grid grid-cols-[28px_1fr_1fr_64px_48px] items-center gap-2 px-1 text-[11px] font-medium text-faint">
                <span>#</span>
                <span>Charge (kg)</span>
                <span>Reps</span>
                <span>RIR</span>
                <span />
              </div>
              <div className="mt-1 space-y-1.5">
                {g.sets.map((s, i) => {
                  const ref = p?.sets[i];
                  return (
                    <div
                      key={s.id}
                      className={cx(
                        'grid grid-cols-[28px_1fr_1fr_64px_48px] items-center gap-2 rounded-2xl px-1 py-1 transition-colors',
                        s.done ? 'bg-kcal/10' : '',
                      )}
                    >
                      <span className="num flex items-center justify-center text-sm font-semibold text-muted">
                        {s.isPr ? <Trophy className="h-4 w-4 text-carbs" /> : i + 1}
                      </span>
                      <NumberField
                        compact
                        value={s.weight}
                        placeholder={ref?.weight != null ? String(ref.weight).replace('.', ',') : '–'}
                        onChange={(v) => patchSet(s.id, { weight: v })}
                      />
                      <NumberField
                        compact
                        integer
                        value={s.reps}
                        placeholder={ref?.reps != null ? String(ref.reps) : '–'}
                        onChange={(v) => patchSet(s.id, { reps: v })}
                      />
                      <NumberField compact integer value={s.rir} placeholder="–" min={0} max={10} onChange={(v) => patchSet(s.id, { rir: v })} />
                      <button
                        aria-label={s.done ? 'Annuler la série' : 'Valider la série'}
                        onClick={() => toggleDone(g, s)}
                        className={cx(
                          'press grid h-11 w-12 place-items-center rounded-xl border-2 transition-colors',
                          s.done ? 'border-kcal bg-kcal text-black' : 'border-line-strong text-muted',
                        )}
                      >
                        <Check key={s.done ? 'on' : 'off'} className={cx('h-5 w-5', s.done && 'animate-check')} strokeWidth={3} />
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex gap-2 px-1">
                <button
                  className="press flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-surface-2 text-sm font-medium text-muted"
                  onClick={async () => {
                    haptic.tap();
                    await flushPending();
                    await addSet(id, g.exercise.id, g.exOrder, g.sets[g.sets.length - 1]);
                    await refreshSets();
                  }}
                >
                  <Plus className="h-4 w-4" /> Série
                </button>
                {g.sets.some((s) => !s.done) && g.sets.length > 1 && (
                  <button
                    className="press flex h-9 items-center justify-center gap-1.5 rounded-xl bg-surface-2 px-3 text-sm font-medium text-muted"
                    onClick={async () => {
                      const last = [...g.sets].reverse().find((s) => !s.done);
                      if (!last) return;
                      haptic.tap();
                      await flushPending();
                      await deleteSet(last.id);
                      await refreshSets();
                    }}
                  >
                    <X className="h-4 w-4" /> Série
                  </button>
                )}
              </div>
            </div>
          );
        })}

        <Button full icon={<Plus className="h-4 w-4" />} onClick={addExercise}>
          Ajouter un exercice
        </Button>
        {!isActive && (
          <TextField
            label="Notes"
            multiline
            value={note}
            onChange={(v) => {
              setNote(v);
              void updateWorkoutMeta(workout.id, workout.name, workout.date, v || null);
            }}
          />
        )}
      </div>

      {/* Menu séance */}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Séance">
        <div className="space-y-2 pb-2">
          <Button full onClick={() => { setMenu(false); setNameDraft(workout.name); setMetaOpen(true); }}>
            Renommer
          </Button>
          <Button full onClick={() => { setMenu(false); setDateOpen(true); }}>
            Changer la date ({relativeDayLabel(workout.date)})
          </Button>
          <Button
            full
            variant="danger"
            icon={<Trash2 className="h-4 w-4" />}
            onClick={async () => {
              setMenu(false);
              const ok = await confirmAction({
                title: 'Supprimer cette séance ?',
                message: 'Toutes les séries seront effacées. La récupération musculaire sera recalculée.',
                confirmLabel: 'Supprimer la séance',
                danger: true,
              });
              if (!ok) return;
              stopRest();
              await deleteWorkout(workout.id);
              if (settings.activeWorkoutId === workout.id) await updateSettings({ activeWorkoutId: null });
              bump();
              pop();
            }}
          >
            Supprimer la séance
          </Button>
        </div>
      </Sheet>

      {/* Menu exercice */}
      <Sheet open={!!exMenu} onClose={() => setExMenu(null)} title={exMenu?.exercise.name}>
        {exMenu && (
          <div className="space-y-2 pb-2">
            <Button full onClick={() => { const e = exMenu.exercise.id; setExMenu(null); push({ name: 'exercise', id: e }); }}>
              Voir la progression
            </Button>
            <Button
              full
              variant="danger"
              onClick={async () => {
                const g = exMenu;
                setExMenu(null);
                await removeExerciseFromWorkout(id, g.exercise.id, g.exOrder);
                await refreshSets();
              }}
            >
              Retirer de la séance
            </Button>
          </div>
        )}
      </Sheet>

      {/* Renommer */}
      <Sheet
        open={metaOpen}
        onClose={() => setMetaOpen(false)}
        title="Renommer la séance"
        footer={
          <Button
            variant="primary"
            full
            onClick={async () => {
              await updateWorkoutMeta(workout.id, nameDraft.trim() || workout.name, workout.date, note || null);
              setWorkout({ ...workout, name: nameDraft.trim() || workout.name });
              setMetaOpen(false);
            }}
          >
            Renommer
          </Button>
        }
      >
        <TextField value={nameDraft} onChange={setNameDraft} autoFocus />
      </Sheet>

      <DatePickerSheet
        open={dateOpen}
        title="Date de la séance"
        initial={workout.date}
        confirmLabel={(l) => `Déplacer au ${l.toLowerCase()}`}
        onClose={() => setDateOpen(false)}
        onPick={async (d) => {
          await updateWorkoutMeta(workout.id, workout.name, d, note || null);
          setWorkout({ ...workout, date: d });
          setDateOpen(false);
        }}
      />

      {/* Fin de séance */}
      <Sheet
        open={finishOpen}
        onClose={() => setFinishOpen(false)}
        title="Terminer la séance"
        footer={
          <Button
            variant="accent"
            size="lg"
            full
            onClick={async () => {
              await flushPending();
              for (const st of sets) await updateSet(st);
              await finishWorkout(workout.id, note.trim() || null);
              stopRest();
              await updateSettings({ activeWorkoutId: null });
              celebrate(prCount ? `Séance terminée · ${prCount} record${prCount > 1 ? 's' : ''} !` : 'Séance terminée, bravo !', '💪');
              toast(`Séance enregistrée · ${doneSets.length} série${doneSets.length > 1 ? 's' : ''} · ${fmtInt(tonnage)} kg${prCount ? ` · ${prCount} record${prCount > 1 ? 's' : ''} 🏆` : ''}`, {
                tone: 'success',
              });
              bump();
              pop();
            }}
          >
            Enregistrer et terminer
          </Button>
        }
      >
        <div className="space-y-4 pb-2">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat v={String(doneSets.length)} l={doneSets.length > 1 ? 'séries' : 'série'} />
            <Stat v={`${fmtInt(tonnage)}`} l="kg soulevés" />
            <Stat v={String(prCount)} l="records" />
          </div>
          {sets.some((s) => !s.done) && (
            <p className="text-sm text-muted">Les séries non validées et vides seront retirées ; celles remplies mais non cochées restent en brouillon.</p>
          )}
          <TextField label="Ressenti (optionnel)" multiline value={note} onChange={setNote} placeholder="Énergie, douleurs, sensations…" />
        </div>
      </Sheet>
    </Screen>
  );
}

function Stat({ v, l }: { v: string; l: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 py-3">
      <div className="num text-xl font-bold">{v}</div>
      <div className="text-[11px] text-muted">{l}</div>
    </div>
  );
}
