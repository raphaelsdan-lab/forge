import type { Goal, Lifestyle, Settings, Sex, TrainingFocus } from '../types';

/**
 * ─── Calcul des besoins ─────────────────────────────────────────────────────
 * Métabolisme de base : Mifflin-St Jeor (la formule la plus fiable en pratique).
 * Dépense = métabolisme × activité hors sport (NEAT) + sport moyen par jour.
 * Le cardio n'est compté dans la base QUE s'il n'est pas « rendu » au budget le jour même
 * (sinon il serait compté deux fois).
 */

export const LIFESTYLE: Record<Lifestyle, { label: string; hint: string; factor: number }> = {
  sedentary: { label: 'Sédentaire', hint: 'Bureau / cours, < 5 000 pas', factor: 1.2 },
  light: { label: 'Peu actif', hint: '5 000–8 000 pas par jour', factor: 1.375 },
  moderate: { label: 'Actif', hint: '8 000–12 000 pas, debout souvent', factor: 1.5 },
  active: { label: 'Très actif', hint: 'Métier physique, > 12 000 pas', factor: 1.65 },
};

export const GOAL_LABEL: Record<Goal, string> = {
  cut: 'Sèche (perte de gras)',
  maintain: 'Maintien',
  gain: 'Prise de muscle',
};

export const FOCUS_LABEL: Record<TrainingFocus, string> = {
  strength: 'Muscu',
  cardio: 'Cardio',
  mixed: 'Cardio + muscu',
};

export interface ProfileInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number | null;
  lifestyle: Lifestyle;
  goal: Goal;
  deficitPct: number;
  trainingFocus: TrainingFocus;
  strengthPerWeek: number;
  cardioPerWeek: number;
  cardioEatBackPct: number;
}

export interface Needs {
  bmr: number;
  tdee: number;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  waterMl: number;
  lines: string[];
}

const r10 = (n: number) => Math.round(n / 10) * 10;
const r5 = (n: number) => Math.round(n / 5) * 5;

export function profileFromSettings(s: Settings, latestWeight?: number | null): ProfileInput | null {
  const weight = latestWeight ?? s.weightKg;
  if (!s.sex || !s.age || !s.heightCm || !weight) return null;
  return {
    sex: s.sex,
    age: s.age,
    heightCm: s.heightCm,
    weightKg: weight,
    targetWeightKg: s.targetWeightKg,
    lifestyle: s.lifestyle,
    goal: s.goal,
    deficitPct: s.deficitPct,
    trainingFocus: s.trainingFocus,
    strengthPerWeek: s.strengthPerWeek,
    cardioPerWeek: s.cardioPerWeek,
    cardioEatBackPct: s.cardioEatBackPct,
  };
}

export function computeNeeds(p: ProfileInput): Needs {
  const w = p.weightKg;
  const bmr = 10 * w + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  const neat = bmr * LIFESTYLE[p.lifestyle].factor;
  const strength = p.trainingFocus !== 'cardio' ? (p.strengthPerWeek * (p.sex === 'male' ? 280 : 220)) / 7 : 0;
  // Cardio « rendu » chaque jour via le journal cardio → pas dans la base. Sinon, moyenne hebdo.
  const cardioInBase = p.trainingFocus !== 'strength' && p.cardioEatBackPct === 0 ? (p.cardioPerWeek * 300) / 7 : 0;
  const tdee = neat + strength + cardioInBase;

  let kcal: number;
  if (p.goal === 'cut') kcal = tdee * (1 - p.deficitPct / 100);
  else if (p.goal === 'gain') kcal = tdee * 1.08;
  else kcal = tdee;
  const floor = Math.max(p.sex === 'male' ? 1600 : 1300, bmr * 0.95);
  kcal = r10(Math.max(floor, kcal));

  // Protéines : 2 g/kg en sèche (rapporté au poids visé s'il est plus bas : évite de surestimer avec du gras),
  // 1,8 g/kg en maintien / prise.
  const refWeight = p.goal === 'cut' && p.targetWeightKg && p.targetWeightKg < w ? (w + p.targetWeightKg * 2) / 3 : w;
  const protein = r5((p.goal === 'cut' ? 2.0 : 1.8) * refWeight);
  // Lipides : 0,8 g/kg, jamais sous 25 % des calories ni sous le plancher santé (0,6 g/kg).
  const fat = r5(Math.max(0.8 * w, (kcal * 0.25) / 9, 0.6 * w));
  const carbs = r5(Math.max(50, (kcal - protein * 4 - fat * 9) / 4));
  const waterMl = Math.round((w * 35) / 250) * 250;

  const lines = [
    `Métabolisme de base : ${Math.round(bmr)} kcal (Mifflin-St Jeor).`,
    `Dépense estimée : ${Math.round(tdee)} kcal/j (activité « ${LIFESTYLE[p.lifestyle].label.toLowerCase()} »${
      strength ? ` + ${p.strengthPerWeek} muscu/sem` : ''
    }${cardioInBase ? ` + ${p.cardioPerWeek} cardio/sem` : ''}).`,
    p.goal === 'cut'
      ? `Sèche à −${p.deficitPct} % : ${kcal} kcal/j, soit ≈ ${((tdee - kcal) * 7 / 7700).toFixed(1).replace('.', ',')} kg de gras en moins par semaine.`
      : p.goal === 'gain'
        ? `Prise de muscle : +8 % → ${kcal} kcal/j.`
        : `Maintien : ${kcal} kcal/j.`,
    p.trainingFocus !== 'strength' && p.cardioEatBackPct > 0
      ? `Cardio : ${p.cardioEatBackPct} % des calories brûlées s'ajoutent au budget du jour où tu le fais.`
      : '',
    `Protéines ${protein} g · Lipides ${fat} g · Glucides ${carbs} g · Eau ${(waterMl / 1000).toFixed(2).replace('.', ',').replace(/0$/, '')} L.`,
  ].filter(Boolean);

  return { bmr, tdee, kcal, protein, fat, carbs, waterMl, lines };
}

/** Plancher santé des lipides (hormones) : ≈ 0,6 g par kg. */
export function fatFloor(s: Settings): number {
  return s.weightKg ? Math.round(0.6 * s.weightKg) : Math.max(40, Math.round(s.fatGoal * 0.7));
}
