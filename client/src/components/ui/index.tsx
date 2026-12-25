// Reusable UI building blocks.
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { BTN_D, BTN_G, BTN_S, FAINT, INK, INPUT, INPUT_ERR, LABEL, MUTED, SURF, TONE } from '../../lib/ui';
import { initials } from '../../lib/format';
import { useOverlay, useSavedRow } from '../../lib/overlay';

export type Tone = 'green' | 'blue' | 'amber' | 'rose' | 'gray' | 'brand';

/* ---------- Badges & small display ---------- */
export const Badge = ({ tone = 'gray', children, className = '' }: { tone?: Tone; children: ReactNode; className?: string }) =>
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONE[tone]} ${className}`}>{children}</span>;

export function Person({ name, small }: { name: string | null | undefined; small?: boolean }) {
  if (!name) return <span className={`text-xs ${FAINT}`}>—</span>;
  return (
    <span className="inline-flex items-center gap-2 min-w-0" title={name}>
      <span className="grid place-items-center w-6 h-6 shrink-0 rounded-full bg-brand/10 text-brand dark:bg-brand-dark/20 dark:text-pebble text-[10px] font-semibold">{initials(name)}</span>
      {!small && <span className={`text-xs truncate ${INK}`}>{name}</span>}
    </span>
  );
}

export const ControlNo = ({ children }: { children: ReactNode }) =>
  <span className="font-mono text-xs text-brand dark:text-pebble whitespace-nowrap">{children}</span>;

/* ---------- Layout ---------- */
export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className={`text-xl font-semibold tracking-tight ${INK}`}>{title}</h1>
        {sub && <p className={`text-sm mt-0.5 ${MUTED}`}>{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, action, children, className = '', pad }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`${SURF} rounded-lg shadow-sm min-w-0 ${className}`}>
      {title && (
        <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className={`text-sm font-semibold ${INK}`}>{title}</h2>{action}
        </header>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <div className={`px-4 py-10 text-center text-sm ${MUTED}`}>{children}</div>;


/* ---------- Tables ---------- */
export function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  // A table wider than the screen can also be scrolled with the arrow keys (it takes keyboard focus only then).
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => setWide(el.scrollWidth > el.clientWidth + 1);
    const watch = new ResizeObserver(check);
    watch.observe(el); if (el.firstElementChild) watch.observe(el.firstElementChild);
    check();
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-moss/60"
      {...(wide ? { tabIndex: 0, role: 'region', 'aria-label': 'Table, scroll sideways to see all columns' } : {})}>
      <table className="w-full text-sm">
        <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60"><tr>{head}</tr></thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{children}</tbody>
      </table>
    </div>
  );
}
/** A list row that is tinted briefly after its record is saved. */
export function Row({ id, className = '', ...rest }: ComponentProps<'tr'> & { id: string }) {
  const saved = useSavedRow();
  return <tr {...rest} className={`${className} ${saved(id)}`} />;
}
export const TH = ({ children, className = '', sort }: { children?: ReactNode; className?: string; sort?: 'ascending' | 'descending' }) =>
  <th aria-sort={sort} className={`px-3 py-2 text-left text-xs font-medium ${MUTED} whitespace-nowrap ${className}`}>{children}</th>;
export const TD = ({ children, className = '' }: { children?: ReactNode; className?: string }) =>
  <td className={`px-3 py-2.5 align-middle ${className}`}>{children}</td>;

export function SortTH<K extends string>({ k, label, sort, setSort, className = '' }:
  { k: K; label: string; sort: { key: K; dir: 1 | -1 }; setSort: (s: { key: K; dir: 1 | -1 }) => void; className?: string }) {
  const active = sort.key === k;
  return (
    <TH className={className} sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
      <button className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-100"
        onClick={() => setSort({ key: k, dir: active ? (sort.dir === 1 ? -1 : 1) : 1 })}>
        {label}{active && (sort.dir === 1 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
      </button>
    </TH>
  );
}

export function Pagination({ page, pages, total, setPage }: { page: number; pages: number; total: number; setPage: (p: number) => void }) {
  if (pages <= 1) return <div className={`px-4 py-2.5 text-xs ${MUTED} border-t border-slate-200 dark:border-slate-800`}>{total} record{total === 1 ? '' : 's'}</div>;
  return (
    <div className={`flex items-center justify-between px-4 py-2 text-xs ${MUTED} border-t border-slate-200 dark:border-slate-800`}>
      <span>{total} records · page {page} of {pages}</span>
      <div className="flex gap-1">
        <button className={BTN_G} disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="w-4 h-4" /></button>
        <button className={BTN_G} disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="w-4 h-4" /></button>
      </div>
    </div>
  );
}

/* ---------- Forms ---------- */
export function Field({ label, error, hint, children, className = '', required }:
  { label: string; error?: string; hint?: string; children: ReactNode; className?: string; required?: boolean }) {
  return (
    <div className={className}>
      {/* Label wraps the control so the field has an accessible name */}
      <label className="block"><span className={LABEL}>{label}{required && <span className="text-rose-600"> *</span>}</span>{children}</label>
      {error ? <p className="mt-1 text-xs text-rose-700 dark:text-rose-400">{error}</p> : hint ? <p className={`mt-1 text-xs ${FAINT}`}>{hint}</p> : null}
    </div>
  );
}
export const inputCls = (err?: string) => `${INPUT} ${err ? INPUT_ERR : ''}`;

export function ValidationSummary({ errors }: { errors: Record<string, string> }) {
  const list = Object.values(errors).filter(Boolean);
  if (!list.length) return null;
  // A server-side refusal or lost connection is not something to "fix" in the form.
  const onlyServer = Object.keys(errors).filter(k => errors[k]).every(k => k === 'server');
  return (
    <div role="alert" className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-sm text-rose-800 dark:text-rose-300">
      <p className="font-medium">{onlyServer ? 'Not saved:' : `Please fix ${list.length} item${list.length > 1 ? 's' : ''}:`}</p>
      <ul className="list-disc pl-5 mt-1">{list.map(e => <li key={e}>{e}</li>)}</ul>
    </div>
  );
}

/* ---------- Overlays ---------- */
const CloseForm = createContext<() => void>(() => undefined);

/** Ignores clicks for the first half second, so a double-click can never press a button that has just appeared. */
function useSettled(shown: boolean) {
  const since = useRef(0);
  const was = useRef(false);
  if (shown && !was.current) since.current = Date.now();
  was.current = shown;
  return () => Date.now() - since.current >= 500;
}

/**
 * Form window. Once anything has been typed or chosen, a click outside, Esc, X or <CancelButton/> asks before
 * discarding it. A successful save calls onClose directly and is never asked. `locked`: cannot be closed at all.
 */
export function Modal({ title, onClose, children, footer, size = 'md', locked }:
  { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'md' | 'lg'; locked?: boolean }) {
  const typed = useRef(false);
  const [asking, setAsking] = useState(false);
  const settled = useSettled(asking);
  const mark = () => { typed.current = true; };
  const close = () => { if (locked) return; if (typed.current) setAsking(true); else onClose(); };
  useOverlay(() => asking ? setAsking(false) : close());
  return (
    <CloseForm.Provider value={close}>
      <div className="fixed inset-0 z-[60] flex items-stretch sm:items-center justify-center sm:p-4">
        <div className="absolute inset-0 bg-black/55 anim-fade" onClick={close} />
        <div role="dialog" aria-modal="true" aria-label={title} onInput={mark} onChange={mark}
          className={`relative w-full ${size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-lg'} sm:max-h-[92vh] flex flex-col sm:rounded-xl ${SURF} shadow-2xl anim-pop`}>
          <header className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className={`font-semibold ${INK}`}>{title}</h2>
            {!locked && <button className={BTN_G} onClick={close} aria-label="Close"><X className="w-4 h-4" /></button>}
          </header>
          <div className="p-5 space-y-4 overflow-y-auto flex-1">{children}</div>
          {asking ? (
            <footer role="alertdialog" aria-label="Discard what you typed?" className="flex flex-wrap items-center gap-2 px-5 py-3 border-t border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 sm:rounded-b-xl">
              <p className={`flex-1 min-w-[180px] text-sm font-medium ${INK}`}>Discard what you typed? It has not been saved.</p>
              <button className={BTN_S} autoFocus onClick={() => settled() && setAsking(false)}>Keep editing</button>
              <button className={BTN_D} onClick={() => settled() && onClose()}>Discard</button>
            </footer>
          ) : footer && <footer className="flex flex-wrap justify-end gap-2 px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-gray-900 sm:rounded-b-xl">{footer}</footer>}
        </div>
      </div>
    </CloseForm.Provider>
  );
}

/** The Cancel button of a Modal: asks first if something was typed. */
export function CancelButton() {
  return <button className={BTN_S} onClick={useContext(CloseForm)}>Cancel</button>;
}

/** Side panel. Slides in a short way; on closing, a still copy fades out in 0.12 s while the page is already usable. */
export function Drawer({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useOverlay(onClose);
  useLayoutEffect(() => {
    const el = box.current;
    return () => {
      if (!el?.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const ghost = el.cloneNode(true) as HTMLElement;
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      ghost.style.pointerEvents = 'none';
      ghost.querySelectorAll('.anim-slide, .anim-fade').forEach(x => x.classList.remove('anim-slide', 'anim-fade'));
      document.body.append(ghost);
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out', fill: 'forwards' });
      window.setTimeout(() => ghost.remove(), 130);
    };
  }, []);
  return (
    <div ref={box} className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/50 anim-fade" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label={label}
        className="absolute right-0 top-0 h-full w-full max-w-2xl overflow-y-auto bg-white dark:bg-gray-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl anim-slide">
        {children}
      </aside>
    </div>
  );
}

/** Two-step button for destructive or irreversible actions. A double-click only arms it. */
export function ConfirmButton({ label, confirmLabel, onConfirm, icon, className = BTN_S, danger = true, disabled }:
  { label: string; confirmLabel: string; onConfirm: () => void; icon?: ReactNode; className?: string; danger?: boolean; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  const settled = useSettled(armed);
  if (!armed) return <button className={className} disabled={disabled} onClick={() => setArmed(true)}>{icon}{label}</button>;
  return (
    <span className="inline-flex gap-1.5">
      <button className={danger ? BTN_D : className} onClick={() => { if (!settled()) return; onConfirm(); setArmed(false); }}>{confirmLabel}</button>
      <button className={BTN_S} onClick={() => settled() && setArmed(false)}>Cancel</button>
    </span>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void }) {
  // Computers: tabs wrap to a second line, so none is hidden past the edge. Phones: one line that scrolls to the open tab.
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const on = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (on && list.current) list.current.scrollLeft = on.offsetLeft - list.current.offsetLeft - 16;
  }, [value]);
  return (
    <div ref={list} role="tablist" className="flex gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto md:flex-wrap md:overflow-visible">
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap ${value === t.id
            ? 'border-brand text-brand dark:border-moss dark:text-pebble' : `border-transparent ${MUTED} hover:text-slate-900 dark:hover:text-slate-100`}`}>
          {t.label}{t.count != null && <span className="ml-1.5 text-xs opacity-70">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'green' | 'rose' | 'amber' }) {
  const color = { brand: 'bg-moss', green: 'bg-brand dark:bg-pebble', rose: 'bg-rose-600', amber: 'bg-amber-500' }[tone];
  return (
    <div className="flex items-center gap-2 min-w-[90px]">
      <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden" role="progressbar" aria-label="Progress" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className={`text-xs tabular-nums ${MUTED} w-9 text-right`}>{value}%</span>
    </div>
  );
}

export { BTN_S };
