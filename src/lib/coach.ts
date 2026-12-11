import type { BodyWeight, CardioSession, DayTotals, Habits, Muscle, Settings, SleepLog } from '../types';
import type { SetForAnalysis } from '../db/training';
import type { MuscleRecovery } from './recovery';
import { analyzeSleep, type SleepAnalysis } from './sleep';
import { e1rm } from './strength';
import { isOnTarget } from './goals';
import { addDays, diffDays, formatDayLong, fromKey, toHHMM } from './dates';
import { fmt1, fmtInt } from './format';
import { MUSCLE_LABEL } from './muscles';

/**
 * ─── Coach : pistes d'amélioration, conseils et motivation ──────────────────
 * Règles simples et transparentes, calculées 100 % en local à partir de tes données.
 */

export type Area = 'nutrition' | 'sleep' | 'training' | 'body' | 'habits';
export type InsightLevel = 'win' | 'tip' | 'warn';

export interface Insight {
  id: string;
  area: Area;
  level: InsightLevel;
  title: string;
  text: string;
  /** Priorité d'affichage (plus haut = plus important). */
  weight: number;
}

export const AREA_LABEL: Record<Area, string> = {
  nutrition: 'Nutrition',
  sleep: 'Sommeil',
  training: 'Entraînement',
  body: 'Poids & silhouette',
  habits: 'Habitudes',
};

export interface CoachData {
  today: string;
  settings: Settings;
  totals: DayTotals[]; // ~30 derniers jours
  sleeps: SleepLog[]; // ~30 derniers jours
  weights: BodyWeight[]; // ~60 derniers jours
  habits: Habits[]; // ~14 derniers jours
  sets: SetForAnalysis[]; // ~45 derniers jours
  recovery: MuscleRecovery[];
  cardio: CardioSession[]; // ~14 derniers jours
}

const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

// ─── Projection de poids (régression linéaire sur les pesées récentes) ──────

export interface WeightProjection {
  current: number; // poids lissé actuel
  perWeek: number; // kg / semaine (négatif = perte)
  pctPerWeek: number; // % du poids / semaine
  daysLeft: number | null;
  eta: string | null; // date-clé estimée
  points: number;
}

export function weightProjection(weights: BodyWeight[], today: string, target: number | null): WeightProjection | null {
  const recent = weights.filter((w) => w.date >= addDays(today, -28) && w.date <= today);
  if (recent.length < 4) return null;
  const span = diffDays(recent[recent.length - 1].date, recent[0].date);
  if (span < 7) return null;
  const xs = recent.map((w) => diffDays(w.date, today));
  const ys = recent.map((w) => w.kg);
  const mx = avg(xs)!;
  const my = avg(ys)!;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my);
    den += (x - mx) ** 2;
  });
  const slope = den > 0 ? num / den : 0; // kg / jour
  const current = my - slope * mx; // valeur de la droite à aujourd'hui (x = 0)
  const perWeek = slope * 7;
  let daysLeft: number | null = null;
  let eta: string | null = null;
  if (target != null && Math.abs(current - target) > 0.05) {
    const needed = target - current;
    if (slope !== 0 && Math.sign(needed) === Math.sign(slope)) {
      daysLeft = Math.ceil(needed / slope);
      if (daysLeft > 0 && daysLeft < 3650) eta = addDays(today, daysLeft);
      else daysLeft = null;
    }
  } else if (target != null) {
    daysLeft = 0;
  }
  return { current, perWeek, pctPerWeek: (perWeek / current) * 100, daysLeft, eta, points: recent.length };
}

// ─── Indice de force (récent vs avant) ──────────────────────────────────────

function strengthTrend(sets: SetForAnalysis[], today: string): number | null {
  const split = addDays(today, -14);
  const before = new Map<string, number>();
  const after = new Map<string, number>();
  for (const s of sets) {
    const v = e1rm(s.weight, s.reps, s.rir);
    if (!v) continue;
    const m = s.date < split ? before : after;
    m.set(s.exerciseId, Math.max(m.get(s.exerciseId) ?? 0, v));
  }
  const ratios = [...after.entries()].filter(([ex]) => before.has(ex)).map(([ex, v]) => v / before.get(ex)!);
  return ratios.length >= 2 ? avg(ratios)! * 100 : null;
}

// ─── Pistes d'amélioration ──────────────────────────────────────────────────

export function buildInsights(d: CoachData): Insight[] {
  const { settings: s, today } = d;
  const out: Insight[] = [];
  const add = (i: Insight) => out.push(i);

  // ── Nutrition (7 derniers jours complets) ──
  const last7 = d.totals.filter((t) => t.date >= addDays(today, -7) && t.date < today && t.entries > 0);
  if (last7.length < 4) {
    add({
      id: 'log-consistency', area: 'nutrition', level: 'tip', weight: 70,
      title: 'Saisis chaque jour, même les jours « ratés »',
      text: `Seulement ${last7.length} jour${last7.length > 1 ? 's' : ''} renseigné${last7.length > 1 ? 's' : ''} sur 7. Les jours non saisis faussent la moyenne et le lissage. Astuce : « Comme hier » et les favoris rendent la saisie quasi instantanée.`,
    });
  } else {
    const p = avg(last7.map((t) => t.protein))!;
    const k = avg(last7.map((t) => t.kcal))!;
    const hitP = last7.filter((t) => t.protein >= s.proteinGoal * 0.95).length;
    if (p < s.proteinGoal * 0.9) {
      add({
        id: 'protein-low', area: 'nutrition', level: 'warn', weight: 95,
        title: `Protéines : ${fmtInt(p)} g/j en moyenne (objectif ${fmtInt(s.proteinGoal)} g)`,
        text: `Il manque ~${fmtInt(s.proteinGoal - p)} g par jour, c'est LE levier n°1 pour garder ton muscle en sèche. Ajoute une source à chaque repas : skyr 150 g ≈ 15 g, 2 œufs ≈ 13 g, 1 dose de whey ≈ 24 g, 100 g de poulet ≈ 31 g.`,
      });
    } else if (hitP >= 6) {
      add({
        id: 'protein-win', area: 'nutrition', level: 'win', weight: 40,
        title: `Quota de protéines tenu ${hitP} jours sur ${last7.length}`,
        text: 'Excellent : tes muscles ont la matière première pour se réparer malgré le déficit. Garde cette routine.',
      });
    }
    if (k > s.kcalGoal * (1 + s.kcalOverTolPct / 100)) {
      add({
        id: 'kcal-high', area: 'nutrition', level: 'warn', weight: 85,
        title: `Moyenne de ${fmtInt(k)} kcal/j, au-dessus de l'objectif`,
        text: `+${fmtInt(k - s.kcalGoal)} kcal par jour en moyenne. Cherche les calories cachées (huile, sauces, grignotage, boissons) : la ligne « matières grasses cachées » des photos aide à les repérer. Le lissage 7 jours peut compenser en douceur.`,
      });
    } else if (k < s.kcalGoal * 0.8) {
      add({
        id: 'kcal-low', area: 'nutrition', level: 'warn', weight: 80,
        title: `Apport trop bas : ${fmtInt(k)} kcal/j`,
        text: 'Un déficit trop agressif accélère la perte musculaire, la fatigue et les craquages. Remonte vers ton objectif, la sèche sera plus durable.',
      });
    } else if (last7.filter((t) => isOnTarget(t, s)).length >= 5) {
      add({
        id: 'kcal-win', area: 'nutrition', level: 'win', weight: 35,
        title: 'Calories maîtrisées cette semaine',
        text: `Moyenne de ${fmtInt(k)} kcal/j pour un objectif de ${fmtInt(s.kcalGoal)}. C'est exactement ce qui fait avancer une sèche.`,
      });
    }
  }

  // ── Sommeil ──
  const ctx = { prevDayProtein: null, proteinGoal: 1, prevDayKcal: null, kcalGoal: 1, targetH: s.sleepTargetH };
  const recentSleeps = d.sleeps.filter((l) => l.date >= addDays(today, -7));
  if (recentSleeps.length < 3) {
    add({
      id: 'sleep-log', area: 'sleep', level: 'tip', weight: 45,
      title: 'Renseigne tes nuits',
      text: 'Le sommeil ajuste ta récupération musculaire et tes conseils. 10 secondes chaque matin suffisent (onglet Suivi → Ma nuit).',
    });
  } else {
    const an = recentSleeps.map((l) => analyzeSleep(l, ctx));
    const h = avg(an.map((a) => a.asleepMin))! / 60;
    const score = avg(an.map((a) => a.score))!;
    const beds = recentSleeps.map((l) => {
      const dt = new Date(l.bedAt);
      let m = dt.getHours() * 60 + dt.getMinutes();
      if (m < 12 * 60) m += 24 * 60; // coucher après minuit
      return m;
    });
    const mb = avg(beds)!;
    const sd = Math.sqrt(avg(beds.map((b) => (b - mb) ** 2))!);
    if (h < 7) {
      add({
        id: 'sleep-short', area: 'sleep', level: 'warn', weight: 90,
        title: `${fmt1(h)} h de sommeil en moyenne`,
        text: `En déficit calorique, moins de 7 h augmente la faim et la perte de muscle. Vise ${fmt1(s.sleepTargetH)} h : avance ton coucher de ${fmtInt((7 - h) * 60 + 15)} min plutôt que de décaler ton réveil.`,
      });
    }
    if (sd > 50) {
      add({
        id: 'sleep-regular', area: 'sleep', level: 'tip', weight: 60,
        title: 'Heures de coucher irrégulières',
        text: `Ton coucher varie d'environ ±${fmtInt(sd)} min. Un horaire stable (même le week-end, à 30 min près) améliore le sommeil profond plus que n'importe quel complément.`,
      });
    }
    if (score >= 75 && h >= 7) {
      add({
        id: 'sleep-win', area: 'sleep', level: 'win', weight: 30,
        title: `Sommeil solide : score moyen ${fmtInt(score)}`,
        text: 'Récupération musculaire et nerveuse au top. C’est ce qui permet de garder ta force pendant la sèche.',
      });
    }
  }

  // ── Cardio ──
  if (s.trainingFocus !== 'strength' && s.cardioPerWeek > 0) {
    const c7 = d.cardio.filter((c) => c.date >= addDays(today, -6));
    const kc = c7.reduce((a, c) => a + c.kcal, 0);
    if (c7.length >= s.cardioPerWeek) {
      add({
        id: 'cardio-win', area: 'training', level: 'win', weight: 48,
        title: `${c7.length} séances de cardio sur 7 jours`,
        text: `${fmtInt(kc)} kcal brûlées : objectif de ${s.cardioPerWeek} séances tenu. Le tapis incliné est idéal en sèche : intense pour le cœur, doux pour les articulations et peu fatigant pour la récupération.`,
      });
    } else {
      add({
        id: 'cardio-tip', area: 'training', level: 'tip', weight: 62,
        title: `Cardio : ${c7.length}/${s.cardioPerWeek} séances ces 7 derniers jours`,
        text: 'Astuce : cale tes séances sur des créneaux fixes (ex. après les cours) et vise 30–45 min de marche inclinée à 10–15 % : régulier, efficace et facile à tenir.',
      });
    }
  }

  // ── Entraînement ──
  const wk = new Set(d.sets.filter((x) => x.date >= addDays(today, -6)).map((x) => x.workoutId)).size;
  if (s.trainingFocus === 'cardio') {
    /* pas de muscu prévue : pas de conseil de musculation */
  } else if (wk === 0) {
    add({
      id: 'train-none', area: 'training', level: 'tip', weight: 65,
      title: 'Aucune séance ces 7 derniers jours',
      text: 'En sèche, la muscu est le signal qui dit au corps de garder ses muscles. Même 2 séances courtes et lourdes par semaine suffisent à les préserver.',
    });
  } else if (wk >= 3) {
    add({
      id: 'train-win', area: 'training', level: 'win', weight: 25,
      title: `${wk} séances cette semaine`,
      text: 'Belle régularité. Garde des charges lourdes : c’est l’intensité, plus que le volume, qui protège le muscle en déficit.',
    });
  }
  const trend = strengthTrend(d.sets, today);
  if (trend != null) {
    if (trend >= 98) {
      add({
        id: 'strength-win', area: 'training', level: 'win', weight: 50,
        title: `Force maintenue (${fmt1(trend)} % de ta référence)`,
        text: 'Ton 1RM estimé tient malgré le déficit : c’est le meilleur indicateur que tu perds du gras, pas du muscle.',
      });
    } else if (trend < 95) {
      add({
        id: 'strength-drop', area: 'training', level: 'warn', weight: 88,
        title: `Force en baisse (${fmt1(trend)} % de ta référence)`,
        text: 'Vérifie dans l’ordre : protéines au quota, sommeil ≥ 7 h, déficit pas trop agressif. Réduis le nombre de séries plutôt que les charges.',
      });
    }
  }
  // Muscles délaissés
  const lastByMuscle = new Map<Muscle, number>();
  for (const r of d.recovery) if (r.lastTrainedAt) lastByMuscle.set(r.muscle, r.lastTrainedAt);
  if (s.trainingFocus !== 'cardio' && lastByMuscle.size >= 3) {
    const forgotten = d.recovery.filter((r) => !r.lastTrainedAt || Date.now() - r.lastTrainedAt > 9 * 86_400_000);
    if (forgotten.length && forgotten.length <= 4) {
      add({
        id: 'muscle-forgotten', area: 'training', level: 'tip', weight: 55,
        title: `${forgotten.map((r) => MUSCLE_LABEL[r.muscle]).join(', ')} : pas travaillé depuis plus de 9 jours`,
        text: 'Chaque muscle a besoin d’au moins une stimulation par semaine pour être maintenu en sèche. Glisse 2–3 séries dans ta prochaine séance.',
      });
    }
  }

  // ── Poids ──
  const proj = weightProjection(d.weights, today, s.targetWeightKg);
  if (!proj) {
    add({
      id: 'weigh-in', area: 'body', level: 'tip', weight: 40,
      title: 'Pèse-toi 3 à 4 fois par semaine',
      text: 'Le matin à jeun, après les toilettes. Avec 4 pesées sur 7 jours ou plus, le coach calcule ta vitesse de perte et la date d’arrivée à ton objectif.',
    });
  } else if (proj.pctPerWeek < -1) {
    add({
      id: 'loss-fast', area: 'body', level: 'warn', weight: 82,
      title: `Perte rapide : ${fmt1(proj.perWeek)} kg/semaine`,
      text: `Au-delà de 1 % du poids par semaine (${fmt1(Math.abs(proj.pctPerWeek))} % ici), le risque de perdre du muscle augmente. Ajoute 150 à 200 kcal par jour, de préférence en glucides autour de l’entraînement.`,
    });
  } else if (proj.pctPerWeek <= -0.3) {
    add({
      id: 'loss-win', area: 'body', level: 'win', weight: 45,
      title: `Rythme idéal : ${fmt1(proj.perWeek)} kg/semaine`,
      text: 'Entre 0,3 et 1 % du poids par semaine : la zone parfaite pour sécher en gardant le muscle.',
    });
  } else if (proj.perWeek > -0.1 && proj.points >= 6) {
    add({
      id: 'plateau', area: 'body', level: 'tip', weight: 75,
      title: 'Poids stable depuis 3–4 semaines',
      text: 'Avant de couper des calories : vérifie la précision de tes saisies (huiles, sauces) et tes pas quotidiens. Si tout est juste, baisse l’objectif de 100 à 150 kcal.',
    });
  }

  // ── Habitudes ──
  const h7 = d.habits.filter((h) => h.date >= addDays(today, -7) && h.date < today);
  const creat = h7.filter((h) => h.creatine).length;
  const water = avg(h7.map((h) => h.waterMl));
  if (!s.creatineEnabled) {
    /* créatine désactivée dans le profil */
  } else if (creat >= 6) {
    add({
      id: 'creatine-win', area: 'habits', level: 'win', weight: 20,
      title: `Créatine prise ${creat} jours sur 7`,
      text: 'Parfait : la créatine agit par saturation des muscles, c’est la régularité qui compte, pas l’heure de prise.',
    });
  } else {
    add({
      id: 'creatine-tip', area: 'habits', level: 'tip', weight: 35,
      title: `Créatine : ${creat} jour${creat > 1 ? 's' : ''} sur 7`,
      text: `Prends tes ${fmt1(s.creatineGrams)} g tous les jours, même sans séance. Astuce : associe-la à un geste fixe (café du matin, shaker).`,
    });
  }
  if (water != null && water < s.waterGoalMl * 0.8) {
    add({
      id: 'water-tip', area: 'habits', level: 'tip', weight: 42,
      title: `Hydratation : ${fmt1(water / 1000)} L/j en moyenne`,
      text: 'Une bonne hydratation limite la faim « fausse » et soutient la performance. Un grand verre à chaque repas + un pendant la séance suffit souvent.',
    });
  }

  return out.sort((a, b) => b.weight - a.weight);
}

// ─── Phrases d'encouragement ────────────────────────────────────────────────

const QUOTES = [
  'La sèche se gagne dans la régularité, pas dans la perfection.',
  'Chaque repas saisi est une information. Chaque information te rapproche du but.',
  'Ton futur toi te remercie déjà pour ce shaker.',
  'Tenir la ligne 80 % du temps donne 100 % des résultats.',
  'Si tes charges à la salle tiennent pendant la sèche, c’est que tu perds du gras, pas du muscle.',
  'Un écart n’annule rien. Le lissage 7 jours est là pour ça.',
  'La discipline, c’est choisir ce que tu veux le plus plutôt que ce que tu veux maintenant.',
  'Dors bien ce soir : c’est là que le muscle se reconstruit.',
  'Petit pas aujourd’hui, grande différence dans 8 semaines.',
  'Le miroir ment parfois, la tendance sur 3 semaines jamais.',
  'Personne ne regrette une séance faite. Tout le monde regrette celle qu’il a sautée.',
  'Tu n’as pas besoin d’être motivé, juste d’être régulier.',
  'La faim en sèche, c’est souvent de la soif ou de l’ennui. Un grand verre d’eau d’abord.',
  'Une mauvaise journée ne fait pas une mauvaise semaine.',
  'Les abdos se construisent à la salle et se révèlent dans l’assiette.',
  'Protéines d’abord, le reste ensuite.',
  'Le corps change lentement, puis d’un coup. Continue.',
  'Charge lourde, repos complet, assiette propre : la formule ne change pas.',
  'Ce que tu fais aujourd’hui, ton reflet le montrera dans un mois.',
  'Le progrès aime l’ennui : mêmes repas, mêmes horaires, résultats garantis.',
  'Chaque série validée est un message envoyé à tes muscles : « restez ».',
  'Le sommeil est le seul complément vraiment gratuit.',
  'Ne compare pas ton chapitre 3 au chapitre 20 d’un autre.',
  'Un repas planifié vaut mieux qu’un repas improvisé.',
  'Tu as déjà fait le plus dur : commencer.',
  'La constance bat l’intensité sur le long terme.',
  'Moins de 1 % par semaine : c’est lent, et c’est exactement ce qu’il faut.',
  'Un bon dîner protéiné, une bonne nuit, et demain tu seras plus fort.',
  'Fais-le pour la version de toi qui se regardera dans le miroir en juin.',
  'La motivation te lance, l’habitude te fait avancer.',
  'Ton seul adversaire, c’est toi d’hier. Et tu es en train de gagner.',
  'Créatine, eau, protéines : les trois piliers qui ne coûtent presque rien.',
];

/** Citation pour un moment de la journée : 4 messages différents par jour (matin, midi, après-midi, soir). */
export function quoteFor(today: string, hour = new Date().getHours()): string {
  const day = Math.abs(Math.floor(fromKey(today).getTime() / 86_400_000));
  const slot = hour < 11 ? 0 : hour < 14 ? 1 : hour < 18 ? 2 : 3;
  return QUOTES[(day * 5 + slot * 7) % QUOTES.length];
}

/** Citation du jour (stable sur la journée). */
export function quoteOfDay(today: string): string {
  return quoteFor(today, 9);
}

/** Message contextuel pour l'accueil, selon l'état de la journée. */
export function dailyNudge(p: {
  kcalLeft: number;
  proteinLeft: number;
  hour: number;
  waterMl: number;
  waterGoal: number;
  creatine: boolean;
  entries: number;
}): string {
  if (p.entries === 0) return p.hour < 11 ? 'Nouvelle journée, compteur à zéro : on démarre par un petit-déj protéiné ?' : 'Rien de saisi pour l’instant : un « + » et c’est parti.';
  if (p.kcalLeft < 0) return 'Petit dépassement : pas grave. Le lissage répartira l’écart sur les prochains jours.';
  if (p.proteinLeft <= 0) return p.kcalLeft > 300 ? `Protéines OK ✓ Il te reste ${fmtInt(p.kcalLeft)} kcal de marge pour ce soir.` : 'Protéines OK et calories dans la cible : journée parfaite en vue 🔥';
  if (p.proteinLeft > 0 && p.kcalLeft > 0) {
    const ratio = p.proteinLeft / Math.max(1, p.kcalLeft); // g de prot. par kcal restante
    if (ratio > 0.2)
      return `Encore ${fmtInt(p.proteinLeft)} g de protéines pour ${fmtInt(p.kcalLeft)} kcal : mise sur du très maigre (blanc de poulet, skyr, whey, cabillaud).`;
    if (p.hour >= 17) return `Plus que ${fmtInt(p.proteinLeft)} g de protéines : un dîner avec 150–200 g de viande ou poisson et c’est plié.`;
  }
  if (!p.creatine && p.hour >= 12) return 'N’oublie pas ta créatine aujourd’hui 💊';
  if (p.waterMl < p.waterGoal * 0.4 && p.hour >= 15) return `Seulement ${fmt1(p.waterMl / 1000)} L d’eau : un grand verre maintenant ?`;
  return `Il te reste ${fmtInt(p.kcalLeft)} kcal et ${fmtInt(p.proteinLeft)} g de protéines. Tu gères.`;
}

// ─── Conseils pour mieux dormir (formulaire de sommeil) ─────────────────────

export function sleepTips(log: SleepLog, a: SleepAnalysis, targetH: number): { good: boolean; tips: string[] } {
  const tips: string[] = [];
  const targetMin = targetH * 60;
  if (a.asleepMin < targetMin - 20) {
    const idealBed = log.wakeAt - (targetMin / (a.efficiencyEstimated ? 1 : a.efficiency)) * 60000;
    tips.push(
      `Pour dormir ${fmt1(targetH)} h avec un réveil à ${toHHMM(log.wakeAt)}, vise un coucher vers ${toHHMM(idealBed)} (il te manque ${fmtInt(targetMin - a.asleepMin)} min).`,
    );
  }
  const bed = new Date(log.bedAt);
  const bedMin = bed.getHours() * 60 + bed.getMinutes();
  if (bedMin >= 30 && bedMin < 6 * 60) {
    tips.push('Coucher après minuit et demi : le sommeil profond se concentre en début de nuit, se coucher plus tôt en récupère davantage.');
  }
  if ((!a.efficiencyEstimated && a.efficiency < 0.85) || (log.awakeMin ?? 0) > 30) {
    tips.push('Nuit hachée : chambre à 18–19 °C, noir complet, pas d’écran 30 min avant, et si tu ne dors pas après 20 min, lève-toi quelques minutes.');
  }
  if (log.deepMin != null && log.deepMin < 75) {
    tips.push('Peu de sommeil profond : évite l’alcool, termine ton dîner 2–3 h avant le coucher et garde ton entraînement intense avant 20 h.');
  }
  if (log.remMin != null && log.remMin < 75) {
    tips.push('Paradoxal court : il se concentre en fin de nuit. Un réveil à heure fixe (même le week-end) et pas de snooze aident à le préserver.');
  }
  if (log.quality <= 2) {
    tips.push('Réveil difficile : pas de caféine après 14 h, et 10 min de lumière du jour le matin pour caler ton horloge interne.');
  }
  const good = tips.length === 0;
  if (good) tips.push('Nuit de qualité : rien à corriger. Garde ces horaires, c’est ce qui fait la différence sur la durée.');
  return { good, tips };
}

/** Phrase motivante sur l'objectif de poids. */
export function weightGoalLine(proj: WeightProjection | null, target: number | null): string | null {
  if (target == null || !proj) return null;
  const left = proj.current - target;
  if (proj.daysLeft === 0 || Math.abs(left) < 0.1) return `Objectif ${fmt1(target)} kg atteint 🎉 Pense à passer en maintien progressivement.`;
  if (proj.daysLeft != null && proj.eta) {
    const weeks = proj.daysLeft / 7;
    return `À ce rythme, plus que ${proj.daysLeft} jours (≈ ${fmt1(weeks)} semaines) avant ${fmt1(target)} kg : vers le ${formatDayLong(proj.eta).toLowerCase()}.`;
  }
  return `Encore ${fmt1(Math.abs(left))} kg avant ${fmt1(target)} kg. La tendance n'est pas encore orientée dans le bon sens : tiens bon sur 2 semaines avant d'ajuster.`;
}
