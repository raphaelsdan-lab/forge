import type { DayTotals, Settings } from '../types';
import { addDays } from './dates';
import { clamp } from './format';

export type DayStatus = 'ok' | 'off' | 'planned' | 'empty' | 'partial';

/**
 * Statut couleur d'un jour du calendrier.
 * - Vert (ok)      : calories dans la tolérance ET protéines ≥ objectif − tolérance.
 * - Orange (off)   : écart calorique (excès ou déficit trop marqué) ou protéines insuffisantes.
 * - Bleu (planned) : jour futur avec repas pré-planifiés.
 * - partial        : aujourd'hui, journée en cours (évaluée en fin de journée).
 */
export function dayStatus(t: DayTotals | undefined, date: string, today: string, s: Settings, cardioBonus = 0): DayStatus {
  if (!t || t.entries === 0) return 'empty';
  if (date > today) return 'planned';
  if (date === today) return 'partial';
  return isOnTarget(t, s, cardioBonus) ? 'ok' : 'off';
}

/** `cardioBonus` : calories de cardio ajoutées au budget ce jour-là. */
export function isOnTarget(t: DayTotals, s: Settings, cardioBonus = 0): boolean {
  const goal = s.kcalGoal + cardioBonus;
  const kcalOk = t.kcal <= goal * (1 + s.kcalOverTolPct / 100) && t.kcal >= goal * (1 - s.kcalUnderTolPct / 100);
  const protOk = t.protein >= s.proteinGoal * (1 - s.proteinTolPct / 100);
  return kcalOk && protOk;
}

export interface Smoothing {
  /** Jours complétés et renseignés pris en compte (au plus 7, hors aujourd'hui). */
  days: DayTotals[];
  avgKcal: number | null;
  avgProtein: number | null;
  /** Somme des écarts (kcal) à l'objectif sur ces jours. Positif = excès. */
  balance: number;
  /** Budget journalier suggéré pour les prochains jours. */
  adjustedBudget: number;
  /** Nombre de jours de rééquilibrage. */
  spreadDays: number;
  /** Vrai si le plafond de sécurité a limité l'ajustement. */
  capped: boolean;
}

/**
 * Moyenne glissante 7 jours + rééquilibrage doux.
 * On regarde les 7 derniers jours complets (J-7 → J-1) ayant des repas saisis,
 * on calcule l'écart cumulé à l'objectif, puis on l'étale sur N jours (réglable),
 * avec un plafond de ±X % de l'objectif pour éviter toute restriction excessive.
 */
export function computeSmoothing(totals: DayTotals[], today: string, s: Settings, bonusByDate?: Map<string, number>): Smoothing {
  const from = addDays(today, -7);
  const to = addDays(today, -1);
  const days = totals.filter((t) => t.date >= from && t.date <= to && t.entries > 0 && t.kcal > 0);
  const n = days.length;
  const avgKcal = n ? days.reduce((a, d) => a + d.kcal, 0) / n : null;
  const avgProtein = n ? days.reduce((a, d) => a + d.protein, 0) / n : null;
  const balance = days.reduce((a, d) => a + (d.kcal - s.kcalGoal - (bonusByDate?.get(d.date) ?? 0)), 0);
  const spreadDays = clamp(Math.round(s.smoothingDays), 1, 7);
  const raw = s.kcalGoal - balance / spreadDays;
  const lo = s.kcalGoal * (1 - s.smoothingMaxPct / 100);
  const hi = s.kcalGoal * (1 + s.smoothingMaxPct / 100);
  const adjusted = clamp(raw, lo, hi);
  return {
    days,
    avgKcal,
    avgProtein,
    balance,
    adjustedBudget: Math.round(adjusted / 10) * 10,
    spreadDays,
    capped: raw < lo || raw > hi,
  };
}

/** Objectif calorique effectif du jour (base ou lissé selon le réglage). */
export function effectiveKcalGoal(s: Settings, smoothing: Smoothing | null, date: string, today: string): number {
  if (s.smoothingApply && smoothing && date >= today && smoothing.days.length >= 2) return smoothing.adjustedBudget;
  return s.kcalGoal;
}
