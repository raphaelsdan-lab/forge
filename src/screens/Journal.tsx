import { useMemo, useState } from 'react';
import { PieChart } from 'lucide-react';
import { useApp } from '../store/app';
import { useQuery } from '../hooks/useQuery';
import { getEntries, getTotalsRange } from '../db/food';
import { Calendar } from '../components/Calendar';
import { DayView } from '../components/DayView';
import { Card, ProgressBar, SectionTitle } from '../components/ui';
import { addDays, daysInMonth, fromKey, relativeDayLabel, toKey } from '../lib/dates';
import { computeSmoothing, dayStatus, effectiveKcalGoal, type DayStatus } from '../lib/goals';
import { sumMacros } from '../lib/nutrition';
import { fmtInt } from '../lib/format';
import { getCardioKcalByDate } from '../db/cardio';
import { cardioBonus } from '../lib/cardio';

const DOT: Record<DayStatus, string | null> = {
  ok: 'var(--color-ok)',
  off: 'var(--color-off)',
  planned: 'var(--color-plan)',
  partial: 'var(--color-ink)',
  empty: null,
};

export function Journal() {
  const settings = useApp((s) => s.settings);
  const today = useApp((s) => s.today);
  const date = useApp((s) => s.journalDate);
  const setDate = useApp((s) => s.setJournalDate);
  const push = useApp((s) => s.push);
  const d0 = fromKey(date);
  const [ym, setYm] = useState({ y: d0.getFullYear(), m: d0.getMonth() });

  const from = toKey(new Date(ym.y, ym.m, 1));
  const to = toKey(new Date(ym.y, ym.m, daysInMonth(ym.y, ym.m)));
  const qFrom = [from, addDays(date, -7), addDays(today, -7)].sort()[0];

  const { data } = useQuery(async () => {
    const qTo = [to, date, today].sort()[2];
    const [totals, entries, cardio] = await Promise.all([getTotalsRange(qFrom, qTo), getEntries(date), getCardioKcalByDate(qFrom, qTo)]);
    return { totals, entries, cardio };
  }, [qFrom, to, date]);

  const totalsMap = useMemo(() => new Map((data?.totals ?? []).map((t) => [t.date, t])), [data]);
  const bonusMap = useMemo(
    () => new Map([...(data?.cardio ?? new Map<string, number>()).entries()].map(([d, k]) => [d, cardioBonus(k, settings)])),
    [data, settings],
  );
  const entries = data?.entries ?? [];
  const consumed = sumMacros(entries);
  const status = dayStatus(totalsMap.get(date), date, today, settings, bonusMap.get(date) ?? 0);

  // Pour aujourd'hui/futur : objectif éventuellement lissé
  const sm = computeSmoothing(data?.totals ?? [], today, settings, bonusMap);
  const goal = effectiveKcalGoal(settings, sm, date, today) + (bonusMap.get(date) ?? 0);
  const margin = goal - consumed.kcal;

  const statusText: Record<DayStatus, string> = {
    ok: 'Objectifs tenus : calories dans la cible et quota de protéines atteint.',
    off:
      consumed.protein < settings.proteinGoal * (1 - settings.proteinTolPct / 100)
        ? `Écart : protéines insuffisantes (${fmtInt(consumed.protein)} / ${fmtInt(settings.proteinGoal)} g)${
            consumed.kcal > settings.kcalGoal * (1 + settings.kcalOverTolPct / 100) ? ' et calories dépassées' : ''
          }.`
        : consumed.kcal > settings.kcalGoal
          ? `Écart calorique : +${fmtInt(consumed.kcal - settings.kcalGoal)} kcal.`
          : `Apport très bas : ${fmtInt(settings.kcalGoal - consumed.kcal)} kcal sous l'objectif.`,
    planned: `Journée planifiée : il te restera ${fmtInt(margin)} kcal de marge le soir.`,
    partial: margin >= 0 ? `Journée en cours : ${fmtInt(margin)} kcal restantes.` : `Journée en cours : +${fmtInt(-margin)} kcal.`,
    empty: date > today ? 'Rien de planifié. Pré-remplis tes repas pour voir ta marge.' : 'Aucun repas saisi ce jour-là. Tu peux rattraper un oubli.',
  };

  return (
    <div className="stagger pb-nav px-4">
      <header className="pt-safe pt-4 pb-2">
        <h1 className="pt-3 text-[26px] font-bold tracking-tight">Journal</h1>
      </header>

      <Card className="mt-2 px-3">
        <Calendar
          year={ym.y}
          month={ym.m}
          selected={date}
          onSelect={setDate}
          onMonthChange={(y, m) => setYm({ y, m })}
          renderDot={(k) => {
            const st = dayStatus(totalsMap.get(k), k, today, settings, bonusMap.get(k) ?? 0);
            const c = DOT[st];
            if (!c) return null;
            return <span className="block h-1.5 w-1.5 rounded-full" style={{ background: c }} />;
          }}
        />
        <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 border-t border-line pt-3 text-[11px] text-muted">
          <Legend c="var(--color-ok)" t="Objectifs tenus" />
          <Legend c="var(--color-off)" t="Écart" />
          <Legend c="var(--color-plan)" t="Planifié" />
          <Legend c="var(--color-ink)" t="En cours" />
        </div>
      </Card>

      <SectionTitle>{relativeDayLabel(date)}</SectionTitle>
      <Card>
        <div className="mb-3 grid grid-cols-2 gap-4">
          <div>
            <div className="num mb-1 flex justify-between text-xs text-muted">
              <span>Calories</span>
              <span>
                {fmtInt(consumed.kcal)} / {fmtInt(goal)}
              </span>
            </div>
            <ProgressBar value={consumed.kcal} max={goal} color="var(--color-kcal)" />
          </div>
          <div>
            <div className="num mb-1 flex justify-between text-xs text-muted">
              <span>Protéines</span>
              <span>
                {fmtInt(consumed.protein)} / {fmtInt(settings.proteinGoal)} g
              </span>
            </div>
            <ProgressBar value={consumed.protein} max={settings.proteinGoal} color="var(--color-protein)" />
          </div>
        </div>
        <p
          className="text-sm"
          style={{ color: status === 'ok' ? 'var(--color-ok)' : status === 'off' ? 'var(--color-off)' : status === 'planned' ? 'var(--color-plan)' : 'var(--color-muted)' }}
        >
          {statusText[status]}
        </p>
        {entries.length > 0 && (
          <button
            className="press mt-3 flex items-center gap-1.5 text-xs font-semibold text-protein"
            onClick={() => push({ name: 'dayAnalysis', date })}
          >
            <PieChart className="h-4 w-4" /> Analyse détaillée de la journée →
          </button>
        )}
      </Card>

      <div className="mt-3">
        <DayView date={date} entries={entries} />
      </div>
    </div>
  );
}

function Legend({ c, t }: { c: string; t: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-2 w-2 rounded-full" style={{ background: c }} />
      {t}
    </span>
  );
}
