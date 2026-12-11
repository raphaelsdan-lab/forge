import { db } from './driver';
import { uid } from '../lib/id';
import type { Container, ContainerKind, Product } from '../types';

// ─── Contenants (assiettes & bols) ──────────────────────────────────────────

export async function getContainers(): Promise<Container[]> {
  return db.query<Container>('SELECT * FROM containers ORDER BY createdAt ASC');
}

export async function saveContainer(c: {
  id?: string;
  name: string;
  kind: ContainerKind;
  circumferenceCm: number;
  depthCm: number | null;
}): Promise<string> {
  const id = c.id ?? uid();
  await db.run(
    `INSERT INTO containers (id, name, kind, circumferenceCm, depthCm, createdAt) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind,
       circumferenceCm = excluded.circumferenceCm, depthCm = excluded.depthCm`,
    [id, c.name.trim() || 'Contenant', c.kind, c.circumferenceCm, c.depthCm, Date.now()],
  );
  return id;
}

export async function deleteContainer(id: string): Promise<void> {
  await db.run('DELETE FROM containers WHERE id = ?', [id]);
}

/** Géométrie dérivée de la circonférence mesurée au mètre ruban. */
export function containerGeometry(c: Pick<Container, 'circumferenceCm' | 'depthCm' | 'kind'>) {
  const diameter = c.circumferenceCm / Math.PI;
  const radius = diameter / 2;
  const area = Math.PI * radius * radius;
  // Bol ≈ calotte sphérique : V = πh(3a² + h²)/6 (a = rayon d'ouverture, h = profondeur)
  const volumeMl =
    c.kind !== 'plate' && c.depthCm ? (Math.PI * c.depthCm * (3 * radius * radius + c.depthCm * c.depthCm)) / 6 : null;
  return { diameter, radius, area, volumeMl };
}

// ─── Cache produits Open Food Facts ─────────────────────────────────────────

export async function getCachedProduct(barcode: string): Promise<Product | null> {
  return db.first<Product>('SELECT * FROM products WHERE barcode = ?', [barcode]);
}

export async function cacheProduct(p: Product): Promise<void> {
  await db.run(
    `INSERT OR REPLACE INTO products (barcode, name, brand, kcal100, p100, c100, f100, unit, servingQty, packageQty, imageUrl, fetchedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [p.barcode, p.name, p.brand, p.kcal100, p.p100, p.c100, p.f100, p.unit, p.servingQty, p.packageQty, p.imageUrl, p.fetchedAt],
  );
}

// ─── Compteurs d'usage IA (quotas gratuits) ─────────────────────────────────

export interface AiUsage {
  date: string;
  model: string;
  count: number;
  exhausted: number;
}

export async function getAiUsage(date: string): Promise<AiUsage[]> {
  return db.query<AiUsage>('SELECT * FROM ai_usage WHERE date = ?', [date]);
}

export async function incAiUsage(date: string, model: string): Promise<void> {
  await db.run(
    `INSERT INTO ai_usage (date, model, count, exhausted) VALUES (?, ?, 1, 0)
     ON CONFLICT(date, model) DO UPDATE SET count = count + 1`,
    [date, model],
  );
}

export async function markAiExhausted(date: string, model: string): Promise<void> {
  await db.run(
    `INSERT INTO ai_usage (date, model, count, exhausted) VALUES (?, ?, 0, 1)
     ON CONFLICT(date, model) DO UPDATE SET exhausted = 1`,
    [date, model],
  );
}

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(exemple\)/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Retrouve le contenant cité dans une phrase (« dans mon assiette creuse »).
 * On compare au nom complet, puis aux mots-clés du nom (hors mots vides).
 */
export function matchContainer(text: string, list: Container[]): Container | null {
  const t = ` ${norm(text)} `;
  let best: { c: Container; score: number } | null = null;
  const STOP = new Set(['mon', 'ma', 'mes', 'la', 'le', 'les', 'de', 'du', 'des', 'grande', 'petite', 'grand', 'petit', 'une', 'un']);
  for (const c of list) {
    const name = norm(c.name);
    if (!name) continue;
    let score = 0;
    if (t.includes(` ${name} `)) score = 100 + name.length;
    else {
      const words = name.split(' ').filter((w) => w.length > 2 && !STOP.has(w));
      const hits = words.filter((w) => t.includes(` ${w} `) || t.includes(` ${w}s `));
      if (words.length && hits.length === words.length) score = 50 + hits.join('').length;
      // « creuse » / « bol » désignent un contenant creux
      else if (c.kind === 'bowl' && /\b(creuse|bol|saladier)\b/.test(t) && hits.length) score = 30;
    }
    if (score && (!best || score > best.score)) best = { c, score };
  }
  return best?.c ?? null;
}
