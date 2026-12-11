// Toutes les dates « métier » sont des clés locales YYYY-MM-DD (jamais d'UTC implicite).

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayKey(): string {
  return toKey(new Date());
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0); // midi : insensible aux changements d'heure
}

export function addDays(key: string, delta: number): string {
  const d = fromKey(key);
  d.setDate(d.getDate() + delta);
  return toKey(d);
}

/** Lundi de la semaine contenant `key`. */
export function weekStart(key: string): string {
  const d = fromKey(key);
  return addDays(key, -((d.getDay() + 6) % 7));
}

export function diffDays(a: string, b: string): number {
  return Math.round((fromKey(a).getTime() - fromKey(b).getTime()) / 86_400_000);
}

export function rangeKeys(from: string, to: string): string[] {
  const out: string[] = [];
  let k = from;
  let guard = 0;
  while (k <= to && guard < 4000) {
    out.push(k);
    k = addDays(k, 1);
    guard++;
  }
  return out;
}

export function startOfMonthKey(year: number, month: number): string {
  return `${year}-${pad(month + 1)}-01`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

const DAY_FMT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const SHORT_FMT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const MONTH_FMT = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' });
const TIME_FMT = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const WEEKDAY_SHORT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function formatDayLong(key: string): string {
  return cap(DAY_FMT.format(fromKey(key)));
}

export function formatDayShort(key: string): string {
  return SHORT_FMT.format(fromKey(key)).replace('.', '');
}

export function formatMonth(year: number, month: number): string {
  return cap(MONTH_FMT.format(new Date(year, month, 1)));
}

export function formatTime(ts: number): string {
  return TIME_FMT.format(new Date(ts));
}

export function formatWeekdayShort(key: string): string {
  return cap(WEEKDAY_SHORT.format(fromKey(key)).replace('.', ''));
}

/** Libellé relatif : Aujourd'hui, Hier, Demain, sinon date longue. */
export function relativeDayLabel(key: string): string {
  const d = diffDays(key, todayKey());
  if (d === 0) return "Aujourd'hui";
  if (d === -1) return 'Hier';
  if (d === 1) return 'Demain';
  if (d === -2) return 'Avant-hier';
  if (d === 2) return 'Après-demain';
  return formatDayLong(key);
}

/** Durée lisible : 7 h 32, 45 min. */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return `${h} h ${pad(r)}`;
}

/** « dans 14 h », « dans 2 j 3 h », « il y a 5 h ». */
export function formatRelativeHours(targetTs: number, now = Date.now()): string {
  const diffH = (targetTs - now) / 3_600_000;
  const abs = Math.abs(diffH);
  let txt: string;
  if (abs < 1) txt = `${Math.max(1, Math.round(abs * 60))} min`;
  else if (abs < 48) txt = `${Math.round(abs)} h`;
  else {
    const d = Math.floor(abs / 24);
    const h = Math.round(abs - d * 24);
    txt = h ? `${d} j ${h} h` : `${d} j`;
  }
  return diffH >= 0 ? `dans ${txt}` : `il y a ${txt}`;
}

/** Combine une date-clé et une heure « HH:MM » en timestamp local. */
export function combineDateTime(key: string, hhmm: string): number {
  const [y, m, d] = key.split('-').map(Number);
  const [h, min] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h || 0, min || 0, 0, 0).getTime();
}

export function toHHMM(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function nowStamp(): string {
  const d = new Date();
  return `${toKey(d)}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
