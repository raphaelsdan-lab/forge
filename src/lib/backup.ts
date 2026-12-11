import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { db, type Stmt } from '../db/driver';
import { BACKUP_TABLES, SCHEMA_VERSION } from '../db/schema';
import { DEFAULT_SETTINGS } from '../db/settings';
import type { ProgressPhoto, Settings } from '../types';
import { isNative, errorMessage } from './platform';
import { nowStamp, todayKey } from './dates';
import { readPhotoBase64, writePhotoBase64 } from './files';

/**
 * Sauvegardes JSON complètes :
 * - automatique, une fois par jour (au lancement / retour dans l'app), dans Documents/Forge_Backups/
 *   → ce dossier public survit à une désinstallation de l'application ;
 * - manuelle depuis les réglages (avec ou sans photos), partageable vers Drive/mail ;
 * - import (remplacement complet) depuis n'importe quel fichier .json.
 * La clé API n'est jamais écrite dans les sauvegardes (fichier lisible par d'autres apps).
 */

export const BACKUP_DIR = 'Forge_Backups';
// Identifiant interne du format de sauvegarde (inchangé depuis la v1 pour rester compatible)
const APP_TAG = 'MacroAI';

export interface BackupFile {
  app: string;
  format: number;
  schemaVersion: number;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
  photos?: Record<string, string>; // ref → base64
}

export async function buildBackup(includePhotos: boolean): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  for (const t of BACKUP_TABLES) {
    tables[t] = await db.query<Record<string, unknown>>(`SELECT * FROM ${t}`);
  }
  // Retire la clé API des réglages exportés
  tables.settings = tables.settings.map((row) => {
    if (row.key !== 'app') return row;
    try {
      const s = JSON.parse(String(row.value)) as Settings;
      return { ...row, value: JSON.stringify({ ...s, apiKey: '' }) };
    } catch {
      return row;
    }
  });
  const file: BackupFile = {
    app: APP_TAG,
    format: 1,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    tables,
  };
  if (includePhotos) {
    file.photos = {};
    for (const p of tables.progress_photos as unknown as ProgressPhoto[]) {
      const b64 = await readPhotoBase64(p.ref);
      if (b64) file.photos[p.ref] = b64;
    }
  }
  return file;
}

async function ensureStoragePermission(): Promise<void> {
  if (!isNative) return;
  try {
    const p = await Filesystem.checkPermissions();
    if (p.publicStorage !== 'granted') await Filesystem.requestPermissions();
  } catch {
    /* Android 11+ : aucune permission nécessaire pour écrire nos propres fichiers dans Documents */
  }
}

async function writeToDocuments(filename: string, content: string): Promise<string> {
  if (!isNative) {
    const blob = new Blob([content], { type: 'application/json' });
    // iPhone : feuille de partage → « Enregistrer dans Fichiers » (iCloud Drive) ou envoi par mail/WhatsApp
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Sauvegarde Forge' });
        return filename;
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw new Error('Export annulé.');
      /* partage indisponible : téléchargement classique ci-dessous */
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return filename;
  }
  await ensureStoragePermission();
  await Filesystem.mkdir({ path: BACKUP_DIR, directory: Directory.Documents, recursive: true }).catch(() => undefined);
  const res = await Filesystem.writeFile({
    path: `${BACKUP_DIR}/${filename}`,
    data: content,
    directory: Directory.Documents,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  return res.uri;
}

async function pruneAutoBackups(keep: number): Promise<void> {
  if (!isNative) return;
  try {
    const { files } = await Filesystem.readdir({ path: BACKUP_DIR, directory: Directory.Documents });
    const autos = files
      .map((f) => f.name)
      .filter((n) => n.startsWith('forge-auto-') && n.endsWith('.json'))
      .sort()
      .reverse();
    for (const name of autos.slice(Math.max(1, keep))) {
      await Filesystem.deleteFile({ path: `${BACKUP_DIR}/${name}`, directory: Directory.Documents }).catch(() => undefined);
    }
  } catch {
    /* dossier absent : rien à nettoyer */
  }
}

/**
 * Sauvegarde automatique quotidienne silencieuse.
 * Renvoie les réglages mis à jour (date de dernière sauvegarde / erreur) ou null si rien à faire.
 */
export async function runAutoBackupIfDue(s: Settings): Promise<Partial<Settings> | null> {
  const today = todayKey();
  if (!s.autoBackup || !isNative || s.lastAutoBackup === today) return null;
  // Rien à sauvegarder lors du tout premier lancement
  const any = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM food_entries');
  const anyW = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM workouts');
  if (!Number(any?.n) && !Number(anyW?.n)) return null;
  try {
    const data = await buildBackup(false);
    await writeToDocuments(`forge-auto-${today}.json`, JSON.stringify(data));
    await pruneAutoBackups(s.backupKeep);
    return { lastAutoBackup: today, lastBackupError: null };
  } catch (e) {
    return { lastBackupError: `${today} : ${errorMessage(e)}` };
  }
}

export async function exportBackup(includePhotos: boolean): Promise<{ uri: string; filename: string; bytes: number }> {
  const data = await buildBackup(includePhotos);
  const json = JSON.stringify(data);
  const filename = `forge-export-${nowStamp()}${includePhotos ? '-photos' : ''}.json`;
  const uri = await writeToDocuments(filename, json);
  return { uri, filename, bytes: json.length };
}

export async function shareBackup(uri: string): Promise<void> {
  if (!isNative) return;
  await Share.share({ title: 'Sauvegarde Forge', files: [uri], dialogTitle: 'Envoyer la sauvegarde vers…' });
}

export interface ImportSummary {
  entries: number;
  workouts: number;
  days: number;
  photos: number;
}

/** Remplace TOUTES les données par celles du fichier (la clé API actuelle est conservée). */
export async function importBackup(text: string, currentApiKey: string): Promise<ImportSummary> {
  let data: BackupFile;
  try {
    data = JSON.parse(text) as BackupFile;
  } catch {
    throw new Error("Ce fichier n'est pas un JSON valide.");
  }
  if (!data || data.app !== APP_TAG || typeof data.tables !== 'object') {
    throw new Error("Ce fichier n'est pas une sauvegarde Forge.");
  }
  if ((data.schemaVersion ?? 1) > SCHEMA_VERSION) {
    throw new Error("Sauvegarde créée par une version plus récente de l'app. Mets l'application à jour.");
  }

  const stmts: Stmt[] = [];
  const hasPhotos = !!data.photos && Object.keys(data.photos).length > 0;

  for (const table of BACKUP_TABLES) {
    const rows = data.tables[table];
    if (!Array.isArray(rows)) continue;
    // Sans photos dans le fichier, on conserve les photos présentes sur le téléphone
    if (table === 'progress_photos' && !hasPhotos) continue;
    const cols = (await db.query<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name);
    stmts.push({ sql: `DELETE FROM ${table}` });
    for (const row of rows) {
      let r = row;
      if (table === 'settings' && row.key === 'app') {
        try {
          const s = { ...DEFAULT_SETTINGS, ...(JSON.parse(String(row.value)) as Partial<Settings>) };
          s.apiKey = s.apiKey || currentApiKey;
          s.activeWorkoutId = null;
          r = { ...row, value: JSON.stringify(s) };
        } catch {
          continue;
        }
      }
      const keys = Object.keys(r).filter((k) => cols.includes(k));
      if (!keys.length) continue;
      stmts.push({
        sql: `INSERT OR REPLACE INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
        params: keys.map((k) => r[k]),
      });
    }
  }

  let photos = 0;
  if (hasPhotos) {
    for (const [ref, b64] of Object.entries(data.photos!)) {
      const newRef = await writePhotoBase64(ref, b64);
      if (newRef !== ref) {
        // Web/dev : la référence devient une data URL
        stmts.push({ sql: 'UPDATE progress_photos SET ref = ? WHERE ref = ?', params: [newRef, ref] });
      }
      photos++;
    }
  }

  await db.batch(stmts);
  // L'UPDATE des refs (web) doit suivre les INSERT : déjà garanti par l'ordre du lot.
  const entries = data.tables.food_entries?.length ?? 0;
  const workouts = data.tables.workouts?.length ?? 0;
  const days = new Set((data.tables.food_entries ?? []).map((r) => String(r.date))).size;
  return { entries, workouts, days, photos };
}

export async function listBackups(): Promise<{ name: string; size: number; mtime: number }[]> {
  if (!isNative) return [];
  try {
    const { files } = await Filesystem.readdir({ path: BACKUP_DIR, directory: Directory.Documents });
    return files
      .filter((f) => f.name.endsWith('.json'))
      .map((f) => ({ name: f.name, size: f.size ?? 0, mtime: Number(f.mtime ?? 0) }))
      .sort((a, b) => b.mtime - a.mtime);
  } catch {
    return [];
  }
}

export async function backupUri(name: string): Promise<string> {
  const { uri } = await Filesystem.getUri({ path: `${BACKUP_DIR}/${name}`, directory: Directory.Documents });
  return uri;
}
