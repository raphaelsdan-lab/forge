import { db } from './driver';

/**
 * Migrations versionnées. Chaque entrée est appliquée une seule fois, dans l'ordre.
 * Ne JAMAIS modifier une migration publiée : en ajouter une nouvelle à la fin.
 * Les colonnes sont en camelCase pour correspondre 1:1 aux types TypeScript.
 */
const MIGRATIONS: string[] = [
  // v1 — schéma initial
  `
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS food_entries (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    meal TEXT NOT NULL,
    name TEXT NOT NULL,
    qty REAL NOT NULL,
    unit TEXT NOT NULL DEFAULT 'g',
    kcal100 REAL NOT NULL DEFAULT 0,
    p100 REAL NOT NULL DEFAULT 0,
    c100 REAL NOT NULL DEFAULT 0,
    f100 REAL NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual',
    hidden INTEGER NOT NULL DEFAULT 0,
    groupId TEXT,
    createdAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_food_date ON food_entries(date);
  CREATE INDEX IF NOT EXISTS idx_food_name ON food_entries(name);

  CREATE TABLE IF NOT EXISTS favorites (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    items TEXT NOT NULL,
    useCount INTEGER NOT NULL DEFAULT 0,
    lastUsed INTEGER,
    createdAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS habits (
    date TEXT PRIMARY KEY NOT NULL,
    waterMl INTEGER NOT NULL DEFAULT 0,
    creatine INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS containers (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'plate',
    circumferenceCm REAL NOT NULL,
    depthCm REAL,
    createdAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    barcode TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    brand TEXT,
    kcal100 REAL NOT NULL DEFAULT 0,
    p100 REAL NOT NULL DEFAULT 0,
    c100 REAL NOT NULL DEFAULT 0,
    f100 REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'g',
    servingQty REAL,
    imageUrl TEXT,
    fetchedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ai_usage (
    date TEXT NOT NULL,
    model TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    exhausted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (date, model)
  );

  CREATE TABLE IF NOT EXISTS exercises (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    primaryMuscle TEXT NOT NULL,
    secondary TEXT NOT NULL DEFAULT '[]',
    archived INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS template_exercises (
    id TEXT PRIMARY KEY NOT NULL,
    templateId TEXT NOT NULL,
    exerciseId TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    sets INTEGER NOT NULL DEFAULT 3,
    reps INTEGER NOT NULL DEFAULT 10,
    restSec INTEGER NOT NULL DEFAULT 120
  );
  CREATE INDEX IF NOT EXISTS idx_tplex_tpl ON template_exercises(templateId);

  CREATE TABLE IF NOT EXISTS workouts (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    templateId TEXT,
    name TEXT NOT NULL,
    startedAt INTEGER NOT NULL,
    endedAt INTEGER,
    note TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_workouts_date ON workouts(date);

  CREATE TABLE IF NOT EXISTS workout_sets (
    id TEXT PRIMARY KEY NOT NULL,
    workoutId TEXT NOT NULL,
    exerciseId TEXT NOT NULL,
    exOrder INTEGER NOT NULL DEFAULT 0,
    setIndex INTEGER NOT NULL DEFAULT 0,
    weight REAL,
    reps INTEGER,
    rir INTEGER,
    done INTEGER NOT NULL DEFAULT 0,
    doneAt INTEGER,
    isPr INTEGER NOT NULL DEFAULT 0,
    restSec INTEGER NOT NULL DEFAULT 120
  );
  CREATE INDEX IF NOT EXISTS idx_sets_workout ON workout_sets(workoutId);
  CREATE INDEX IF NOT EXISTS idx_sets_exercise ON workout_sets(exerciseId);

  CREATE TABLE IF NOT EXISTS sleep_logs (
    date TEXT PRIMARY KEY NOT NULL,
    bedAt INTEGER NOT NULL,
    wakeAt INTEGER NOT NULL,
    quality INTEGER NOT NULL DEFAULT 3,
    deepMin INTEGER,
    remMin INTEGER,
    awakeMin INTEGER,
    watchScore INTEGER,
    note TEXT
  );

  CREATE TABLE IF NOT EXISTS body_weight (
    date TEXT PRIMARY KEY NOT NULL,
    kg REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS progress_photos (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    pose TEXT NOT NULL DEFAULT 'front',
    ref TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS muscle_recovery (
    muscle TEXT PRIMARY KEY NOT NULL,
    pct REAL NOT NULL DEFAULT 100,
    readyAt INTEGER,
    lastTrainedAt INTEGER,
    updatedAt INTEGER NOT NULL,
    factors TEXT NOT NULL DEFAULT '{}'
  );
  `,
  // v2 — contenance du produit entier (scan code-barres : « canette entière », « la moitié »…)
  `ALTER TABLE products ADD COLUMN packageQty REAL;`,
  // v3 — séances de cardio (tapis incliné, vélo, montre…)
  `
  CREATE TABLE IF NOT EXISTS cardio_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    type TEXT NOT NULL,
    durationMin REAL NOT NULL,
    speedKmh REAL,
    inclinePct REAL,
    kcal REAL NOT NULL DEFAULT 0,
    kcalSource TEXT NOT NULL DEFAULT 'estimate',
    avgHr INTEGER,
    note TEXT,
    createdAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_cardio_date ON cardio_sessions(date);
  `,
];

/** Tables exportées dans les sauvegardes, dans l'ordre de restauration. */
export const BACKUP_TABLES = [
  'settings',
  'food_entries',
  'favorites',
  'habits',
  'containers',
  'products',
  'ai_usage',
  'exercises',
  'templates',
  'template_exercises',
  'workouts',
  'workout_sets',
  'sleep_logs',
  'body_weight',
  'progress_photos',
  'muscle_recovery',
  'cardio_sessions',
] as const;

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(): Promise<{ fresh: boolean }> {
  await db.exec(`CREATE TABLE IF NOT EXISTS _meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`);
  const row = await db.first<{ value: string }>(`SELECT value FROM _meta WHERE key = 'schema_version'`);
  const current = row ? Number(row.value) : 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    await db.exec(MIGRATIONS[v]);
    await db.run(`INSERT OR REPLACE INTO _meta (key, value) VALUES ('schema_version', ?)`, [String(v + 1)]);
  }
  return { fresh: current === 0 };
}
