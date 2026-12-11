import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { SleepLog } from '../../types';
import { useApp } from '../../store/app';
import { deleteSleep, getSleep, saveSleep } from '../../db/body';
import { getDayTotals } from '../../db/food';
import { analyzeSleep, type Level } from '../../lib/sleep';
import { sleepTips } from '../../lib/coach';
import { Lightbulb } from 'lucide-react';
import { addDays, combineDateTime, formatDuration, relativeDayLabel, toHHMM } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { Button, Card, Chip, IconButton, Label, NumberField, ProgressBar, Screen, cx } from '../../components/ui';
import { DatePickerSheet } from '../../components/DatePickerSheet';
import { confirmAction } from '../../components/Confirm';

const LEVEL_COLOR: Record<Level, string> = {
  good: 'var(--color-ok)',
  ok: 'var(--color-carbs)',
  low: 'var(--color-off)',
};
const QUALITY = ['Épuisé', 'Fatigué', 'Correct', 'En forme', 'Pleine forme'];

export function SleepForm({ date: initialDate }: { date: string }) {
  const settings = useApp((s) => s.settings);
  const pop = useApp((s) => s.pop);
  const bump = useApp((s) => s.bump);
  const [date, setDate] = useState(initialDate);
  const [bed, setBed] = useState('23:00');
  const [wake, setWake] = useState('07:00');
  const [quality, setQuality] = useState(3);
  const [deep, setDeep] = useState<number | null>(null);
  const [rem, setRem] = useState<number | null>(null);
  const [awake, setAwake] = useState<number | null>(null);
  const [watch, setWatch] = useState<number | null>(null);
  const [exists, setExists] = useState(false);
  const [pickDate, setPickDate] = useState(false);
  const [prev, setPrev] = useState<{ kcal: number; protein: number } | null>(null);

  useEffect(() => {
    getSleep(date).then((l) => {
      setExists(!!l);
      if (l) {
        setBed(toHHMM(l.bedAt));
        setWake(toHHMM(l.wakeAt));
        setQuality(l.quality);
        setDeep(l.deepMin);
        setRem(l.remMin);
        setAwake(l.awakeMin);
        setWatch(l.watchScore);
      }
    });
    getDayTotals(addDays(date, -1)).then((t) => setPrev(t.entries ? { kcal: t.kcal, protein: t.protein } : null));
  }, [date]);

  const log: SleepLog = useMemo(() => {
    const wakeAt = combineDateTime(date, wake);
    // Coucher après l'heure de réveil → la veille
    let bedAt = combineDateTime(date, bed);
    if (bedAt >= wakeAt) bedAt = combineDateTime(addDays(date, -1), bed);
    return {
      date,
      bedAt,
      wakeAt,
      quality,
      deepMin: deep,
      remMin: rem,
      awakeMin: awake,
      watchScore: watch,
      note: null,
    };
  }, [date, bed, wake, quality, deep, rem, awake, watch]);

  const a = analyzeSleep(log, {
    prevDayProtein: prev?.protein ?? null,
    proteinGoal: settings.proteinGoal,
    prevDayKcal: prev?.kcal ?? null,
    kcalGoal: settings.kcalGoal,
    targetH: settings.sleepTargetH,
  });
  const tips = sleepTips(log, a, settings.sleepTargetH);
  const scoreColor = a.score >= 75 ? 'var(--color-ok)' : a.score >= 55 ? 'var(--color-carbs)' : 'var(--color-off)';

  return (
    <Screen
      title="Sommeil & récupération"
      subtitle={`Nuit se terminant ${relativeDayLabel(date).toLowerCase()}`}
      right={
        exists ? (
          <IconButton
            label="Supprimer la nuit"
            onClick={async () => {
              const ok = await confirmAction({ title: 'Supprimer cette nuit ?', confirmLabel: 'Supprimer la nuit', danger: true });
              if (!ok) return;
              await deleteSleep(date);
              bump();
              pop();
            }}
          >
            <Trash2 className="h-5 w-5 text-danger" />
          </IconButton>
        ) : undefined
      }
      footer={
        <Button
          variant="accent"
          size="lg"
          full
          disabled={a.tibMin < 30 || a.tibMin > 16 * 60}
          onClick={async () => {
            await saveSleep(log);
            haptic.success();
            bump();
            pop();
          }}
        >
          Enregistrer la nuit
        </Button>
      }
    >
      <div className="space-y-5 pt-4">
        <button onClick={() => setPickDate(true)} className="press w-full rounded-2xl border border-line bg-surface px-4 py-3 text-left text-sm">
          Réveil le <span className="font-semibold">{relativeDayLabel(date)}</span> <span className="text-muted">· changer</span>
        </button>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <Label>Coucher</Label>
            <input
              type="time"
              value={bed}
              onChange={(e) => setBed(e.target.value)}
              className="num h-14 w-full rounded-2xl border border-line bg-surface-2 px-4 text-xl font-semibold outline-none"
            />
          </label>
          <label className="block">
            <Label>Réveil</Label>
            <input
              type="time"
              value={wake}
              onChange={(e) => setWake(e.target.value)}
              className="num h-14 w-full rounded-2xl border border-line bg-surface-2 px-4 text-xl font-semibold outline-none"
            />
          </label>
        </div>

        <div>
          <Label>Forme au réveil : {QUALITY[quality - 1]} (influence le score, pas la durée)</Label>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((q) => (
              <button
                key={q}
                onClick={() => {
                  haptic.select();
                  setQuality(q);
                }}
                className={cx(
                  'press h-12 rounded-2xl border text-lg font-bold',
                  quality === q ? 'border-protein bg-protein/20 text-protein' : 'border-line bg-surface text-muted',
                )}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label>Réveils pendant la nuit</Label>
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {[
              { v: null, l: 'Non précisé' },
              { v: 0, l: 'Aucun' },
              { v: 10, l: 'Quelques minutes' },
              { v: 30, l: '~30 min' },
              { v: 60, l: '1 h ou +' },
            ].map((o) => (
              <Chip key={o.l} active={awake === o.v} onClick={() => setAwake(o.v)}>
                {o.l}
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <Label>Données montre connectée (optionnel)</Label>
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Sommeil profond" value={deep} onChange={setDeep} suffix="min" integer min={0} max={600} />
            <NumberField label="Paradoxal (REM)" value={rem} onChange={setRem} suffix="min" integer min={0} max={600} />
            <NumberField label="Éveils nocturnes" value={awake} onChange={setAwake} suffix="min" integer min={0} max={600} />
            <NumberField label="Score montre" value={watch} onChange={setWatch} suffix="/100" integer min={0} max={100} />
          </div>
        </div>

        <Card>
          <div className="flex items-center gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl" style={{ background: `color-mix(in srgb, ${scoreColor} 15%, transparent)` }}>
              <span className="num text-2xl font-bold" style={{ color: scoreColor }}>
                {a.score}
              </span>
            </div>
            <div className="num space-y-0.5 text-sm">
              <div>
                Sommeil <span className="font-semibold">{formatDuration(a.asleepMin)}</span>
                {!a.efficiencyEstimated && <span className="text-muted"> / {formatDuration(a.tibMin)} au lit</span>}
              </div>
              <div>
                Efficacité <span className="font-semibold">{Math.round(a.efficiency * 100)} %</span>
                <span className="text-muted">{a.efficiencyEstimated ? ' (estimée d\u2019après ta forme)' : ' (mesurée)'}</span>
              </div>
              {(a.deepPct != null || a.remPct != null) && (
                <div className="text-muted">
                  {a.deepPct != null && `Profond ${Math.round(a.deepPct * 100)} %`}
                  {a.deepPct != null && a.remPct != null && ' · '}
                  {a.remPct != null && `Paradoxal ${Math.round(a.remPct * 100)} %`}
                </div>
              )}
              {watch != null && <div className="text-xs text-faint">Score calculé par l'app : {a.computedScore}</div>}
            </div>
          </div>
        </Card>

        <Card>
          <div className="mb-3 flex items-baseline justify-between">
            <span className="font-semibold">Pourquoi {a.computedScore}/100 ?</span>
            {watch != null && <span className="text-xs text-faint">ta montre indique {watch}</span>}
          </div>
          <div className="space-y-2.5">
            {a.breakdown.map((b) => {
              const c = b.value >= 0.8 ? 'var(--color-ok)' : b.value >= 0.5 ? 'var(--color-amber)' : 'var(--color-off)';
              return (
                <div key={b.key}>
                  <div className="num mb-1 flex justify-between text-xs">
                    <span>
                      {b.label} <span className="text-faint">· compte pour {b.weight} pts</span>
                    </span>
                    <span style={{ color: c }}>{b.detail}</span>
                  </div>
                  <ProgressBar value={b.value} max={1} color={c} height={6} />
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            L'<span className="text-ink">efficacité</span> mesure la continuité (part du temps au lit passée à dormir), pas la durée : une nuit de 5 h
            sans réveil peut être efficace à 95 %. C'est la <span className="text-ink">durée</span> qui fait baisser ton score quand la nuit est courte.
          </p>
        </Card>

        <div className={cx('rounded-2xl border p-4', tips.good ? 'border-ok/30 bg-ok/5' : 'border-carbs/30 bg-carbs/5')}>
          <div className={cx('mb-2 flex items-center gap-2 font-semibold', tips.good ? 'text-ok' : 'text-carbs')}>
            <Lightbulb className="h-4 w-4" /> {tips.good ? 'Bravo' : 'Comment mieux dormir'}
          </div>
          <ul className="space-y-1.5">
            {tips.tips.map((t) => (
              <li key={t} className="text-sm leading-relaxed text-muted">
                • {t}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <div className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-wider text-muted">Ce que ton corps a réparé</div>
          <div className="space-y-2">
            {a.sections.map((s) => (
              <div key={s.key} className="rounded-2xl border border-line bg-surface p-4" style={{ borderLeft: `3px solid ${LEVEL_COLOR[s.level]}` }}>
                <div className="mb-1 font-semibold" style={{ color: LEVEL_COLOR[s.level] }}>
                  {s.title}
                </div>
                <p className="text-sm leading-relaxed text-muted">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <DatePickerSheet
        open={pickDate}
        title="Date du réveil"
        initial={date}
        confirmLabel={(l) => `Choisir : ${l}`}
        onClose={() => setPickDate(false)}
        onPick={(d) => {
          setPickDate(false);
          setDate(d);
        }}
      />
    </Screen>
  );
}
