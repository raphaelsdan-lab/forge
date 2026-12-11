import type { Muscle, MuscleRecoveryRow, Settings, SleepLog } from '../types';
import type { SetForAnalysis } from '../db/training';
import type { DayTotals } from '../types';
import { MUSCLES, RECOVERY_WINDOW_H } from './muscles';
import { clamp } from './format';
import { quickSleepScore } from './sleep';
import { addDays, toKey } from './dates';

/**
 * ─── Moteur de récupération musculaire ──────────────────────────────────────
 *
 * Pour chaque séance et chaque muscle :
 *  • Séries effectives = séries « muscle principal » + 0,5 × séries « muscle secondaire »
 *  • Charge relative  = (séries effectives / 8) × (tonnage de la séance / tonnage moyen du muscle sur 28 j)
 *  • Fatigue initiale = 0,10 + 0,90 × charge  (plafonnée à 100 %)
 *  • Fenêtre          = min + (max − min) × charge   (ex. pecs : 48 → 72 h)
 *  • Ajustements      = sommeil des nuits suivantes (×0,95 à ×1,15)
 *                       atteinte du quota de protéines depuis la séance (×0,95 à ×1,08)
 *  • La fatigue décroît linéairement jusqu'à 0 à la fin de la fenêtre.
 * Les fatigues de plusieurs séances rapprochées s'additionnent (fatigue résiduelle).
 * Récupération (%) = 100 × (1 − fatigue totale).
 */

export interface RecoveryFactors {
  lastLoadPct: number | null; // charge relative de la dernière séance (%)
  windowH: number | null; // fenêtre retenue (h)
  sleepMod: number; // multiplicateur sommeil
  proteinMod: number; // multiplicateur protéines
  sessions: number; // séances encore actives dans le calcul
}

export interface MuscleRecovery {
  muscle: Muscle;
  pct: number;
  readyAt: number | null;
  lastTrainedAt: number | null;
  factors: RecoveryFactors;
}

interface Stimulus {
  workoutId: string;
  t0: number;
  date: string;
  effSets: number;
  tonnage: number;
}

export function computeRecovery(
  sets: SetForAnalysis[],
  sleeps: SleepLog[],
  totals: DayTotals[],
  settings: Pick<Settings, 'proteinGoal' | 'sleepTargetH'>,
  now = Date.now(),
): MuscleRecovery[] {
  // 1) Agrégation par (séance, muscle)
  const stim = new Map<Muscle, Map<string, Stimulus>>();
  for (const m of MUSCLES) stim.set(m, new Map());

  for (const s of sets) {
    const t0 = s.endedAt ?? s.doneAt ?? s.startedAt;
    const vol = (s.weight ?? 0) * (s.reps ?? 0);
    let secondary: Muscle[] = [];
    try {
      secondary = JSON.parse(s.secondary) as Muscle[];
    } catch {
      secondary = [];
    }
    const contribs: [Muscle, number][] = [[s.primaryMuscle, 1], ...secondary.map((m) => [m, 0.5] as [Muscle, number])];
    for (const [m, w] of contribs) {
      const byW = stim.get(m);
      if (!byW) continue;
      const cur = byW.get(s.workoutId) ?? { workoutId: s.workoutId, t0, date: s.date, effSets: 0, tonnage: 0 };
      cur.t0 = Math.max(cur.t0, t0);
      cur.effSets += w;
      cur.tonnage += vol * w;
      byW.set(s.workoutId, cur);
    }
  }

  const sleepByDate = new Map(sleeps.map((l) => [l.date, quickSleepScore(l, settings.sleepTargetH)]));
  const protByDate = new Map(totals.map((t) => [t.date, t.protein]));

  const sleepModifier = (fromDate: string): number => {
    // Nuits dont le réveil est postérieur au jour de la séance
    const scores: number[] = [];
    let k = addDays(fromDate, 1);
    const end = toKey(new Date(now));
    let guard = 0;
    while (k <= end && guard < 10) {
      const sc = sleepByDate.get(k);
      if (sc != null) scores.push(sc);
      k = addDays(k, 1);
      guard++;
    }
    if (!scores.length) return 1;
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    if (avg < 50) return 1.15;
    if (avg < 65) return 1.07;
    if (avg >= 80) return 0.95;
    return 1;
  };

  const proteinModifier = (fromDate: string): number => {
    const days: number[] = [];
    let k = fromDate;
    const end = toKey(new Date(now));
    let guard = 0;
    while (k <= end && guard < 10) {
      const p = protByDate.get(k);
      if (p != null && p > 0) days.push(p >= settings.proteinGoal * 0.95 ? 1 : 0);
      k = addDays(k, 1);
      guard++;
    }
    if (!days.length) return 1;
    const f = days.reduce((a, b) => a + b, 0) / days.length;
    return 1.08 - 0.13 * f; // 100 % des jours au quota → ×0,95 ; aucun → ×1,08
  };

  // 2) Calcul par muscle
  return MUSCLES.map<MuscleRecovery>((m) => {
    const list = [...(stim.get(m)?.values() ?? [])].sort((a, b) => a.t0 - b.t0);
    const [wMin, wMax] = RECOVERY_WINDOW_H[m];
    const recentCutoff = now - 28 * 86_400_000;
    const ref = list.filter((x) => x.t0 >= recentCutoff && x.tonnage > 0);
    const avgTonnage = ref.length ? ref.reduce((a, x) => a + x.tonnage, 0) / ref.length : 0;

    let fatigue = 0;
    let readyAt: number | null = null;
    let lastFactors: RecoveryFactors = { lastLoadPct: null, windowH: null, sleepMod: 1, proteinMod: 1, sessions: 0 };
    let active = 0;

    for (const x of list) {
      const volumeFactor = clamp(x.effSets / 8, 0.1, 1.25);
      const tonnageRatio = avgTonnage > 0 && x.tonnage > 0 ? clamp(x.tonnage / avgTonnage, 0.75, 1.25) : 1;
      const load = clamp(volumeFactor * tonnageRatio, 0.1, 1.4);
      const f0 = clamp(0.1 + 0.9 * load, 0, 1);
      const sMod = sleepModifier(x.date);
      const pMod = proteinModifier(x.date);
      const windowH = (wMin + (wMax - wMin) * clamp(load, 0, 1)) * sMod * pMod;
      const elapsedH = (now - x.t0) / 3_600_000;
      const remaining = f0 * Math.max(0, 1 - elapsedH / windowH);
      if (remaining > 0) {
        fatigue += remaining;
        active++;
        const end = x.t0 + windowH * 3_600_000;
        readyAt = readyAt == null ? end : Math.max(readyAt, end);
      }
      lastFactors = {
        lastLoadPct: Math.round(load * 100),
        windowH: Math.round(windowH),
        sleepMod: sMod,
        proteinMod: Math.round(pMod * 100) / 100,
        sessions: 0,
      };
    }
    lastFactors.sessions = active;
    const pct = Math.round(100 * (1 - clamp(fatigue, 0, 1)));
    const last = list.length ? list[list.length - 1].t0 : null;
    return { muscle: m, pct, readyAt: pct >= 100 ? null : readyAt, lastTrainedAt: last, factors: lastFactors };
  });
}

export function toRows(list: MuscleRecovery[]): MuscleRecoveryRow[] {
  const now = Date.now();
  return list.map((r) => ({
    muscle: r.muscle,
    pct: r.pct,
    readyAt: r.readyAt,
    lastTrainedAt: r.lastTrainedAt,
    updatedAt: now,
    factors: JSON.stringify(r.factors),
  }));
}

export const READY_THRESHOLD = 95;

export function recoveryColor(pct: number): string {
  if (pct >= READY_THRESHOLD) return 'var(--color-ok)';
  if (pct >= 70) return 'var(--color-carbs)';
  return 'var(--color-off)';
}
