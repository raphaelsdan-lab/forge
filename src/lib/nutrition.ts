import type { FoodDraft, FoodEntry, Macros, MealSlot, Per100, QtyUnit } from '../types';
import { uid } from './id';

export const MEAL_LABEL: Record<MealSlot, string> = {
  breakfast: 'Petit-déjeuner',
  lunch: 'Déjeuner',
  snack: 'Collation / Shaker',
  dinner: 'Dîner',
};

export const MEAL_ORDER: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

/** Créneau de repas par défaut selon l'heure. */
export function defaultMealForNow(d = new Date()): MealSlot {
  const h = d.getHours();
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 18) return 'snack';
  return 'dinner';
}

/** Macros absolues pour une quantité donnée. */
export function macrosOf(x: Per100 & { qty: number }): Macros {
  const k = (x.qty || 0) / 100;
  return {
    kcal: x.kcal100 * k,
    protein: x.p100 * k,
    carbs: x.c100 * k,
    fat: x.f100 * k,
  };
}

export function sumMacros(list: (Per100 & { qty: number })[]): Macros {
  return list.reduce<Macros>((acc, x) => {
    const m = macrosOf(x);
    return {
      kcal: acc.kcal + m.kcal,
      protein: acc.protein + m.protein,
      carbs: acc.carbs + m.carbs,
      fat: acc.fat + m.fat,
    };
  }, { ...ZERO });
}

/** Convertit des macros absolues saisies à la main en valeurs /100. */
export function per100From(m: Macros, qty: number): Per100 {
  const q = qty > 0 ? qty : 100;
  const f = 100 / q;
  return { kcal100: m.kcal * f, p100: m.protein * f, c100: m.carbs * f, f100: m.fat * f };
}

/** Énergie théorique à partir des macros (Atwater). */
export const atwater = (p: number, c: number, f: number) => p * 4 + c * 4 + f * 9;

const num = (v: unknown, def = 0) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : def;
};

/** Normalise une ligne quelconque (IA, favori…) en brouillon valide. */
export function makeDraft(input: Partial<FoodDraft> & { name?: string }): FoodDraft {
  const p100 = num(input.p100);
  const c100 = num(input.c100);
  const f100 = num(input.f100);
  let kcal100 = num(input.kcal100);
  if (kcal100 === 0 && p100 + c100 + f100 > 0) kcal100 = atwater(p100, c100, f100);
  const unit: QtyUnit = input.unit === 'ml' ? 'ml' : 'g';
  return {
    key: input.key ?? uid(),
    name: (input.name ?? '').trim() || 'Aliment',
    qty: Math.max(0, num(input.qty, 100)),
    unit,
    kcal100,
    p100,
    c100,
    f100,
    hidden: Boolean(input.hidden),
    confidence: input.confidence,
  };
}

export function entryToDraft(e: FoodEntry): FoodDraft {
  return {
    key: uid(),
    name: e.name,
    qty: e.qty,
    unit: e.unit,
    kcal100: e.kcal100,
    p100: e.p100,
    c100: e.c100,
    f100: e.f100,
    hidden: Boolean(e.hidden),
  };
}

/** Écart relatif entre l'énergie déclarée et l'énergie Atwater (détection d'incohérence IA). */
export function energyMismatch(d: Per100): number {
  const theo = atwater(d.p100, d.c100, d.f100);
  if (d.kcal100 <= 0 || theo <= 0) return 0;
  return Math.abs(d.kcal100 - theo) / d.kcal100;
}
