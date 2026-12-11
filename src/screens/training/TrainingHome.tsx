import { useState } from 'react';
import { BookOpen, ChevronRight, Pencil, Play, Plus, Trophy } from 'lucide-react';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { getTemplates, getWorkout, getWorkoutHistory, startWorkout, type TemplateWithExercises } from '../../db/training';
import { refreshRecovery, suggestTemplate } from '../../services/recovery';
import { MUSCLE_LABEL } from '../../lib/muscles';
import { recoveryColor, type MuscleRecovery } from '../../lib/recovery';
import { formatDuration, formatRelativeHours, relativeDayLabel } from '../../lib/dates';
import { fmtInt } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { ACCENT, Button, Card, IconButton, SectionTitle, Segmented, Spinner, Empty, tintStyle } from '../../components/ui';
import { CardioHome } from './CardioHome';

const TEMPLATE_COLORS = [ACCENT.coral, ACCENT.indigo, ACCENT.teal, ACCENT.amber, ACCENT.pink, ACCENT.sky];
import { RecoveryCard } from '../../components/cards';
import { Sheet } from '../../components/Sheet';
import type { Muscle } from '../../types';

export function TrainingHome() {
  const settings = useApp((s) => s.settings);
  const push = useApp((s) => s.push);
  const updateSettings = useApp((s) => s.updateSettings);
  const [details, setDetails] = useState(false);
  const [view, setView] = useState<'cardio' | 'strength'>('cardio');

  const { data } = useQuery(async () => {
    const [templates, history, rec] = await Promise.all([getTemplates(), getWorkoutHistory(40), refreshRecovery(settings)]);
    const active = settings.activeWorkoutId ? await getWorkout(settings.activeWorkoutId) : null;
    return { templates, history, rec, active: active && active.endedAt == null ? active : null };
  }, [settings.activeWorkoutId, settings.proteinGoal]);

  const start = async (tpl: TemplateWithExercises | null) => {
    if (data?.active) {
      push({ name: 'workout', id: data.active.id });
      return;
    }
    haptic.medium();
    const id = await startWorkout(tpl);
    await updateSettings({ activeWorkoutId: id });
    push({ name: 'workout', id });
  };

  if (!data) {
    return (
      <div className="grid h-full place-items-center">
        <Spinner />
      </div>
    );
  }

  const pct = new Map<Muscle, number>(data.rec.map((r) => [r.muscle, r.pct]));
  const suggestion = suggestTemplate(data.templates, data.rec);

  const focus = settings.trainingFocus;
  const showCardio = focus === 'cardio' || (focus === 'mixed' && view === 'cardio');

  return (
    <div className="stagger pb-nav px-4">
      <header className="pt-safe flex items-center gap-2 pt-4 pb-2">
        <h1 className="flex-1 pt-3 text-[26px] font-bold tracking-tight">{focus === 'cardio' ? 'Cardio' : focus === 'mixed' ? 'Sport' : 'Muscu'}</h1>
        {!showCardio && (
          <IconButton label="Bibliothèque d'exercices" className="mt-3 bg-surface" onClick={() => push({ name: 'exerciseLibrary' })}>
            <BookOpen className="h-5 w-5" />
          </IconButton>
        )}
      </header>
      {focus === 'mixed' && (
        <Segmented
          className="mb-1"
          value={view}
          onChange={setView}
          options={[
            { value: 'cardio', label: 'Cardio' },
            { value: 'strength', label: 'Muscu' },
          ]}
        />
      )}
      {showCardio ? (
        <div className="mt-2">
          <CardioHome />
        </div>
      ) : (
      <>

      {data.active && (
        <Card className="mt-2 border-kcal/40 bg-kcal/10" onClick={() => push({ name: 'workout', id: data.active!.id })}>
          <div className="flex items-center gap-3">
            <span className="relative flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-kcal opacity-60" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-kcal" />
            </span>
            <div className="flex-1">
              <div className="font-semibold">{data.active.name}</div>
              <div className="text-xs text-muted">En cours depuis {formatDuration((Date.now() - data.active.startedAt) / 60000)}</div>
            </div>
            <span className="text-sm font-semibold text-kcal">Reprendre</span>
          </div>
        </Card>
      )}

      <div className="mt-3">
        <RecoveryCard rec={data.rec} suggestion={data.active ? null : suggestion} onOpen={() => setDetails(true)} onStart={(s) => start(s.template)} />
      </div>

      <SectionTitle
        right={
          <button className="press flex items-center gap-1 text-xs font-semibold text-kcal" onClick={() => push({ name: 'templateEdit' })}>
            <Plus className="h-4 w-4" /> Créer
          </button>
        }
      >
        Séances types
      </SectionTitle>
      <div className="space-y-2">
        {data.templates.map((t, ti) => {
          const muscles = [...new Set(t.items.map((i) => i.exercise.primaryMuscle))];
          const color = TEMPLATE_COLORS[ti % TEMPLATE_COLORS.length];
          return (
            <div key={t.id} className="sheen flex items-center gap-2 rounded-3xl border border-line bg-surface p-3 pl-4" style={tintStyle(color, 11)}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{t.name}</div>
                <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                  {muscles.map((m) => (
                    <span key={m} className="num text-[11px]" style={{ color: recoveryColor(pct.get(m) ?? 100) }}>
                      {MUSCLE_LABEL[m]} {pct.get(m) ?? 100}%
                    </span>
                  ))}
                </div>
                <div className="text-[11px] text-faint">{t.items.length} exercices</div>
              </div>
              <IconButton label={`Modifier ${t.name}`} className="h-10 w-10 text-faint" onClick={() => push({ name: 'templateEdit', id: t.id })}>
                <Pencil className="h-4 w-4" />
              </IconButton>
              <button
                aria-label={`Démarrer ${t.name}`}
                onClick={() => start(t)}
                className="press grid h-12 w-12 place-items-center rounded-2xl text-black"
                style={{ background: color }}
              >
                <Play className="h-5 w-5" fill="currentColor" />
              </button>
            </div>
          );
        })}
        <Button full variant="ghost" className="border border-dashed border-line text-muted" onClick={() => start(null)}>
          Démarrer une séance libre
        </Button>
      </div>

      <SectionTitle>Historique</SectionTitle>
      {data.history.filter((w) => w.endedAt != null).length === 0 ? (
        <Empty title="Aucune séance terminée" text="Tes séances apparaîtront ici, modifiables à tout moment." />
      ) : (
        <ul className="overflow-hidden rounded-3xl border border-line bg-surface">
          {data.history
            .filter((w) => w.endedAt != null)
            .map((w, i) => (
              <li key={w.id} className={i ? 'border-t border-line' : ''}>
                <button className="press flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2" onClick={() => push({ name: 'workout', id: w.id })}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{w.name}</div>
                    <div className="num text-xs text-muted">
                      {relativeDayLabel(w.date)} · {w.setsDone} série{w.setsDone > 1 ? "s" : ""} · {fmtInt(w.tonnage)} kg
                    </div>
                  </div>
                  {w.prs > 0 && (
                    <span className="flex items-center gap-1 rounded-full bg-carbs/15 px-2 py-0.5 text-xs font-semibold text-carbs">
                      <Trophy className="h-3 w-3" /> {w.prs}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 text-faint" />
                </button>
              </li>
            ))}
        </ul>
      )}

      <RecoveryDetails open={details} onClose={() => setDetails(false)} rec={data.rec} />
      </>
      )}
    </div>
  );
}

function RecoveryDetails({ open, onClose, rec }: { open: boolean; onClose: () => void; rec: MuscleRecovery[] }) {
  return (
    <Sheet open={open} onClose={onClose} title="Récupération par muscle" tall>
      <p className="mb-4 text-sm leading-relaxed text-muted">
        Fenêtres biologiques : 24–36 h (épaules, bras, abdos), 48–72 h (pecs, dos), 72–96 h (jambes). La durée s'ajuste au volume et au tonnage
        de la séance, à ton sommeil et à l'atteinte de ton quota de protéines.
      </p>
      <div className="space-y-2 pb-4">
        {rec.map((r) => (
          <div key={r.muscle} className="rounded-2xl border border-line bg-surface-2 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{MUSCLE_LABEL[r.muscle]}</span>
              <span className="num text-lg font-bold" style={{ color: recoveryColor(r.pct) }}>
                {r.pct} %
              </span>
            </div>
            <div className="num mt-1 space-y-0.5 text-xs text-muted">
              <div>
                {r.lastTrainedAt ? `Dernier entraînement ${formatRelativeHours(r.lastTrainedAt)}` : 'Pas entraîné ces 30 derniers jours'}
                {r.readyAt ? ` · 100 % ${formatRelativeHours(r.readyAt)}` : ''}
              </div>
              {r.factors.windowH != null && r.lastTrainedAt && (
                <div>
                  Charge {r.factors.lastLoadPct} % · fenêtre {r.factors.windowH} h
                  {r.factors.sleepMod !== 1 && ` · sommeil ${r.factors.sleepMod > 1 ? 'ralentit' : 'accélère'} (×${r.factors.sleepMod})`}
                  {r.factors.proteinMod !== 1 &&
                    ` · protéines ${r.factors.proteinMod > 1 ? 'ralentissent' : 'accélèrent'} (×${r.factors.proteinMod})`}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
