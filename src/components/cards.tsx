import { useState } from 'react';
import { Check, ChevronRight, Dumbbell, GlassWater, Minus, Moon, Pill, Scale } from 'lucide-react';
import type { DayTotals, Habits, Settings, SleepLog } from '../types';
import type { MuscleRecovery } from '../lib/recovery';
import { READY_THRESHOLD, recoveryColor } from '../lib/recovery';
import { MUSCLE_LABEL } from '../lib/muscles';
import { fmtInt, fmtLiters, fmt1 } from '../lib/format';
import { formatDuration, formatRelativeHours, formatWeekdayShort } from '../lib/dates';
import { haptic } from '../lib/haptics';
import { addWater, setCreatine } from '../db/food';
import { app } from '../store/app';
import type { Smoothing } from '../lib/goals';
import type { Suggestion } from '../services/recovery';
import { analyzeSleep } from '../lib/sleep';
import { ACCENT, Button, Card, IconBadge, ProgressBar, Toggle, cx } from './ui';
import { celebrate } from './Celebrate';
import { Sheet } from './Sheet';

// ─── Habitudes : créatine + hydratation ─────────────────────────────────────

export function HabitsCard({ habits, settings, streak }: { habits: Habits; settings: Settings; streak: number }) {
  const water = habits.waterMl;
  const goal = settings.waterGoalMl;
  const add = async (ml: number) => {
    await addWater(habits.date, ml);
    if (ml > 0 && water < goal && water + ml >= goal) {
      celebrate('Objectif hydratation atteint !', '💧');
    } else haptic.tap();
    app.bump();
  };
  return (
    <div className={cx('grid gap-3', settings.creatineEnabled ? 'grid-cols-[1fr_1.6fr]' : 'grid-cols-1')}>
      {settings.creatineEnabled && (
      <Card
        tint={ACCENT.teal}
        className="flex flex-col justify-between"
        onClick={async () => {
          const next = !habits.creatine;
          await setCreatine(habits.date, next);
          if (next) celebrate(streak >= 1 ? `Créatine prise · ${streak + 1} jours d'affilée` : 'Créatine prise !', '💊', 'small');
          else haptic.tap();
          app.bump();
        }}
      >
        <div className="flex items-center justify-between">
          <IconBadge color={ACCENT.teal}>
            <Pill key={habits.creatine ? 'on' : 'off'} className={cx('h-[18px] w-[18px]', habits.creatine && 'animate-wiggle')} />
          </IconBadge>
          <span
            className={cx(
              'grid h-7 w-7 place-items-center rounded-full border-2 transition-colors',
              habits.creatine ? 'border-teal bg-teal text-black' : 'border-line-strong',
            )}
          >
            {habits.creatine ? <Check className="animate-check h-4 w-4" strokeWidth={3} /> : null}
          </span>
        </div>
        <div className="mt-3">
          <div className="text-[15px] font-semibold">Créatine {fmt1(settings.creatineGrams)} g</div>
          <div className="text-xs text-muted">{streak > 1 ? `${streak} jours d'affilée` : habits.creatine ? 'Prise ✓' : 'À prendre'}</div>
        </div>
      </Card>
      )}
      <Card tint={ACCENT.sky}>
        <div className="flex items-center gap-2">
          <IconBadge color={ACCENT.sky} size={32}>
            <GlassWater className="h-4 w-4" />
          </IconBadge>
          <span className="num text-[15px] font-semibold">{fmtLiters(water)}</span>
          <span className="num text-xs text-muted">/ {fmtLiters(goal)}</span>
          <button
            aria-label="Retirer 250 ml"
            className="press ml-auto grid h-7 w-7 place-items-center rounded-full bg-surface-2 text-muted disabled:opacity-30"
            disabled={water <= 0}
            onClick={() => add(-250)}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="my-3">
          <ProgressBar value={water} max={goal} color="var(--color-water)" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => add(250)} className="press h-10 rounded-xl bg-water/15 text-sm font-semibold text-water">
            +250 ml
          </button>
          <button onClick={() => add(500)} className="press h-10 rounded-xl bg-water/15 text-sm font-semibold text-water">
            +500 ml
          </button>
        </div>
      </Card>
    </div>
  );
}

// ─── Lissage 7 jours ────────────────────────────────────────────────────────

export function SmoothingCard({ sm, settings, last7 }: { sm: Smoothing; settings: Settings; last7: { date: string; t?: DayTotals }[] }) {
  const [info, setInfo] = useState(false);
  if (sm.days.length < 2) return null;
  const diff = sm.adjustedBudget - settings.kcalGoal;
  const maxK = Math.max(settings.kcalGoal * 1.3, ...last7.map((d) => d.t?.kcal ?? 0));
  return (
    <>
      <Card onClick={() => setInfo(true)} tint={ACCENT.amber}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-muted">Moyenne 7 jours</div>
            <div className="num mt-0.5 text-2xl font-bold">
              {fmtInt(sm.avgKcal ?? 0)} <span className="text-sm font-medium text-muted">kcal/j</span>
            </div>
            <div className="mt-1 text-xs text-muted">
              {Math.abs(diff) < 10 ? (
                <span className="text-ok">Moyenne dans la cible : rien à compenser</span>
              ) : (
                <>
                  Budget lissé :{' '}
                  <span className={cx('num font-semibold', diff < 0 ? 'text-off' : 'text-ok')}>{fmtInt(sm.adjustedBudget)} kcal</span>{' '}
                  pendant {sm.spreadDays} j
                </>
              )}
            </div>
          </div>
          <div className="flex h-14 items-end gap-1">
            {last7.map(({ date, t }) => {
              const h = t ? Math.max(4, (t.kcal / maxK) * 56) : 4;
              const over = t ? t.kcal > settings.kcalGoal * (1 + settings.kcalOverTolPct / 100) : false;
              return (
                <div key={date} className="flex flex-col items-center gap-1">
                  <div
                    className="w-3 rounded-sm"
                    style={{ height: h, background: !t ? 'var(--color-surface-3)' : over ? 'var(--color-off)' : 'var(--color-kcal)' }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </Card>
      <Sheet open={info} onClose={() => setInfo(false)} title="Lissage sur 7 jours">
        <div className="space-y-4 pb-2 text-[15px] leading-relaxed text-muted">
          <p>
            Sur tes {sm.days.length} derniers jours renseignés, l'écart cumulé à ton objectif est de{' '}
            <span className={cx('num font-semibold', sm.balance > 0 ? 'text-off' : 'text-ok')}>
              {sm.balance > 0 ? '+' : ''}
              {fmtInt(sm.balance)} kcal
            </span>
            .
          </p>
          <p>
            Pour ramener ta moyenne réelle à {fmtInt(settings.kcalGoal)} kcal/j sans frustration, l'écart est étalé sur{' '}
            {sm.spreadDays} jours, plafonné à ±{settings.smoothingMaxPct} % de l'objectif
            {sm.capped ? ' (plafond atteint : le reste sera absorbé les jours suivants)' : ''}.
          </p>
          <div className="grid grid-cols-7 gap-1 text-center">
            {last7.map(({ date, t }) => (
              <div key={date} className="rounded-xl bg-surface-2 py-2">
                <div className="text-[10px] text-faint">{formatWeekdayShort(date)}</div>
                <div className="num text-xs font-semibold text-ink">{t ? fmtInt(t.kcal) : '–'}</div>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border border-line">
            <div className="px-4">
              <Toggle
                checked={settings.smoothingApply}
                onChange={(v) => app.get().updateSettings({ smoothingApply: v })}
                label="Appliquer le budget lissé à la jauge du jour"
                hint="La jauge « restantes » utilisera le budget ajusté au lieu de l'objectif fixe."
              />
            </div>
          </div>
        </div>
      </Sheet>
    </>
  );
}

// ─── Récupération musculaire ────────────────────────────────────────────────

export function RecoveryCard({
  rec,
  suggestion,
  onOpen,
  onStart,
}: {
  rec: MuscleRecovery[];
  suggestion: Suggestion | null;
  onOpen?: () => void;
  onStart?: (s: Suggestion) => void;
}) {
  const ready = rec.filter((r) => r.pct >= READY_THRESHOLD);
  const repairing = rec.filter((r) => r.pct < READY_THRESHOLD).sort((a, b) => a.pct - b.pct);
  const recentlyTrainedReady = ready.filter((r) => r.lastTrainedAt && Date.now() - r.lastTrainedAt < 6 * 86_400_000);
  return (
    <Card tint={ACCENT.coral}>
      <div className="mb-3 flex items-center gap-2">
        <IconBadge color={ACCENT.coral} size={32}>
          <Dumbbell className="h-4 w-4" />
        </IconBadge>
        <div className="flex-1 text-[15px] font-semibold">Prêt à entraîner aujourd'hui</div>
        {onOpen && (
          <button className="press flex items-center text-xs font-medium text-muted" onClick={onOpen}>
            Détails <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>
      {recentlyTrainedReady.length > 0 && (
        <p className="mb-3 text-sm text-ok">
          {recentlyTrainedReady.map((r) => MUSCLE_LABEL[r.muscle]).join(', ')}{' '}
          {recentlyTrainedReady.length > 1 ? 'récupérés' : 'récupéré(s)'} à 100 % — tu peux les retravailler.
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {ready.map((r) => (
          <span key={r.muscle} className="rounded-full bg-ok/15 px-2.5 py-1 text-xs font-semibold text-ok">
            {MUSCLE_LABEL[r.muscle]}
          </span>
        ))}
      </div>
      {repairing.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-line pt-3">
          {repairing.map((r) => (
            <div key={r.muscle} className="flex items-center gap-3">
              <span className="w-24 shrink-0 text-sm">{MUSCLE_LABEL[r.muscle]}</span>
              <div className="flex-1">
                <ProgressBar value={r.pct} max={100} color={recoveryColor(r.pct)} height={6} />
              </div>
              <span className="num w-10 text-right text-sm font-semibold" style={{ color: recoveryColor(r.pct) }}>
                {r.pct}%
              </span>
              <span className="num w-20 text-right text-[11px] text-faint">
                {r.readyAt ? formatRelativeHours(r.readyAt) : ''}
              </span>
            </div>
          ))}
        </div>
      )}
      {suggestion && onStart && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted">Séance suggérée</div>
            <div className="truncate font-semibold">{suggestion.template.name}</div>
            <div className="num text-xs" style={{ color: recoveryColor(suggestion.minPct) }}>
              Muscles ciblés à {suggestion.minPct} % minimum
            </div>
          </div>
          <Button size="sm" variant="accent" onClick={() => onStart(suggestion)}>
            Démarrer
          </Button>
        </div>
      )}
    </Card>
  );
}

// ─── Sommeil (aperçu accueil) ───────────────────────────────────────────────

export function SleepMiniCard({ log, settings, onOpen }: { log: SleepLog | null; settings: Settings; onOpen: () => void }) {
  if (!log) {
    return (
      <Card onClick={onOpen} tint={ACCENT.indigo} className="flex items-center gap-3">
        <IconBadge color={ACCENT.indigo}>
          <Moon className="h-[18px] w-[18px]" />
        </IconBadge>
        <div className="flex-1">
          <div className="text-[15px] font-semibold">Comment as-tu dormi ?</div>
          <div className="text-xs text-muted">Renseigne ta nuit en 10 secondes : la récupération musculaire s'ajuste.</div>
        </div>
        <ChevronRight className="h-5 w-5 text-faint" />
      </Card>
    );
  }
  const a = analyzeSleep(log, { prevDayProtein: null, proteinGoal: 1, prevDayKcal: null, kcalGoal: 1, targetH: settings.sleepTargetH });
  const color = a.score >= 75 ? 'var(--color-ok)' : a.score >= 55 ? 'var(--color-carbs)' : 'var(--color-off)';
  return (
    <Card onClick={onOpen} tint={ACCENT.indigo} className="flex items-center gap-4">
      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl" style={{ background: `color-mix(in srgb, ${color} 15%, transparent)` }}>
        <span className="num text-xl font-bold" style={{ color }}>
          {a.score}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold">Nuit : {formatDuration(a.asleepMin)}</div>
        <div className="num text-xs text-muted">
          Efficacité {Math.round(a.efficiency * 100)} %{a.efficiencyEstimated ? ' (estimée)' : ''}
          {log.deepMin != null ? ` · profond ${log.deepMin} min` : ''}
          {log.remMin != null ? ` · paradoxal ${log.remMin} min` : ''}
        </div>
      </div>
      <ChevronRight className="h-5 w-5 text-faint" />
    </Card>
  );
}

export function WeightMini({ latest, onOpen }: { latest: { kg: number; date: string } | null; onOpen: () => void }) {
  return (
    <Card onClick={onOpen} className="flex items-center gap-3">
      <Scale className="h-5 w-5 text-muted" />
      <div className="flex-1 text-[15px]">{latest ? `${fmt1(latest.kg)} kg` : 'Ajouter une pesée'}</div>
      <ChevronRight className="h-5 w-5 text-faint" />
    </Card>
  );
}
