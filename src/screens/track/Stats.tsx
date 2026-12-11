import { useState } from 'react';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { getTotalsRange } from '../../db/food';
import { getSleepRange, getWeights } from '../../db/body';
import { getSetsSince } from '../../db/training';
import { analyzeSleep } from '../../lib/sleep';
import { e1rm } from '../../lib/strength';
import { isOnTarget } from '../../lib/goals';
import { addDays, formatDayShort, fromKey, rangeKeys } from '../../lib/dates';
import { fmt1, fmtInt } from '../../lib/format';
import { Card, Screen, SectionTitle, Segmented } from '../../components/ui';
import { BarChart, LineChart } from '../../components/Charts';

export function Stats() {
  const settings = useApp((s) => s.settings);
  const today = useApp((s) => s.today);
  const [days, setDays] = useState<'14' | '30'>('14');
  const n = Number(days);
  const from = addDays(today, -(n - 1));

  const { data } = useQuery(async () => {
    const refFrom = addDays(from, -30);
    const [totals, sleeps, weights, sets] = await Promise.all([
      getTotalsRange(from, today),
      getSleepRange(from, today),
      getWeights(addDays(from, -6), today),
      getSetsSince(fromKey(refFrom).getTime() - 12 * 3_600_000),
    ]);
    return { totals, sleeps, weights, sets };
  }, [from, today]);

  const keys = rangeKeys(from, today);
  const labels = keys.map(formatDayShort);
  const tMap = new Map((data?.totals ?? []).map((t) => [t.date, t]));
  const kcal = keys.map((k) => tMap.get(k)?.kcal ?? null);
  const prot = keys.map((k) => tMap.get(k)?.protein ?? null);

  const sMap = new Map((data?.sleeps ?? []).map((s) => [s.date, s]));
  const sleepCtx = { prevDayProtein: null, proteinGoal: 1, prevDayKcal: null, kcalGoal: 1, targetH: settings.sleepTargetH };
  const sleepH = keys.map((k) => {
    const s = sMap.get(k);
    return s ? Math.round((analyzeSleep(s, sleepCtx).asleepMin / 60) * 10) / 10 : null;
  });

  // ── Indice de force : 1RM estimé du jour / référence (meilleur 1RM des 30 j précédant la période) ──
  const sets = data?.sets ?? [];
  const refByEx = new Map<string, number>();
  for (const s of sets) {
    if (s.date >= from) continue;
    refByEx.set(s.exerciseId, Math.max(refByEx.get(s.exerciseId) ?? 0, e1rm(s.weight, s.reps, s.rir)));
  }
  const dayEx = new Map<string, Map<string, number>>();
  for (const s of sets) {
    if (s.date < from) continue;
    const m = dayEx.get(s.date) ?? new Map<string, number>();
    m.set(s.exerciseId, Math.max(m.get(s.exerciseId) ?? 0, e1rm(s.weight, s.reps, s.rir)));
    dayEx.set(s.date, m);
    // Pas de référence antérieure : la 1re occurrence dans la période devient la référence
    if (!refByEx.has(s.exerciseId)) refByEx.set(s.exerciseId, e1rm(s.weight, s.reps, s.rir));
  }
  const strength = keys.map((k) => {
    const m = dayEx.get(k);
    if (!m) return null;
    const ratios = [...m.entries()]
      .map(([ex, v]) => {
        const ref = refByEx.get(ex) ?? 0;
        return ref > 0 && v > 0 ? v / ref : null;
      })
      .filter((r): r is number => r != null);
    if (!ratios.length) return null;
    return Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 1000) / 10;
  });

  const wMap = new Map((data?.weights ?? []).map((w) => [w.date, w.kg]));
  const weightAvg = keys.map((k) => {
    const v = rangeKeys(addDays(k, -6), k)
      .map((d) => wMap.get(d))
      .filter((x): x is number => x != null);
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  });

  // ── Résumé ──
  const logged = (data?.totals ?? []).filter((t) => t.date < today && t.entries > 0);
  const avg = (arr: (number | null)[]) => {
    const v = arr.filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const onTargetPct = logged.length ? (logged.filter((t) => isOnTarget(t, settings)).length / logged.length) * 100 : null;
  const strengthVals = strength.filter((x): x is number => x != null);
  const strengthLast = strengthVals.length ? avg(strengthVals.slice(-3)) : null;

  // ── Corrélation simple : force selon la nuit précédente ──
  const goodNight: number[] = [];
  const shortNight: number[] = [];
  keys.forEach((_k, i) => {
    const st = strength[i];
    const sl = sleepH[i];
    if (st == null || sl == null) return;
    (sl >= 7 ? goodNight : shortNight).push(st);
  });
  const corr = goodNight.length >= 2 && shortNight.length >= 2 ? avg(goodNight)! - avg(shortNight)! : null;

  return (
    <Screen title="Statistiques">
      <div className="space-y-1 pt-4">
        <Segmented
          value={days}
          onChange={setDays}
          options={[
            { value: '14', label: '14 jours' },
            { value: '30', label: '30 jours' },
          ]}
        />

        <div className="grid grid-cols-2 gap-2 pt-3">
          <Summary label="Calories moy." value={avg(kcal.filter((_, i) => keys[i] < today)) != null ? `${fmtInt(avg(kcal.filter((_, i) => keys[i] < today))!)}` : '–'} unit="kcal/j" color="text-kcal" />
          <Summary label="Protéines moy." value={avg(prot.filter((_, i) => keys[i] < today)) != null ? fmtInt(avg(prot.filter((_, i) => keys[i] < today))!) : '–'} unit="g/j" color="text-protein" />
          <Summary label="Jours dans la cible" value={onTargetPct != null ? fmtInt(onTargetPct) : '–'} unit="%" color="text-ok" />
          <Summary label="Sommeil moy." value={avg(sleepH) != null ? fmt1(avg(sleepH)!) : '–'} unit="h" color="text-water" />
          <Summary
            label="Force (3 dernières séances)"
            value={strengthLast != null ? fmt1(strengthLast) : '–'}
            unit="% de réf."
            color={strengthLast == null ? 'text-faint' : strengthLast >= 98 ? 'text-ok' : 'text-off'}
          />
          <Summary
            label="Poids moy. 7 j"
            value={[...weightAvg].reverse().find((v) => v != null) != null ? fmt1([...weightAvg].reverse().find((v) => v != null)!) : '–'}
            unit="kg"
            color="text-ink"
          />
        </div>

        {corr != null && (
          <Card className="mt-3 border-protein/30">
            <p className="text-sm leading-relaxed">
              Après une nuit de 7 h ou plus, ton indice de force est en moyenne{' '}
              <span className={`num font-semibold ${corr >= 0 ? 'text-ok' : 'text-off'}`}>
                {corr >= 0 ? '+' : ''}
                {fmt1(corr)} points
              </span>{' '}
              par rapport aux nuits plus courtes.
            </p>
          </Card>
        )}

        <SectionTitle>Calories</SectionTitle>
        <Card>
          <BarChart data={keys.map((_k, i) => ({ label: labels[i], value: kcal[i] }))} goal={settings.kcalGoal} color="var(--color-kcal)" unit=" kcal" />
        </Card>

        <SectionTitle>Protéines</SectionTitle>
        <Card>
          <BarChart
            data={keys.map((_k, i) => ({ label: labels[i], value: prot[i] }))}
            goal={settings.proteinGoal}
            color="var(--color-protein)"
            unit=" g"
            goalMode="min"
          />
        </Card>

        <SectionTitle>Sommeil</SectionTitle>
        <Card>
          <LineChart labels={labels} series={[{ name: 'Durée', color: 'var(--color-water)', values: sleepH, unit: ' h', decimals: 1 }]} refLine={7} />
        </Card>

        <SectionTitle>Maintien de la force</SectionTitle>
        <Card>
          <LineChart
            labels={labels}
            series={[{ name: 'Indice (100 = référence)', color: 'var(--color-carbs)', values: strength, decimals: 1 }]}
            refLine={100}
          />
          <p className="mt-2 text-xs text-muted">
            Moyenne, par séance, du 1RM estimé de chaque exercice rapporté à ton meilleur 1RM des 30 jours précédents. ≥ 100 = force maintenue.
          </p>
        </Card>

        <SectionTitle>Poids (moyenne 7 j)</SectionTitle>
        <Card>
          <LineChart labels={labels} series={[{ name: 'Poids', color: 'var(--color-kcal)', values: weightAvg, unit: ' kg', decimals: 1 }]} />
        </Card>
      </div>
    </Screen>
  );
}

function Summary({ label, value, unit, color }: { label: string; value: string; unit: string; color: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={`num text-xl font-bold ${color}`}>
        {value} <span className="text-xs font-medium text-muted">{unit}</span>
      </div>
    </div>
  );
}
