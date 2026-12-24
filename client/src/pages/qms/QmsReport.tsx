// Quarterly (or yearly) QMS monitoring report, for printing. Signatures stay on paper.
// Draft = live figures. Final = an immutable snapshot (version N) taken when the Coordinator finalized it;
// a later finalization creates a new version and the earlier one is marked superseded.
import { INCIDENTS_IN_ORDO } from './IncidentTab';
import { ArrowLeft, Lock, Printer } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import seal from '../../assets/bdh-seal.png';
import { Field, Modal, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate, fmtTs } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_P, BTN_S, INPUT, MUTED } from '../../lib/ui';
import { isManager, KEY_LABEL, manualName, type KeyName, type Summary } from './qmsBits';

const T = 'w-full text-[12px] border-collapse [&_th]:border [&_td]:border [&_th]:border-slate-400 [&_td]:border-slate-400 [&_th]:px-2 [&_td]:px-2 [&_th]:py-1 [&_td]:py-1 [&_th]:text-left [&_th]:bg-slate-100 print:[&_th]:bg-slate-100';
interface SnapMeta { id: string; year: number; quarter: number | null; version: number; data_cutoff_at: string; definitions_version: string; finalized_at: string; finalized_by_name: string; note: string; }
interface Snap extends SnapMeta { figures: Summary; latest_version: number; }

function ReportBody({ d, period, stamp }: { d: Summary; period: string; stamp: React.ReactNode }) {
  const p = d.period, a = d.actions, aa = d.actionAnalytics;
  const pct = (x: number | null) => x == null ? '—' : `${x}%`;
  const n = (i: number, t: string) => <h2 className="font-semibold text-sm mb-1">{i}. {t}</h2>;
  return (
    <article className="bg-white text-black max-w-[820px] mx-auto p-8 print:p-0 shadow-sm print:shadow-none rounded-lg print:rounded-none space-y-5">
      <header className="flex items-center gap-4 border-b-2 border-black pb-3">
        <img src={seal} alt="" className="w-16 h-16" />
        <div><div className="text-[13px]">Republic of the Philippines · Province of Palawan</div><div className="text-lg font-bold">BATARAZA DISTRICT HOSPITAL</div><div className="text-[13px]">CQI Committee / Quality Management System</div></div>
      </header>
      <div className="text-center"><h1 className="text-base font-bold uppercase">QMS Monitoring Report</h1><p className="text-[13px]">{period} ({fmtDate(d.from)} to {fmtDate(d.to)})</p>{stamp}</div>

      <section>{n(1, 'Performance in the period')}
        <table className={T}><tbody>
          <tr><th>Monitoring activities due in the period</th><td className="text-right">{p.due}</td><th>Done on time</th><td className="text-right">{p.onTime} ({pct(p.pct)})</td></tr>
          <tr><th>Done late</th><td className="text-right">{p.late}</td><th>Still overdue (due in the period)</th><td className="text-right">{p.overdue}</td></tr>
        </tbody></table>
        <p className="text-[11px] mt-1">On-time rate = activities done on or before the due date ÷ activities already due in the period (not-applicable lines excluded).</p>
      </section>

      {(['manual', 'section', 'role', 'person'] as KeyName[]).map((k, i) => (
        <section key={k} className="break-inside-avoid">{n(i + 2, `On-time rate by ${KEY_LABEL[k].toLowerCase()}`)}
          <table className={T}><thead><tr><th>{KEY_LABEL[k]}</th><th className="!text-right">Due</th><th className="!text-right">On time</th><th className="!text-right">Late</th><th className="!text-right">Overdue</th><th className="!text-right">Rate</th></tr></thead>
            <tbody>{p.breakdowns[k].length ? p.breakdowns[k].map(r => <tr key={r.key}><td>{k === 'manual' ? manualName(r.key, true) : r.key}</td><td className="text-right">{r.due}</td><td className="text-right">{r.onTime}</td><td className="text-right">{r.late}</td><td className="text-right">{r.overdue}</td><td className="text-right font-semibold">{pct(r.pct)}</td></tr>)
              : <tr><td colSpan={6}>No activities due in the period.</td></tr>}</tbody></table>
        </section>))}

      <section>{n(6, `Needs management attention (as of ${fmtDate(d.today)}, all periods)`)}
        <table className={T}><tbody>
          <tr><th>Overdue activities</th><td className="text-right">{d.current.overdue}</td><th>Waiting for verification</th><td className="text-right">{d.current.awaitingVerification}</td></tr>
          <tr><th>Returned records</th><td className="text-right">{d.current.returned}</td><th>Open SIRs and actions (overdue)</th><td className="text-right">{d.current.actionsOpen} ({d.current.actionsOverdue})</td></tr>
          <tr><th>Escalations awaiting management response</th><td className="text-right">{d.current.escalationsAwaitingResponse}</td><th>Open items over 90 days old</th><td className="text-right">{aa.aging[3]?.count ?? 0}</td></tr>
        </tbody></table>
        <table className={`${T} mt-2`}><thead><tr><th>Code</th><th>Overdue activity</th><th>Period</th><th>Responsible</th><th>Due</th></tr></thead>
          <tbody>{d.current.overdueList.length ? d.current.overdueList.map(l => <tr key={l.id}><td className="whitespace-nowrap">{l.code}</td><td>{l.title}</td><td className="whitespace-nowrap">{l.period_label}</td><td>{l.keys.role}<br />{l.keys.person}</td><td className="whitespace-nowrap">{fmtDate(l.due_date)}</td></tr>)
            : <tr><td colSpan={5}>None.</td></tr>}</tbody></table>
      </section>

      <section>{n(7, 'SIRs and corrective actions')}
        <table className={T}><tbody>
          <tr><th>Closed in the period</th><td className="text-right">{aa.closedInRange}</td><th>Closed on or before the committed date</th><td className="text-right">{aa.closedOnTime} of {aa.closedWithDue} ({pct(aa.closedOnTimePct)})</td></tr>
          <tr><th>Open by stage</th><td colSpan={3}>{aa.byStage.map(x => `${x.key}: ${x.count}`).join(' · ') || 'None'}</td></tr>
          <tr><th>Open by source</th><td colSpan={3}>{aa.bySource.map(x => `${x.key}: ${x.count}`).join(' · ') || 'None'}</td></tr>
        </tbody></table>
        <table className={`${T} mt-2`}><thead><tr><th>Ref. no.</th><th>Title</th><th>Issued to</th><th>Stage</th><th>Next due</th></tr></thead>
          <tbody>{a.openList.length ? a.openList.map(x => <tr key={x.id}><td className="whitespace-nowrap">{x.ref_no}{x.sir_no ? <><br />SIR {x.sir_no}</> : null}</td><td>{x.title}{x.flags.length ? <div className="text-[11px] italic">{x.flags.join('; ')}</div> : null}</td>
            <td>{x.section_name ?? x.responsible_name}</td><td>{x.stage}</td><td className="whitespace-nowrap">{x.next_due ? fmtDate(x.next_due) : '—'}</td></tr>)
            : <tr><td colSpan={5}>None.</td></tr>}</tbody></table>
      </section>
      {d.registers && <section className="break-inside-avoid">{n(8, `Risks, compliance obligations and licenses (as of ${fmtDate(d.registers.asOf)})`)}
        <table className={T}><tbody>
          <tr><th>Risks and opportunities (AO-03F03)</th><td>{d.registers.roa.entries} entries ({d.registers.roa.forValidation} for validation) · initial rating High {d.registers.roa.high}, Moderate {d.registers.roa.moderate}, Low {d.registers.roa.low} · {d.registers.roa.flagged} with a flag · {d.registers.roa.overdueActions} with an overdue action · {d.registers.roa.opportunitiesPursued} opportunities pursued</td></tr>
          <tr><th>Compliance obligations (AO-04F01), {d.registers.compliance.quarter}</th><td>{d.registers.compliance.active} active · F {d.registers.compliance.F}, P {d.registers.compliance.P}, NC {d.registers.compliance.NC}, N/A {d.registers.compliance.NA} · not yet evaluated {d.registers.compliance.notEvaluated} · catch-up plan overdue {d.registers.compliance.catchupOverdue} · SIR needed {d.registers.compliance.sirNeeded}</td></tr>
          <tr><th>Licenses and permits (AO-04F02)</th><td>{d.registers.licenses.current} current · renewal due {d.registers.licenses.due} · renewal overdue {d.registers.licenses.overdue} · filed, awaiting new license {d.registers.licenses.filed} · expired {d.registers.licenses.expired}</td></tr>
        </tbody></table>
      </section>}
      {d.registers?.kpi && d.registers.incidents && <section className="break-inside-avoid">{n(9, `Quality objectives and KPIs${INCIDENTS_IN_ORDO ? ' and incidents' : ''} (as of ${fmtDate(d.registers.asOf)})`)}
        <table className={T}><tbody>
          <tr><th>KPIs {d.year} (AO-12F01)</th><td>{d.registers.kpi.total} active · met {d.registers.kpi.met} · below target {d.registers.kpi.below} · no data yet {d.registers.kpi.noData} · review needed (AO-12) {d.registers.kpi.reviewNeeded} · results not entered {d.registers.kpi.missing}</td></tr>
          {INCIDENTS_IN_ORDO && <tr><th>Incident reports (AO-10F02), counts only</th><td>{d.registers.incidents.thisYear} this year · open {d.registers.incidents.open} · review overdue {d.registers.incidents.reviewOverdue} · sentinel events this year {d.registers.incidents.sentinelThisYear} · needing RCA this year {d.registers.incidents.rcaThisYear}</td></tr>}
        </tbody></table>
        <p className="text-[11px] mt-1">{INCIDENTS_IN_ORDO ? 'Incident details stay with the Patient Safety Officer and the Patient Safety Committee (AO-10).' : 'Incident counts (AO-10): see the Incident Summary in Kaagapay.'}</p>
      </section>}
      {d.registers?.calibration && d.registers.providers && <section className="break-inside-avoid">{n(10, `Calibration and external providers (as of ${fmtDate(d.registers.asOf)})`)}
        <table className={T}><tbody>
          <tr><th>Calibration (AO-14F01)</th><td>{d.registers.calibration.items} items · calibrated {d.registers.calibration.calibrated} ({d.registers.calibration.pctCalibrated ?? '—'}%) · due in 30 days {d.registers.calibration.dueSoon} · overdue {d.registers.calibration.overdue} · do not use (out of calibration) {d.registers.calibration.doNotUse} · no record {d.registers.calibration.noRecord} · SIR needed {d.registers.calibration.sirNeeded}</td></tr>
          <tr><th>External providers (AO-13F01)</th><td>{d.registers.providers.providers} active ({d.registers.providers.critical} critical) · Acceptable {d.registers.providers.acceptable} · Improvement required {d.registers.providers.improve} · Not acceptable {d.registers.providers.notAcceptable} · not yet evaluated {d.registers.providers.notYetEvaluated} · evaluation due {d.registers.providers.evaluationDue} · regulatory documents not valid {d.registers.providers.docsNotValid} · SIR needed {d.registers.providers.sirNeeded}</td></tr>
        </tbody></table>
        <p className="text-[11px] mt-1">Calibration status report required each quarter by AO-14 Step 7; provider performance for the management review (AO-13 Step 10).</p>
      </section>}
      {d.registers?.findings && d.registers.competence && <section className="break-inside-avoid">{n(11, `Internal audit findings and competence (as of ${fmtDate(d.registers.asOf)})`)}
        <table className={T}><tbody>
          <tr><th>Audit findings (AO-08F06)</th><td>{d.registers.findings.findings} recorded · major NC {d.registers.findings.major} · minor NC {d.registers.findings.minor} · observations {d.registers.findings.observations} · OFI {d.registers.findings.ofi} · positive {d.registers.findings.positive} · open {d.registers.findings.open} · overdue {d.registers.findings.overdue} · escalated {d.registers.findings.escalated} · completed {d.registers.findings.completed} · SIR needed {d.registers.findings.sirNeeded}</td></tr>
          {d.registers.findings.areaScores.length > 0 && <tr><th>Area score this year (AO-08 Att. 1–2)</th><td>{[...d.registers.findings.areaScores].sort((a, b) => b.score - a.score).map(a => `${a.area} ${a.score} (${a.frequency.toLowerCase()})`).join(' · ')}</td></tr>}
          <tr><th>Competence (AO-15F01)</th><td>{d.registers.competence.personnel} personnel · license expired {d.registers.competence.licenseExpired} · expiring in 90 days {d.registers.competence.licenseExpiring} · open gaps {d.registers.competence.gapsOpen} (under supervision {d.registers.competence.supervision}) · gaps closed {d.registers.competence.gapsClosed} · refresher overdue {d.registers.competence.refresherOverdue} · awareness date not recorded {d.registers.competence.awarenessNotRecorded}</td></tr>
          {d.registers.competence.bySection.length > 0 && <tr><th>By section</th><td>{d.registers.competence.bySection.map(s => `${s.section}: ${s.personnel} (expired ${s.licenseExpired}, gaps ${s.gapsOpen})`).join(' · ')}</td></tr>}
        </tbody></table>
        <p className="text-[11px] mt-1">Audit conclusions and trends by clause and area (AO-08 Step 15); competence gaps, actions and license status (AO-15 Step 8). Counts only: names stay with HRMU and the section heads (RA 10173).</p>
      </section>}
      <p className="text-[11px]">Indicator definitions version {d.definitionsVersion} (BDH Ordo, docs/QMS.md).</p>

      <section className="grid grid-cols-2 gap-10 pt-8 text-[13px] break-inside-avoid">
        {[['Prepared by:', 'QMS Coordinator'], ['Noted by:', 'Chief of Hospital']].map(([l, r]) => (
          <div key={l}><div>{l}</div><div className="mt-10 border-b border-black" /><div className="text-center">{r}</div><div className="mt-1">Date: ____________________</div></div>))}
      </section>
    </article>
  );
}

export default function QmsReport() {
  const { me, ref, toast, is } = useSession();
  const [params, setParams] = useSearchParams();
  const year = Number(params.get('year') ?? ref?.today.slice(0, 4) ?? new Date().getFullYear());
  const quarter = Number(params.get('quarter') ?? 0);
  const snapId = params.get('v');
  const canSnap = is('admin', 'qms', 'hrmo', 'viewer');
  const { data: live, error } = useApi<Summary>(snapId ? null : `/qms/dashboard?year=${year}${quarter ? `&quarter=${quarter}` : ''}`);
  const { data: versions, reload } = useApi<SnapMeta[]>(canSnap ? `/qms/reports?year=${year}${quarter ? `&quarter=${quarter}` : ''}` : null);
  const { data: snap } = useApi<Snap>(snapId ? `/qms/reports/${snapId}` : null);
  const [fin, setFin] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const period = quarter ? `${['First', 'Second', 'Third', 'Fourth'][quarter - 1]} Quarter ${year}` : `Calendar Year ${year}`;
  const open = (v: string | null) => { const p = new URLSearchParams(params); if (v) p.set('v', v); else p.delete('v'); setParams(p); };
  const latest = versions?.[0];

  const finalize = async () => {
    setErr('');
    try {
      const r = await api<{ id: string }>('POST', '/qms/reports/finalize', { year, quarter: quarter || null, note });
      toast('Report finalized'); setFin(false); setNote(''); await reload(); notifyChanged(); open(r.id);
    } catch (e) { setErr((e as Error).message); }
  };

  if (error) return <p>{error}</p>;
  const d = snapId ? snap?.figures : live;
  if (!d) return <p className={`text-sm ${MUTED}`}>Loading…</p>;
  const stamp = snapId && snap
    ? <p className="text-[12px] mt-1 font-semibold">FINAL · version {snap.version} · data cut-off {fmtTs(snap.data_cutoff_at)} · finalized by {snap.finalized_by_name} on {fmtTs(snap.finalized_at)}
        {snap.version < snap.latest_version && <span className="block text-rose-700">Superseded by version {snap.latest_version}</span>}
        {snap.note && <span className="block font-normal">Reason for this version: {snap.note}</span>}</p>
    : <p className="text-[12px] mt-1 font-semibold">DRAFT · live figures as of {fmtDate(d.today)} · not finalized</p>;

  return (
    <>
      <div className="print:hidden flex flex-wrap items-center gap-2 mb-4">
        <Link to="/qms?tab=dashboard" className={BTN_S}><ArrowLeft className="w-4 h-4" />Back</Link>
        {canSnap && (
          <select aria-label="Version" className={`${INPUT} !w-auto !py-1.5`} value={snapId ?? ''} onChange={e => open(e.target.value || null)}>
            <option value="">Draft (live figures)</option>
            {(versions ?? []).map(v => <option key={v.id} value={v.id}>Final version {v.version} · {fmtDate(v.finalized_at)}{v.id === latest?.id ? ' (latest)' : ''}</option>)}
          </select>)}
        <button className={BTN_P} onClick={() => window.print()}><Printer className="w-4 h-4" />Print</button>
        {isManager(me) && !snapId && <button className={BTN_S} onClick={() => { setErr(''); setFin(true); }}><Lock className="w-4 h-4" />Finalize report</button>}
        <span className={`text-xs ${MUTED}`}>Print on A4 or Folio.</span>
      </div>
      <ReportBody d={d} period={period} stamp={stamp} />
      {fin && (
        <Modal title={`Finalize the ${period} report`} onClose={() => setFin(false)}
          footer={<><button className={BTN_S} onClick={() => setFin(false)}>Cancel</button><button className={BTN_P} onClick={finalize}><Lock className="w-4 h-4" />Finalize version {(latest?.version ?? 0) + 1}</button></>}>
          <p className="text-sm">The figures as they are now will be saved as <b>version {(latest?.version ?? 0) + 1}</b>, with this date and time as the data cut-off. A finalized version can never be changed. Records entered later appear only in a new version.</p>
          {latest && <Field label="Reason for a new version" required hint={`Version ${latest.version} was finalized on ${fmtDate(latest.finalized_at)}.`}>
            <input className={inputCls()} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. late records received from two sections" /></Field>}
          {err && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
        </Modal>)}
    </>
  );
}
