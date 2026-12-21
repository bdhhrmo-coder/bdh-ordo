// App shell: role-based sidebar with item counts, sticky header with search (Ctrl/⌘+K),
// one primary action, theme toggle and the user menu.
import { ChevronDown, ClipboardCheck, FilePlus2, FileText, FolderKanban, History, KeyRound, LayoutDashboard, LogOut, Menu, Moon, Search, Settings, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import seal from '../../assets/bdh-seal.png';
import { api, useApi } from '../../lib/api';
import { initials } from '../../lib/format';
import { useSession } from '../../lib/session';
import { ROLE_LABEL, type Role } from '../../lib/types';
import { BTN_G, BTN_P, FAINT, INK, INPUT, MUTED } from '../../lib/ui';

/** Year follows the PC's clock, so the notice never goes stale. */
export const YEAR = new Date().getFullYear();
export const COPYRIGHT = `Copyright © ${YEAR}. All rights reserved.`;

type CountKey = 'docs' | 'projects' | 'qms';
const NAV: { to: string; label: string; icon: typeof FileText; roles: Role[]; end?: boolean; count?: CountKey }[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'hrmo', 'pacd', 'viewer', 'lead', 'qms', 'owner'], end: true },
  { to: '/register', label: 'Document Register', icon: FileText, roles: ['admin', 'hrmo', 'pacd', 'viewer'], count: 'docs' },
  { to: '/projects', label: 'Projects', icon: FolderKanban, roles: ['admin', 'hrmo', 'viewer', 'lead', 'qms', 'owner'], count: 'projects' },
  { to: '/qms', label: 'QMS Monitoring', icon: ClipboardCheck, roles: ['admin', 'hrmo', 'qms', 'viewer', 'owner'], count: 'qms' },
  { to: '/audit', label: 'Audit Trail', icon: History, roles: ['admin', 'hrmo', 'viewer', 'qms'] },
  { to: '/admin', label: 'Administration', icon: Settings, roles: ['admin'] }
];

/** Hospital seal + system name (Subay; internal code name ordo). `light` = for use on the dark olive login panel. */
export function Brand({ light, size = 'md' }: { light?: boolean; size?: 'md' | 'lg' }) {
  const big = size === 'lg';
  return (
    <div className="flex items-center gap-3 min-w-0">
      <img src={seal} alt="Bataraza District Hospital seal" className={`${big ? 'w-16 h-16' : 'w-10 h-10'} shrink-0 rounded-full ${light ? 'ring-2 ring-pebble/40' : ''}`} />
      <div className={`font-bold tracking-tight ${big ? 'text-2xl' : 'text-lg'} ${light ? 'text-white' : 'text-brand dark:text-pebble'}`}>Subay</div>
    </div>
  );
}

/** Open documents and active projects for the sidebar pills (reuses the dashboard figures). */
function useCounts(): { counts: Partial<Record<CountKey, number>>; qmsLabel: string } {
  const { is } = useSession();
  const { data } = useApi<{ documents?: { open: number }; projects?: { active: number } }>('/dashboard');
  // QMS badge: section heads see their overdue/due-soon/returned items; Coordinator and DC, records waiting for verification.
  const { data: b } = useApi<{ count: number; label: string }>(is('owner', 'qms', 'admin') ? '/qms/badge' : null);
  return { counts: { docs: data?.documents?.open, projects: data?.projects?.active, qms: b?.count || undefined }, qmsLabel: b?.label ?? '' };
}

async function signOut(setMe: (m: null) => void, toast: (t: string) => void) {
  await api('POST', '/auth/logout').catch(() => undefined); setMe(null); toast('Signed out');
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { me, setMe, toast } = useSession();
  const { counts, qmsLabel } = useCounts();
  return (
    <div className="flex flex-col h-full">
      <div className="h-16 flex items-center px-4 border-b border-slate-200 dark:border-slate-800"><Brand /></div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-0.5" aria-label="Main">
        {NAV.filter(n => me && n.roles.includes(me.role)).map(n => {
          const c = n.count ? counts[n.count] : undefined;
          return (
            <NavLink key={n.to} to={n.to} end={n.end} onClick={onNavigate}
              className={({ isActive }) => `relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors ${isActive
                ? 'bg-pebble/45 text-brand font-semibold dark:bg-moss/20 dark:text-pebble before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-1 before:rounded-r before:bg-moss'
                : `${MUTED} hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-ink dark:hover:text-slate-50`}`}>
              <n.icon className="w-4 h-4 shrink-0" /><span className="flex-1">{n.label}</span>
              {c != null && (n.count === 'qms'
                ? <span className="min-w-[22px] text-center rounded-full bg-rose-600 px-1.5 text-[11px] font-semibold tabular-nums text-white" title={qmsLabel} aria-label={qmsLabel}>{c}</span>
                : <span className="min-w-[22px] text-center rounded-full bg-mist dark:bg-slate-800 px-1.5 text-[11px] font-medium tabular-nums text-slate-700 dark:text-slate-300"
                  title={n.count === 'docs' ? 'Open items' : 'Active projects'}>{c}</span>)}
            </NavLink>
          );
        })}
      </nav>
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <button className={`w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm ${MUTED} hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-ink dark:hover:text-slate-50`}
          onClick={() => signOut(setMe, toast)}><LogOut className="w-4 h-4" />Sign out</button>
        <div className={`px-2.5 text-[11px] leading-snug ${FAINT}`}>Bataraza District Hospital · HRMU<br />{COPYRIGHT}</div>
      </div>
    </div>
  );
}

function UserMenu({ onChangePassword }: { onChangePassword: () => void }) {
  const { me, setMe, toast } = useSession();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f);
  }, []);
  if (!me) return null;
  const sub = [me.position, ROLE_LABEL[me.role]].filter(Boolean).join(' · ');
  return (
    <div ref={box} className="relative">
      <button className="flex items-center gap-2 rounded-md pl-1 pr-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-moss/60"
        onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Account menu">
        <span className="grid place-items-center w-8 h-8 rounded-full bg-brand text-white dark:bg-moss dark:text-night text-xs font-semibold">{initials(me.full_name)}</span>
        <span className="hidden lg:block text-left leading-tight max-w-[200px]">
          <span className={`block text-sm font-medium truncate ${INK}`}>{me.full_name}</span>
          <span className={`block text-[11px] truncate ${MUTED}`}>{sub}</span>
        </span>
        <ChevronDown className={`w-4 h-4 ${FAINT}`} />
      </button>
      {open && (
        <div className="absolute right-0 mt-1.5 w-64 z-50 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900 shadow-xl p-1.5 anim-fade">
          <div className="px-2.5 py-2"><div className={`text-sm font-medium ${INK}`}>{me.full_name}</div><div className={`text-xs ${MUTED}`}>{me.username} · {sub}</div></div>
          <button className={`w-full flex items-center gap-2 px-2.5 py-2 text-sm rounded hover:bg-slate-100 dark:hover:bg-slate-800 ${INK}`} onClick={() => { setOpen(false); onChangePassword(); }}><KeyRound className="w-4 h-4" />Change password</button>
          <button className={`w-full flex items-center gap-2 px-2.5 py-2 text-sm rounded hover:bg-slate-100 dark:hover:bg-slate-800 ${INK}`} onClick={() => signOut(setMe, toast)}><LogOut className="w-4 h-4" />Sign out</button>
        </div>
      )}
    </div>
  );
}

function HeaderSearch() {
  const nav = useNavigate();
  const { is } = useSession();
  const ref = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); } };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, []);
  const canDocs = is('admin', 'hrmo', 'pacd', 'viewer'), canProjects = is('admin', 'hrmo', 'viewer', 'lead', 'qms', 'owner');
  const go = (text: string) => {
    // Project codes (PRJ-…) and lead accounts search Projects; everything else searches the Register.
    const toProjects = canProjects && (!canDocs || /^prj-/i.test(text));
    nav(`${toProjects ? '/projects' : '/register'}?q=${encodeURIComponent(text)}`);
  };
  const placeholder = canDocs && canProjects ? 'Search documents, projects, control numbers…' : canDocs ? 'Search documents, control numbers…' : 'Search projects…';
  return (
    <form className="relative w-full" onSubmit={e => { e.preventDefault(); go(q.trim()); setQ(''); ref.current?.blur(); }}>
      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-sageslate" />
      <input ref={ref} value={q} onChange={e => setQ(e.target.value)} aria-label="Search" placeholder={placeholder}
        className={`${INPUT} pl-9 pr-16 bg-slate-50 dark:bg-slate-950`} />
      <kbd className="hidden md:inline absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-slate-300 dark:border-slate-700 px-1.5 text-[11px] text-slate-500 dark:text-slate-400">Ctrl K</kbd>
    </form>
  );
}

export default function Shell({ children, onNewDocument, onChangePassword }:
  { children: ReactNode; onNewDocument: () => void; onChangePassword: () => void }) {
  const { is, dark, toggleDark } = useSession();
  const [menu, setMenu] = useState(false);
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-night text-ink dark:text-slate-50">
      <aside className="hidden lg:block print:!hidden fixed inset-y-0 left-0 w-60 bg-white dark:bg-gray-900 border-r border-slate-200 dark:border-slate-800 z-30"><Sidebar /></aside>
      {menu && (
        <div className="lg:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/55" onClick={() => setMenu(false)} />
          <aside className="absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-white dark:bg-gray-900 shadow-2xl">
            <button className={`${BTN_G} absolute right-2 top-3`} onClick={() => setMenu(false)} aria-label="Close menu"><X className="w-4 h-4" /></button>
            <Sidebar onNavigate={() => setMenu(false)} />
          </aside>
        </div>
      )}
      <div className="lg:pl-60 print:!pl-0">
        <header className="print:hidden sticky top-0 z-40 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800">
          <div className="h-16 flex items-center gap-2 px-3 sm:px-5">
            <button className={`${BTN_G} lg:hidden`} onClick={() => setMenu(true)} aria-label="Open menu"><Menu className="w-5 h-5" /></button>
            <img src={seal} alt="" className="lg:hidden w-8 h-8 rounded-full" />
            <div className="hidden md:block flex-1"><div className="max-w-xl"><HeaderSearch /></div></div>
            <div className="flex-1 md:hidden" />
            {is('admin', 'hrmo', 'pacd') && <button className={BTN_P} onClick={onNewDocument} aria-label="Register document"><FilePlus2 className="w-4 h-4" /><span className="hidden sm:inline">Register document</span></button>}
            <button className={BTN_G} onClick={toggleDark} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}</button>
            <UserMenu onChangePassword={onChangePassword} />
          </div>
          <div className="md:hidden px-3 pb-3"><HeaderSearch /></div>
        </header>
        <main className="p-3 sm:p-5 lg:p-6 print:p-0 max-w-[1500px]">{children}</main>
      </div>
    </div>
  );
}
