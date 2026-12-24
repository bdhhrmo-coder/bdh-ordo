// QMS dashboard (Phase 1.1): four areas on one page, each with its own time frame. Every number opens the
// Monitoring schedule or SIRs and actions tab already filtered to the items behind it.
// Definitions: docs/QMS.md (version shown at the bottom of the page).
import { Activity, AlertTriangle, BadgeCheck, ClipboardX, Gauge, GraduationCap, SearchCheck, Truck, CheckCheck, Clock, Hourglass, Megaphone, Printer, Scale, ShieldAlert, ShieldCheck, Undo2, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Card, ControlNo, Empty, TD, TH, Table } from '../../components/ui';
import { useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_S, INK, INPUT, MUTED, ROW, SURF, pill } from '../../lib/ui';
import { INCIDENTS_IN_ORDO, incidentAccess } from './IncidentTab';
import { isManager, KEY_LABEL, manualFull, manualName, monthLabel, pctTone, StageBadge, type Counted, type KeyName, type Requirement, type Summary } from './qmsBits';

export type Go = (tab: 'schedule' | 'actions' | 'requirements' | 'roa' | 'compliance' | 'licenses' | 'kpis' | 'incidents' | 'calibration' | 'providers' | 'findings' | 'competence', filters?: Record<string, string>) => void;

const thisQuarter = (today: string) => Math.ceil(Number(today.slice(5, 7)) / 3);
const lastDay = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();

function Stat({ label, value, hint, icon: Icon, alert, onClick }:
  { label: string; value: string | number; hint: string; icon: typeof Hourglass; alert?: 'rose' | 'amber' | false; onClick?: () => void }) {
  const tone = alert === 'rose' ? '!border-rose-300 !bg-rose-50 dark:!border-rose-900 dark:!bg-rose-950/40' : alert === 'amber' ? '!border-amber-300 !bg-amber-50 dark:!border-amber-800/70 dark:!bg-amber-950/30' : '';
  const num = alert === 'rose' ? 'text-rose-700 dark:text-rose-400' : alert === 'amber' ? 'text-amber-800 dark:text-amber-400' : INK;
  const body = (
    <>
      <div className="flex items-start justify-between gap-2"><span className={`text-xs font-medium ${MUTED}`}>{label}</span><Icon className={`w-4 h-4 shrink-0 ${MUTED}`} /></div>
      <div className={`mt-1 text-2xl leading-8 font-semibold tabular-nums ${num}`}>{value}</div>
      <div className={`text-[11px] leading-snug ${MUTED}`}>{hint}</div>
    </>
  );
  const cls = `${SURF} ${tone} rounded-lg p-3 text-left shadow-sm`;
  return onClick
    ? <button onClick={onClick} className={`${cls} hover:border-moss transition focus:outline-none focus-visible:ring-2 focus-visible:ring-moss/60`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** Area heading: number, title and the time frame it covers. */
const AreaHead = ({ n, title, frame }: { n: number; title: string; frame: string }) => (
  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mb-2 mt-6 first:mt-0">
    <h2 className={`text-base font-semibold ${INK}`}><span className="text-moss">{n}.</span> {title}</h2>
    <span className={`text-xs ${MUTED}`}>{frame}</span>
  </div>
);

function CountTable({ title, rows, onPick, empty }: { title: string; rows: Counted[]; onPick?: (k: string) => void; empty: string }) {
  const max = Math.max(1, ...rows.map(r => r.count));
  return (
    <Card title={title}>
      {!rows.length ? <Empty>{empty}</Empty> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map(r => (
            <li key={r.key}>
              <button disabled={!onPick || !r.count} onClick={() => onPick?.(r.key)} className={`w-full flex items-center gap-3 px-4 py-2 text-left ${onPick && r.count ? ROW : ''}`}>
                <span className={`flex-1 text-sm ${INK}`}>{r.key}</span>
                <span className="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden hidden sm:block"><span className="block h-full bg-moss" style={{ width: `${100 * r.count / max}%` }} /></span>
                <span className={`w-8 text-right text-sm tabular-nums font-semibold ${INK}`}>{r.count}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function DashboardTab({ go, openLine, openAction }: { go: Go; openLine: (id: string) => void; openAction: (id: string) => void }) {
  const { me, ref, dark, is } = useSession();
  const canIncidents = incidentAccess(me?.username, ref?.settings).read;
  const today = ref?.today ?? new Date().toISOString().slice(0, 10);
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [quarter, setQuarter] = useState<number>(thisQuarter(today));
  const [by, setBy] = useState<KeyName>('manual');
  const [asTable, setAsTable] = useState(false);
  const { data: d, error } = useApi<Summary>(`/qms/dashboard?year=${year}${quarter ? `&quarter=${quarter}` : ''}`);
  const { data: reqs } = useApi<Requirement[]>(is('admin') ? '/qms/requirements' : null);
  if (error) return <Card><Empty>{error}</Empty></Card>;
  if (!d) return <p className={`text-sm ${MUTED}`}>Loading…</p>;

  const p = d.period, c = d.current, a = d.actionAnalytics;
  const period = quarter ? `Q${quarter} ${year}` : `${year}`;
  const range = { from: d.from, to: d.to, year: String(year) };
  const unconfirmed = (reqs ?? []).filter(r => r.active && !r.due_confirmed).length;
  const mgr = isManager(me);
  const axis = dark ? '#9FB0A3' : '#4F635E', grid = dark ? '#263329' : '#D8E0D4';
  const trend = d.trend.map(t => ({ ...t, label: monthLabel(t.month) }));
  const openMonth = (ym: string) => go('schedule', { year: ym.slice(0, 4), from: `${ym}-01`, to: `${ym}-${lastDay(ym)}`, status: 'All' });

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <select aria-label="Year" className={`${INPUT} !w-auto !py-1.5`} value={year} onChange={e => setYear(Number(e.target.value))}>
          {[year - 1, year, year + 1].map(y => <option key={y}>{y}</option>)}</select>
        {[0, 1, 2, 3, 4].map(q => <button key={q} className={pill(quarter === q)} onClick={() => setQuarter(q)}>{q ? `Q${q}` : 'Whole year'}</button>)}
        {me?.role !== 'owner' && <Link className={`${BTN_S} ml-auto`}
          to={`/qms/report?year=${year}${quarter ? `&quarter=${quarter}` : ''}`}><Printer className="w-4 h-4" />Report for {period}</Link>}
      </div>
      {!d.scheduleExists && <div className="mb-3 rounded-md bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">The {year} monitoring schedule has not been created yet.{mgr ? ' Open Monitoring schedule to create it.' : ''}</div>}
      {unconfirmed > 0 && <button onClick={() => go('requirements', { confirm: 'no' })} className="mb-3 w-full text-left rounded-md bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200 hover:underline">
        {unconfirmed} monitoring due date{unconfirmed > 1 ? 's are' : ' is'} not yet confirmed by the Document Controller. Open the list.</button>}

      {/* ---------- Area 1 ---------- */}
      <AreaHead n={1} title="Performance in the selected period" frame={`Activities due ${fmtDate(d.from)} to ${fmtDate(d.to)}, counted as of ${fmtDate(d.today)}`} />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-3">
        <Stat label="On-time rate" value={p.pct == null ? '—' : `${p.pct}%`} hint="Done on or before the due date ÷ due so far" icon={ShieldCheck}
          alert={p.pct != null && p.pct < 75 ? 'rose' : p.pct != null && p.pct < 90 ? 'amber' : false} onClick={() => go('schedule', { ...range, status: 'All' })} />
        <Stat label="Due so far" value={p.due} hint={`In ${period}, not-applicable left out`} icon={Clock} onClick={() => go('schedule', { ...range, status: 'All' })} />
        <Stat label="Done on time" value={p.onTime} hint="Recorded by the due date" icon={CheckCheck} onClick={() => go('schedule', { ...range, status: 'All' })} />
        <Stat label="Done late" value={p.late} hint="Recorded after the due date" icon={Hourglass} alert={p.late > 0 && 'amber'} onClick={() => go('schedule', { ...range, status: 'All', late: '1' })} />
        <Stat label="Still overdue" value={p.overdue} hint={`Due in ${period}, nothing recorded`} icon={AlertTriangle} alert={p.overdue > 0 && 'rose'} onClick={() => go('schedule', { ...range, status: 'Overdue' })} />
      </div>
      <Card title={<span className="flex flex-wrap items-center gap-2">On-time rate by {(['manual', 'section', 'role', 'person'] as KeyName[]).map(k =>
        <button key={k} className={pill(by === k)} onClick={() => setBy(k)}>{KEY_LABEL[k]}</button>)}</span>}>
        {!p.breakdowns[by].length ? <Empty>No activities due in this period.</Empty> : (
          <Table head={<><TH>{KEY_LABEL[by]}</TH><TH className="text-right">Due</TH><TH className="text-right">On time</TH><TH className="text-right">Late</TH><TH className="text-right">Overdue</TH><TH className="text-right">Rate</TH></>}>
            {p.breakdowns[by].map(r => (
              <tr key={r.key} className={`${ROW} cursor-pointer`} onClick={() => go('schedule', { ...range, status: 'All', [by]: r.key })}>
                <TD className={`text-sm ${INK}`}><button className="text-left hover:underline" title={by === 'manual' ? manualFull(r.key) : undefined} onClick={e => { e.stopPropagation(); go('schedule', { ...range, status: 'All', [by]: r.key }); }}>{by === 'manual' ? manualName(r.key) : r.key}</button></TD>
                <TD className="text-right tabular-nums">{r.due}</TD><TD className="text-right tabular-nums">{r.onTime}</TD>
                <TD className="text-right tabular-nums">{r.late || ''}</TD><TD className="text-right tabular-nums text-rose-700 dark:text-rose-400">{r.overdue || ''}</TD>
                <TD className={`text-right tabular-nums font-semibold ${pctTone(r.pct)}`}>{r.pct == null ? '—' : `${r.pct}%`}</TD>
              </tr>))}
          </Table>)}
        {by === 'person' && <p className={`px-4 py-2 text-xs ${MUTED}`}>“No account assigned” = the requirement has no Ordo account named as responsible. The Document Controller assigns one under Requirements.</p>}
        {by === 'section' && <p className={`px-4 py-2 text-xs ${MUTED}`}>“No section (hospital-wide role)” = activities of a QMS role (e.g. Document Controller) whose account has no section. See “Responsible role” for who they are.</p>}
      </Card>

      {/* ---------- Area 2 ---------- */}
      <AreaHead n={2} title="Needs management attention now" frame={`As of ${fmtDate(d.today)}, all periods`} />
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 mb-3">
        <Stat label="Overdue activities" value={c.overdue} hint="Past due, nothing recorded" icon={AlertTriangle} alert={c.overdue > 0 && 'rose'} onClick={() => go('schedule', { status: 'Overdue' })} />
        <Stat label="Due soon" value={c.dueSoon} hint={`Within ${ref?.settings.find(x => x.key === 'QMS_DUE_SOON_DAYS')?.value ?? 7} days`} icon={Hourglass} alert={c.dueSoon > 0 && 'amber'} onClick={() => go('schedule', { status: 'Due soon' })} />
        <Stat label="Waiting for verification" value={c.awaitingVerification} hint="Recorded, not yet checked" icon={CheckCheck} onClick={() => go('schedule', { status: 'Submitted' })} />
        <Stat label="Returned records" value={c.returned} hint="Sent back for correction" icon={Undo2} alert={c.returned > 0 && 'amber'} onClick={() => go('schedule', { status: 'Returned' })} />
        <Stat label="Actions overdue" value={c.actionsOverdue} hint={`${c.actionsOpen} SIRs and actions open`} icon={Wrench} alert={c.actionsOverdue > 0 && 'rose'} onClick={() => go('actions', { flag: 'overdue' })} />
        <Stat label="Escalations awaiting response" value={c.escalationsAwaitingResponse} hint="No management response recorded" icon={Megaphone} alert={c.escalationsAwaitingResponse > 0 && 'amber'} onClick={() => go('actions', { flag: 'escalated' })} />
        {c.roaFlagged != null && <>
          <Stat label="Risk register flags" value={c.roaFlagged} hint="ROA entries with a flag" icon={ShieldAlert} alert={!!c.roaFlagged && 'amber'} onClick={() => go('roa', {})} />
          <Stat label={`Noncompliance (${d.registers?.compliance.quarter ?? 'this quarter'})`} value={c.obligationsNC ?? 0} hint={`Not yet evaluated: ${d.registers?.compliance.notEvaluated ?? 0}`} icon={Scale} alert={!!c.obligationsNC && 'rose'} onClick={() => go('compliance', {})} />
          <Stat label="Licenses needing action" value={c.licensesAttention ?? 0} hint="Renewal due, overdue or expired" icon={BadgeCheck} alert={!!c.licensesAttention && 'rose'} onClick={() => go('licenses', {})} />
        </>}
        {c.kpiBelow != null && <>
          <Stat label={`KPIs below target (${d.registers?.kpi?.total ?? 0} active)`} value={c.kpiBelow} hint={`Review needed (AO-12): ${c.kpiReview ?? 0}`} icon={Activity} alert={!!c.kpiBelow && 'rose'} onClick={() => go('kpis', {})} />
          {INCIDENTS_IN_ORDO && <Stat label="Incident reviews overdue" value={c.incidentReviewsOverdue ?? 0} hint={`Open incident reports: ${c.incidentsOpen ?? 0} (counts only)`} icon={ClipboardX}
            alert={!!c.incidentReviewsOverdue && 'rose'} onClick={canIncidents ? () => go('incidents', {}) : undefined} />}
        </>}
        {c.calAttention != null && <>
          <Stat label="Equipment needing calibration" value={c.calAttention} hint={`Due in 30 days, overdue or do not use · ${d.registers?.calibration?.pctCalibrated ?? '—'}% calibrated`} icon={Gauge}
            alert={!!c.calAttention && ((d.registers?.calibration?.overdue ?? 0) + (d.registers?.calibration?.doNotUse ?? 0) > 0 ? 'rose' : 'amber')} onClick={() => go('calibration', {})} />
          <Stat label="Providers below Acceptable" value={c.providersBelow ?? 0} hint={`Evaluation due: ${d.registers?.providers?.evaluationDue ?? 0}`} icon={Truck}
            alert={!!c.providersBelow && 'rose'} onClick={() => go('providers', {})} />
        </>}
        {c.findingsOpen != null && <>
          <Stat label="Audit findings open" value={c.findingsOpen} hint={`Overdue, escalate: ${c.findingsOverdue ?? 0} · SIR needed: ${d.registers?.findings?.sirNeeded ?? 0}`} icon={SearchCheck}
            alert={!!c.findingsOverdue && 'rose'} onClick={() => go('findings', {})} />
          <Stat label="Competence: expired licenses and open gaps" value={c.competenceAttention ?? 0}
            hint={`License expired ${d.registers?.competence?.licenseExpired ?? 0} · open gaps ${d.registers?.competence?.gapsOpen ?? 0} · refresher overdue ${d.registers?.competence?.refresherOverdue ?? 0} (counts only)`}
            icon={GraduationCap} alert={!!d.registers?.competence?.licenseExpired && 'rose'} onClick={() => go('competence', {})} />
        </>}
      </div>
      <div className="grid xl:grid-cols-2 gap-4">
        <Card title="Overdue activities">
          {!c.overdueList.length ? <Empty>Nothing overdue.</Empty> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">{c.overdueList.slice(0, 12).map(l => (
              <li key={l.id}><button onClick={() => openLine(l.id)} className={`w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left ${ROW}`}>
                <div className="min-w-0 flex-1 basis-56"><ControlNo>{l.code} · {l.period_label}</ControlNo><div className={`text-sm truncate ${INK}`}>{l.title}</div>
                  <div className={`text-xs ${MUTED}`}>{l.keys.role} · {l.keys.person}</div></div>
                <span className={`text-xs ${MUTED}`}>Due {fmtDate(l.due_date)}</span><Badge tone="rose">{l.status}</Badge></button></li>))}
              {c.overdueList.length > 12 && <li><button className={`w-full px-4 py-2 text-sm text-left ${MUTED} hover:underline`} onClick={() => go('schedule', { status: 'Overdue' })}>All {c.overdueList.length} overdue activities</button></li>}
            </ul>)}
        </Card>
        <Card title="Overdue SIRs and actions">
          {!c.overdueActions.length ? <Empty>No overdue SIRs or actions.</Empty> : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">{c.overdueActions.map(x => (
              <li key={x.id}><button onClick={() => openAction(x.id)} className={`w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left ${ROW}`}>
                <div className="min-w-0 flex-1 basis-56"><ControlNo>{x.ref_no}{x.sir_no ? ` · SIR ${x.sir_no}` : ''}</ControlNo><div className={`text-sm truncate ${INK}`}>{x.title}</div>
                  <div className="text-xs text-rose-700 dark:text-rose-400">{x.flags.join('; ')}</div></div>
                <span className={`text-xs ${MUTED}`}>{x.section_name ?? x.responsible_name}</span><StageBadge stage={x.stage} overdue /></button></li>))}</ul>)}
        </Card>
      </div>

      {/* ---------- Area 3 ---------- */}
      <AreaHead n={3} title="12-month trend" frame={`${monthLabel(d.trend[0].month)} to ${monthLabel(d.trend[11].month)}, by month of the due date`} />
      <Card title="On-time rate and activities not done by month end" action={<button className={pill(asTable)} onClick={() => setAsTable(t => !t)}>{asTable ? 'Show chart' : 'Show as table'}</button>}>
        {asTable ? (
          <Table head={<><TH>Month</TH><TH className="text-right">Due</TH><TH className="text-right">On time</TH><TH className="text-right">Not done by month end</TH><TH className="text-right">Rate</TH></>}>
            {trend.map(t => <tr key={t.month} className={`${ROW} cursor-pointer`} onClick={() => openMonth(t.month)}><TD className="text-sm">{t.label}</TD><TD className="text-right tabular-nums">{t.due}</TD>
              <TD className="text-right tabular-nums">{t.onTime}</TD><TD className="text-right tabular-nums">{t.notDoneByMonthEnd}</TD>
              <TD className={`text-right tabular-nums font-semibold ${pctTone(t.pct)}`}>{t.pct == null ? '—' : `${t.pct}%`}</TD></tr>)}
          </Table>
        ) : (
          <div className="h-64 p-2">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend} margin={{ left: -12, right: 0, top: 8, bottom: 0 }} onClick={(e: { activeLabel?: string } | null) => {
                const t = trend.find(x => x.label === e?.activeLabel); if (t) openMonth(t.month); }}>
                <CartesianGrid vertical={false} stroke={grid} />
                <XAxis dataKey="label" tick={{ fill: axis, fontSize: 11 }} stroke={grid} />
                <YAxis yAxisId="n" allowDecimals={false} tick={{ fill: axis, fontSize: 11 }} stroke={grid} />
                <YAxis yAxisId="p" orientation="right" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fill: axis, fontSize: 11 }} stroke={grid} />
                <Tooltip contentStyle={{ background: dark ? '#151D17' : '#fff', border: `1px solid ${grid}`, borderRadius: 8, fontSize: 12, color: dark ? '#F1F5EE' : '#1E261C' }}
                  formatter={(v: number, name: string) => name === 'On-time rate' ? [`${v}%`, name] : [v, name]} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: axis }} />
                <Bar yAxisId="n" isAnimationActive={false} dataKey="notDoneByMonthEnd" name="Not done by month end" fill={dark ? '#9F4A4A' : '#E8A5A5'} radius={[3, 3, 0, 0]} />
                <Line yAxisId="p" isAnimationActive={false} dataKey="pct" name="On-time rate" stroke={dark ? '#BAC8B1' : '#404E3B'} strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className={`px-4 py-2 text-xs ${MUTED}`}>Click a month to see its activities. A month with nothing due shows no rate.</p>
      </Card>

      {/* ---------- Area 4 ---------- */}
      <AreaHead n={4} title="SIRs and corrective actions" frame={`Open items as of ${fmtDate(d.today)}; closures in ${period}`} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
        <Stat label="Open items" value={a.open} hint={a.byKind.map(k => `${k.count} ${k.key}`).join(' · ') || 'None'} icon={Wrench} onClick={() => go('actions', { flag: 'open' })} />
        <Stat label="Over 90 days old" value={a.aging[3]?.count ?? 0} hint="Open, counted from detection" icon={Clock} alert={(a.aging[3]?.count ?? 0) > 0 && 'amber'} onClick={() => go('actions', { flag: 'open', age: 'Over 90 days' })} />
        <Stat label={`Closed in ${period}`} value={a.closedInRange} hint="Verified closed in the period" icon={CheckCheck} onClick={() => go('actions', { flag: 'closed' })} />
        <Stat label="Closed on time" value={a.closedOnTimePct == null ? '—' : `${a.closedOnTimePct}%`} hint={`${a.closedOnTime} of ${a.closedWithDue} completed by the committed date`} icon={ShieldCheck} />
      </div>
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
        <CountTable title="Open by stage" rows={a.byStage} empty="No open items." onPick={k => go('actions', { flag: 'open', stage: k })} />
        <CountTable title="Open by source" rows={a.bySource} empty="No open items." onPick={k => go('actions', { flag: 'open', source: k })} />
        <CountTable title="Open SIRs by classification" rows={a.byClassification} empty="No open SIRs." onPick={k => go('actions', { flag: 'open', classification: k })} />
        <CountTable title="Age of open items" rows={a.aging} empty="No open items." onPick={k => go('actions', { flag: 'open', age: k })} />
      </div>
      <p className={`mt-4 text-[11px] ${MUTED}`}>Indicator definitions version {d.definitionsVersion} (docs/QMS.md).</p>
    </>
  );
}
