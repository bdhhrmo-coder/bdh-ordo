// Open windows (forms and side panels), newest last. Two jobs:
//  1. Esc closes only the window on top, never the one behind it.
//  2. The "just saved" highlight waits until no window covers the list.
import { useEffect, useRef, useSyncExternalStore } from 'react';

type Close = { current: () => void };
const stack: Close[] = [];
const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) stack[stack.length - 1]?.current(); };

/** Register an open window. Esc calls `onEscape` only while this window is on top. */
export function useOverlay(onEscape: () => void) {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    if (!stack.length) window.addEventListener('keydown', onEsc);
    stack.push(latest);
    if (saved) { window.clearTimeout(timer); put({ ...saved, fading: false }); }   // hold the highlight while covered
    return () => {
      stack.splice(stack.indexOf(latest), 1);
      if (!stack.length) { window.removeEventListener('keydown', onEsc); startFade(); }
    };
  }, []);
}

/* ---------- The record just saved: its row is tinted for 3 seconds, then fades ---------- */
type Saved = { id: string; fading: boolean } | null;
let saved: Saved = null;
let timer = 0;
const listeners = new Set<() => void>();
const put = (s: Saved) => { saved = s; listeners.forEach(f => f()); };

function startFade() {
  if (!saved || stack.length) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (saved) put({ ...saved, fading: true });
    timer = window.setTimeout(() => put(null), 600);
  }, 3000);
}

/** Called by api() after every successful save. */
export function markSaved(id: string) {
  window.clearTimeout(timer);
  put({ id, fading: false });
  startFade();
}

/** Row class for lists: `className={`${ROW} ${savedRow(d.id)}`}`. */
export function useSavedRow() {
  const s = useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f); }, () => saved);
  return (id: string) => s?.id === id ? (s.fading ? 'row-saved row-saved-out' : 'row-saved') : '';
}
