import type { Container, FoodDraft, QtyUnit, Settings } from '../types';
import { httpJson } from './http';
import { getAiUsage, incAiUsage, markAiExhausted, containerGeometry } from '../db/catalog';
import { todayKey } from './dates';
import { makeDraft } from './nutrition';
import { errorMessage } from './platform';

/**
 * Client Google AI Studio (Gemini) — appel direct depuis le téléphone, sans serveur.
 * - Réponse JSON stricte (responseMimeType + responseSchema).
 * - Bascule automatique vers le modèle de secours si quota atteint (429), modèle indisponible (404/5xx).
 * - Compteur local d'usage par modèle et par jour (affiché dans les réglages).
 * - Mode compatibilité : si un modèle refuse un paramètre (400), on réessaie sans schéma ni réglage de réflexion.
 */

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export type AiTask = 'plate' | 'label' | 'text';

export class AiError extends Error {
  constructor(
    message: string,
    public kind: 'key' | 'quota' | 'network' | 'blocked' | 'parse' | 'other' = 'other',
  ) {
    super(message);
  }
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
  inline_data?: { mime_type: string; data: string };
}

interface GeminiResponse {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string };
}

// ─── Schémas de réponse ─────────────────────────────────────────────────────

const ITEM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING', description: 'Nom court en français, avec le mode de cuisson' },
    grams: { type: 'NUMBER', description: 'Quantité estimée dans l’assiette (g ou ml), aliment tel que servi' },
    unit: { type: 'STRING', enum: ['g', 'ml'] },
    kcal_100: { type: 'NUMBER' },
    protein_100: { type: 'NUMBER' },
    carbs_100: { type: 'NUMBER' },
    fat_100: { type: 'NUMBER' },
    hidden: { type: 'BOOLEAN', description: 'true uniquement pour la ligne matières grasses / sauces cachées' },
    confidence: { type: 'NUMBER', description: 'Confiance 0 à 1 sur la quantité' },
  },
  required: ['name', 'grams', 'unit', 'kcal_100', 'protein_100', 'carbs_100', 'fat_100', 'hidden'],
};

const MEAL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    dish: { type: 'STRING' },
    items: { type: 'ARRAY', items: ITEM_SCHEMA },
    notes: { type: 'STRING' },
  },
  required: ['items'],
};

const LABEL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    readable: { type: 'BOOLEAN' },
    product_name: { type: 'STRING' },
    basis: { type: 'STRING', enum: ['100g', '100ml'] },
    kcal_100: { type: 'NUMBER' },
    protein_100: { type: 'NUMBER' },
    carbs_100: { type: 'NUMBER' },
    fat_100: { type: 'NUMBER' },
    serving_size: { type: 'NUMBER', nullable: true },
    package_size: { type: 'NUMBER', nullable: true, description: 'Contenance nette du produit entier en g/ml si visible (ex. 500 pour une canette de 50 cl)' },
    consumed: { type: 'NUMBER', nullable: true },
    notes: { type: 'STRING' },
  },
  required: ['readable', 'product_name', 'basis', 'kcal_100', 'protein_100', 'carbs_100', 'fat_100'],
};

// ─── Prompts ────────────────────────────────────────────────────────────────

const SYSTEM_NUTRITION = `Tu es un diététicien-nutritionniste expert en estimation visuelle des portions et en tables de composition (CIQUAL/ANSES, USDA).
Règles :
- Réponds UNIQUEMENT avec le JSON demandé, en français.
- Les valeurs *_100 sont pour 100 g (ou 100 ml) de l'aliment TEL QUE SERVI (cuit si cuit), issues des tables de référence.
- kcal_100 doit être cohérent avec 4×protéines + 4×glucides + 9×lipides (±10 %).
- Sois précis et réaliste : ni sous-estimation ni surestimation systématique.`;

function plateScalePrompt(c: Container | null): string {
  if (!c) {
    return `Aucun contenant de référence n'est fourni : estime l'échelle à partir des objets visibles (couverts ~19 cm, assiette standard ~26 cm). Indique une confiance plus faible.`;
  }
  const g = containerGeometry(c);
  const kind = c.kind === 'plate' ? 'assiette' : c.kind === 'bowl' ? 'bol' : 'boîte / contenant';
  const lines = [
    `ÉCHELLE MÉTRIQUE OBLIGATOIRE — le contenant photographié est un(e) ${kind} « ${c.name} » mesuré(e) au mètre ruban :`,
    `- circonférence C = ${c.circumferenceCm.toFixed(1)} cm`,
    `- diamètre réel D = C/π = ${g.diameter.toFixed(1)} cm (rayon ${g.radius.toFixed(1)} cm)`,
    `- surface utile = ${Math.round(g.area)} cm²`,
  ];
  if (c.depthCm) lines.push(`- profondeur = ${c.depthCm.toFixed(1)} cm`);
  if (g.volumeMl) lines.push(`- volume plein ≈ ${Math.round(g.volumeMl)} ml`);
  lines.push(
    `Méthode : utilise ce diamètre comme règle pour mesurer l'emprise (cm²) et l'épaisseur/hauteur de chaque aliment, déduis le volume, puis la masse via la densité typique de l'aliment (ex. riz cuit ≈ 0,8–0,9 g/cm³, légumes ≈ 0,5–0,7, viande ≈ 1,0–1,05). Corrige la perspective si la photo n'est pas prise à la verticale.`,
  );
  return lines.join('\n');
}

/** Contexte « contenant » pour une saisie texte/voix (sans photo). */
function textContainerPrompt(c: Container | null, fill: number | null): string {
  if (!c) return '';
  const g = containerGeometry(c);
  const kind = c.kind === 'plate' ? 'assiette plate' : c.kind === 'bowl' ? 'assiette creuse / bol' : 'boîte / contenant';
  const lines = [
    `CONTENANT RÉEL UTILISÉ (mesuré au mètre ruban) : ${kind} « ${c.name} » — diamètre ${g.diameter.toFixed(1)} cm, surface ${Math.round(g.area)} cm²${
      c.depthCm ? `, profondeur ${c.depthCm.toFixed(1)} cm` : ''
    }${g.volumeMl ? `, volume plein ≈ ${Math.round(g.volumeMl)} ml` : ''}.`,
  ];
  if (fill != null) {
    lines.push(
      `Niveau de remplissage indiqué : environ ${Math.round(fill * 100)} % du contenant. Déduis le volume occupé, répartis-le entre les aliments décrits, puis convertis en grammes avec la densité de chaque aliment (riz cuit ≈ 0,85 g/ml, plat en sauce ≈ 1,0 g/ml, légumes ≈ 0,6 g/ml).`,
    );
  } else {
    lines.push(
      `Utilise ces dimensions réelles (et non une vaisselle « standard ») pour interpréter les indications de l'utilisateur (« pas pleine », « à ras bord », « moitié »…).`,
    );
  }
  lines.push(`Une quantité explicitement donnée par l'utilisateur (ex. « 200 g ») reste prioritaire sur cette estimation.`);
  return lines.join('\n');
}

const HIDDEN_FAT_RULE = `Ajoute TOUJOURS, à la fin de "items", UNE ligne séparée avec hidden=true nommée selon le cas (ex. « Huile d'olive (cuisson) », « Beurre », « Sauce crème ») représentant les matières grasses et sauces cachées :
- déduis-la en priorité de la description de préparation fournie par l'utilisateur (1 c. à soupe d'huile ≈ 10 g ; 1 c. à café ≈ 4 g ; noisette de beurre ≈ 8 g ; on considère qu'environ 70 % de l'huile de cuisson finit dans l'assiette) ;
- sinon estime-la d'après les indices visuels (brillance, friture, sauce, gratin) ;
- si rien n'indique de matière grasse ajoutée, mets grams = 0.
Les autres lignes ne doivent PAS inclure cette matière grasse.`;

// ─── Appel générique ────────────────────────────────────────────────────────

interface CallInput {
  task: AiTask;
  prompt: string;
  imageBase64?: string;
  schema: object;
}

export interface CallResult<T> {
  data: T;
  model: string;
  fellBack: boolean;
}

function modelOrder(s: Settings, task: AiTask): string[] {
  const primary = s.primaryModel.trim();
  const fallback = s.fallbackModel.trim();
  const order = task === 'plate' ? [primary, fallback] : [fallback, primary];
  return [...new Set(order.filter(Boolean))];
}

function extractJson(text: string): unknown {
  let t = text.trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new AiError("Réponse de l'IA illisible. Réessaie.", 'parse');
  }
}

/**
 * Délai max par modèle. Une réponse normale prend 3 à 15 s. Au-delà, le modèle est presque toujours
 * « bloqué » (serveurs saturés ou génération qui tourne en boucle) : mieux vaut couper et basculer
 * sur l'autre modèle que d'attendre.
 */
const TIMEOUT_MS: Record<AiTask, number> = { text: 45_000, label: 45_000, plate: 70_000 };
/** Plafond de sortie : largement suffisant pour ~20 aliments, et empêche une génération sans fin. */
const MAX_TOKENS: Record<AiTask, number> = { text: 3072, label: 2048, plate: 6144 };

async function postOnce(model: string, apiKey: string, body: object, timeoutMs: number) {
  try {
    return await httpJson<GeminiResponse>('POST', `${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
      headers: { 'x-goog-api-key': apiKey },
      body,
      timeoutMs,
    });
  } catch (e) {
    const raw = errorMessage(e).toLowerCase();
    const msg =
      raw.includes('timeout') || raw.includes('timed out') || raw.includes('délai')
        ? 'trop long à répondre'
        : raw.includes('unable to resolve host') || raw.includes('connexion') || raw.includes('network')
          ? 'pas de connexion internet'
          : errorMessage(e) || 'connexion impossible';
    throw new AiError(msg, 'network');
  }
}

function buildBody(input: CallInput, compat: boolean) {
  const parts: GeminiPart[] = [];
  if (input.imageBase64) parts.push({ inline_data: { mime_type: 'image/jpeg', data: input.imageBase64 } });
  parts.push({ text: input.prompt });
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    maxOutputTokens: MAX_TOKENS[input.task],
  };
  if (!compat) {
    generationConfig.responseSchema = input.schema;
    // Réflexion minimale pour le texte et les étiquettes (rapide), un peu plus pour la vision d'assiette
    generationConfig.thinkingConfig = { thinkingLevel: input.task === 'plate' ? 'low' : 'minimal' };
  }
  return {
    systemInstruction: { parts: [{ text: SYSTEM_NUTRITION }] },
    contents: [{ role: 'user', parts }],
    generationConfig,
  };
}

export async function callGemini<T>(s: Settings, input: CallInput): Promise<CallResult<T>> {
  const apiKey = s.apiKey.trim();
  if (!apiKey) throw new AiError('Ajoute ta clé API Google AI Studio dans Réglages → Intelligence artificielle.', 'key');

  const today = todayKey();
  const usage = await getAiUsage(today).catch(() => []);
  const limitOf = (m: string) =>
    m === s.primaryModel.trim() ? s.primaryDailyLimit : m === s.fallbackModel.trim() ? s.fallbackDailyLimit : Infinity;
  const isSpent = (m: string) => {
    const u = usage.find((x) => x.model === m);
    return !!u && (u.exhausted === 1 || u.count >= limitOf(m));
  };

  let order = modelOrder(s, input.task);
  // Les modèles déjà épuisés aujourd'hui passent en dernier (on évite un appel inutile)
  order = [...order.filter((m) => !isSpent(m)), ...order.filter((m) => isSpent(m))];

  const errors: string[] = [];
  const firstChoice = modelOrder(s, input.task)[0];

  for (const model of order) {
    for (const compat of [false, true]) {
      let res: Awaited<ReturnType<typeof postOnce>>;
      try {
        res = await postOnce(model, apiKey, buildBody(input, compat), TIMEOUT_MS[input.task]);
      } catch (e) {
        // Délai dépassé / réseau : on tente l'autre modèle avant d'abandonner
        errors.push(`${model} : ${e instanceof Error ? e.message : 'erreur réseau'}`);
        break;
      }
      const errMsg = res.data?.error?.message ?? '';

      if (res.status === 200) {
        const block = res.data.promptFeedback?.blockReason;
        if (block) throw new AiError(`Requête refusée par le filtre de sécurité (${block}).`, 'blocked');
        await incAiUsage(today, model).catch(() => undefined);
        const cand = res.data.candidates?.[0];
        const text = (cand?.content?.parts ?? [])
          .filter((p) => p.text && !p.thought)
          .map((p) => p.text)
          .join('');
        if (!text) {
          errors.push(`${model} : réponse vide`);
          break;
        }
        try {
          return { data: extractJson(text) as T, model, fellBack: model !== firstChoice };
        } catch {
          // Réponse tronquée (MAX_TOKENS) ou JSON invalide : on tente l'autre modèle
          errors.push(`${model} : ${cand?.finishReason === 'MAX_TOKENS' ? 'réponse trop longue (tronquée)' : 'réponse illisible'}`);
          break;
        }
      }

      if (res.status === 400) {
        if (/api key|API_KEY/i.test(errMsg)) throw new AiError('Clé API invalide. Vérifie-la dans les réglages.', 'key');
        if (!compat) continue; // réessai en mode compatibilité
        errors.push(`${model} : ${errMsg || 'requête refusée'}`);
        break;
      }
      if (res.status === 401 || res.status === 403) {
        throw new AiError(
          `Accès refusé par Google (${res.status}). Vérifie ta clé API et que l'API Gemini est activée pour ce projet.`,
          'key',
        );
      }
      if (res.status === 429) {
        // Quota par jour → modèle mis de côté jusqu'à demain. Limite par minute → simple attente, pas de blocage.
        const detail = JSON.stringify(res.data ?? '');
        if (/per ?day|PerDay|daily/i.test(detail)) {
          await markAiExhausted(today, model).catch(() => undefined);
          errors.push(`${model} : quota atteint`);
        } else {
          errors.push(`${model} : trop de requêtes en une minute`);
        }
        break;
      }
      if (res.status === 404) {
        errors.push(`${model} : modèle introuvable (vérifie le nom dans les réglages)`);
        break;
      }
      errors.push(`${model} : erreur ${res.status}${errMsg ? ` – ${errMsg}` : ''}`);
      break;
    }
  }

  const allQuota = errors.length > 0 && errors.every((e) => e.includes('quota'));
  const allNetwork = errors.length > 0 && errors.every((e) => e.includes('trop long') || e.includes('connexion'));
  const perMinute = errors.some((e) => e.includes('une minute'));
  throw new AiError(
    allQuota
      ? 'Quotas gratuits du jour atteints sur les deux modèles. Utilise la saisie manuelle ou le code-barres en attendant demain.'
      : perMinute && errors.every((e) => e.includes('une minute') || e.includes('quota') || e.includes('trop long'))
        ? 'Trop de requêtes en peu de temps (limite gratuite par minute). Attends 30 à 60 secondes puis réessaie.'
      : allNetwork
        ? errors.some((e) => e.includes('connexion'))
          ? 'Pas de connexion internet. Vérifie ton réseau puis réessaie.'
          : "Google a mis trop de temps à répondre (serveurs chargés ou réseau lent). Réessaie dans un instant ; pour un très grand plat, tu peux aussi le découper en 2 saisies."
        : `L'analyse a échoué. ${errors.join(' · ')}`,
    allQuota ? 'quota' : allNetwork ? 'network' : 'other',
  );
}

// ─── Tâches métier ──────────────────────────────────────────────────────────

interface RawItem {
  name?: string;
  grams?: number;
  unit?: string;
  kcal_100?: number;
  protein_100?: number;
  carbs_100?: number;
  fat_100?: number;
  hidden?: boolean;
  confidence?: number;
}

interface RawMeal {
  dish?: string;
  items?: RawItem[];
  notes?: string;
}

function toDrafts(items: RawItem[] | undefined): FoodDraft[] {
  const list = (items ?? []).map((it) =>
    makeDraft({
      name: it.name,
      qty: it.grams,
      unit: it.unit === 'ml' ? 'ml' : 'g',
      kcal100: it.kcal_100,
      p100: it.protein_100,
      c100: it.carbs_100,
      f100: it.fat_100,
      hidden: it.hidden,
      confidence: typeof it.confidence === 'number' ? it.confidence : undefined,
    }),
  );
  // Ligne « cachée » toujours en dernier
  return [...list.filter((d) => !d.hidden), ...list.filter((d) => d.hidden)];
}

export interface MealAnalysis {
  dish: string;
  notes: string;
  items: FoodDraft[];
  model: string;
  fellBack: boolean;
}

export async function analyzePlate(
  s: Settings,
  imageBase64: string,
  container: Container | null,
  preparation: string,
): Promise<MealAnalysis> {
  const prompt = [
    `Analyse cette photo de repas et liste chaque aliment visible séparément avec son poids estimé.`,
    plateScalePrompt(container),
    preparation.trim()
      ? `Description de la préparation par l'utilisateur (à prendre en compte en priorité) : « ${preparation.trim()} »`
      : `Aucune description de préparation fournie.`,
    HIDDEN_FAT_RULE,
    `Dans "notes", explique en une phrase courte comment tu as utilisé l'échelle.`,
  ].join('\n\n');
  const r = await callGemini<RawMeal>(s, { task: 'plate', prompt, imageBase64, schema: MEAL_SCHEMA });
  const items = toDrafts(r.data.items);
  if (!items.length) throw new AiError("Aucun aliment détecté. Reprends la photo d'un peu plus haut, avec l'assiette entière.", 'parse');
  return { dish: r.data.dish ?? '', notes: r.data.notes ?? '', items, model: r.model, fellBack: r.fellBack };
}

export async function analyzeText(
  s: Settings,
  description: string,
  container: Container | null = null,
  fill: number | null = null,
): Promise<MealAnalysis> {
  const prompt = [
    `L'utilisateur décrit ce qu'il a mangé ou bu : « ${description.trim()} »`,
    textContainerPrompt(container, fill),
    `Décompose en lignes d'aliments avec les quantités. Règles :`,
    `- Respecte exactement les quantités données (ex. « 250 ml de lait » → 250, unit "ml").`,
    `- Sans quantité, utilise une portion standard française (1 œuf ≈ 50 g sans coquille ; 1 dose/shaker de whey ≈ 30 g de poudre ; 1 tranche de pain ≈ 35 g ; 1 yaourt ≈ 125 g ; 1 banane ≈ 120 g épluchée).`,
    `- Liquides en ml, solides en g.`,
    `- Utilise les valeurs du produit précis si une marque est citée.`,
    HIDDEN_FAT_RULE,
  ].join('\n');
  const r = await callGemini<RawMeal>(s, { task: 'text', prompt, schema: MEAL_SCHEMA });
  const items = toDrafts(r.data.items);
  if (!items.length) throw new AiError("Je n'ai rien compris. Reformule avec les aliments et quantités.", 'parse');
  return { dish: r.data.dish ?? '', notes: r.data.notes ?? '', items, model: r.model, fellBack: r.fellBack };
}

interface RawLabel {
  readable?: boolean;
  product_name?: string;
  basis?: string;
  kcal_100?: number;
  protein_100?: number;
  carbs_100?: number;
  fat_100?: number;
  serving_size?: number | null;
  package_size?: number | null;
  consumed?: number | null;
  notes?: string;
}

export interface LabelAnalysis {
  name: string;
  unit: QtyUnit;
  draft: FoodDraft;
  servingSize: number | null;
  packageSize: number | null;
  model: string;
  fellBack: boolean;
}

export async function analyzeLabel(s: Settings, imageBase64: string, hint: string): Promise<LabelAnalysis> {
  const prompt = [
    `Cette photo montre le tableau des valeurs nutritionnelles d'un emballage alimentaire.`,
    `Lis précisément les valeurs POUR 100 g (ou 100 ml pour une boisson). Si seules les valeurs par portion sont lisibles, convertis-les en valeurs pour 100 grâce à la taille de portion indiquée.`,
    `Énergie : utilise la valeur en kcal (pas en kJ). Glucides = glucides totaux (pas « dont sucres »). Lipides = matières grasses totales.`,
    `Mets readable=false si le tableau est illisible ou absent.`,
    `serving_size = taille de portion indiquée sur l'emballage en g/ml (null si absente). package_size = poids/volume net du produit entier si visible (null sinon).`,
    hint.trim()
      ? `Quantité consommée indiquée par l'utilisateur : « ${hint.trim()} » → convertis-la en g/ml dans "consumed" (ex. « 1 portion » = serving_size, « 2 biscuits » = 2 × poids unitaire si indiqué).`
      : `consumed = null.`,
  ].join('\n');
  const r = await callGemini<RawLabel>(s, { task: 'label', prompt, imageBase64, schema: LABEL_SCHEMA });
  const d = r.data;
  if (d.readable === false) {
    throw new AiError("Tableau nutritionnel illisible. Rapproche-toi, évite les reflets et cadre bien le tableau.", 'parse');
  }
  const unit: QtyUnit = d.basis === '100ml' ? 'ml' : 'g';
  const servingSize = typeof d.serving_size === 'number' && d.serving_size > 0 ? d.serving_size : null;
  const consumed = typeof d.consumed === 'number' && d.consumed > 0 ? d.consumed : null;
  const draft = makeDraft({
    name: d.product_name || 'Produit',
    qty: consumed ?? servingSize ?? 100,
    unit,
    kcal100: d.kcal_100,
    p100: d.protein_100,
    c100: d.carbs_100,
    f100: d.fat_100,
  });
  const packageSize = typeof d.package_size === 'number' && d.package_size > 0 ? d.package_size : null;
  return { name: draft.name, unit, draft, servingSize, packageSize, model: r.model, fellBack: r.fellBack };
}

/** Vérifie la clé avec un appel minimal (modèle de secours, peu coûteux en quota). */
export async function testApiKey(s: Settings): Promise<string> {
  const r = await callGemini<{ ok?: boolean }>(s, {
    task: 'text',
    prompt: 'Réponds avec le JSON {"ok": true}.',
    schema: { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] },
  });
  return r.model;
}

// ─── Analyse de journée (conseils personnalisés) ────────────────────────────

const DAY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING', description: 'Bilan en 2 phrases maximum, tutoiement, ton encourageant' },
    culprits: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          food: { type: 'STRING', description: 'Nom exact de l’aliment de la liste' },
          macro: { type: 'STRING', enum: ['lipides', 'glucides', 'calories', 'protéines'] },
          why: { type: 'STRING', description: 'Pourquoi il pèse dans la journée (1 phrase, chiffres)' },
          swap: { type: 'STRING', description: 'Remplacement ou ajustement concret pour la prochaine fois (1–2 phrases, avec quantités)' },
        },
        required: ['food', 'macro', 'why', 'swap'],
      },
    },
    tips: { type: 'ARRAY', items: { type: 'STRING' }, description: '2 à 3 conseils courts pour demain' },
  },
  required: ['summary', 'culprits', 'tips'],
};

export interface DayAdvice {
  summary: string;
  culprits: { food: string; macro: string; why: string; swap: string }[];
  tips: string[];
  model: string;
}

export async function analyzeDayAI(
  s: Settings,
  lines: { meal: string; name: string; qty: number; unit: string; kcal: number; p: number; c: number; f: number }[],
  totals: { kcal: number; p: number; c: number; f: number },
): Promise<DayAdvice> {
  const list = lines
    .map((l) => `- [${l.meal}] ${l.name} — ${Math.round(l.qty)} ${l.unit} : ${Math.round(l.kcal)} kcal, P ${l.p.toFixed(1)} g, G ${l.c.toFixed(1)} g, L ${l.f.toFixed(1)} g`)
    .join('\n');
  const prompt = [
    `Contexte : sèche (perte de gras en préservant le muscle). Objectifs du jour : ${s.kcalGoal} kcal, ${s.proteinGoal} g protéines, ${s.carbsGoal} g glucides, ${s.fatGoal} g lipides.`,
    `Total réalisé : ${Math.round(totals.kcal)} kcal, P ${Math.round(totals.p)} g, G ${Math.round(totals.c)} g, L ${Math.round(totals.f)} g.`,
    `Aliments de la journée :\n${list}`,
    `Identifie les 1 à 4 aliments qui expliquent le plus les écarts (macros en excès ou protéines manquantes) et propose pour chacun un remplacement CONCRET et réaliste (produit allégé, quantité réduite, cuisson différente, alternative protéinée), avec des quantités.`,
    `Si la journée est équilibrée, dis-le et mets culprits = []. Réponds en français, tutoiement, ton bienveillant et motivant, sans moraliser.`,
  ].join('\n\n');
  const r = await callGemini<Omit<DayAdvice, 'model'>>(s, { task: 'text', prompt, schema: DAY_SCHEMA });
  return {
    summary: r.data.summary ?? '',
    culprits: Array.isArray(r.data.culprits) ? r.data.culprits : [],
    tips: Array.isArray(r.data.tips) ? r.data.tips : [],
    model: r.model,
  };
}
