// Sign-in page. Desktop: navy branding panel (left) + sign-in card (right). Mobile: stacked.
// Sign-in logic is unchanged: POST /auth/login, server-side lockout, forced password change.
// "Remember me" keeps the session for 7 days on that PC (unticked by default). No self-service reset: HRMU resets passwords.
import { ArrowRight, CalendarClock, ChartNoAxesCombined, ClipboardCheck, Eye, EyeOff, Files, LoaderCircle, Lock, ShieldCheck, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import seal from '../assets/bdh-seal.png';
import { YEAR } from '../components/layout/Shell';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import type { Me } from '../lib/types';

const NAME = 'BDH Document and Quality Monitoring System';
const FEATURES = [
  { icon: Files, t: 'Document & Records Management', d: 'Register, track, retrieve and keep official hospital records.' },
  { icon: CalendarClock, t: 'ARTA Deadline Tracking', d: 'Monitor acknowledgment periods and prescribed timelines.' },
  { icon: ClipboardCheck, t: 'Quality Management (QMS) Monitoring', d: 'Monitor QMS activities and follow SIRs and actions to closure.' },
  { icon: ChartNoAxesCombined, t: 'Hospital Project Monitoring', d: 'Track milestones, deliverables and accomplishments.' }
];

/** Real availability: asks the server (which also checks the database) every 30 seconds. */
type Health = 'checking' | 'ok' | 'down';
function useHealth(): Health {
  const [h, setH] = useState<Health>('checking');
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try { const r = await fetch('/api/health', { cache: 'no-store' }); if (alive) setH(r.ok ? 'ok' : 'down'); }
      catch { if (alive) setH('down'); }
    };
    check(); const t = setInterval(check, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  return h;
}

function StatusPill({ h }: { h: Health }) {
  const cfg = {
    checking: { dot: 'bg-slate-400', text: 'text-[#64748B]', bg: 'bg-white border-[#E2E8F0]', label: 'Checking system status…' },
    ok: { dot: 'bg-[#22A06B]', text: 'text-[#166A47]', bg: 'bg-[#22A06B]/10 border-[#22A06B]/25', label: 'System operational' },
    down: { dot: 'bg-rose-600', text: 'text-rose-700', bg: 'bg-rose-50 border-rose-200', label: 'System unavailable — use the paper register' }
  }[h];
  return (
    <div role="status" aria-live="polite" className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${cfg.bg} ${cfg.text}`}>
      <span className={`w-2 h-2 rounded-full ${cfg.dot} ${h === 'ok' ? 'motion-safe:animate-pulse' : ''}`} aria-hidden="true" />{cfg.label}
    </div>
  );
}

/** Seal (original colours, never recoloured) + wordmark + system name. */
function Wordmark({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-4">
      <img src={seal} alt="Bataraza District Hospital seal" className={`${compact ? 'w-14 h-14' : 'w-20 h-20 xl:w-24 xl:h-24'} shrink-0 rounded-full bg-white/95 p-0.5 shadow-lg shadow-black/20`} />
      <div className={`border-l border-white/25 ${compact ? 'pl-3' : 'pl-4'} min-w-0`}>
        <div className={`font-extrabold tracking-tight text-white leading-none ${compact ? 'text-2xl' : 'text-4xl xl:text-[44px]'}`}>SUBAY</div>
        <div className={`mt-1.5 text-[#BFD3F2] font-medium ${compact ? 'text-xs' : 'text-base xl:text-lg'} leading-snug`}>{NAME}</div>
      </div>
    </div>
  );
}

function Footer({ onDark }: { onDark: boolean }) {
  return (
    <div className={`text-[11px] leading-relaxed ${onDark ? 'text-white/60' : 'text-[#64748B]'}`}>
      <div className={`flex items-center gap-2 text-xs font-bold tracking-wide ${onDark ? 'text-white/90' : 'text-[#142B49]'}`}>
        <span className="w-1 h-4 rounded-full bg-[#22A06B]" aria-hidden="true" />BATARAZA DISTRICT HOSPITAL</div>
      <p className="mt-1">© {YEAR} Bataraza District Hospital. All Rights Reserved.</p>
      <p>SUBAY – {NAME}</p>
    </div>
  );
}

/** Low-opacity technical grid + one restrained curve: depth without decoration. */
function PanelBackdrop() {
  return (
    <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(37,99,235,0.35),transparent_55%)]" />
      <svg className="absolute inset-0 w-full h-full opacity-[0.07]">
        <defs><pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#fff" strokeWidth="1" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#grid)" />
      </svg>
      <svg className="absolute bottom-0 right-0 w-full h-48" viewBox="0 0 600 200" preserveAspectRatio="none">
        <path d="M0 200 C 220 170, 380 120, 600 30 L600 200 Z" fill="#2563EB" opacity="0.18" />
        <path d="M120 200 C 300 175, 450 130, 600 80 L600 200 Z" fill="#22A06B" opacity="0.16" />
      </svg>
    </div>
  );
}

const FIELD = 'w-full rounded-lg border bg-white py-2.5 pl-10 text-[15px] text-[#0F172A] placeholder:text-[#94A3B8] transition-colors ' +
  'focus:outline-none focus:ring-4 focus:ring-[#2563EB]/15 focus:border-[#2563EB]';

export default function LoginPage() {
  const { setMe } = useSession();
  const health = useHealth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(false);
  const [help, setHelp] = useState(false);
  const [errors, setErrors] = useState<{ u?: string; p?: string; server?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return; // no double submissions
    const next = { u: username.trim() ? undefined : 'Enter your username.', p: password ? undefined : 'Enter your password.' };
    setErrors(next);
    if (next.u || next.p) return;
    setBusy(true);
    try { setMe(await api<Me>('POST', '/auth/login', { username: username.trim(), password, remember })); }
    catch (err) { setErrors({ server: (err as Error).message }); setPassword(''); }
    finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen lg:h-screen lg:grid lg:grid-cols-2 bg-[#F1F5F9]">
      {/* Branding panel (desktop) */}
      <section className="relative hidden lg:flex flex-col overflow-hidden bg-gradient-to-br from-[#142B49] via-[#132a4a] to-[#0B1C33] px-12 xl:px-16 py-10 xl:py-12">
        <PanelBackdrop />
        <div className="relative anim-rise"><Wordmark /></div>
        <div className="relative my-auto py-8 [@media(max-height:820px)]:py-4 max-w-xl anim-rise-2">
          <span className="block w-14 h-1 rounded-full bg-[#22A06B] mb-6" aria-hidden="true" />
          <h2 className="text-5xl xl:text-[56px] [@media(max-height:820px)]:text-[42px] font-extrabold tracking-tight text-white leading-[1.05]">One platform.<br />Clear accountability.</h2>
          <p className="mt-5 text-lg text-[#BFD3F2] leading-relaxed">Follow every document, deadline, quality requirement and project from start to finish, in one place.</p>
          <ul className="mt-9 space-y-5 [@media(max-height:820px)]:mt-6 [@media(max-height:820px)]:space-y-3">
            {FEATURES.map(f => (
              <li key={f.t} className="flex gap-4">
                <span className="grid place-items-center w-12 h-12 shrink-0 rounded-xl bg-[#2563EB]/20 ring-1 ring-white/15"><f.icon className="w-6 h-6 text-white" /></span>
                <div><div className="font-semibold text-white">{f.t}</div><div className="text-sm text-[#BFD3F2]/90 mt-0.5 leading-snug">{f.d}</div></div>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative"><Footer onDark /></div>
      </section>

      {/* Mobile header */}
      <header className="lg:hidden relative overflow-hidden bg-gradient-to-br from-[#142B49] to-[#0B1C33] px-5 pt-7 pb-16">
        <PanelBackdrop />
        <div className="relative"><Wordmark compact /></div>
      </header>

      {/* Sign-in panel */}
      <main className="relative flex flex-col lg:overflow-y-auto px-4 sm:px-8 pb-8 lg:py-8">
        <div className="hidden lg:flex justify-end"><StatusPill h={health} /></div>
        <div className="flex-1 flex items-center justify-center">
          <form onSubmit={submit} noValidate className="anim-rise w-full max-w-[430px] -mt-10 lg:mt-0 rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-12px_rgba(15,23,42,0.18)]">
            <div className="lg:hidden mb-4"><StatusPill h={health} /></div>
            <span className="block w-10 h-1 rounded-full bg-[#22A06B] mb-4" aria-hidden="true" />
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#0F172A]">Welcome to Subay</h1>
            <p className="mt-1 text-sm text-[#64748B]">Sign in using your hospital-issued account.</p>

            <div className="mt-6">
              <label htmlFor="u" className="block text-sm font-medium text-[#0F172A] mb-1.5">Username</label>
              <div className="relative">
                <User className="w-[18px] h-[18px] absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" aria-hidden="true" />
                <input id="u" autoFocus autoComplete="username" placeholder="Enter your username" value={username}
                  onChange={e => { setUsername(e.target.value); setErrors({ ...errors, u: undefined, server: undefined }); }}
                  aria-invalid={!!errors.u} aria-describedby={errors.u ? 'u-err' : undefined}
                  className={`${FIELD} pr-3 ${errors.u ? 'border-rose-500' : 'border-[#E2E8F0]'}`} />
              </div>
              {errors.u && <p id="u-err" className="mt-1 text-xs text-rose-700">{errors.u}</p>}
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="p" className="text-sm font-medium text-[#0F172A]">Password</label>
                <button type="button" aria-expanded={help} aria-controls="help" onClick={() => setHelp(h => !h)}
                  className="text-sm font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 rounded">Forgot password?</button>
              </div>
              <div className="relative">
                <Lock className="w-[18px] h-[18px] absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" aria-hidden="true" />
                <input id="p" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password}
                  onChange={e => { setPassword(e.target.value); setErrors({ ...errors, p: undefined, server: undefined }); }}
                  aria-invalid={!!errors.p} aria-describedby={errors.p ? 'p-err' : undefined}
                  className={`${FIELD} pr-11 ${errors.p ? 'border-rose-500' : 'border-[#E2E8F0]'}`} />
                <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40">
                  {show ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                </button>
              </div>
              {errors.p && <p id="p-err" className="mt-1 text-xs text-rose-700">{errors.p}</p>}
            </div>

            <label className="mt-4 flex items-start gap-2.5 cursor-pointer select-none">
              <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-[#CBD5E1] accent-[#2563EB] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40" />
              <span className="text-sm text-[#0F172A]">Remember me
                <span className="block text-xs text-[#64748B]">Keeps you signed in on this computer for 7 days. Leave it unticked on shared computers.</span></span>
            </label>

            {errors.server && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{errors.server}</p>}

            <button type="submit" disabled={busy} aria-busy={busy}
              className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-3 text-[15px] font-semibold text-white shadow-sm shadow-[#2563EB]/30 transition-colors hover:bg-[#1D4ED8] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#2563EB]/30 disabled:cursor-wait disabled:bg-[#2563EB]/80">
              {busy ? <><LoaderCircle className="w-5 h-5 animate-spin" />Signing in…</> : <><ArrowRight className="w-5 h-5" />Sign in</>}
            </button>

            <div id="help" className={`mt-5 flex gap-3 rounded-lg px-3.5 py-3 text-[13px] leading-snug transition-colors ${help ? 'bg-[#2563EB]/10 ring-1 ring-[#2563EB]/30' : 'bg-[#22A06B]/[0.07]'}`}>
              <ShieldCheck className="w-5 h-5 shrink-0 text-[#315D48]" aria-hidden="true" />
              <p className="text-[#334155]"><b className="text-[#0F172A]">Need assistance?</b> Please contact the HRMU for account concerns.
                {help && <> Forgotten passwords are reset by the HRMU head, and you choose a new one at your next sign-in. Never share your password with anyone.</>}</p>
            </div>
          </form>
        </div>

        {/* Mobile: features below the card, then the footer */}
        <ul className="lg:hidden mx-auto mt-6 w-full max-w-[430px] space-y-3">
          {FEATURES.map(f => (
            <li key={f.t} className="flex items-start gap-3">
              <span className="grid place-items-center w-9 h-9 shrink-0 rounded-lg bg-[#142B49]/[0.07]"><f.icon className="w-[18px] h-[18px] text-[#142B49]" /></span>
              <div><div className="text-sm font-semibold text-[#0F172A]">{f.t}</div><div className="text-xs text-[#64748B]">{f.d}</div></div>
            </li>
          ))}
        </ul>
        <div className="lg:hidden mx-auto mt-8 w-full max-w-[430px] border-t border-[#E2E8F0] pt-4"><Footer onDark={false} /></div>
      </main>
    </div>
  );
}
