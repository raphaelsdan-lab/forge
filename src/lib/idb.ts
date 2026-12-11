/**
 * Mini-wrapper IndexedDB (sans dépendance) pour la version web / iPhone :
 * - « kv »     : la base SQLite complète (fichier binaire) ;
 * - « photos » : les photos de progression (Blob), hors de la base pour qu'elle reste légère.
 * IndexedDB est persistant (contrairement à localStorage limité à 5 Mo) et, pour une web app
 * ajoutée à l'écran d'accueil d'un iPhone, il n'est pas purgé automatiquement par Safari.
 */

const DB_NAME = 'forge';
const VERSION = 1;
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('photos')) d.createObjectStore('photos');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB indisponible'));
  });
  return dbp;
}

function tx<T>(store: 'kv' | 'photos', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const t = d.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error ?? req.error);
        t.onabort = () => reject(t.error ?? new Error('Transaction annulée'));
      }),
  );
}

export const idb = {
  get: <T>(store: 'kv' | 'photos', key: string) => tx<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>),
  put: (store: 'kv' | 'photos', key: string, value: unknown) => tx(store, 'readwrite', (s) => s.put(value, key)),
  del: (store: 'kv' | 'photos', key: string) => tx(store, 'readwrite', (s) => s.delete(key)),
};

/** Demande au navigateur de ne jamais effacer les données de l'app (stockage « persistant »). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
