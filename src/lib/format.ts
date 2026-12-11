const INT = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const ONE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export const fmtInt = (n: number) => INT.format(Math.round(n || 0));
export const fmt1 = (n: number) => ONE.format(Math.round((n || 0) * 10) / 10);

/** Grammes de macros : 1 décimale sous 10 g, entier au-dessus. */
export const fmtG = (n: number) => (Math.abs(n) < 10 ? fmt1(n) : fmtInt(n));

export const fmtKg = (n: number | null | undefined) =>
  n == null ? '–' : `${fmt1(n)} kg`;

export const fmtLiters = (ml: number) => `${fmt1(ml / 1000)} L`;

/** Parse tolérant : accepte la virgule française, les espaces, vide → null. */
export function parseNum(v: string | number | null | undefined): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = v.replace(/\s/g, '').replace(',', '.');
  if (s === '' || s === '-' || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const round1 = (n: number) => Math.round(n * 10) / 10;

export function plural(n: number, one: string, many: string) {
  return `${fmtInt(n)} ${Math.abs(n) >= 2 ? many : one}`;
}
