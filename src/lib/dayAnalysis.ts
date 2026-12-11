import type { FoodEntry, Macros, MealSlot, Settings } from '../types';
import { MEAL_LABEL, MEAL_ORDER, macrosOf, sumMacros } from './nutrition';
import { fmtInt } from './format';
import { fatFloor } from './needs';

/**
 * ─── Analyse d'une journée, macro par macro ─────────────────────────────────
 * Pour chaque macro : une zone cible claire (pas juste un chiffre), son « sens »
 * (minimum à atteindre, plafond à ne pas dépasser, ou souple), qui apporte quoi,
 * et des conseils concrets pour la prochaine fois.
 */

export type MacroKey = 'kcal' | 'protein' | 'carbs' | 'fat';
export type ZoneStatus = 'under' | 'ok' | 'over';

export const MACRO_META: Record<MacroKey, { label: string; unit: string; color: string }> = {
  kcal: { label: 'Calories', unit: 'kcal', color: 'var(--color-kcal)' },
  protein: { label: 'Protéines', unit: 'g', color: 'var(--color-protein)' },
  carbs: { label: 'Glucides', unit: 'g', color: 'var(--color-carbs)' },
  fat: { label: 'Lipides', unit: 'g', color: 'var(--color-fat)' },
};

export interface Contributor {
  entry: FoodEntry;
  amount: number;
  share: number;
}

export interface Advice {
  title: string;
  text: string;
  tone: 'good' | 'tip' | 'warn';
}

export interface MacroReport {
  key: MacroKey;
  consumed: number;
  goal: number;
  /** Zone cible [min, max] : tout ce qui est dedans est « bon ». */
  zone: [number, number];
  /** Comment lire cette macro en sèche. */
  rule: string;
  /** Résumé court du sens de la cible (affiché sous la jauge). */
  direction: string;
  status: ZoneStatus;
  headline: string;
  top: Contributor[];
  advice: Advice[];
}

export interface DayReport {
  totals: Macros;
  macros: MacroReport[];
  meals: { meal: MealSlot; label: string; totals: Macros; share: number }[];
}

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

// ─── Dictionnaires de remplacements ─────────────────────────────────────────

const FAT_SWAPS: [RegExp, string][] = [
  [/cheddar|mozza|emmental|gruyere|comte|raclette|fromage|parmesan|rape|feta|chevre/, 'version allégée (−30 à −50 % de lipides) ou demi-dose : un fromage plus fort en goût (parmesan, comté vieux) en donne autant de saveur avec moins de grammes.'],
  [/huile|olive|tournesol|friture|frit/, 'pèse l’huile (1 c. à soupe = 10 g = 90 kcal) ou utilise un spray : même cuisson avec 3 fois moins de matière grasse.'],
  [/beurre|margarine/, 'poêle antiadhésive sans matière grasse, ou version légère à tartiner.'],
  [/chips|frites|nachos|tortilla|crackers/, 'chips cuites au four, pop-corn nature ou galettes de riz : même croquant pour 2 à 3 fois moins de lipides. Et sers une portion dans un bol plutôt que dans le paquet.'],
  [/creme|sauce|mayonnaise|mayo|carbonara|pesto|aioli|tartare|guacamole|houmous/, 'sauce à base de skyr, yaourt grec 0 % ou fromage blanc + épices : texture crémeuse, 5 à 10 fois moins de gras.'],
  [/saucisse|chorizo|lardon|bacon|salami|saucisson|merguez|charcuterie|pate|rillette/, 'dés de jambon, blanc de poulet ou bacon de dinde : même goût fumé, 3 à 5 fois moins de lipides.'],
  [/hache|steak|burger|kebab|agneau|cote|entrecote/, 'viande hachée à 5 % au lieu de 15–20 %, ou morceaux maigres (bavette, rumsteck, poulet).'],
  [/avocat/, 'un demi-avocat suffit pour l’apport en bons lipides.'],
  [/noix|amande|cajou|noisette|cacahuete|pistache/, 'pèse les oléagineux : 15–20 g, c’est une petite poignée.'],
  [/chocolat|biscuit|gateau|viennoiserie|croissant|brioche|pate a tartiner|nutella|cookie/, 'garde-le en plaisir planifié, ou version protéinée (barre, crème dessert hyperprotéinée).'],
  [/pizza|quiche|lasagne|gratin|tacos/, 'version maison avec fromage allégé et plus de légumes, ou une part de moins avec une grande salade.'],
];

const CARB_SWAPS: [RegExp, string][] = [
  [/soda|coca|jus|sirop|limonade|ice tea|energy/, 'version zéro sucre ou eau pétillante aromatisée : ces glucides ne calent pas du tout.'],
  [/riz|pates|semoule|quinoa|boulgour/, 'garde la portion mais remplace un tiers du féculent par des légumes : même volume d’assiette, moins de glucides.'],
  [/pain|baguette|wrap|bagel|brioche/, 'pain complet ou wrap protéiné, ou une tranche de moins.'],
  [/sucre|bonbon|confiture|miel|chocolat|gateau|biscuit|cereales/, 'fruits frais, skyr vanille ou édulcorant : le goût sucré sans le pic de glucides.'],
  [/chips|frites|nachos|tortilla|pomme de terre|puree/, 'pommes de terre vapeur ou au four plutôt que frites, chips ou purée au beurre.'],
];

function adviceFor(name: string, rules: [RegExp, string][]): string | null {
  const n = norm(name);
  for (const [re, txt] of rules) if (re.test(n)) return txt;
  return null;
}

/** Regroupe les aliments qui reçoivent le même conseil (ex. cheddar + mozzarella). */
function swapAdvice(top: Contributor[], rules: [RegExp, string][], unit: string, minShare: number): Advice[] {
  const groups = new Map<string, { names: string[]; amount: number }>();
  for (const c of top.slice(0, 6)) {
    if (c.share < minShare) continue;
    const a = adviceFor(c.entry.name, rules);
    if (!a) continue;
    const g = groups.get(a) ?? { names: [], amount: 0 };
    g.names.push(c.entry.name);
    g.amount += c.amount;
    groups.set(a, g);
  }
  return [...groups.entries()].map(([text, g]) => ({
    title: `${g.names.join(' + ')} · ${fmtInt(g.amount)} ${unit}`,
    text: text.charAt(0).toUpperCase() + text.slice(1),
    tone: 'tip' as const,
  }));
}

/** Vrai si l'écart mérite attention (glucides bas et protéines hautes ne sont pas des problèmes). */
export function isConcern(r: { key: MacroKey; status: ZoneStatus }): boolean {
  if (r.status === 'ok') return false;
  if (r.key === 'carbs' && r.status === 'under') return false;
  if (r.key === 'protein' && r.status === 'over') return false;
  return true;
}

const value = (m: Macros, k: MacroKey) => (k === 'kcal' ? m.kcal : k === 'protein' ? m.protein : k === 'carbs' ? m.carbs : m.fat);

export function analyzeDayEntries(entries: FoodEntry[], s: Settings, kcalGoal = s.kcalGoal): DayReport {
  const totals = sumMacros(entries);
  const mealTotals = MEAL_ORDER.map((meal) => {
    const t = sumMacros(entries.filter((e) => e.meal === meal));
    return { meal, label: MEAL_LABEL[meal], totals: t, share: totals.kcal > 0 ? t.kcal / totals.kcal : 0 };
  }).filter((m) => m.totals.kcal > 0);

  const contributors = (k: MacroKey): Contributor[] => {
    const total = value(totals, k);
    return entries
      .map((e) => {
        const amount = value(macrosOf(e), k);
        return { entry: e, amount, share: total > 0 ? amount / total : 0 };
      })
      .filter((c) => c.amount > 0.5)
      .sort((a, b) => b.amount - a.amount);
  };

  const statusOf = (v: number, [lo, hi]: [number, number]): ZoneStatus => (v < lo ? 'under' : v > hi ? 'over' : 'ok');
  const range = (z: [number, number], unit: string) => `${fmtInt(z[0])}–${fmtInt(z[1])} ${unit}`;

  // ── Calories : zone autour de l'objectif ──
  const kZone: [number, number] = [kcalGoal * (1 - s.kcalOverTolPct / 100), kcalGoal * (1 + s.kcalOverTolPct / 100)];
  const kTop = contributors('kcal');
  const kStatus = statusOf(totals.kcal, kZone);
  const kAdvice: Advice[] = [];
  if (kStatus === 'over') {
    const excess = totals.kcal - kcalGoal;
    kAdvice.push({
      title: `+${fmtInt(excess)} kcal au-dessus de l'objectif`,
      text: `Les plus gros postes : ${kTop.slice(0, 3).map((c) => `${c.entry.name} (${fmtInt(c.amount)} kcal)`).join(', ')}. Réduire de moitié un seul d'entre eux suffit souvent à revenir dans la zone.`,
      tone: 'warn',
    });
    kAdvice.push(...swapAdvice(contributors('fat'), FAT_SWAPS, 'g de lipides', 0.15));
    kAdvice.push(...swapAdvice(contributors('carbs'), CARB_SWAPS, 'g de glucides', 0.2));
    kAdvice.push({
      title: 'Rien de grave sur un jour',
      text: 'Le lissage 7 jours répartit cet écart sur les prochains jours. Ce qui compte, c’est la moyenne de la semaine.',
      tone: 'good',
    });
  } else if (kStatus === 'under') {
    kAdvice.push({
      title: `${fmtInt(kcalGoal - totals.kcal)} kcal sous l'objectif`,
      text: totals.kcal < kcalGoal * 0.8
        ? 'Un déficit trop marqué fait perdre du muscle et augmente le risque de craquer. Ajoute une collation protéinée (skyr + fruit, shaker + flocons d’avoine).'
        : 'Léger déficit supplémentaire : OK ponctuellement, mais vise la zone pour une sèche durable.',
      tone: totals.kcal < kcalGoal * 0.8 ? 'warn' : 'tip',
    });
  } else {
    kAdvice.push({
      title: 'Pile dans la zone 🎯',
      text: 'C’est exactement ce qui fait avancer une sèche : garde la même structure de repas demain.',
      tone: 'good',
    });
  }
  const kHeadline =
    kStatus === 'ok'
      ? `${fmtInt(totals.kcal)} kcal : dans ta zone (${range(kZone, 'kcal')}).`
      : kStatus === 'over'
        ? `${fmtInt(totals.kcal)} kcal, au-dessus de ta zone (${range(kZone, 'kcal')})${kTop[0] ? ` : « ${kTop[0].entry.name} » pèse ${fmtInt(kTop[0].share * 100)} % de la journée` : ''}.`
        : `${fmtInt(totals.kcal)} kcal, sous ta zone (${range(kZone, 'kcal')}).`;

  // ── Protéines : minimum à atteindre (au-delà, aucun souci) ──
  const pZone: [number, number] = [s.proteinGoal * (1 - s.proteinTolPct / 100), s.proteinGoal * 1.35];
  const pTop = contributors('protein');
  const pStatus = statusOf(totals.protein, pZone);
  const pAdvice: Advice[] = [];
  if (pStatus === 'under') {
    const missing = s.proteinGoal - totals.protein;
    pAdvice.push({
      title: `Il manque ${fmtInt(missing)} g`,
      text: `Pour combler rapidement : skyr ou fromage blanc 0 % (≈ 10 g / 100 g), blanc de poulet ou de dinde (≈ 30 g / 120 g), thon au naturel (≈ 25 g / boîte), 3 blancs d'œufs (≈ 11 g), shaker de whey (≈ 24 g).`,
      tone: 'warn',
    });
    const weak = mealTotals.filter((m) => m.totals.protein < 25);
    if (weak.length) {
      pAdvice.push({
        title: `Repas pauvres en protéines : ${weak.map((m) => m.label.toLowerCase()).join(', ')}`,
        text: 'Vise 30 à 40 g par repas principal : c’est plus efficace pour le muscle qu’une grosse dose le soir. Ajoute une source maigre à ces repas-là.',
        tone: 'tip',
      });
    }
  } else if (pStatus === 'over') {
    pAdvice.push({
      title: 'Largement au-dessus',
      text: 'Pas un problème pour la santé, mais ces calories pourraient servir aux glucides autour de l’entraînement (meilleures performances).',
      tone: 'tip',
    });
  } else {
    pAdvice.push({ title: 'Quota atteint 💪', text: 'Tes muscles ont ce qu’il faut pour se réparer malgré le déficit.', tone: 'good' });
  }
  if (pTop[0]) {
    pAdvice.push({
      title: `Meilleure source du jour : ${pTop[0].entry.name}`,
      text: `${fmtInt(pTop[0].amount)} g de protéines, soit ${fmtInt(pTop[0].share * 100)} % du total. Garde-la dans tes favoris.`,
      tone: 'good',
    });
  }
  const pHeadline =
    pStatus === 'under'
      ? `${fmtInt(totals.protein)} g sur ${fmtInt(s.proteinGoal)} g minimum : il en manque ${fmtInt(s.proteinGoal - totals.protein)} g.`
      : `${fmtInt(totals.protein)} g : minimum de ${fmtInt(s.proteinGoal)} g atteint ✓`;

  // ── Glucides : souples (variable d'ajustement des calories) ──
  const cZone: [number, number] = [s.carbsGoal * 0.6, s.carbsGoal * 1.1];
  const cTop = contributors('carbs');
  const cStatus = statusOf(totals.carbs, cZone);
  const cAdvice: Advice[] = [];
  if (cStatus === 'over') {
    cAdvice.push(...swapAdvice(cTop, CARB_SWAPS, 'g', 0.15));
    if (!cAdvice.length) {
      cAdvice.push({ title: 'Au-dessus de la zone', text: 'Réduis la portion de féculents au repas le plus éloigné de ta séance.', tone: 'tip' });
    }
  } else if (cStatus === 'under') {
    cAdvice.push({
      title: 'Bas, mais pas forcément un problème',
      text: kStatus === 'over'
        ? 'Tes calories viennent surtout des lipides : déplace une partie vers des glucides (riz, fruits, pain complet), plus utiles à l’entraînement.'
        : 'En sèche, c’est acceptable si l’énergie à la salle reste bonne. Les jours de séance, place une portion de glucides 1 à 2 h avant l’entraînement.',
      tone: 'tip',
    });
  } else {
    cAdvice.push({
      title: 'Dans la zone',
      text: 'Idéalement, concentre-les autour de la séance (avant et après) : c’est là qu’ils servent le mieux.',
      tone: 'good',
    });
  }
  const cHeadline = `${fmtInt(totals.carbs)} g · zone souple ${range(cZone, 'g')}. ${
    cStatus === 'ok' ? 'Rien à corriger.' : cStatus === 'over' ? 'Un peu trop aujourd’hui.' : 'Moins que prévu : acceptable si les calories tiennent.'
  }`;

  // ── Lipides : plafond (et un plancher santé) ──
  const fZone: [number, number] = [Math.min(fatFloor(s), s.fatGoal * 0.9), s.fatGoal * 1.08];
  const fTop = contributors('fat');
  const fStatus = statusOf(totals.fat, fZone);
  const fAdvice: Advice[] = [];
  if (fStatus === 'over') {
    fAdvice.push(...swapAdvice(fTop, FAT_SWAPS, 'g', 0.12));
    if (!fAdvice.length) {
      fAdvice.push({ title: 'Au-dessus du plafond', text: 'Pèse les matières grasses ajoutées et privilégie les viandes et fromages allégés.', tone: 'tip' });
    }
  } else if (fStatus === 'under') {
    fAdvice.push({
      title: 'Trop peu de lipides',
      text: `Ne descends pas durablement sous ${fmtInt(fZone[0])} g : ils sont indispensables aux hormones (dont la testostérone). Ajoute œufs entiers, poisson gras, une poignée d'oléagineux ou un filet d'huile d'olive.`,
      tone: 'warn',
    });
  } else {
    fAdvice.push({ title: 'Dans la zone', text: 'Assez pour les hormones, pas trop pour les calories. Parfait.', tone: 'good' });
  }
  const fHeadline =
    fStatus === 'over'
      ? `${fmtInt(totals.fat)} g pour un plafond de ${fmtInt(fZone[1])} g${fTop[0] ? ` : « ${fTop[0].entry.name} » en apporte ${fmtInt(fTop[0].amount)} g (${fmtInt(fTop[0].share * 100)} %)` : ''}.`
      : fStatus === 'under'
        ? `${fmtInt(totals.fat)} g : sous le plancher santé de ${fmtInt(fZone[0])} g.`
        : `${fmtInt(totals.fat)} g : dans la zone (${range(fZone, 'g')}).`;

  return {
    totals,
    meals: mealTotals,
    macros: [
      {
        key: 'kcal', consumed: totals.kcal, goal: kcalGoal, zone: kZone, status: kStatus, headline: kHeadline, top: kTop, advice: kAdvice,
        direction: `Zone cible ${range(kZone, 'kcal')}`,
        rule: 'Vise la zone : un peu en dessous ou au-dessus un jour n’est pas grave, c’est la moyenne sur 7 jours qui fait la sèche.',
      },
      {
        key: 'protein', consumed: totals.protein, goal: s.proteinGoal, zone: pZone, status: pStatus, headline: pHeadline, top: pTop, advice: pAdvice,
        direction: `Minimum ${fmtInt(s.proteinGoal)} g · plus = OK`,
        rule: 'C’est un MINIMUM : l’atteindre chaque jour protège tes muscles. Le dépasser n’est pas un problème.',
      },
      {
        key: 'carbs', consumed: totals.carbs, goal: s.carbsGoal, zone: cZone, status: cStatus, headline: cHeadline, top: cTop, advice: cAdvice,
        direction: `Souple ${range(cZone, 'g')}`,
        rule: 'Macro SOUPLE : c’est la variable d’ajustement. En dessous, ce n’est pas grave si les calories tiennent ; idéalement autour de la séance.',
      },
      {
        key: 'fat', consumed: totals.fat, goal: s.fatGoal, zone: fZone, status: fStatus, headline: fHeadline, top: fTop, advice: fAdvice,
        direction: `Plafond ${fmtInt(fZone[1])} g · plancher ${fmtInt(fZone[0])} g`,
        rule: `C’est un PLAFOND à ne pas dépasser (9 kcal par gramme, deux fois plus que les glucides). Le plancher santé (${fmtInt(fZone[0])} g, ≈ 0,6 g par kg de poids) est le minimum pour le bon fonctionnement hormonal : on le surveille sur plusieurs jours, un jour plus bas n’est pas grave.`,
      },
    ],
  };
}
