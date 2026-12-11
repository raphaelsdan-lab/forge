import type { Product, QtyUnit } from '../types';
import { httpJson } from './http';
import { cacheProduct, getCachedProduct } from '../db/catalog';

const FIELDS = [
  'product_name',
  'product_name_fr',
  'generic_name_fr',
  'brands',
  'quantity',
  'serving_quantity',
  'serving_size',
  'product_quantity',
  'product_quantity_unit',
  'nutriments',
  'image_front_small_url',
].join(',');

interface OffNutriments {
  'energy-kcal_100g'?: number | string;
  energy_100g?: number | string;
  'energy-kj_100g'?: number | string;
  proteins_100g?: number | string;
  carbohydrates_100g?: number | string;
  fat_100g?: number | string;
}

interface OffProduct {
  product_name?: string;
  product_name_fr?: string;
  generic_name_fr?: string;
  brands?: string;
  quantity?: string;
  serving_quantity?: number | string;
  serving_size?: string;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  nutriments?: OffNutriments;
  image_front_small_url?: string;
}

interface OffResponse {
  status?: number;
  product?: OffProduct;
}

const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(x) && x >= 0 ? x : 0;
};

function detectUnit(p: OffProduct): QtyUnit {
  const q = `${p.quantity ?? ''} ${p.serving_size ?? ''}`.toLowerCase();
  return /\d\s*(ml|cl|dl|l)\b/.test(q) ? 'ml' : 'g';
}

const UNIT_FACTOR: Record<string, number> = { mg: 0.001, g: 1, kg: 1000, ml: 1, cl: 10, dl: 100, l: 1000 };

/**
 * Contenance d'UNE unité du produit, en g ou ml.
 * « 6 x 33 cl » → 330 ; « 500 ml » → 500 ; « 1,5 L » → 1500 ; « 250 g » → 250.
 */
export function parsePackageQty(quantity: string | undefined, productQty?: number | string, productUnit?: string): number | null {
  const q = (quantity ?? '').toLowerCase().replace(',', '.');
  const multi = q.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(mg|kg|g|ml|cl|dl|l)\b/);
  if (multi) return Number(multi[2]) * UNIT_FACTOR[multi[3]];
  const pq = typeof productQty === 'number' ? productQty : parseFloat(String(productQty ?? ''));
  if (Number.isFinite(pq) && pq > 0) {
    const u = (productUnit ?? '').toLowerCase();
    return pq * (u in UNIT_FACTOR && u !== 'g' && u !== 'ml' ? UNIT_FACTOR[u] : 1);
  }
  const single = q.match(/(\d+(?:\.\d+)?)\s*(mg|kg|g|ml|cl|dl|l)\b/);
  if (single) return Number(single[1]) * UNIT_FACTOR[single[2]];
  return null;
}

function toProduct(barcode: string, p: OffProduct): Product {
  const nu = p.nutriments ?? {};
  let kcal = n(nu['energy-kcal_100g']);
  if (!kcal) {
    const kj = n(nu['energy-kj_100g']) || n(nu.energy_100g);
    kcal = kj / 4.184;
  }
  const name = (p.product_name_fr || p.product_name || p.generic_name_fr || '').trim();
  const brand = (p.brands ?? '').split(',')[0]?.trim() || null;
  const serving = n(p.serving_quantity);
  return {
    barcode,
    name: name || `Produit ${barcode}`,
    brand,
    kcal100: Math.round(kcal * 10) / 10,
    p100: n(nu.proteins_100g),
    c100: n(nu.carbohydrates_100g),
    f100: n(nu.fat_100g),
    unit: detectUnit(p),
    servingQty: serving > 0 ? serving : null,
    packageQty: (() => {
      const v = parsePackageQty(p.quantity, p.product_quantity, p.product_quantity_unit);
      return v && v > 0 && v < 20000 ? Math.round(v) : null;
    })(),
    imageUrl: p.image_front_small_url ?? null,
    fetchedAt: Date.now(),
  };
}

export type LookupResult =
  | { status: 'found'; product: Product; fromCache: boolean }
  | { status: 'not_found' }
  | { status: 'no_nutrition'; product: Product }
  | { status: 'offline'; message: string };

const FRESH_MS = 7 * 86_400_000;

/** Recherche Open Food Facts avec cache local SQLite (fonctionne hors-ligne pour les produits déjà scannés). */
export async function lookupBarcode(barcode: string): Promise<LookupResult> {
  const code = barcode.replace(/\D/g, '');
  const cached = await getCachedProduct(code).catch(() => null);
  if (cached && cached.packageQty != null && Date.now() - cached.fetchedAt < FRESH_MS) return { status: 'found', product: cached, fromCache: true };

  try {
    const res = await httpJson<OffResponse>(
      'GET',
      `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`,
      { headers: { 'User-Agent': 'Forge/1.3 (Android; usage personnel)' }, timeoutMs: 10000 },
    );
    if (res.status === 404 || res.data?.status === 0 || !res.data?.product) {
      return cached ? { status: 'found', product: cached, fromCache: true } : { status: 'not_found' };
    }
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const product = toProduct(code, res.data.product);
    if (product.kcal100 === 0 && product.p100 === 0 && product.c100 === 0 && product.f100 === 0) {
      return { status: 'no_nutrition', product };
    }
    await cacheProduct(product).catch(() => undefined);
    return { status: 'found', product, fromCache: false };
  } catch (e) {
    if (cached) return { status: 'found', product: cached, fromCache: true };
    return { status: 'offline', message: (e as Error).message || 'Réseau indisponible' };
  }
}
