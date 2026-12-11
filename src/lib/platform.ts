import { Capacitor } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform();

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return 'Erreur inconnue';
}

/** Vrai si l'utilisateur a simplement annulé une action native (caméra, scanner…). */
export function isUserCancel(e: unknown): boolean {
  const m = errorMessage(e).toLowerCase();
  return (
    m.includes('cancel') ||
    m.includes('annul') ||
    m.includes('no image picked') ||
    m.includes('user denied') ||
    m.includes('dismiss')
  );
}
