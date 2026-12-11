import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { isNative } from './platform';
import { uid } from './id';

/**
 * Photos de progression, toujours PRIVÉES (jamais dans la galerie) :
 * - Android : stockage interne de l'app (Directory.Data) → référence « progress/<id>.jpg » ;
 * - web / iPhone : IndexedDB (Blob) → référence « idb:<id> ».
 * Les anciennes références « data:… » (version de développement) restent lisibles.
 */

const DIR = 'progress';
const srcCache = new Map<string, string>();

const b64ToBlob = (b64: string) => {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: 'image/jpeg' });
};

const blobToB64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      resolve(s.slice(s.indexOf(',') + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

export async function savePrivatePhoto(base64: string): Promise<string> {
  if (!isNative) {
    const { idb } = await import('./idb');
    const id = uid();
    await idb.put('photos', id, b64ToBlob(base64));
    return `idb:${id}`;
  }
  const path = `${DIR}/${uid()}.jpg`;
  await Filesystem.writeFile({ path, data: base64, directory: Directory.Data, recursive: true });
  return path;
}

export async function photoSrc(ref: string): Promise<string> {
  if (ref.startsWith('data:')) return ref;
  const hit = srcCache.get(ref);
  if (hit) return hit;
  let src: string;
  if (ref.startsWith('idb:')) {
    const { idb } = await import('./idb');
    const blob = await idb.get<Blob>('photos', ref.slice(4));
    if (!blob) throw new Error('Photo introuvable');
    src = URL.createObjectURL(blob);
  } else {
    const { uri } = await Filesystem.getUri({ path: ref, directory: Directory.Data });
    src = Capacitor.convertFileSrc(uri);
  }
  srcCache.set(ref, src);
  return src;
}

export async function deletePrivatePhoto(ref: string): Promise<void> {
  const cached = srcCache.get(ref);
  if (cached?.startsWith('blob:')) URL.revokeObjectURL(cached);
  srcCache.delete(ref);
  if (ref.startsWith('data:')) return;
  if (ref.startsWith('idb:')) {
    const { idb } = await import('./idb');
    await idb.del('photos', ref.slice(4)).catch(() => undefined);
    return;
  }
  await Filesystem.deleteFile({ path: ref, directory: Directory.Data }).catch(() => undefined);
}

export async function readPhotoBase64(ref: string): Promise<string | null> {
  if (ref.startsWith('data:')) return ref.slice(ref.indexOf(',') + 1);
  try {
    if (ref.startsWith('idb:')) {
      const { idb } = await import('./idb');
      const blob = await idb.get<Blob>('photos', ref.slice(4));
      return blob ? await blobToB64(blob) : null;
    }
    const r = await Filesystem.readFile({ path: ref, directory: Directory.Data });
    return typeof r.data === 'string' ? r.data : null;
  } catch {
    return null;
  }
}

/**
 * Restaure une photo depuis une sauvegarde. Renvoie la référence valable sur CET appareil
 * (une sauvegarde Android peut être restaurée sur la web app iPhone et inversement).
 */
export async function writePhotoBase64(ref: string, base64: string): Promise<string> {
  if (!isNative) {
    const { idb } = await import('./idb');
    const id = ref.startsWith('idb:') ? ref.slice(4) : uid();
    await idb.put('photos', id, b64ToBlob(base64));
    return `idb:${id}`;
  }
  const path = ref.startsWith('progress/') ? ref : `${DIR}/${uid()}.jpg`;
  await Filesystem.writeFile({ path, data: base64, directory: Directory.Data, recursive: true });
  return path;
}
