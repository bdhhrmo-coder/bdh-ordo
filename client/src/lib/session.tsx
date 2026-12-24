// Signed-in user, reference data, theme and toasts — shared by every page.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import { load, save } from './format';
import type { Me, Reference, Role } from './types';

interface Toast { id: number; text: string; tone: 'ok' | 'error'; }
interface Session {
  me: Me | null;
  setMe: (m: Me | null) => void;
  ref: Reference | null;
  reloadRef: () => Promise<void>;
  is: (...roles: Role[]) => boolean;
  dark: boolean;
  toggleDark: () => void;
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone']) => void;
  closeToast: (id: number) => void;
}
const Ctx = createContext<Session | null>(null);
let seq = 0;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [checked, setChecked] = useState(false);
  const [ref, setRef] = useState<Reference | null>(null);
  const [dark, setDark] = useState(() => load('bdh-theme') === 'dark');
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => { document.documentElement.classList.toggle('dark', dark); save('bdh-theme', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => { api<Me>('GET', '/auth/me').then(setMe).catch(() => setMe(null)).finally(() => setChecked(true)); }, []);
  useEffect(() => {
    const onExpired = () => setMe(null);
    window.addEventListener('session-expired', onExpired);
    return () => window.removeEventListener('session-expired', onExpired);
  }, []);
  const reloadRef = useCallback(async () => { setRef(await api<Reference>('GET', '/settings/reference')); }, []);
  useEffect(() => { if (me && !me.must_change_password) reloadRef().catch(() => undefined); }, [me, reloadRef]);

  const closeToast = useCallback((id: number) => setToasts(t => t.filter(x => x.id !== id)), []);
  // Errors stay until closed, so a failed save is never missed; the same error is shown once. Others leave after 3.2 s.
  const toast = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = ++seq;
    setToasts(t => [...t.filter(x => tone !== 'error' || x.tone !== 'error' || x.text !== text), { id, text, tone }]);
    if (tone !== 'error') setTimeout(() => closeToast(id), 3200);
  }, [closeToast]);

  if (!checked) return <div className="min-h-screen grid place-items-center text-sm text-slate-500">Loading…</div>;
  return (
    <Ctx.Provider value={{ me, setMe, ref, reloadRef, is: (...roles) => !!me && roles.includes(me.role), dark, toggleDark: () => setDark(d => !d), toasts, toast, closeToast }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}
