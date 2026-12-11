import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import { isNative } from '../lib/platform';

/**
 * Couche d'accès SQLite unique.
 * - Android : vraie base SQLite native dans le stockage interne privé de l'app
 *   (/data/data/com.macroai.app/databases/macroaiSQLite.db) via @capacitor-community/sqlite.
 * - Navigateur / web app iPhone : sql.js (SQLite compilé en WebAssembly), base enregistrée dans IndexedDB.
 *   Le même SQL tourne partout.
 */

export type SqlParam = string | number | null;
export interface Stmt {
  sql: string;
  params?: unknown[];
}

interface Driver {
  exec(sql: string): Promise<void>;
  run(sql: string, params: SqlParam[]): Promise<void>;
  query<T>(sql: string, params: SqlParam[]): Promise<T[]>;
  batch(stmts: { sql: string; params: SqlParam[] }[]): Promise<void>;
}

const DB_NAME = 'macroai';

function sanitize(params: unknown[] = []): SqlParam[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'number') return Number.isFinite(p) ? p : null;
    if (typeof p === 'string') return p;
    return JSON.stringify(p);
  });
}

// ─── Driver natif ───────────────────────────────────────────────────────────
async function createNativeDriver(): Promise<Driver> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  const consistency = await sqlite.checkConnectionsConsistency().catch(() => ({ result: false }));
  const exists = (await sqlite.isConnection(DB_NAME, false)).result;
  let db: SQLiteDBConnection;
  if (consistency.result && exists) {
    db = await sqlite.retrieveConnection(DB_NAME, false);
  } else {
    db = await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
  }
  await db.open();
  await db.execute('PRAGMA foreign_keys = ON;', false);

  return {
    async exec(sql) {
      await db.execute(sql, true);
    },
    async run(sql, params) {
      await db.run(sql, params, false);
    },
    async query<T>(sql: string, params: SqlParam[]) {
      const res = await db.query(sql, params);
      return (res.values ?? []) as T[];
    },
    async batch(stmts) {
      if (!stmts.length) return;
      await db.executeSet(
        stmts.map((s) => ({ statement: s.sql, values: s.params })),
        true,
      );
    },
  };
}

// ─── Driver web (navigateur / web app iPhone) ───────────────────────────────
// SQLite compilé en WebAssembly (sql.js). Le fichier de base complet est enregistré dans IndexedDB
// après chaque écriture (différé de 400 ms) et immédiatement quand l'app passe en arrière-plan.
async function createWebDriver(): Promise<Driver> {
  const [{ default: initSqlJs }, { default: wasmUrl }, { idb, requestPersistentStorage }] = await Promise.all([
    import('sql.js'),
    import('sql.js/dist/sql-wasm-browser.wasm?url'),
    import('../lib/idb'),
  ]);
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  void requestPersistentStorage();

  let db: import('sql.js').Database;
  let saved: Uint8Array | undefined;
  try {
    saved = await idb.get<Uint8Array>('kv', 'sqlite');
  } catch {
    saved = undefined;
  }
  if (!saved) {
    // Ancienne version de développement (localStorage) : migration unique
    try {
      const legacy = localStorage.getItem('macroai-dev-db');
      if (legacy) saved = Uint8Array.from(atob(legacy), (c) => c.charCodeAt(0));
    } catch {
      /* rien à migrer */
    }
  }
  db = saved ? new SQL.Database(saved) : new SQL.Database();

  let timer: ReturnType<typeof setTimeout> | null = null;
  let dirty = false;
  const saveNow = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!dirty) return;
    dirty = false;
    try {
      await idb.put('kv', 'sqlite', db.export());
    } catch (e) {
      dirty = true;
      console.error('Sauvegarde IndexedDB impossible', e);
    }
  };
  const persist = () => {
    dirty = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void saveNow(), 400);
  };
  // iOS peut fermer une web app sans prévenir : on écrit dès qu'elle passe en arrière-plan
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void saveNow();
  });
  window.addEventListener('pagehide', () => void saveNow());

  db.exec('PRAGMA foreign_keys = ON;');
  return {
    async exec(sql) {
      db.exec(sql);
      persist();
    },
    async run(sql, params) {
      db.run(sql, params);
      persist();
    },
    async query<T>(sql: string, params: SqlParam[]) {
      const stmt = db.prepare(sql);
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) rows.push(stmt.getAsObject() as T);
      stmt.free();
      return rows;
    },
    async batch(stmts) {
      db.exec('BEGIN');
      try {
        for (const s of stmts) db.run(s.sql, s.params);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      persist();
    },
  };
}

// ─── File d'attente : toutes les opérations sont sérialisées ────────────────
let driver: Driver | null = null;
let chain: Promise<unknown> = Promise.resolve();

function enqueue<T>(fn: (d: Driver) => Promise<T>): Promise<T> {
  const next = chain.then(() => {
    if (!driver) throw new Error('Base de données non initialisée');
    return fn(driver);
  });
  chain = next.catch(() => undefined);
  return next;
}

export async function openDriver(): Promise<void> {
  if (driver) return;
  driver = isNative ? await createNativeDriver() : await createWebDriver();
}

export const db = {
  exec: (sql: string) => enqueue((d) => d.exec(sql)),
  run: (sql: string, params: unknown[] = []) => enqueue((d) => d.run(sql, sanitize(params))),
  query: <T>(sql: string, params: unknown[] = []) => enqueue((d) => d.query<T>(sql, sanitize(params))),
  first: async <T>(sql: string, params: unknown[] = []) => {
    const rows = await enqueue((d) => d.query<T>(sql, sanitize(params)));
    return rows[0] ?? null;
  },
  batch: (stmts: Stmt[]) =>
    enqueue((d) => d.batch(stmts.map((s) => ({ sql: s.sql, params: sanitize(s.params) })))),
};
