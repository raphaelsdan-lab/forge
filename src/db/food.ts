import { db, type Stmt } from './driver';
import { uid } from '../lib/id';
import { makeDraft } from '../lib/nutrition';
import type { DayTotals, Favorite, FoodDraft, FoodEntry, FoodSource, Habits, MealSlot } from '../types';

const ENTRY_COLS =
  'id, date, meal, name, qty, unit, kcal100, p100, c100, f100, source, hidden, groupId, createdAt';

// ─── Entrées alimentaires ───────────────────────────────────────────────────

export async function getEntries(date: string): Promise<FoodEntry[]> {
  return db.query<FoodEntry>(
    `SELECT ${ENTRY_COLS} FROM food_entries WHERE date = ? ORDER BY createdAt ASC`,
    [date],
  );
}

export async function addDrafts(
  date: string,
  meal: MealSlot,
  drafts: FoodDraft[],
  source: FoodSource,
): Promise<void> {
  const groupId = drafts.length > 1 ? uid() : null;
  const now = Date.now();
  const stmts: Stmt[] = drafts
    .filter((d) => d.qty > 0)
    .map((d, i) => ({
      sql: `INSERT INTO food_entries (${ENTRY_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        uid(), date, meal, d.name, d.qty, d.unit, d.kcal100, d.p100, d.c100, d.f100,
        source, d.hidden ? 1 : 0, groupId, now + i,
      ],
    }));
  await db.batch(stmts);
}

export async function updateEntry(e: FoodEntry): Promise<void> {
  await db.run(
    `UPDATE food_entries SET meal = ?, name = ?, qty = ?, unit = ?, kcal100 = ?, p100 = ?, c100 = ?, f100 = ?, date = ? WHERE id = ?`,
    [e.meal, e.name, e.qty, e.unit, e.kcal100, e.p100, e.c100, e.f100, e.date, e.id],
  );
}

export async function deleteEntry(id: string): Promise<void> {
  await db.run('DELETE FROM food_entries WHERE id = ?', [id]);
}

/** Restaure une entrée supprimée (annulation). */
export async function restoreEntry(e: FoodEntry): Promise<void> {
  await db.run(
    `INSERT OR REPLACE INTO food_entries (${ENTRY_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [e.id, e.date, e.meal, e.name, e.qty, e.unit, e.kcal100, e.p100, e.c100, e.f100, e.source, e.hidden, e.groupId, e.createdAt],
  );
}

/** Copie des entrées vers une date (et éventuellement un autre créneau). */
export async function copyEntries(entries: FoodEntry[], toDate: string, toMeal?: MealSlot): Promise<number> {
  const now = Date.now();
  const groupMap = new Map<string, string>();
  const stmts: Stmt[] = entries.map((e, i) => {
    let gid: string | null = null;
    if (e.groupId) {
      if (!groupMap.has(e.groupId)) groupMap.set(e.groupId, uid());
      gid = groupMap.get(e.groupId)!;
    }
    return {
      sql: `INSERT INTO food_entries (${ENTRY_COLS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        uid(), toDate, toMeal ?? e.meal, e.name, e.qty, e.unit, e.kcal100, e.p100, e.c100, e.f100,
        'copy', e.hidden, gid, now + i,
      ],
    };
  });
  await db.batch(stmts);
  return stmts.length;
}

export async function getDayTotals(date: string): Promise<DayTotals> {
  const rows = await getTotalsRange(date, date);
  return rows[0] ?? { date, kcal: 0, protein: 0, carbs: 0, fat: 0, entries: 0 };
}

/** Totaux journaliers sur une plage (seulement les jours ayant des entrées). */
export async function getTotalsRange(from: string, to: string): Promise<DayTotals[]> {
  const rows = await db.query<DayTotals>(
    `SELECT date,
            SUM(kcal100 * qty / 100.0) AS kcal,
            SUM(p100 * qty / 100.0) AS protein,
            SUM(c100 * qty / 100.0) AS carbs,
            SUM(f100 * qty / 100.0) AS fat,
            COUNT(*) AS entries
     FROM food_entries WHERE date >= ? AND date <= ?
     GROUP BY date ORDER BY date ASC`,
    [from, to],
  );
  return rows.map((r) => ({
    date: r.date,
    kcal: Number(r.kcal) || 0,
    protein: Number(r.protein) || 0,
    carbs: Number(r.carbs) || 0,
    fat: Number(r.fat) || 0,
    entries: Number(r.entries) || 0,
  }));
}

/** Aliments récents distincts (pour ré-ajout rapide). */
export async function getRecentFoods(limit = 30, search = ''): Promise<FoodEntry[]> {
  const like = `%${search.trim()}%`;
  return db.query<FoodEntry>(
    `SELECT ${ENTRY_COLS} FROM food_entries
     WHERE id IN (
       SELECT id FROM food_entries f1
       WHERE createdAt = (SELECT MAX(createdAt) FROM food_entries f2 WHERE f2.name = f1.name)
     ) AND name LIKE ?
     ORDER BY createdAt DESC LIMIT ?`,
    [like, limit],
  );
}

// ─── Favoris ────────────────────────────────────────────────────────────────

interface FavRow {
  id: string;
  name: string;
  items: string;
  useCount: number;
  lastUsed: number | null;
  createdAt: number;
}

export async function getFavorites(): Promise<Favorite[]> {
  const rows = await db.query<FavRow>(
    'SELECT * FROM favorites ORDER BY useCount DESC, COALESCE(lastUsed, createdAt) DESC',
  );
  return rows.map((r) => {
    let items: FoodDraft[] = [];
    try {
      items = (JSON.parse(r.items) as Partial<FoodDraft>[]).map((i) => makeDraft(i));
    } catch {
      items = [];
    }
    return { ...r, items };
  });
}

export async function saveFavorite(name: string, items: FoodDraft[]): Promise<void> {
  await db.run('INSERT INTO favorites (id, name, items, useCount, lastUsed, createdAt) VALUES (?, ?, ?, 0, NULL, ?)', [
    uid(),
    name.trim() || items[0]?.name || 'Favori',
    JSON.stringify(items.map(({ confidence: _c, ...rest }) => rest)),
    Date.now(),
  ]);
}

export async function updateFavorite(f: Favorite): Promise<void> {
  await db.run('UPDATE favorites SET name = ?, items = ? WHERE id = ?', [f.name, JSON.stringify(f.items), f.id]);
}

export async function touchFavorite(id: string): Promise<void> {
  await db.run('UPDATE favorites SET useCount = useCount + 1, lastUsed = ? WHERE id = ?', [Date.now(), id]);
}

export async function deleteFavorite(id: string): Promise<void> {
  await db.run('DELETE FROM favorites WHERE id = ?', [id]);
}

// ─── Habitudes (eau, créatine) ──────────────────────────────────────────────

export async function getHabits(date: string): Promise<Habits> {
  const row = await db.first<Habits>('SELECT date, waterMl, creatine FROM habits WHERE date = ?', [date]);
  return row ?? { date, waterMl: 0, creatine: 0 };
}

export async function getHabitsRange(from: string, to: string): Promise<Habits[]> {
  return db.query<Habits>('SELECT date, waterMl, creatine FROM habits WHERE date >= ? AND date <= ? ORDER BY date', [
    from,
    to,
  ]);
}

export async function addWater(date: string, deltaMl: number): Promise<void> {
  await db.run(
    `INSERT INTO habits (date, waterMl, creatine) VALUES (?, MAX(0, ?), 0)
     ON CONFLICT(date) DO UPDATE SET waterMl = MAX(0, waterMl + ?)`,
    [date, deltaMl, deltaMl],
  );
}

export async function setCreatine(date: string, taken: boolean): Promise<void> {
  await db.run(
    `INSERT INTO habits (date, waterMl, creatine) VALUES (?, 0, ?)
     ON CONFLICT(date) DO UPDATE SET creatine = ?`,
    [date, taken ? 1 : 0, taken ? 1 : 0],
  );
}

/** Série de jours consécutifs avec créatine prise (jusqu'à aujourd'hui inclus ou hier). */
export async function getCreatineStreak(today: string): Promise<number> {
  const rows = await db.query<{ date: string }>(
    'SELECT date FROM habits WHERE creatine = 1 AND date <= ? ORDER BY date DESC LIMIT 400',
    [today],
  );
  const set = new Set(rows.map((r) => r.date));
  let streak = 0;
  const d = new Date();
  if (!set.has(today)) d.setDate(d.getDate() - 1);
  for (;;) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!set.has(k)) break;
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}
