// Dashboard — what needs attention today, ARTA compliance, and project health.
import { AlertTriangle, CalendarClock, CheckCheck, ClipboardCheck, Wrench, Clock, FileStack, FolderKanban, Hourglass, ShieldCheck, TimerOff } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Card, ControlNo, Empty, PageHeader, Person, ProgressBar } from '../components/ui';
import { useApi } from '../lib/api';
import { fmtDate } from '../lib/format';
import { useSession } from '../lib/session';
import { INK, MUTED, SURF } from '../lib/ui';
import { HealthBadge } from './projects/projectBits';
import type { Health } from '../lib/types';

interface Dash {
  today: string; year: number;
  documents?: { total: number; thisMonth: number; open: number; overdue: number; dueSoon: number; ackOverdue: number; artaScope: number;
    compliance: number | null; complianceBase: number; byMonth: { month: string; received: number; completed: number }[];
    attention: { id: string; control_no: string; subject: string; status: string; deadline: string | null; reason: string }[] };
  projects?: { active: number; delayed: number; atRisk: number; notUpdated: number; completed: number; upcomingMilestones: number; staleDays: number;
    list: { id: string; code: string; title: string; status: string; lead_name: string | null; target_date: string; progress: number; health: Health; days_since_update: number }[] };
  qms?: { quarter: number; scheduleExists: boolean; onTimePct: number | null; due: number; overdue: number; dueSoon: number; awaitingVerification: number; actionsOpen: number; actionsOverdue: number };
}

// Alert cards (rose/amber) are tinted only when the value is non-zero; everything else stays calm.
const ICON_TONE = {
  brand: 'text-brand bg-pebble/50 dark:text-pebble dark:bg-moss/20', rose: 'text-rose-700 bg-rose-500/12 dark:text-rose-400',
  amber: 'text-amber-700 bg-amber-500/15 dark:text-amber-400', green: 'text-brand bg-moss/20 dark:text-pebble'
};
const ALERT = { rose: '!border-rose-300 !bg-rose-50 dark:!border-rose-900 dark:!bg-rose-950/40', amber: '!border-amber-300 !bg-amber-50 dark:!border-amber-800/70 dark:!bg-amber-950/30' };
function Kpi({ label, value, hint, icon: Icon, tone, to, warn }: { label: string; value: number | string; hint: string; icon: typeof Clock; tone: keyof typeof ICON_TONE; to: string; warn?: boolean }) {
  const nav = useNavigate();
  const alert = (tone === 'rose' || tone === 'amber') && (warn ?? (typeof value === 'number' && value > 0)) ? ALERT[tone] : '';
  return (
    <button onClick={() => nav(to)} className={`${SURF} ${alert} rounded-lg p-4 text-left shadow-sm hover:shadow hover:border-moss transition focus:outline-none focus-visible:ring-2 focus-visible:ring-moss/60`}>
      <div className="flex items-start justify-between gap-2"><span className={`text-xs font-medium ${MUTED}`}>{label}</span><span className={`grid place-items-center w-8 h-8 rounded-md shrink-0 ${alert ? ICON_TONE[tone] : ICON_TONE.brand}`}><Icon className="w-4 h-4" /></span></div>
      <div className={`mt-1 text-[28px] leading-9 font-semibold tabular-nums ${alert ? (tone === 'rose' ? 'text-rose-700 dark:text-rose-400' : 'text-amber-800 dark:text-amber-400') : INK}`}>{value}</div>
      <div className={`text-[11px] ${MUTED}`}>{hint}</div>
    </button>
  );
}

export default function DashboardPage({ onOpenDoc }: { onOpenDoc: (id: string) => void }) {
  const { me, dark } = useSession();
  const { data, error } = useApi<Dash>('/dashboard');
  if (error) return <Card><Empty>{error}</Empty></Card>;
  if (!data) return <p className={`text-sm ${MUTED}`}>Loading…</p>;
  const d = data.documents, p = data.projects, q = data.qms;
  const axis = dark ? '#9FB0A3' : '#4F635E', grid = dark ? '#263329' : '#D8E0D4';
  const months = d?.byMonth.map(m => ({ ...m, label: new Date(Number(m.month.slice(0, 4)), Number(m.month.slice(5)) - 1, 1).toLocaleDateString('en-PH', { month: 'short' }) }));

  return (
    <>
      <PageHeader title={`Good day, ${me?.full_name.split(' ')[0]}`} sub={`${new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`} />
      {d && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
          <Kpi label="Registered this year" value={d.total} hint={`${d.thisMonth} this month`} icon={FileStack} tone="brand" to="/register" />
          <Kpi label="Open items" value={d.open} hint="Not yet released or closed" icon={Hourglass} tone="brand" to="/register?flag=open" />
          <Kpi label="Due soon (ARTA)" value={d.dueSoon} hint="Within the warning period" icon={Clock} tone="amber" to="/register?flag=due_soon" />
          <Kpi label="Overdue items" value={d.overdue} hint={d.ackOverdue ? `Past deadline · ${d.ackOverdue} not acknowledged on time` : 'Past deadline'} icon={AlertTriangle} tone="rose" warn={d.overdue + d.ackOverdue > 0} to={!d.overdue && d.ackOverdue ? '/register?flag=ack_overdue' : '/register?flag=overdue'} />
        </div>
      )}
      {(p || d) && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
          {p && <Kpi label="Active projects" value={p.active} hint="Approved, ongoing, on hold" icon={FolderKanban} tone="brand" to="/projects?flag=active" />}
          {p && <Kpi label="Milestones due" value={p.upcomingMilestones} hint="Next 30 days" icon={CalendarClock} tone="brand" to="/projects?flag=active" />}
          {p && <Kpi label="At risk / Delayed" value={p.atRisk + p.delayed} hint={`${p.delayed} delayed${p.notUpdated ? ` · ${p.notUpdated} not updated in ${p.staleDays} days` : ''}`} icon={TimerOff} tone="rose" warn={p.atRisk + p.delayed + p.notUpdated > 0} to="/projects?flag=risk" />}
          {d && <Kpi label="Deadline compliance" value={d.compliance == null ? '—' : `${d.compliance}%`} hint={`${d.complianceBase} finished ARTA item${d.complianceBase === 1 ? '' : 's'}`} icon={ShieldCheck} tone="green" to="/register?flag=arta" />}
        </div>
      )}
      {q && (
        <>
          <h2 className={`text-sm font-semibold mb-2 ${INK}`}>QMS monitoring · Q{q.quarter}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            <Kpi label="QMS on-time rate" value={q.onTimePct == null ? '—' : `${q.onTimePct}%`} hint={q.scheduleExists ? `${q.due} activities due so far this quarter` : 'Schedule not created yet'} icon={ClipboardCheck} tone="green" to="/qms?tab=dashboard" />
            <Kpi label="QMS activities overdue" value={q.overdue} hint={`${q.dueSoon} due soon`} icon={AlertTriangle} tone="rose" warn={q.overdue > 0} to="/qms?tab=schedule&status=Overdue" />
            <Kpi label="Waiting for verification" value={q.awaitingVerification} hint="Recorded, not yet checked" icon={CheckCheck} tone="brand" to="/qms?tab=schedule&status=Submitted" />
            <Kpi label="Open SIRs and actions" value={q.actionsOpen} hint={`${q.actionsOverdue} overdue`} icon={Wrench} tone="rose" warn={q.actionsOverdue > 0} to="/qms?tab=actions" />
          </div>
        </>
      )}

      <div className={`grid ${d && p ? 'xl:grid-cols-2' : ''} gap-4 mb-4`}>
        {d && (
          <Card title="Needs attention" action={<Link to="/register?flag=open" className={`text-xs ${MUTED} hover:underline`}>Open items</Link>}>
            {!d.attention.length ? <Empty>Nothing overdue or due soon.</Empty> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {d.attention.map(a => (
                  <li key={a.id}><button onClick={() => onOpenDoc(a.id)} className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <div className="min-w-0 flex-1 basis-56"><ControlNo>{a.control_no}</ControlNo><div className={`text-sm truncate ${INK}`}>{a.subject}</div></div>
                    <span className={`text-xs ${MUTED}`}>{a.deadline ? fmtDate(a.deadline) : ''}</span>
                    <Badge tone={a.reason === 'Due soon' ? 'amber' : 'rose'}>{a.reason}</Badge>
                  </button></li>
                ))}
              </ul>
            )}
          </Card>
        )}
        {p && (
          <Card title="Project health" action={<Link to="/projects" className={`text-xs ${MUTED} hover:underline`}>All projects</Link>}>
            {!p.list.length ? <Empty>No projects yet.</Empty> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {p.list.filter(x => !['Closed', 'Cancelled'].includes(x.status)).map(x => (
                  <li key={x.id}><Link to={`/projects/${x.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <div className="min-w-0 flex-1 basis-48"><ControlNo>{x.code}</ControlNo><div className={`text-sm truncate ${INK}`}>{x.title}</div></div>
                    <Person name={x.lead_name} small /><HealthBadge h={x.health} /><div className="w-28"><ProgressBar value={x.progress} /></div>
                  </Link></li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      {d && months && (
        <Card title={`Documents per month — ${data.year}`}>
          <div className="h-64 p-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ left: -16, right: 8, top: 8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={grid} />
                <XAxis dataKey="label" tick={{ fill: axis, fontSize: 11 }} stroke={grid} />
                <YAxis allowDecimals={false} tick={{ fill: axis, fontSize: 11 }} stroke={grid} />
                <Tooltip cursor={{ fill: dark ? '#263329' : '#EAEEE7' }} contentStyle={{ background: dark ? '#151D17' : '#fff', border: `1px solid ${grid}`, borderRadius: 8, fontSize: 12, color: dark ? '#F1F5EE' : '#1E261C' }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: axis }} />
                <Bar isAnimationActive={false} dataKey="received" name="Received" fill={dark ? '#BAC8B1' : '#404E3B'} radius={[3, 3, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="completed" name="Released / closed" fill="#7B9669" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </>
  );
}
