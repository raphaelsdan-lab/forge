import type { SleepLog } from '../types';
import { clamp } from './format';

export type Level = 'good' | 'ok' | 'low';

export interface SleepSection {
  key: 'muscle' | 'cns' | 'hormones';
  title: string;
  level: Level;
  text: string;
}

export interface SleepAnalysis {
  tibMin: number; // temps passé au lit
  asleepMin: number; // temps de sommeil estimé
  /**
   * Efficacité = part du temps au lit réellement passée à dormir (continuité du sommeil, pas sa durée).
   * Mesurée si les éveils sont saisis, sinon ESTIMÉE d'après la forme au réveil (indicatif).
   */
  efficiency: number;
  /** Vrai si les éveils nocturnes n'ont pas été saisis : efficacité estimée, durée = temps au lit. */
  efficiencyEstimated: boolean;
  score: number; // 0..100 (score montre si fourni, sinon calculé)
  computedScore: number;
  deepPct: number | null;
  remPct: number | null;
  sections: SleepSection[];
  /** Détail du score : ce qui fait monter ou baisser la note sur 100. */
  breakdown: { key: string; label: string; value: number; weight: number; detail: string }[];
}

export interface SleepContext {
  prevDayProtein: number | null; // protéines consommées la veille
  proteinGoal: number;
  prevDayKcal: number | null;
  kcalGoal: number;
  targetH: number;
}

/** Estimation indicative de la continuité du sommeil d'après la forme au réveil (1 à 5). */
const FORM_EFFICIENCY = [0, 0.8, 0.85, 0.89, 0.93, 0.96];

export function analyzeSleep(log: SleepLog, ctx: SleepContext): SleepAnalysis {
  const tibMin = Math.max(0, (log.wakeAt - log.bedAt) / 60000);
  let efficiency: number;
  let efficiencyEstimated = false;
  if (log.awakeMin != null && tibMin > 0) {
    efficiency = clamp((tibMin - log.awakeMin) / tibMin, 0, 1);
  } else {
    // Sans éveils saisis : la durée de sommeil = temps passé au lit (on ne retire rien),
    // et l'efficacité affichée est une estimation indicative tirée de la forme au réveil.
    efficiency = FORM_EFFICIENCY[clamp(Math.round(log.quality), 1, 5)];
    efficiencyEstimated = true;
  }
  const asleepMin = efficiencyEstimated ? tibMin : tibMin * efficiency;
  const deepPct = log.deepMin != null && asleepMin > 0 ? log.deepMin / asleepMin : null;
  const remPct = log.remMin != null && asleepMin > 0 ? log.remMin / asleepMin : null;

  // ── Score calculé (0–100) ──
  const targetMin = ctx.targetH * 60;
  const durationScore = asleepMin >= targetMin ? 1 : asleepMin < 300 ? (asleepMin / 300) * 0.45 : 0.45 + (0.55 * (asleepMin - 300)) / Math.max(1, targetMin - 300);
  const qualityScore = (clamp(log.quality, 1, 5) - 1) / 4;
  const band = (v: number | null, lo: number, hi: number) =>
    v == null ? null : v >= lo && v <= hi ? 1 : v < lo ? clamp(v / lo, 0, 1) : clamp(1 - (v - hi) / hi, 0.6, 1);
  const deepScore = band(deepPct, 0.13, 0.25);
  const remScore = band(remPct, 0.18, 0.27);
  const effScore = clamp((efficiency - 0.7) / 0.25, 0, 1);

  const h = (m: number) => `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')}`;
  const breakdown: SleepAnalysis['breakdown'] = [
    { key: 'duration', label: 'Durée', value: durationScore, weight: 40, detail: `${h(asleepMin)} / objectif ${h(targetMin)}` },
    { key: 'form', label: 'Forme au réveil', value: qualityScore, weight: 20, detail: `${clamp(log.quality, 1, 5)}/5` },
  ];
  if (!efficiencyEstimated)
    breakdown.push({ key: 'eff', label: 'Continuité', value: effScore, weight: 10, detail: `${Math.round(efficiency * 100)} % du temps au lit` });
  if (deepScore != null) breakdown.push({ key: 'deep', label: 'Sommeil profond', value: deepScore, weight: 15, detail: `${log.deepMin} min` });
  if (remScore != null) breakdown.push({ key: 'rem', label: 'Paradoxal', value: remScore, weight: 15, detail: `${log.remMin} min` });
  const parts: [number, number][] = breakdown.map((b) => [b.value, b.weight]);
  const wsum = parts.reduce((a, [, w]) => a + w, 0);
  const computedScore = Math.round((parts.reduce((a, [s, w]) => a + s * w, 0) / wsum) * 100);
  const score = log.watchScore != null ? clamp(Math.round(log.watchScore), 0, 100) : computedScore;

  // ── Bilan pédagogique ──
  const sections: SleepSection[] = [];

  // 1) Fibres musculaires & synthèse protéique
  {
    const proteinOk = ctx.prevDayProtein != null ? ctx.prevDayProtein >= ctx.proteinGoal * 0.95 : null;
    const deepOk = log.deepMin != null ? log.deepMin >= 75 : asleepMin >= 420;
    let level: Level;
    let text: string;
    const deepTxt =
      log.deepMin != null
        ? `${Math.round(log.deepMin)} min de sommeil profond`
        : `pas de mesure de sommeil profond (estimation sur la durée)`;
    const protTxt =
      ctx.prevDayProtein == null
        ? "apport protéique d'hier non renseigné"
        : `${Math.round(ctx.prevDayProtein)} g de protéines hier (objectif ${Math.round(ctx.proteinGoal)} g)`;
    if (deepOk && proteinOk !== false) {
      level = 'good';
      text = `Nuit favorable à la réparation des fibres : ${deepTxt}, ${protTxt}. Le sommeil profond concentre le pic nocturne d'hormone de croissance, et des acides aminés disponibles soutiennent la synthèse protéique musculaire.`;
    } else if (deepOk || proteinOk) {
      level = 'ok';
      text = `Réparation partielle : ${deepTxt}, ${protTxt}. ${
        proteinOk === false
          ? 'Le quota protéique manquant limite la matière première pour reconstruire les fibres.'
          : 'Un sommeil profond plus long (≥ 75 min) maximiserait la sécrétion d’hormone de croissance.'
      }`;
    } else {
      level = 'low';
      text = `Réparation musculaire limitée : ${deepTxt}, ${protTxt}. Priorité ce soir : coucher plus tôt et quota protéique atteint.`;
    }
    sections.push({ key: 'muscle', title: 'Fibres musculaires & synthèse protéique', level, text });
  }

  // 2) Système nerveux central
  {
    let level: Level;
    let text: string;
    if (log.remMin != null) {
      if (log.remMin >= 90) {
        level = 'good';
        text = `${Math.round(log.remMin)} min de sommeil paradoxal : bonne consolidation des apprentissages moteurs et récupération nerveuse. Coordination et recrutement des fibres devraient être au rendez-vous.`;
      } else if (log.remMin >= 60) {
        level = 'ok';
        text = `${Math.round(log.remMin)} min de sommeil paradoxal : correct. Le paradoxal se concentre en fin de nuit : quelques minutes de plus le matin font la différence.`;
      } else {
        level = 'low';
        text = `Seulement ${Math.round(log.remMin)} min de paradoxal : réactivité et force explosive peuvent être en retrait. Privilégie une séance technique ou modérée.`;
      }
    } else {
      level = asleepMin >= 420 ? 'ok' : 'low';
      text =
        asleepMin >= 420
          ? 'Sommeil paradoxal non mesuré. Avec plus de 7 h de sommeil, les cycles de fin de nuit (riches en paradoxal) ont probablement été préservés.'
          : 'Sommeil paradoxal non mesuré, mais une nuit courte ampute surtout les derniers cycles, les plus riches en paradoxal : influx nerveux possiblement moins vif.';
    }
    sections.push({ key: 'cns', title: 'Système nerveux central & influx moteur', level, text });
  }

  // 3) Hormones en sèche
  {
    const inDeficit = ctx.prevDayKcal != null && ctx.prevDayKcal > 0 && ctx.prevDayKcal < ctx.kcalGoal * 1.02;
    let level: Level;
    let text: string;
    if (asleepMin < 390 && inDeficit) {
      level = 'low';
      text = `Alerte fatigue : moins de 6 h 30 de sommeil en déficit calorique. Ce combo augmente le cortisol, la faim (ghréline) et le risque de perte musculaire. Aujourd'hui : protéines au rendez-vous, volume d'entraînement réduit, sieste de 20 min si possible.`;
    } else if (asleepMin < 390) {
      level = 'ok';
      text = 'Nuit courte (< 6 h 30) : le contrôle de l’appétit et la gestion du cortisol peuvent être moins bons aujourd’hui. Hydrate-toi et anticipe tes collations protéinées.';
    } else {
      level = 'good';
      text = `Durée suffisante pour un bon équilibre hormonal en sèche : régulation de l'appétit (leptine/ghréline) et du cortisol préservée.${
        inDeficit ? ' Le déficit d’hier est bien toléré.' : ''
      }`;
    }
    sections.push({ key: 'hormones', title: 'Gestion hormonale en sèche', level, text });
  }

  return { tibMin, asleepMin, efficiency, efficiencyEstimated, score, computedScore, deepPct, remPct, sections, breakdown };
}

/** Score de sommeil simple (utilisé par le moteur de récupération et les stats). */
export function quickSleepScore(log: SleepLog, targetH: number): number {
  return analyzeSleep(log, {
    prevDayProtein: null,
    proteinGoal: 1,
    prevDayKcal: null,
    kcalGoal: 1,
    targetH,
  }).score;
}
