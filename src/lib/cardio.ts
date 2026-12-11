import type { CardioType, Settings } from '../types';

/**
 * ─── Estimation des calories du cardio ──────────────────────────────────────
 * Tapis / marche / course : équations de l'ACSM (vitesse + pente), les plus fiables pour le tapis.
 *   Marche  (< 8 km/h) : VO2 = 0,1·v + 1,8·v·pente + 3,5   (v en m/min, pente en fraction)
 *   Course  (≥ 8 km/h) : VO2 = 0,2·v + 0,9·v·pente + 3,5
 *   kcal/min = (VO2 − 3,5) × poids / 1000 × 5   → calories NETTES (le métabolisme de repos est déjà compté)
 * Autres activités : METs du Compendium, en net (MET − 1).
 */

export const CARDIO_TYPES: Record<CardioType, { label: string; met: number; usesSpeed: boolean; defaultSpeed?: number; defaultIncline?: number }> = {
  treadmill: { label: 'Tapis incliné', met: 6, usesSpeed: true, defaultSpeed: 5, defaultIncline: 12 },
  walk: { label: 'Marche', met: 3.5, usesSpeed: true, defaultSpeed: 5, defaultIncline: 0 },
  run: { label: 'Course', met: 9.8, usesSpeed: true, defaultSpeed: 10, defaultIncline: 1 },
  bike: { label: 'Vélo', met: 6.8, usesSpeed: false },
  elliptical: { label: 'Elliptique', met: 5, usesSpeed: false },
  stairs: { label: 'Stairmaster', met: 9, usesSpeed: false },
  rower: { label: 'Rameur', met: 7, usesSpeed: false },
  hiit: { label: 'HIIT', met: 8, usesSpeed: false },
  other: { label: 'Autre', met: 5, usesSpeed: false },
};

export interface CardioEstimateInput {
  type: CardioType;
  durationMin: number;
  speedKmh: number | null;
  inclinePct: number | null;
  weightKg: number;
}

export function estimateCardioKcal(i: CardioEstimateInput): number {
  if (!i.durationMin || i.durationMin <= 0 || !i.weightKg) return 0;
  const t = CARDIO_TYPES[i.type];
  if (t.usesSpeed && i.speedKmh && i.speedKmh > 0) {
    const v = (i.speedKmh * 1000) / 60; // m/min
    const g = Math.max(0, (i.inclinePct ?? 0) / 100);
    const vo2 = i.speedKmh < 8 ? 0.1 * v + 1.8 * v * g + 3.5 : 0.2 * v + 0.9 * v * g + 3.5;
    const net = Math.max(0, vo2 - 3.5);
    return Math.round(((net * i.weightKg) / 1000) * 5 * i.durationMin);
  }
  return Math.round((t.met - 1) * i.weightKg * (i.durationMin / 60));
}

/** Calories ajoutées au budget du jour pour une dépense de cardio donnée. */
export function cardioBonus(kcal: number, s: Pick<Settings, 'cardioEatBackPct' | 'trainingFocus'>): number {
  if (s.trainingFocus === 'strength' || !kcal) return 0;
  return Math.round((kcal * s.cardioEatBackPct) / 100 / 5) * 5;
}
