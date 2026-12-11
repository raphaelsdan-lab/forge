import { db } from './driver';
import { uid } from '../lib/id';
import type { BodyWeight, MuscleRecoveryRow, PhotoPose, ProgressPhoto, SleepLog } from '../types';

// ─── Sommeil ────────────────────────────────────────────────────────────────

export async function getSleep(date: string): Promise<SleepLog | null> {
  return db.first<SleepLog>('SELECT * FROM sleep_logs WHERE date = ?', [date]);
}

export async function getSleepRange(from: string, to: string): Promise<SleepLog[]> {
  return db.query<SleepLog>('SELECT * FROM sleep_logs WHERE date >= ? AND date <= ? ORDER BY date', [from, to]);
}

export async function getRecentSleep(limit = 30): Promise<SleepLog[]> {
  return db.query<SleepLog>('SELECT * FROM sleep_logs ORDER BY date DESC LIMIT ?', [limit]);
}

export async function saveSleep(s: SleepLog): Promise<void> {
  await db.run(
    `INSERT OR REPLACE INTO sleep_logs (date, bedAt, wakeAt, quality, deepMin, remMin, awakeMin, watchScore, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [s.date, s.bedAt, s.wakeAt, s.quality, s.deepMin, s.remMin, s.awakeMin, s.watchScore, s.note],
  );
}

export async function deleteSleep(date: string): Promise<void> {
  await db.run('DELETE FROM sleep_logs WHERE date = ?', [date]);
}

// ─── Poids ──────────────────────────────────────────────────────────────────

export async function getWeights(from: string, to: string): Promise<BodyWeight[]> {
  return db.query<BodyWeight>('SELECT * FROM body_weight WHERE date >= ? AND date <= ? ORDER BY date', [from, to]);
}

export async function getLatestWeights(limit = 60): Promise<BodyWeight[]> {
  return db.query<BodyWeight>('SELECT * FROM body_weight ORDER BY date DESC LIMIT ?', [limit]);
}

export async function saveWeight(date: string, kg: number): Promise<void> {
  await db.run('INSERT OR REPLACE INTO body_weight (date, kg) VALUES (?, ?)', [date, kg]);
}

export async function deleteWeight(date: string): Promise<void> {
  await db.run('DELETE FROM body_weight WHERE date = ?', [date]);
}

// ─── Photos de progression ──────────────────────────────────────────────────

export async function getPhotos(): Promise<ProgressPhoto[]> {
  return db.query<ProgressPhoto>('SELECT * FROM progress_photos ORDER BY date DESC, createdAt DESC');
}

export async function addPhoto(date: string, pose: PhotoPose, ref: string): Promise<string> {
  const id = uid();
  await db.run('INSERT INTO progress_photos (id, date, pose, ref, createdAt) VALUES (?, ?, ?, ?, ?)', [
    id,
    date,
    pose,
    ref,
    Date.now(),
  ]);
  return id;
}

export async function deletePhotoRow(id: string): Promise<void> {
  await db.run('DELETE FROM progress_photos WHERE id = ?', [id]);
}

// ─── Récupération musculaire persistée ──────────────────────────────────────

export async function getRecoveryRows(): Promise<MuscleRecoveryRow[]> {
  return db.query<MuscleRecoveryRow>('SELECT * FROM muscle_recovery');
}

export async function saveRecoveryRows(rows: MuscleRecoveryRow[]): Promise<void> {
  await db.batch(
    rows.map((r) => ({
      sql: `INSERT OR REPLACE INTO muscle_recovery (muscle, pct, readyAt, lastTrainedAt, updatedAt, factors)
            VALUES (?, ?, ?, ?, ?, ?)`,
      params: [r.muscle, r.pct, r.readyAt, r.lastTrainedAt, r.updatedAt, r.factors],
    })),
  );
}
