import { CapacitorHttp } from '@capacitor/core';
import { isNative } from './platform';

export interface HttpResult<T = unknown> {
  status: number;
  data: T;
}

/**
 * Requêtes HTTP : sur Android on passe par la pile réseau native (pas de CORS, timeouts fiables),
 * dans le navigateur (dev) on utilise fetch.
 */
export async function httpJson<T = unknown>(
  method: 'GET' | 'POST',
  url: string,
  opts: { headers?: Record<string, string>; body?: unknown; timeoutMs?: number } = {},
): Promise<HttpResult<T>> {
  const timeout = opts.timeoutMs ?? 30000;
  if (isNative) {
    const res = await CapacitorHttp.request({
      method,
      url,
      headers: { Accept: 'application/json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...opts.headers },
      data: opts.body,
      connectTimeout: timeout,
      readTimeout: timeout,
      responseType: 'json',
    });
    let data = res.data as unknown;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        /* réponse non JSON */
      }
    }
    return { status: res.status, data: data as T };
  }

  // Navigateur : en-têtes interdits ou non autorisés par CORS (ex. User-Agent) retirés
  const webHeaders = Object.fromEntries(Object.entries(opts.headers ?? {}).filter(([k]) => k.toLowerCase() !== 'user-agent'));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      method,
      headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...webHeaders },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data: unknown = text;
    try {
      data = JSON.parse(text);
    } catch {
      /* non JSON */
    }
    return { status: res.status, data: data as T };
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Délai de réponse dépassé. Vérifie ta connexion.');
    throw new Error('Pas de connexion internet.');
  } finally {
    clearTimeout(timer);
  }
}
