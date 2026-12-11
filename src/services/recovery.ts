import { getSetsSince } from '../db/training';
import { getSleepRange, saveRecoveryRows } from '../db/body';
import { getTotalsRange } from '../db/food';
import { computeRecovery, toRows, READY_THRESHOLD, type MuscleRecovery } from '../lib/recovery';
import { addDays, todayKey } from '../lib/dates';
import type { Muscle, Settings } from '../types';
import type { TemplateWithExercises } from '../db/training';

/** Calcule la récupération actuelle de chaque muscle et la persiste dans SQLite. */
export async function refreshRecovery(s: Settings): Promise<MuscleRecovery[]> {
  const today = todayKey();
  const since = Date.now() - 30 * 86_400_000;
  const [sets, sleeps, totals] = await Promise.all([
    getSetsSince(since),
    getSleepRange(addDays(today, -14), today),
    getTotalsRange(addDays(today, -14), today),
  ]);
  const result = computeRecovery(sets, sleeps, totals, s);
  await saveRecoveryRows(toRows(result)).catch(() => undefined);
  return result;
}

export interface Suggestion {
  template: TemplateWithExercises;
  minPct: number;
  muscles: Muscle[];
}

/** Séance type dont tous les muscles principaux sont les plus récupérés. */
export function suggestTemplate(templates: TemplateWithExercises[], rec: MuscleRecovery[]): Suggestion | null {
  const pct = new Map(rec.map((r) => [r.muscle, r.pct]));
  let best: Suggestion | null = null;
  let bestAvg = -1;
  for (const t of templates) {
    const muscles = [...new Set(t.items.map((i) => i.exercise.primaryMuscle))];
    if (!muscles.length) continue;
    const values = muscles.map((m) => pct.get(m) ?? 100);
    const min = Math.min(...values);
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    if (!best || min > best.minPct || (min === best.minPct && avg > bestAvg)) {
      best = { template: t, minPct: min, muscles };
      bestAvg = avg;
    }
  }
  return best;
}

export const isReady = (pct: number) => pct >= READY_THRESHOLD;
