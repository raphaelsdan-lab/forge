import {
  BarcodeFormat,
  BarcodeScanner,
  GoogleBarcodeScannerModuleInstallState,
} from '@capacitor-mlkit/barcode-scanning';
import { isNative } from './platform';

/**
 * Le scanner utilise le module « Google Code Scanner » (Play Services) :
 * interface caméra native, scan instantané, aucune permission caméra requise.
 * Au tout premier usage, Android télécharge le module (quelques secondes).
 */
async function ensureModule(onProgress?: (pct: number | null) => void): Promise<void> {
  const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
  if (available) return;
  onProgress?.(0);
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Téléchargement du module de scan trop long. Vérifie ta connexion et réessaie.'));
      }
    }, 90_000);
    BarcodeScanner.addListener('googleBarcodeScannerModuleInstallProgress', (ev) => {
      if (settled) return;
      if (ev.progress != null) onProgress?.(ev.progress);
      if (ev.state === GoogleBarcodeScannerModuleInstallState.COMPLETED) {
        settled = true;
        clearTimeout(timer);
        resolve();
      } else if (
        ev.state === GoogleBarcodeScannerModuleInstallState.FAILED ||
        ev.state === GoogleBarcodeScannerModuleInstallState.CANCELED
      ) {
        settled = true;
        clearTimeout(timer);
        reject(new Error("Échec de l'installation du module de scan Google."));
      }
    }).catch(() => undefined);
    BarcodeScanner.installGoogleBarcodeScannerModule().catch((e: unknown) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }).finally(() => {
    BarcodeScanner.removeAllListeners().catch(() => undefined);
  });
}

export const scannerAvailable = isNative;

/** Ouvre le scanner natif. Renvoie le code lu, ou null si annulé. */
export async function scanBarcode(onModuleProgress?: (pct: number | null) => void): Promise<string | null> {
  if (!isNative) return null;
  await ensureModule(onModuleProgress);
  const { barcodes } = await BarcodeScanner.scan({
    formats: [
      BarcodeFormat.Ean13,
      BarcodeFormat.Ean8,
      BarcodeFormat.UpcA,
      BarcodeFormat.UpcE,
      BarcodeFormat.Code128,
    ],
  });
  return barcodes[0]?.rawValue?.trim() || null;
}
