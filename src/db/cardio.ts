import { db } from './driver';
import { uid } from '../lib/id';
import type { CardioSession } from '../types';

export async function getCardioRange(from: string, to: string): Promise<CardioSession[]> {
  return db.query<CardioSession>('SELECT * FROM cardio_sessions WHERE date >= ? AND date <= ? ORDER BY date DESC, createdAt DESC', [from, to]);
}

export async function getRecentCardio(limit = 40): Promise<CardioSession[]> {
  return db.query<CardioSession>('SELECT * FROM cardio_sessions ORDER BY date DESC, createdAt DESC LIMIT ?', [limit]);
}

/** Calories de cardio par jour sur une plage (pour le budget et le calendrier). */
export async function getCardioKcalByDate(from: string, to: string): Promise<Map<string, number>> {
  const rows = await db.query<{ date: string; kcal: number }>(
    'SELECT date, SUM(kcal) AS kcal FROM cardio_sessions WHERE date >= ? AND date <= ? GROUP BY date',
    [from, to],
  );
  return new Map(rows.map((r) => [r.date, Number(r.kcal) || 0]));
}

export async function saveCardio(c: Omit<CardioSession, 'id' | 'createdAt'> & { id?: string }): Promise<string> {
  const id = c.id ?? uid();
  await db.run(
    `INSERT INTO cardio_sessions (id, date, type, durationMin, speedKmh, inclinePct, kcal, kcalSource, avgHr, note, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET date = excluded.date, type = excluded.type, durationMin = excluded.durationMin,
       speedKmh = excluded.speedKmh, inclinePct = excluded.inclinePct, kcal = excluded.kcal, kcalSource = excluded.kcalSource,
       avgHr = excluded.avgHr, note = excluded.note`,
    [id, c.date, c.type, c.durationMin, c.speedKmh, c.inclinePct, c.kcal, c.kcalSource, c.avgHr, c.note, Date.now()],
  );
  return id;
}

export async function deleteCardio(id: string): Promise<void> {
  await db.run('DELETE FROM cardio_sessions WHERE id = ?', [id]);
}
