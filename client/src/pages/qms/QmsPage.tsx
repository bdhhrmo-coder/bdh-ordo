// QMS Monitoring: Dashboard, Monitoring schedule, SIR and actions, Requirements, My items.
import { AlertTriangle, CalendarPlus, CheckCheck, ClipboardList, Download, FilePlus2, Hourglass, Pencil, Printer, ShieldCheck, Wrench } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, Card, ControlNo, Empty, PageHeader, TD, TH, Table, Tabs } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_P, BTN_S, BTN_XS, INK, INPUT, MUTED, ROW, SURF, pill } from '../../lib/ui';
import ActionDrawer from './ActionDrawer';
import ActionForm from './ActionForm';
import LineDrawer from './LineDrawer';
import RequirementForm from './RequirementForm';
import { dueRuleText, groupLabel, isManager, isRecorder, KINDS, LineBadge, pctTone, StageBadge, type Action, type Line, type LineStatus, type Requirement, type Summary } from './qmsBits';

type Tab = 'my' | 'dashboard' | 'schedule' | 'actions' | 'requirements';

function Stat({ label, value, hint, icon: Icon, alert, onClick }: { label: string; value: string | number; hint: string; icon: typeof Hourglass; alert?: 'rose' | 'amber' | false; onClick?: () => void }) {
  const tone = alert === 'rose' ? '!border-rose-300 !bg-rose-50 dark:!border-rose-900 dark:!bg-rose-950/40' : alert === 'amber' ? '!border-amber-300 !bg-amber-50 dark:!border-amber-800/70 dark:!bg-amber-950/30' : '';
  const num = alert === 'rose' ? 'text-rose-700 dark:text-rose-400' : alert === 'amber' ? 'text-amber-800 dark:text-amber-400' : INK;
  return (
    <button onClick={onClick} className={`${SURF} ${tone} rounded-lg p-4 text-left shadow-sm hover:border-moss transition focus:outline-none focus-visible:ring-2 focus-visible:ring-moss/60`}>
      <div className="flex items-start justify-between gap-2"><span className={`text-xs font-medium ${MUTED}`}>{label}</span><Icon className={`w-4 h-4 ${MUTED}`} /></div>
      <div className={`mt-1 text-[28px] leading-9 font-semibold tabular-nums ${num}`}>{value}</div>
      <div className={`text-[11px] ${MUTED}`}>{hint}</div>
    </button>
  );
}

const thisQuarter = (today: string) => Math.ceil(Number(today.slice(5, 7)) / 3);

/* ---------------- Dashboard ---------------- */
function Dashboard({ go, openLine, openAction }: { go: (t: Tab, q?: Record<string, string>) => void; openLine: (id: string) => void; openAction: (id: string) => void }) {
  const { ref } = useSession();
  const today = ref?.today ?? new Date().toISOString().slice(0, 10);
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [quarter, setQuarter] = useState<number | 0>(thisQuarter(today));
  const { data: d, error } = useApi<Summary>(`/qms/dashboard?year=${year}${quarter ? `&quarter=${quarter}` : ''}`);
  if (error) return <Card><Empty>{error}</Empty></Card>;
  if (!d) return <p className={`text-sm ${MUTED}`}>Loading…</p>;
  const s = d.schedule, a = d.actions;
  const period = quarter ? `Q${quarter} ${year}` : `${year}`;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select aria-label="Year" className={`${INPUT} !w-auto !py-1.5`} value={year} onChange={e => setYear(Number(e.target.value))}>
          {[year - 1, year, year + 1].map(y => <option key={y}>{y}</option>)}</select>
        {[0, 1, 2, 3, 4].map(q => <button key={q} className={pill(quarter === q)} onClick={() => setQuarter(q)}>{q ? `Q${q}` : 'Whole year'}</button>)}
        <Link className={`${BTN_S} ml-auto`} to={`/qms/report?year=${year}${quarter ? `&quarter=${quarter}` : ''}`}><Printer className="w-4 h-4" />Report for {period}</Link>
      </div>
      {!d.scheduleExists && <div className="mb-4 rounded-md bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">The {year} monitoring schedule has not been created yet. Open the Monitoring schedule tab to create it.</div>}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mb-5">
        <Stat label={`On time, ${period}`} value={s.pct == null ? '—' : `${s.pct}%`} hint={`${s.onTime} of ${s.due} due so far`} icon={ShieldCheck} alert={s.pct != null && s.pct < 75 ? 'rose' : s.pct != null && s.pct < 90 ? 'amber' : false} onClick={() => go('schedule')} />
        <Stat label="Overdue activities" value={s.overdueAll} hint={`All of ${year}: past due, nothing recorded`} icon={AlertTriangle} alert={s.overdueAll > 0 && 'rose'} onClick={() => go('schedule', { status: 'Overdue' })} />
        <Stat label="Due soon" value={s.dueSoon} hint={`Within ${ref?.settings.find(x => x.key === 'QMS_DUE_SOON_DAYS')?.value ?? 7} days`} icon={Hourglass} alert={s.dueSoon > 0 && 'amber'} onClick={() => go('schedule', { status: 'Due soon' })} />
        <Stat label="Waiting for verification" value={s.awaitingVerification} hint="Recorded, not yet checked" icon={CheckCheck} onClick={() => go('schedule', { status: 'Submitted' })} />
        <Stat label="Open SIRs and actions" value={a.open} hint={`${a.sirOpen} SIRs · ${a.closedInRange} closed in ${period}`} icon={Wrench} onClick={() => go('actions')} />
        <Stat label="Actions overdue" value={a.overdue} hint="A stage is past its due date" icon={AlertTriangle} alert={a.overdue > 0 && 'rose'} onClick={() => go('actions', { flag: 'overdue' })} />
      </div>
      <div className="grid xl:grid-cols-2 gap-4 mb-4">
        {[{ t: 'On-time rate by manual', rows: s.byManual }, { t: 'On-time rate by section', rows: s.bySection }].map(g => (
          <Card key={g.t} title={`${g.t} · ${period}`}>
            {!g.rows.length ? <Empty>No activities due in this period.</Empty> : (
              <Table head={<><TH>{g.t.endsWith('manual') ? 'Manual' : 'Section'}</TH><TH className="text-right">Due</TH><TH className="text-right">On time</TH><TH className="text-right">Late</TH><TH className="text-right">Overdue</TH><TH className="text-right">Rate</TH></>}>
                {g.rows.map(r => <tr key={r.key}><TD className={`text-sm ${INK}`}>{groupLabel(r.key)}</TD><TD className="text-right tabular-nums">{r.due}</TD><TD className="text-right tabular-nums">{r.onTime}</TD>
                  <TD className="text-right tabular-nums">{r.late || ''}</TD><TD className="text-right tabular-nums text-rose-700 dark:text-rose-400">{r.overdue || ''}</TD>
                  <TD className={`text-right tabular-nums font-semibold ${pctTone(r.pct)}`}>{r.pct == null ? '—' : `${r.pct}%`}</TD></tr>)}
              </Table>)}
          </Card>
        ))}
      </div>
      <div className="grid xl:grid-cols-2 gap-4">
        <Card title={`Overdue activities, ${year} to date`}>
          {!s.overdueList.length ? <Empty>Nothing overdue.</Empty> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">{s.overdueList.slice(0, 15).map(l => (
              <li key={l.id}><button onClick={() => openLine(l.id)} className={`w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left ${ROW}`}>
                <div className="min-w-0 flex-1 basis-56"><ControlNo>{l.code} · {l.period_label}</ControlNo><div className={`text-sm truncate ${INK}`}>{l.title}</div><div className={`text-xs ${MUTED}`}>{l.accountable}</div></div>
                <span className={`text-xs ${MUTED}`}>Due {fmtDate(l.due_date)}</span><Badge tone="rose">{l.status}</Badge></button></li>))}</ul>)}
        </Card>
        <Card title="Open SIRs and actions">
          {!a.openList.length ? <Empty>No open items.</Empty> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">{a.openList.slice(0, 15).map(x => (
              <li key={x.id}><button onClick={() => openAction(x.id)} className={`w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left ${ROW}`}>
                <div className="min-w-0 flex-1 basis-56"><ControlNo>{x.ref_no}{x.sir_no ? ` · SIR ${x.sir_no}` : ''}</ControlNo><div className={`text-sm truncate ${INK}`}>{x.title}</div>
                  <div className={`text-xs ${MUTED}`}>{x.section_name ?? x.responsible_name}{x.flags.length ? ` · ${x.flags.join('; ')}` : ''}</div></div>
                <span className={`text-xs ${MUTED}`}>{x.next_due ? `Due ${fmtDate(x.next_due)}` : ''}</span><StageBadge stage={x.stage} overdue={x.overdue} /></button></li>))}</ul>)}
        </Card>
      </div>
    </>
  );
}

/* ---------------- Monitoring schedule ---------------- */
const STATUS_FILTERS: ('All' | 'Open' | LineStatus)[] = ['Open', 'Overdue', 'Due soon', 'Submitted', 'Returned', 'Verified', 'All'];
function Schedule({ openLine }: { openLine: (id: string) => void }) {
  const { me, ref, toast } = useSession();
  const [params, setParams] = useSearchParams();
  const today = ref?.today ?? '';
  const [year, setYear] = useState(Number(today.slice(0, 4)) || new Date().getFullYear());
  const status = (params.get('status') ?? 'Open') as (typeof STATUS_FILTERS)[number];
  const [manual, setManual] = useState('');
  const [q, setQ] = useState('');
  const { data, error, reload } = useApi<{ year: number; exists: boolean; lines: Line[] }>(`/qms/schedule?year=${year}`);
  const lines = data?.lines ?? [];
  const manuals = useMemo(() => [...new Set(lines.map(l => l.manual))].sort(), [lines]);
  const shown = lines.filter(l => (status === 'All' || (status === 'Open' ? l.open : l.status === status))
    && (!manual || l.manual === manual)
    && (!q || `${l.code} ${l.title} ${l.accountable ?? ''} ${l.record_form}`.toLowerCase().includes(q.toLowerCase())));
  const create = async () => {
    try { const r = await api<{ created: number }>('POST', '/qms/schedule/generate', { year }); toast(`${r.created} lines created for ${year}`); reload(); notifyChanged(); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  const setStatus = (s: string) => { const p = new URLSearchParams(params); p.set('status', s); setParams(p, { replace: true }); };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 p-3 border-b border-slate-200 dark:border-slate-800">
        <select aria-label="Year" className={`${INPUT} !w-auto !py-1.5`} value={year} onChange={e => setYear(Number(e.target.value))}>{[year - 1, year, year + 1].map(y => <option key={y}>{y}</option>)}</select>
        <select aria-label="Manual" className={`${INPUT} !w-auto !py-1.5`} value={manual} onChange={e => setManual(e.target.value)}><option value="">All manuals</option>{manuals.map(m => <option key={m}>{m}</option>)}</select>
        <input aria-label="Search" placeholder="Search activity, code, section…" className={`${INPUT} !py-1.5 flex-1 min-w-[180px]`} value={q} onChange={e => setQ(e.target.value)} />
        {isManager(me) && <button className={BTN_S} onClick={create} title="Adds any missing lines; existing lines are kept"><CalendarPlus className="w-4 h-4" />{data?.exists ? 'Add missing lines' : `Create ${year} schedule`}</button>}
        <a className={BTN_S} href={`/api/qms/schedule?year=${year}&format=csv`}><Download className="w-4 h-4" />CSV</a>
      </div>
      <div className="flex flex-wrap gap-1.5 px-3 py-2">{STATUS_FILTERS.map(s => <button key={s} className={pill(status === s)} onClick={() => setStatus(s)}>{s}</button>)}</div>
      {error ? <Empty>{error}</Empty> : !data ? <Empty>Loading…</Empty> : !data.exists ? <Empty>No schedule for {year} yet.{isManager(me) ? ' Use “Create schedule” above.' : ' The QMS Coordinator creates it.'}</Empty> : !shown.length ? <Empty>No lines match.</Empty> : (
        <Table head={<><TH>Code</TH><TH>Activity</TH><TH>Period</TH><TH className="hidden md:table-cell">Responsible</TH><TH>Due</TH><TH>Status</TH><TH className="hidden lg:table-cell">Done</TH></>}>
          {shown.map(l => (
            <tr key={l.id} className={`${ROW} cursor-pointer`} onClick={() => openLine(l.id)}>
              <TD><ControlNo>{l.code}</ControlNo><div className={`text-[11px] ${MUTED}`}>{l.manual}</div></TD>
              <TD><button className={`text-left text-sm ${INK} hover:underline`} onClick={e => { e.stopPropagation(); openLine(l.id); }}>{l.title}</button><div className={`text-xs ${MUTED}`}>{l.record_form}</div></TD>
              <TD className="text-sm whitespace-nowrap">{l.period_label}</TD>
              <TD className={`hidden md:table-cell text-xs ${MUTED}`}>{l.accountable}</TD>
              <TD className="text-sm whitespace-nowrap">{fmtDate(l.due_date)}</TD>
              <TD><LineBadge s={l.status} late={l.late} /></TD>
              <TD className={`hidden lg:table-cell text-xs ${MUTED} whitespace-nowrap`}>{l.done_on ? fmtDate(l.done_on) : ''}</TD>
            </tr>))}
        </Table>)}
      {data?.exists && <div className={`px-4 py-2.5 text-xs ${MUTED} border-t border-slate-200 dark:border-slate-800`}>{shown.length} of {lines.length} lines</div>}
    </Card>
  );
}

/* ---------------- SIR and actions ---------------- */
function Actions({ openAction }: { openAction: (id: string) => void }) {
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const flag = params.get('flag') ?? 'open';
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [form, setForm] = useState(false);
  const { data, error } = useApi<Action[]>('/qms/actions');
  const shown = (data ?? []).filter(a => (flag === 'all' || (flag === 'overdue' ? a.overdue : flag === 'closed' ? !a.open : a.open))
    && (!kind || a.kind === kind) && (!q || `${a.ref_no} ${a.sir_no ?? ''} ${a.title} ${a.section_name ?? ''} ${a.source}`.toLowerCase().includes(q.toLowerCase())));
  const setFlag = (f: string) => { const p = new URLSearchParams(params); p.set('flag', f); setParams(p, { replace: true }); };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 p-3 border-b border-slate-200 dark:border-slate-800">
        <select aria-label="Type" className={`${INPUT} !w-auto !py-1.5`} value={kind} onChange={e => setKind(e.target.value)}><option value="">All types</option>{KINDS.map(k => <option key={k}>{k}</option>)}</select>
        <input aria-label="Search" placeholder="Search SIR no., title, section…" className={`${INPUT} !py-1.5 flex-1 min-w-[180px]`} value={q} onChange={e => setQ(e.target.value)} />
        {isRecorder(me) && <button className={BTN_P} onClick={() => setForm(true)}><FilePlus2 className="w-4 h-4" />New SIR or action</button>}
        <a className={BTN_S} href="/api/qms/actions?format=csv"><Download className="w-4 h-4" />CSV</a>
      </div>
      <div className="flex flex-wrap gap-1.5 px-3 py-2">{[['open', 'Open'], ['overdue', 'Overdue'], ['closed', 'Closed'], ['all', 'All']].map(([k, l]) => <button key={k} className={pill(flag === k)} onClick={() => setFlag(k)}>{l}</button>)}</div>
      {error ? <Empty>{error}</Empty> : !data ? <Empty>Loading…</Empty> : !shown.length ? <Empty>No items match.</Empty> : (
        <Table head={<><TH>Ref. no.</TH><TH>Title</TH><TH className="hidden md:table-cell">Issued to</TH><TH>Stage</TH><TH>Next due</TH></>}>
          {shown.map(a => (
            <tr key={a.id} className={`${ROW} cursor-pointer`} onClick={() => openAction(a.id)}>
              <TD><ControlNo>{a.ref_no}</ControlNo><div className={`text-[11px] ${MUTED}`}>{a.kind}{a.sir_no ? ` ${a.sir_no}` : ''}{a.classification ? ` · ${a.classification}` : ''}</div></TD>
              <TD><button className={`text-left text-sm ${INK} hover:underline`} onClick={e => { e.stopPropagation(); openAction(a.id); }}>{a.title}</button>
                {a.flags.map(f => <div key={f} className="text-xs text-rose-700 dark:text-rose-400">{f}</div>)}</TD>
              <TD className={`hidden md:table-cell text-xs ${MUTED}`}>{a.section_name ?? a.responsible_name}</TD>
              <TD><StageBadge stage={a.stage} overdue={a.overdue} /></TD>
              <TD className="text-sm whitespace-nowrap">{a.next_due ? fmtDate(a.next_due) : '—'}</TD>
            </tr>))}
        </Table>)}
      {form && <ActionForm onClose={() => setForm(false)} onSaved={openAction} />}
    </Card>
  );
}

/* ---------------- Requirements ---------------- */
function Requirements() {
  const { is } = useSession();
  const { data, error } = useApi<Requirement[]>('/qms/requirements');
  const [edit, setEdit] = useState<Requirement | 'new' | null>(null);
  const [manual, setManual] = useState('');
  const manuals = [...new Set((data ?? []).map(r => r.manual))].sort();
  const rows = (data ?? []).filter(r => !manual || r.manual === manual);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 p-3 border-b border-slate-200 dark:border-slate-800">
        <select aria-label="Manual" className={`${INPUT} !w-auto !py-1.5`} value={manual} onChange={e => setManual(e.target.value)}><option value="">All manuals</option>{manuals.map(m => <option key={m}>{m}</option>)}</select>
        <span className={`text-sm ${MUTED} flex-1`}>What the QMS manuals require to be done regularly. The yearly schedule is built from this list.</span>
        {is('admin') && <button className={BTN_P} onClick={() => setEdit('new')}><ClipboardList className="w-4 h-4" />Add requirement</button>}
      </div>
      {error ? <Empty>{error}</Empty> : !data ? <Empty>Loading…</Empty> : (
        <Table head={<><TH>Code</TH><TH>What must be done</TH><TH>How often</TH><TH className="hidden lg:table-cell">Due</TH><TH className="hidden md:table-cell">Responsible</TH><TH /></>}>
          {rows.map(r => (
            <tr key={r.id} className={r.active ? '' : 'opacity-50'}>
              <TD><ControlNo>{r.code}</ControlNo><div className={`text-[11px] ${MUTED}`}>{r.manual}{r.clause ? ` · ${r.clause}` : ''}</div></TD>
              <TD><div className={`text-sm ${INK}`}>{r.title}</div><div className={`text-xs ${MUTED}`}>{r.record_form}</div>{r.notes && <div className={`text-[11px] ${MUTED} italic`}>{r.notes}</div>}</TD>
              <TD className="text-sm">{r.frequency}{r.per_section && <div className={`text-[11px] ${MUTED}`}>each section</div>}</TD>
              <TD className={`hidden lg:table-cell text-xs ${MUTED}`}>{dueRuleText(r)}</TD>
              <TD className={`hidden md:table-cell text-xs ${MUTED}`}>{r.owner_name ?? r.responsible}</TD>
              <TD>{is('admin') && <button className={BTN_XS} onClick={() => setEdit(r)}><Pencil className="w-3 h-3" />Edit</button>}{!r.active && <Badge>Inactive</Badge>}</TD>
            </tr>))}
        </Table>)}
      {edit && <RequirementForm edit={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

/* ---------------- My items ---------------- */
function MyItems({ openLine, openAction }: { openLine: (id: string) => void; openAction: (id: string) => void }) {
  const { me } = useSession();
  const { data, error } = useApi<{ today: string; lines: Line[]; toVerify: Line[]; actions: Action[] }>('/qms/my');
  if (error) return <Card><Empty>{error}</Empty></Card>;
  if (!data) return <p className={`text-sm ${MUTED}`}>Loading…</p>;
  const lineList = (ls: Line[], empty: string) => !ls.length ? <Empty>{empty}</Empty> : (
    <ul className="divide-y divide-slate-100 dark:divide-slate-800">{ls.map(l => (
      <li key={l.id}><button onClick={() => openLine(l.id)} className={`w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left ${ROW}`}>
        <div className="min-w-0 flex-1 basis-56"><ControlNo>{l.code} · {l.period_label}{l.section_code ? ` · ${l.section_code}` : ''}</ControlNo><div className={`text-sm ${INK}`}>{l.title}</div><div className={`text-xs ${MUTED}`}>{l.record_form}</div></div>
        <span className={`text-xs ${MUTED}`}>Due {fmtDate(l.due_date)}</span><LineBadge s={l.status} late={l.late} /></button></li>))}</ul>);
  return (
    <div className="grid xl:grid-cols-2 gap-4">
      <Card title="Activities due from me (next 31 days and overdue)">{lineList(data.lines, me?.role === 'owner' ? 'Nothing due from your section.' : 'No activities are assigned to your account.')}</Card>
      <Card title="SIRs and actions for me">
        {!data.actions.length ? <Empty>No open items.</Empty> : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">{data.actions.map(a => (
            <li key={a.id}><button onClick={() => openAction(a.id)} className={`w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left ${ROW}`}>
              <div className="min-w-0 flex-1 basis-56"><ControlNo>{a.ref_no}{a.sir_no ? ` · SIR ${a.sir_no}` : ''}</ControlNo><div className={`text-sm ${INK}`}>{a.title}</div>
                {a.flags.map(f => <div key={f} className="text-xs text-rose-700 dark:text-rose-400">{f}</div>)}</div>
              <span className={`text-xs ${MUTED}`}>{a.next_due ? `Due ${fmtDate(a.next_due)}` : ''}</span><StageBadge stage={a.stage} overdue={a.overdue} /></button></li>))}</ul>)}
      </Card>
      {isManager(me) && <Card title="Records waiting for my verification" className="xl:col-span-2">{lineList(data.toVerify, 'Nothing to verify.')}</Card>}
    </div>
  );
}

export default function QmsPage() {
  const { me, is } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') ?? (is('owner') ? 'my' : 'dashboard')) as Tab;
  const [lineId, setLineId] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const go = (t: Tab, extra: Record<string, string> = {}) => setParams(new URLSearchParams({ tab: t, ...extra }));
  return (
    <>
      <PageHeader title="QMS Monitoring" sub={me?.role === 'owner' ? `Monitoring activities, SIRs and actions of ${me.section_code ?? 'your section'}` : 'Monitoring schedule from the QMS manuals, SIRs and actions, and on-time performance'} />
      <div className="mb-4"><Tabs<Tab> value={tab} onChange={t => go(t)} tabs={[
        { id: 'my', label: 'My items' }, { id: 'dashboard', label: 'Dashboard' }, { id: 'schedule', label: 'Monitoring schedule' },
        { id: 'actions', label: 'SIRs and actions' }, { id: 'requirements', label: 'Requirements' }]} /></div>
      {tab === 'my' && <MyItems openLine={setLineId} openAction={setActionId} />}
      {tab === 'dashboard' && <Dashboard go={go} openLine={setLineId} openAction={setActionId} />}
      {tab === 'schedule' && <Schedule openLine={setLineId} />}
      {tab === 'actions' && <Actions openAction={setActionId} />}
      {tab === 'requirements' && <Requirements />}
      {lineId && <LineDrawer id={lineId} onClose={() => setLineId(null)} />}
      {actionId && <ActionDrawer key={actionId} id={actionId} onClose={() => setActionId(null)} onOpen={setActionId} />}
    </>
  );
}
