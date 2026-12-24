// Thin fetch wrapper. Every request carries the header the server uses as a CSRF guard.
import { useCallback, useEffect, useState } from 'react';
import { markSaved } from './overlay';

const UUID = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

/** Connection state: pages listen for 'server-unreachable' / 'server-reachable' (see ConnectionBanner). */
let serverDown = false;
export const isServerDown = () => serverDown;
export function setServerDown(down: boolean) {
  if (down === serverDown) return;
  serverDown = down;
  window.dispatchEvent(new Event(down ? 'server-unreachable' : 'server-reachable'));
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ordo' },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    setServerDown(true);
    throw new ApiError(0, 'Cannot reach the server. Nothing was saved. Keep this window open and try again, or use the paper register.');
  }
  setServerDown(false);
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login' && path !== '/auth/me') window.dispatchEvent(new Event('session-expired'));
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status}).`, data?.code);
  }
  // Remember which record was just saved, so its list row can show it.
  if ((method === 'POST' || method === 'PATCH') && !path.startsWith('/auth/')) {
    const id = UUID.exec(String(data?.id ?? ''))?.[0] ?? UUID.exec(path)?.[0];
    if (id) markSaved(id);
  }
  return data as T;
}

/** Load data for a page; `reload()` refetches after a change. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try { setData(await api<T>('GET', path)); setError(null); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  // Any successful change elsewhere (see notifyChanged) refreshes the page's data.
  useEffect(() => {
    const f = () => { load(); };
    window.addEventListener('data-changed', f);
    return () => window.removeEventListener('data-changed', f);
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Tell open pages that data changed so they reload. */
export const notifyChanged = () => window.dispatchEvent(new Event('data-changed'));
