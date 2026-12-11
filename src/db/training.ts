import { db, type Stmt } from './driver';
import { uid } from '../lib/id';
import { todayKey } from '../lib/dates';
import type { Exercise, Muscle, Template, TemplateExercise, Workout, WorkoutSet } from '../types';

// ─── Exercices ──────────────────────────────────────────────────────────────

interface ExRow extends Omit<Exercise, 'secondary'> {
  secondary: string;
}
const parseEx = (r: ExRow): Exercise => {
  let secondary: Muscle[] = [];
  try {
    secondary = JSON.parse(r.secondary) as Muscle[];
  } catch {
    secondary = [];
  }
  return { ...r, secondary };
};

export async function getExercises(includeArchived = false): Promise<Exercise[]> {
  const rows = await db.query<ExRow>(
    `SELECT * FROM exercises ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY name COLLATE NOCASE`,
  );
  return rows.map(parseEx);
}

export async function getExercise(id: string): Promise<Exercise | null> {
  const r = await db.first<ExRow>('SELECT * FROM exercises WHERE id = ?', [id]);
  return r ? parseEx(r) : null;
}

export async function saveExercise(e: { id?: string; name: string; primaryMuscle: Muscle; secondary: Muscle[] }) {
  const id = e.id ?? uid();
  await db.run(
    `INSERT INTO exercises (id, name, primaryMuscle, secondary, archived, createdAt) VALUES (?, ?, ?, ?, 0, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, primaryMuscle = excluded.primaryMuscle, secondary = excluded.secondary`,
    [id, e.name.trim(), e.primaryMuscle, JSON.stringify(e.secondary.filter((m) => m !== e.primaryMuscle)), Date.now()],
  );
  return id;
}

export async function archiveExercise(id: string, archived: boolean) {
  await db.run('UPDATE exercises SET archived = ? WHERE id = ?', [archived ? 1 : 0, id]);
}

// ─── Séances types ──────────────────────────────────────────────────────────

export interface TemplateWithExercises extends Template {
  items: (TemplateExercise & { exercise: Exercise })[];
}

export async function getTemplates(): Promise<TemplateWithExercises[]> {
  const [tpls, items, exs] = await Promise.all([
    db.query<Template>('SELECT * FROM templates ORDER BY position, createdAt'),
    db.query<TemplateExercise>('SELECT * FROM template_exercises ORDER BY position'),
    getExercises(true),
  ]);
  const exMap = new Map(exs.map((e) => [e.id, e]));
  return tpls.map((t) => ({
    ...t,
    items: items
      .filter((i) => i.templateId === t.id && exMap.has(i.exerciseId))
      .map((i) => ({ ...i, exercise: exMap.get(i.exerciseId)! })),
  }));
}

export async function saveTemplate(
  t: { id?: string; name: string },
  items: { exerciseId: string; sets: number; reps: number; restSec: number }[],
): Promise<string> {
  const id = t.id ?? uid();
  const pos = await db.first<{ n: number }>('SELECT COALESCE(MAX(position), -1) + 1 AS n FROM templates');
  const stmts: Stmt[] = [
    {
      sql: `INSERT INTO templates (id, name, position, createdAt) VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET name = excluded.name`,
      params: [id, t.name.trim() || 'Séance', Number(pos?.n ?? 0), Date.now()],
    },
    { sql: 'DELETE FROM template_exercises WHERE templateId = ?', params: [id] },
    ...items.map((it, i) => ({
      sql: 'INSERT INTO template_exercises (id, templateId, exerciseId, position, sets, reps, restSec) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [uid(), id, it.exerciseId, i, it.sets, it.reps, it.restSec],
    })),
  ];
  await db.batch(stmts);
  return id;
}

export async function deleteTemplate(id: string) {
  await db.batch([
    { sql: 'DELETE FROM template_exercises WHERE templateId = ?', params: [id] },
    { sql: 'DELETE FROM templates WHERE id = ?', params: [id] },
  ]);
}

// ─── Séances réalisées ──────────────────────────────────────────────────────

export async function getWorkout(id: string): Promise<Workout | null> {
  return db.first<Workout>('SELECT * FROM workouts WHERE id = ?', [id]);
}

export async function getWorkoutSets(workoutId: string): Promise<WorkoutSet[]> {
  return db.query<WorkoutSet>('SELECT * FROM workout_sets WHERE workoutId = ? ORDER BY exOrder, setIndex', [workoutId]);
}

export interface WorkoutSummary extends Workout {
  setsDone: number;
  tonnage: number;
  prs: number;
}

export async function getWorkoutHistory(limit = 60): Promise<WorkoutSummary[]> {
  const rows = await db.query<WorkoutSummary>(
    `SELECT w.*,
       COALESCE(SUM(CASE WHEN s.done = 1 THEN 1 ELSE 0 END), 0) AS setsDone,
       COALESCE(SUM(CASE WHEN s.done = 1 THEN COALESCE(s.weight, 0) * COALESCE(s.reps, 0) ELSE 0 END), 0) AS tonnage,
       COALESCE(SUM(CASE WHEN s.done = 1 AND s.isPr = 1 THEN 1 ELSE 0 END), 0) AS prs
     FROM workouts w LEFT JOIN workout_sets s ON s.workoutId = w.id
     GROUP BY w.id ORDER BY w.startedAt DESC LIMIT ?`,
    [limit],
  );
  return rows.map((r) => ({ ...r, setsDone: Number(r.setsDone), tonnage: Number(r.tonnage), prs: Number(r.prs) }));
}

export async function getWorkoutsByDateRange(from: string, to: string): Promise<Workout[]> {
  return db.query<Workout>('SELECT * FROM workouts WHERE date >= ? AND date <= ? ORDER BY startedAt', [from, to]);
}

/** Démarre une séance à partir d'un modèle (pré-remplie avec la dernière performance). */
export async function startWorkout(tpl: TemplateWithExercises | null, date = todayKey()): Promise<string> {
  const id = uid();
  const now = Date.now();
  const stmts: Stmt[] = [
    {
      sql: 'INSERT INTO workouts (id, date, templateId, name, startedAt, endedAt, note) VALUES (?, ?, ?, ?, ?, NULL, NULL)',
      params: [id, date, tpl?.id ?? null, tpl?.name ?? 'Séance libre', now],
    },
  ];
  if (tpl) {
    for (const [order, item] of tpl.items.entries()) {
      const prev = await getLastPerformance(item.exerciseId, id);
      for (let s = 0; s < item.sets; s++) {
        const p = prev?.sets[s] ?? prev?.sets[prev.sets.length - 1];
        stmts.push({
          sql: `INSERT INTO workout_sets (id, workoutId, exerciseId, exOrder, setIndex, weight, reps, rir, done, doneAt, isPr, restSec)
                VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, NULL, 0, ?)`,
          params: [uid(), id, item.exerciseId, order, s, p?.weight ?? null, p?.reps ?? item.reps, item.restSec],
        });
      }
    }
  }
  await db.batch(stmts);
  return id;
}

export async function addExerciseToWorkout(workoutId: string, exerciseId: string, restSec: number, sets = 3) {
  const row = await db.first<{ n: number }>(
    'SELECT COALESCE(MAX(exOrder), -1) + 1 AS n FROM workout_sets WHERE workoutId = ?',
    [workoutId],
  );
  const order = Number(row?.n ?? 0);
  const prev = await getLastPerformance(exerciseId, workoutId);
  const stmts: Stmt[] = [];
  for (let s = 0; s < sets; s++) {
    const p = prev?.sets[s] ?? prev?.sets[prev.sets.length - 1];
    stmts.push({
      sql: `INSERT INTO workout_sets (id, workoutId, exerciseId, exOrder, setIndex, weight, reps, rir, done, doneAt, isPr, restSec)
            VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, NULL, 0, ?)`,
      params: [uid(), workoutId, exerciseId, order, s, p?.weight ?? null, p?.reps ?? 10, restSec],
    });
  }
  await db.batch(stmts);
}

export async function addSet(workoutId: string, exerciseId: string, exOrder: number, from?: WorkoutSet) {
  const row = await db.first<{ n: number }>(
    'SELECT COALESCE(MAX(setIndex), -1) + 1 AS n FROM workout_sets WHERE workoutId = ? AND exerciseId = ? AND exOrder = ?',
    [workoutId, exerciseId, exOrder],
  );
  await db.run(
    `INSERT INTO workout_sets (id, workoutId, exerciseId, exOrder, setIndex, weight, reps, rir, done, doneAt, isPr, restSec)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 0, ?)`,
    [uid(), workoutId, exerciseId, exOrder, Number(row?.n ?? 0), from?.weight ?? null, from?.reps ?? null, from?.rir ?? null, from?.restSec ?? 120],
  );
}

export async function updateSet(s: WorkoutSet) {
  await db.run(
    'UPDATE workout_sets SET weight = ?, reps = ?, rir = ?, done = ?, doneAt = ?, isPr = ?, restSec = ? WHERE id = ?',
    [s.weight, s.reps, s.rir, s.done, s.doneAt, s.isPr, s.restSec, s.id],
  );
}

export async function deleteSet(id: string) {
  await db.run('DELETE FROM workout_sets WHERE id = ?', [id]);
}

export async function removeExerciseFromWorkout(workoutId: string, exerciseId: string, exOrder: number) {
  await db.run('DELETE FROM workout_sets WHERE workoutId = ? AND exerciseId = ? AND exOrder = ?', [
    workoutId,
    exerciseId,
    exOrder,
  ]);
}

export async function finishWorkout(id: string, note: string | null) {
  await db.batch([
    { sql: 'DELETE FROM workout_sets WHERE workoutId = ? AND done = 0 AND weight IS NULL AND reps IS NULL', params: [id] },
    { sql: 'UPDATE workouts SET endedAt = ?, note = ? WHERE id = ?', params: [Date.now(), note, id] },
  ]);
}

export async function updateWorkoutMeta(id: string, name: string, date: string, note: string | null) {
  await db.run('UPDATE workouts SET name = ?, date = ?, note = ? WHERE id = ?', [name, date, note, id]);
}

export async function deleteWorkout(id: string) {
  await db.batch([
    { sql: 'DELETE FROM workout_sets WHERE workoutId = ?', params: [id] },
    { sql: 'DELETE FROM workouts WHERE id = ?', params: [id] },
  ]);
}

// ─── Historique par exercice ────────────────────────────────────────────────

export interface Performance {
  workoutId: string;
  date: string;
  startedAt: number;
  sets: { weight: number | null; reps: number | null; rir: number | null }[];
}

/** Dernière séance (terminée ou non, hors séance courante) contenant cet exercice avec des séries validées. */
export async function getLastPerformance(
  exerciseId: string,
  excludeWorkoutId?: string,
  beforeTs = Number.MAX_SAFE_INTEGER,
): Promise<Performance | null> {
  const w = await db.first<{ id: string; date: string; startedAt: number }>(
    `SELECT w.id, w.date, w.startedAt FROM workouts w
     WHERE w.id != ? AND w.startedAt < ?
       AND EXISTS (SELECT 1 FROM workout_sets s WHERE s.workoutId = w.id AND s.exerciseId = ? AND s.done = 1)
     ORDER BY w.startedAt DESC LIMIT 1`,
    [excludeWorkoutId ?? '', beforeTs, exerciseId],
  );
  if (!w) return null;
  const sets = await db.query<{ weight: number | null; reps: number | null; rir: number | null }>(
    'SELECT weight, reps, rir FROM workout_sets WHERE workoutId = ? AND exerciseId = ? AND done = 1 ORDER BY exOrder, setIndex',
    [w.id, exerciseId],
  );
  return { workoutId: w.id, date: w.date, startedAt: w.startedAt, sets };
}

export interface SetWithContext extends WorkoutSet {
  date: string;
  startedAt: number;
}

/** Toutes les séries validées d'un exercice (pour graphiques et records). */
export async function getExerciseSets(exerciseId: string): Promise<SetWithContext[]> {
  return db.query<SetWithContext>(
    `SELECT s.*, w.date AS date, w.startedAt AS startedAt FROM workout_sets s
     JOIN workouts w ON w.id = s.workoutId
     WHERE s.exerciseId = ? AND s.done = 1 ORDER BY w.startedAt, s.setIndex`,
    [exerciseId],
  );
}

/** Séries validées sur une période, avec infos d'exercice (moteur de récupération, statistiques). */
export interface SetForAnalysis {
  workoutId: string;
  exerciseId: string;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  doneAt: number | null;
  startedAt: number;
  endedAt: number | null;
  date: string;
  primaryMuscle: Muscle;
  secondary: string;
}

export async function getSetsSince(sinceTs: number): Promise<SetForAnalysis[]> {
  return db.query<SetForAnalysis>(
    `SELECT s.workoutId, s.exerciseId, s.weight, s.reps, s.rir, s.doneAt,
            w.startedAt, w.endedAt, w.date, e.primaryMuscle, e.secondary
     FROM workout_sets s
     JOIN workouts w ON w.id = s.workoutId
     JOIN exercises e ON e.id = s.exerciseId
     WHERE s.done = 1 AND w.startedAt >= ?
     ORDER BY w.startedAt`,
    [sinceTs],
  );
}

/** Meilleur e1RM historique (hors séance donnée) pour la détection de PR. */
export async function getBestBefore(exerciseId: string, excludeWorkoutId: string, beforeTs = Number.MAX_SAFE_INTEGER) {
  return db.query<{ weight: number | null; reps: number | null; rir: number | null }>(
    `SELECT s.weight, s.reps, s.rir FROM workout_sets s
     JOIN workouts w ON w.id = s.workoutId
     WHERE s.exerciseId = ? AND s.done = 1 AND s.workoutId != ? AND w.startedAt < ?`,
    [exerciseId, excludeWorkoutId, beforeTs],
  );
}
