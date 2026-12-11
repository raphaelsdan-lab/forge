import { useEffect, useState } from 'react';
import { ChevronRight, Flame, HeartPulse, PieChart, Settings as SettingsIcon, ShieldCheck, Sparkles } from 'lucide-react';
import { isNative } from '../lib/platform';
import { getCardioKcalByDate, getCardioRange } from '../db/cardio';
import { cardioBonus } from '../lib/cardio';
import { CardioSheet } from '../components/CardioSheet';
import { dailyNudge, quoteFor, weightGoalLine, weightProjection } from '../lib/coach';
import { getWeights } from '../db/body';
import { useApp } from '../store/app';
import { useQuery } from '../hooks/useQuery';
import { getCreatineStreak, getEntries, getHabits, getTotalsRange } from '../db/food';
import { getSleep } from '../db/body';
import { getTemplates, startWorkout } from '../db/training';
import { refreshRecovery, suggestTemplate } from '../services/recovery';
import { computeSmoothing, effectiveKcalGoal, isOnTarget } from '../lib/goals';
import { sumMacros } from '../lib/nutrition';
import { addDays, diffDays, formatDayLong, rangeKeys, weekStart } from '../lib/dates';
import { fmt1, fmtInt, fmtG } from '../lib/format';
import { haptic } from '../lib/haptics';
import { ACCENT, Button, Card, DualRing, IconBadge, IconButton, ProgressBar, SectionTitle, Spinner, useCountUp } from '../components/ui';
import { celebrate } from '../components/Celebrate';
import { DayView } from '../components/DayView';
import { HabitsCard, RecoveryCard, SleepMiniCard, SmoothingCard } from '../components/cards';

export function Home() {
  const settings = useApp((s) => s.settings);
  const today = useApp((s) => s.today);
  const push = useApp((s) => s.push);
  const setTab = useApp((s) => s.setTab);
  const updateSettings = useApp((s) => s.updateSettings);
  const toast = useApp((s) => s.toast);
  const [cardioOpen, setCardioOpen] = useState(false);

  const { data } = useQuery(async () => {
    const [entries, habits, totals, sleep, streak, templates, weights, cardio, cardioWeek] = await Promise.all([
      getEntries(today),
      getHabits(today),
      getTotalsRange(addDays(today, -90), today),
      getSleep(today),
      getCreatineStreak(today),
      getTemplates(),
      getWeights(addDays(today, -28), today),
      getCardioKcalByDate(addDays(today, -90), today),
      getCardioRange(weekStart(today), today),
    ]);
    const rec = await refreshRecovery(settings);
    return { entries, habits, totals, sleep, streak, templates, rec, weights, cardio, cardioWeek };
  }, [today, settings.proteinGoal, settings.sleepTargetH, settings.targetWeightKg]);

  // Célébration (une fois par jour) quand le quota de protéines est atteint
  const proteinToday = data ? sumMacros(data.entries).protein : 0;
  useEffect(() => {
    if (!data || proteinToday < settings.proteinGoal) return;
    const key = `macroai-protein-${today}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      return;
    }
    celebrate('Quota de protéines atteint !', '💪');
  }, [data, proteinToday, settings.proteinGoal, today]);

  // Valeurs animées du bloc principal (hooks avant tout retour anticipé)
  const consumedKcal = data ? sumMacros(data.entries).kcal : 0;
  const bonusMap = new Map<string, number>([...(data?.cardio ?? new Map<string, number>()).entries()].map(([d, k]) => [d, cardioBonus(k, settings)]));
  const bonusToday = bonusMap.get(today) ?? 0;
  const goalNow = data ? effectiveKcalGoal(settings, computeSmoothing(data.totals, today, settings, bonusMap), today, today) + bonusToday : settings.kcalGoal;
  const animRemaining = useCountUp(Math.abs(goalNow - consumedKcal));
  const animProtLeft = useCountUp(Math.max(0, settings.proteinGoal - proteinToday));

  // Série de jours réussis : célébration aux paliers 3, 7, 14, 21, 30, 50, 100
  const streakNow = (() => {
    if (!data) return 0;
    const m = new Map(data.totals.map((t) => [t.date, t]));
    let n = 0;
    for (let k = addDays(today, -1); ; k = addDays(k, -1)) {
      const t = m.get(k);
      if (!t || !isOnTarget(t, settings, bonusMap.get(k) ?? 0)) break;
      n++;
    }
    return n;
  })();
  useEffect(() => {
    if (![3, 7, 14, 21, 30, 50, 100].includes(streakNow)) return;
    const key = `macroai-streak-${today}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      return;
    }
    const t = setTimeout(() => celebrate(`${streakNow} jours d'affilée dans la cible !`, '🔥'), 900);
    return () => clearTimeout(t);
  }, [streakNow, today]);

  if (!data) {
    return (
      <div className="grid h-full place-items-center">
        <Spinner />
      </div>
    );
  }

  const consumed = sumMacros(data.entries);
  const sm = computeSmoothing(data.totals, today, settings, bonusMap);
  const kcalGoal = effectiveKcalGoal(settings, sm, today, today) + bonusToday;
  const remaining = kcalGoal - consumed.kcal;
  const over = remaining < 0;
  const protLeft = settings.proteinGoal - consumed.protein;
  const last7 = rangeKeys(addDays(today, -7), addDays(today, -1)).map((date) => ({
    date,
    t: data.totals.find((t) => t.date === date),
  }));
  const suggestion = suggestTemplate(data.templates, data.rec);

  const streak = streakNow;
  const h = new Date().getHours();
  const greeting = h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';

  return (
    <div className="stagger pb-nav px-4">
      <header className="pt-safe flex items-center gap-2 pt-4 pb-2">
        <div className="min-w-0 flex-1 pt-3">
          <div className="text-xs font-medium text-muted">{formatDayLong(today)}</div>
          <h1 className="text-[26px] font-bold tracking-tight">
            {greeting}
            {settings.profileName ? ` ${settings.profileName}` : ''}
          </h1>
        </div>
        {streak > 0 && (
          <button
            className="press mt-3 flex h-9 items-center gap-1 rounded-full border border-off/30 bg-off/10 px-3 text-sm font-semibold text-off"
            onClick={() =>
              toast(`${streak} jour${streak > 1 ? 's' : ''} d'affilée dans la cible (calories + protéines). Continue !`, { tone: 'success' })
            }
          >
            <Flame className="h-4 w-4" />
            <span className="num">{streak}</span>
          </button>
        )}
        <IconButton label="Réglages" className="mt-3 bg-surface" onClick={() => push({ name: 'settings' })}>
          <SettingsIcon className="h-5 w-5" />
        </IconButton>
      </header>

      {/* ── Bloc principal : double anneau calories (extérieur) + protéines (intérieur) ── */}
      <Card className="hero-glow relative mt-2 overflow-hidden border-line-strong">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            <DualRing
              size={156}
              outer={{ value: consumed.kcal, max: kcalGoal, color: 'var(--color-kcal)' }}
              inner={{ value: consumed.protein, max: settings.proteinGoal, color: 'var(--color-protein)' }}
            >
              <div className="text-center">
                <div className={`num text-[30px] leading-none font-bold tracking-tight ${over ? 'text-off' : ''}`}>
                  {over ? '+' : ''}
                  {fmtInt(animRemaining)}
                </div>
                <div className="mt-1 text-[11px] font-medium text-muted">{over ? 'kcal au-dessus' : 'kcal restantes'}</div>
              </div>
            </DualRing>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <span className="h-2 w-2 rounded-full bg-protein" /> Protéines restantes
            </div>
            <div className="num text-[28px] leading-tight font-bold text-protein">
              {protLeft > 0 ? `${fmtInt(animProtLeft)} g` : 'Atteint ✓'}
            </div>
            <div className="num mb-3 text-[11px] text-faint">
              {fmtG(consumed.protein)} / {fmtInt(settings.proteinGoal)} g
            </div>
            <div className="space-y-2">
              <MiniMacro label="Glucides" v={consumed.carbs} goal={settings.carbsGoal} color="var(--color-carbs)" />
              <MiniMacro label="Lipides" v={consumed.fat} goal={settings.fatGoal} color="var(--color-fat)" />
            </div>
          </div>
        </div>
        <div className="num mt-3 flex justify-between border-t border-line pt-3 text-xs text-muted">
          <span>
            Mangé <span className="font-semibold text-ink">{fmtInt(consumed.kcal)}</span> kcal
          </span>
          <span>
            Objectif <span className="font-semibold text-ink">{fmtInt(kcalGoal)}</span>
            {bonusToday > 0 && <span className="text-coral"> (+{fmtInt(bonusToday)} cardio)</span>}
            {kcalGoal - bonusToday !== settings.kcalGoal && <span className="text-plan"> (lissé)</span>}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-kcal" /> calories
          </span>
        </div>
        <p className={`mt-2 rounded-xl px-3 py-2 text-xs leading-relaxed ${over ? 'bg-off/10 text-off' : 'bg-surface-2 text-muted'}`}>
          {dailyNudge({
            kcalLeft: remaining,
            proteinLeft: protLeft,
            hour: new Date().getHours(),
            waterMl: data.habits.waterMl,
            waterGoal: settings.waterGoalMl,
            creatine: !settings.creatineEnabled || !!data.habits.creatine,
            entries: data.entries.length,
          })}
        </p>
        {data.entries.length > 0 && (
          <button
            className="press mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-protein"
            onClick={() => push({ name: 'dayAnalysis', date: today })}
          >
            <PieChart className="h-4 w-4" /> Analyse de la journée : qui apporte quoi ?
          </button>
        )}
      </Card>

      <div className="mt-3">
        <HabitsCard habits={data.habits} settings={settings} streak={data.streak} />
      </div>

      {settings.trainingFocus !== 'strength' && (
        <Card tint={ACCENT.coral} className="mt-3" onClick={() => setTab('training')}>
          <div className="flex items-center gap-3">
            <IconBadge color={ACCENT.coral}>
              <HeartPulse className="h-[18px] w-[18px]" />
            </IconBadge>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold">
                Cardio : {data.cardioWeek.length}/{settings.cardioPerWeek || '–'} cette semaine
              </div>
              <div className="num text-xs text-muted">
                {fmtInt(data.cardioWeek.reduce((a, c) => a + c.kcal, 0))} kcal brûlées
                {bonusToday > 0 ? ` · +${fmtInt(bonusToday)} kcal au budget aujourd'hui` : ''}
              </div>
            </div>
            <Button size="sm" variant="accent" onClick={(e) => { e.stopPropagation(); setCardioOpen(true); }}>
              Ajouter
            </Button>
          </div>
          <div className="mt-3">
            <ProgressBar value={data.cardioWeek.length} max={Math.max(1, settings.cardioPerWeek)} color="var(--color-coral)" height={6} />
          </div>
        </Card>
      )}

      {settings.trainingFocus !== 'cardio' && (
      <div className="mt-3">
        <RecoveryCard
          rec={data.rec}
          suggestion={suggestion}
          onOpen={() => setTab('training')}
          onStart={async (s) => {
            haptic.medium();
            const id = await startWorkout(s.template);
            await updateSettings({ activeWorkoutId: id });
            push({ name: 'workout', id });
          }}
        />
      </div>
      )}
      <CardioSheet open={cardioOpen} initial={null} weightKg={data.weights[data.weights.length - 1]?.kg ?? null} onClose={() => setCardioOpen(false)} />

      <Card onClick={() => push({ name: 'coach' })} className="hero-glow mt-3 flex items-center gap-3">
        <Sparkles className="h-5 w-5 shrink-0 text-protein" />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">Coach</div>
          <div className="text-xs leading-snug text-muted">{quoteFor(today)}</div>
          {settings.targetWeightKg != null && (
            <div className="mt-1 text-xs leading-snug font-medium text-kcal">
              {weightGoalLine(weightProjection(data.weights, today, settings.targetWeightKg), settings.targetWeightKg) ??
                `Objectif ${fmt1(settings.targetWeightKg)} kg : encore quelques pesées pour estimer l'arrivée.`}
            </div>
          )}
        </div>
        <ChevronRight className="h-5 w-5 shrink-0 text-faint" />
      </Card>

      <div className="mt-3 grid gap-3">
        <SleepMiniCard log={data.sleep} settings={settings} onOpen={() => push({ name: 'sleepForm', date: today })} />
        <SmoothingCard sm={sm} settings={settings} last7={last7} />
      </div>

      {!isNative && data.totals.length >= 3 && (!settings.lastManualBackup || diffDays(today, settings.lastManualBackup) >= 7) && (
        <Card tint={ACCENT.amber} className="mt-3 flex items-center gap-3" onClick={() => push({ name: 'settings' })}>
          <IconBadge color={ACCENT.amber}>
            <ShieldCheck className="h-[18px] w-[18px]" />
          </IconBadge>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold">Sauvegarde ta progression</div>
            <div className="text-xs text-muted">
              {settings.lastManualBackup ? `Dernière il y a ${diffDays(today, settings.lastManualBackup)} jours.` : 'Aucune sauvegarde pour l\u2019instant.'} Réglages → Exporter →
              « Enregistrer dans Fichiers ».
            </div>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-faint" />
        </Card>
      )}

      <SectionTitle>Repas du jour</SectionTitle>
      <DayView date={today} entries={data.entries} />
    </div>
  );
}

function MiniMacro({ label, v, goal, color }: { label: string; v: number; goal: number; color: string }) {
  return (
    <div>
      <div className="num mb-1 flex justify-between text-[11px] text-muted">
        <span>{label}</span>
        <span>
          {fmtInt(v)}/{fmtInt(goal)} g
        </span>
      </div>
      <ProgressBar value={v} max={goal} color={color} height={5} />
    </div>
  );
}
