// Printouts of the QMS registers, landscape, for wet signature or e-signature:
//   /qms/registers/roa/print[?version=<id>]   Risks and Opportunities Register (AO-03F03 Rev 1)
//   /qms/registers/catchup/print              Compliance Obligations Catch-up Plan (AO-04F03 Rev 1)
//   /qms/registers/obligations/print          Master List of Compliance Obligations (AO-04F01 Rev 1)
//   /qms/registers/licenses/print             Master List of Licenses and Permits (AO-04F02 Rev 1), current licenses
//   /qms/registers/kpis/print?year=YYYY       Quality Objectives and KPI Monitoring (AO-12F01 Rev 0)
//   /qms/registers/incidents/print?year=YYYY  Incident Log monthly summary (AO-10F02), counts only (PSO, PSC, COH)
//   /qms/registers/equipment/print            Calibration Master List and Schedule (AO-14F01 Rev 0), items in service
//   /qms/registers/providers/print            Provider Register and Performance Evaluation (AO-13F01 Rev 0), active providers
//   /qms/registers/findings/print?year=YYYY   Monitoring of Audit Findings (AO-08F06 Rev 1) with the Summary by clause and area
import { ArrowLeft, Lock, Printer } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import seal from '../../assets/bdh-seal.png';
import { useApi } from '../../lib/api';
import { fmtDate, fmtTs } from '../../lib/format';
import { BTN_P, BTN_S, MUTED } from '../../lib/ui';
import { fmtNum, type EquipmentList, type FindingList, type IncidentList, type ProviderList, type KpiList, type MonthRow, type LicenseList, type ObligationList, type Roa, type RoaList } from './registerBits';

const T = 'w-full text-[10px] leading-tight border-collapse [&_th]:border [&_td]:border [&_th]:border-slate-500 [&_td]:border-slate-500 [&_th]:px-1 [&_td]:px-1 [&_th]:py-0.5 [&_td]:py-0.5 [&_th]:text-left [&_th]:align-bottom [&_td]:align-top [&_th]:bg-slate-100';

function Sheet({ code, title, sub, stamp, children, signatures, back }: { code: string; title: string; sub: ReactNode; stamp?: ReactNode; children: ReactNode;
  signatures: [string, string][]; back: string }) {
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-night print:bg-white py-6 print:py-0">
      <style>{'@page { size: A4 landscape; margin: 10mm; }'}</style>
      <div className="max-w-[1250px] mx-auto px-4 print:px-0 mb-3 flex gap-2 print:hidden">
        <Link to={back} className={BTN_S}><ArrowLeft className="w-4 h-4" />Back</Link>
        <button className={BTN_P} onClick={() => window.print()}><Printer className="w-4 h-4" />Print</button>
      </div>
      <article className="bg-white text-black max-w-[1250px] mx-auto p-6 print:p-0 shadow-sm print:shadow-none rounded-lg print:rounded-none space-y-3">
        <header className="flex items-center gap-3 border-b-2 border-black pb-2">
          <img src={seal} alt="" className="w-12 h-12" />
          <div className="flex-1"><div className="text-[11px]">Republic of the Philippines · Provincial Government of Palawan</div><div className="font-bold">BATARAZA DISTRICT HOSPITAL</div>
            <div className="text-[11px]">Marangas, Bataraza, Palawan</div></div>
          <div className="text-right"><div className="font-bold uppercase">{title}</div><div className="text-[11px]">{code}</div><div className="text-[11px]">{sub}</div>{stamp}</div>
        </header>
        {children}
        <div className="grid grid-cols-3 gap-8 pt-8 text-[11px] break-inside-avoid">
          {signatures.map(([what, who]) => <div key={what}><div>{what}</div><div className="mt-8 border-t border-black pt-1 text-center">{who}</div>
            <div className="text-center">Signature over printed name / date</div></div>)}
        </div>
        <p className="text-[9px]">Printed from BDH Ordo, {fmtTs(new Date().toISOString())}. No patient or employee names (RA 10173).</p>
      </article>
    </div>
  );
}

const rat = (r: string | null) => r ?? '';
export function RoaPrint() {
  const [params] = useSearchParams();
  const vid = params.get('version');
  const { data: live } = useApi<RoaList>(vid ? null : '/qms/registers/roa');
  const { data: snap } = useApi<{ version: number; latest_version: number; as_of: string; approved_on: string; recorded_at: string; recorded_by_name: string; note: string; rows: Roa[] }>(
    vid ? `/qms/registers/roa/versions/${vid}` : null);
  const rows = (vid ? snap?.rows : live?.rows)?.filter(x => x.validation !== 'Dropped' || vid);
  if (!rows) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  const stamp = snap
    ? <div className="mt-1 inline-flex items-center gap-1 border border-black px-1.5 text-[11px] font-semibold"><Lock className="w-3 h-3" />APPROVED VERSION {snap.version}
      {snap.version < snap.latest_version && <span className="font-normal">· superseded by version {snap.latest_version}</span>}</div>
    : <div className="mt-1 inline-block border border-black px-1.5 text-[11px] font-semibold">WORKING COPY (not an approved version)</div>;
  return (
    <Sheet code="BDH-ADM-AO-03F03 · Revision 1 (ISO 9001:2026) · Criteria A01 Rev 1 · Risk types A02 Rev 1" title="Risks and Opportunities Register"
      sub={snap ? <>As of {fmtDate(snap.as_of)} · approved by the COH {fmtDate(snap.approved_on)}</> : <>As of {fmtDate(live?.today)} · hospital-wide</>} stamp={stamp} back="/qms?tab=roa"
      signatures={[['Prepared by:', 'Document Controller (HRMO)'], ['Reviewed by:', 'Management Committee'], ['Approved by:', 'Chief of Hospital']]}>
      <table className={T}>
        <thead><tr><th>Ref.</th><th>Status</th><th>Source / unit</th><th>Issue</th><th>Risk (cause → event → consequence)</th><th>Existing controls</th><th>O</th><th>S</th><th>C</th><th>RS</th><th>Rating</th>
          <th>RTAP</th><th>Res. RS</th><th>Res. rating</th><th>Contingency</th><th>Owner</th><th>Target / status</th><th>Opportunity</th><th>OS</th><th>Opp. rating / decision</th></tr></thead>
        <tbody>{rows.map(x => (
          <tr key={x.id} className="break-inside-avoid"><td className="whitespace-nowrap">{x.ref_no}</td><td>{x.validation}</td><td>{x.source}<br />{x.unit}</td><td>{x.issue}</td>
            <td>{x.risk_desc}</td><td>{x.existing_controls}</td><td>{x.occ}</td><td>{x.sev}</td><td>{x.ctl}</td><td>{x.calc.rs}</td><td>{rat(x.calc.rating)}</td><td>{x.rtap}</td>
            <td>{x.calc.residualRs}</td><td>{rat(x.calc.residualRating)}</td><td>{x.contingency}</td><td>{x.risk_owner}</td>
            <td className="whitespace-nowrap">{fmtDate(x.rtap_target)}<br />{x.rtap_status}</td><td>{x.opp_desc}{x.opp_plan && <><br /><i>{x.opp_plan}</i></>}</td><td>{x.calc.os}</td>
            <td>{rat(x.calc.oppRating)}<br />{x.opp_decision}</td></tr>))}</tbody>
      </table>
      <p className="text-[9px]">O occurrence, S severity, C degree of control (A01, 1-5). RS = O × S × C. Rating: NC → High; RS 65-125 High; 28-64 or Severity 5 Moderate; 1-27 Low. OS = Σ feasibility × weight (30-120): 90+ Excellent, 60-89 Fair, below 60 Poor.</p>
    </Sheet>
  );
}

export function CatchupPrint() {
  const { data } = useApi<ObligationList>('/qms/registers/obligations');
  if (!data) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  const rows = data.rows.filter(o => o.active && (o.latest?.status === 'P' || o.latest?.status === 'NC'));
  return (
    <Sheet code="BDH-ADM-AO-04F03 · Revision 1" title="Compliance Obligations Catch-up Plan" sub={<>As of {fmtDate(data.today)}</>} back="/qms?tab=compliance"
      signatures={[['Prepared by:', 'Compliance Focal Person'], ['Reviewed by:', 'Administrative Officer'], ['Approved by:', 'Chief of Hospital']]}>
      <table className={T}>
        <thead><tr><th>No.</th><th>Compliance obligation/ requirement</th><th>Status</th><th>Resources</th><th>Department</th><th>Function responsible</th><th>Commit date, ETC</th><th>Status of plan</th><th>Remarks</th></tr></thead>
        <tbody>{rows.length ? rows.map((o, i) => (
          <tr key={o.id} className="break-inside-avoid"><td>{i + 1}</td><td><b>{o.law}</b><br />{o.requirement}</td><td>{o.latest?.status} (Q{o.latest?.quarter} {o.latest?.year})</td>
            <td>{o.catchup_resources}</td><td>{o.catchup_department}</td><td>{o.catchup_function}</td><td className="whitespace-nowrap">{fmtDate(o.catchup_commit)}</td>
            <td>{o.catchup_status}</td><td>{o.catchup_remarks}{o.sir_ref ? ` SIR ${o.sir_ref}.` : ''}</td></tr>))
          : <tr><td colSpan={9}>No obligation is currently rated P or NC.</td></tr>}</tbody>
      </table>
    </Sheet>
  );
}

export function ObligationsPrint() {
  const { data } = useApi<ObligationList>('/qms/registers/obligations');
  if (!data) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  return (
    <Sheet code="BDH-ADM-AO-04F01 · Revision 1" title="Master List of Compliance Obligations" sub={<>As of {fmtDate(data.today)} · latest quarterly evaluation</>} back="/qms?tab=compliance"
      signatures={[['Prepared by:', 'Compliance Focal Person'], ['Reviewed by:', 'Administrative Officer'], ['Approved by:', 'Chief of Hospital']]}>
      <table className={T}>
        <thead><tr><th>Laws/ regulations</th><th>Specific requirements</th><th>Accountability</th><th>F, P, NC, N/A</th><th>Details of compliance</th><th>Remarks</th></tr></thead>
        <tbody>{data.rows.filter(o => o.active).map(o => (
          <tr key={o.id} className="break-inside-avoid"><td>{o.law}</td><td>{o.requirement}</td><td>{o.accountability}</td>
            <td>{o.latest ? `${o.latest.status} (Q${o.latest.quarter} ${o.latest.year})` : ''}</td><td>{o.latest?.details}</td><td>{o.remarks}</td></tr>))}</tbody>
      </table>
      <p className="text-[9px]">F – Full compliance · P – Partial compliance · NC – Noncompliance · N/A – Not applicable</p>
    </Sheet>
  );
}

export function LicensesPrint() {
  const { data } = useApi<LicenseList>('/qms/registers/licenses');
  if (!data) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  const rows = data.rows.filter(l => l.status !== 'Superseded');
  return (
    <Sheet code="BDH-ADM-AO-04F02 · Revision 1" title="Master List of Licenses and Permits" sub={<>As of {fmtDate(data.today)}</>} back="/qms?tab=licenses"
      signatures={[['Prepared by:', 'Compliance Focal Person'], ['Reviewed by:', 'Administrative Officer'], ['Approved by:', 'Chief of Hospital']]}>
      <table className={T}>
        <thead><tr><th>No.</th><th>Permit/ license no.</th><th>Title</th><th>Issuing agency</th><th>Date issued</th><th>Expiry date</th><th>File renewal by</th><th>Status</th>
          <th>Copy holder</th><th>Copy issued</th><th>Copy retrieved</th><th>Remarks</th></tr></thead>
        <tbody>{rows.length ? rows.map((l, i) => (
          <tr key={l.id} className="break-inside-avoid"><td>{i + 1}</td><td>{l.license_no}</td><td>{l.title}</td><td>{l.agency}</td>
            <td className="whitespace-nowrap">{fmtDate(l.date_issued)}</td><td className="whitespace-nowrap">{fmtDate(l.expiry_date)}</td><td className="whitespace-nowrap">{fmtDate(l.renewal_date)}</td>
            <td>{l.status}{l.renewal_filed_on ? ` (filed ${fmtDate(l.renewal_filed_on)})` : ''}</td><td>{l.copy_holder}</td>
            <td className="whitespace-nowrap">{fmtDate(l.copy_issued_on)}</td><td className="whitespace-nowrap">{fmtDate(l.copy_retrieved_on)}</td><td>{l.remarks}</td></tr>))
          : <tr><td colSpan={12}>No license recorded yet.</td></tr>}</tbody>
      </table>
      <p className="text-[9px]">Renewal is filed not later than one month before expiry (AO-04), unless another lead time is set for the license.</p>
    </Sheet>
  );
}

export function KpiPrint() {
  const [params] = useSearchParams();
  const year = params.get('year') ?? '';
  const { data } = useApi<KpiList>(`/qms/registers/kpis?year=${year}`);
  if (!data) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  const rows = data.rows.filter(k => k.active);
  const s = data.dashboard.summary;
  return (
    <Sheet code="BDH-ADM-AO-12F01 · Revision 0" title="Quality Objectives and KPI Monitoring" back="/qms?tab=kpis"
      sub={<>Year {data.year} · Met {s.met} · Below target {s.below}{data.approved_on ? ` · list approved ${fmtDate(data.approved_on)}` : ' · list not yet approved'}</>}
      signatures={[['Prepared by:', 'QMS Coordinator'], ['Reviewed by:', 'Management Committee'], ['Approved by:', 'Chief of Hospital']]}>
      <table className={T}>
        <thead><tr><th>No.</th><th>Strategic direction</th><th>Quality objective/ KPI</th><th>Definition and formula</th><th>Data source</th><th>Unit</th><th>Indicator owner</th>
          <th>Better when</th><th>Target</th><th>Frequency</th><th>Q1</th><th>Q2</th><th>Q3</th><th>Q4</th><th>Latest</th><th>Status</th><th>Qtrs below</th><th>Review needed</th><th>Explanation and action</th></tr></thead>
        <tbody>{rows.length ? rows.map(k => (
          <tr key={k.id} className="break-inside-avoid"><td>{k.seq}</td><td>{k.direction}</td><td>{k.kpi}</td><td>{k.definition}</td><td>{k.data_source}</td><td>{k.unit}</td><td>{k.owner_position}</td>
            <td>{k.better}</td><td>{fmtNum(k.target)}</td><td>{k.frequency}</td><td>{fmtNum(k.q1)}</td><td>{fmtNum(k.q2)}</td><td>{fmtNum(k.q3)}</td><td>{fmtNum(k.q4)}</td>
            <td>{fmtNum(k.calc.latest)}</td><td>{k.calc.status}</td><td>{k.calc.quartersBelow ?? ''}</td><td>{k.calc.reviewReasons.join('; ')}</td><td>{k.explanation}{k.sir_ref ? ` SIR ${k.sir_ref}.` : ''}</td></tr>))
          : <tr><td colSpan={19}>No KPIs for this year.</td></tr>}</tbody>
      </table>
      <p className="text-[9px]">Results are in the KPI's unit. Status compares the latest result with the target. Review needed (AO-12 Section 5): two consecutive periods below target, or a worsening trend over three periods.</p>
    </Sheet>
  );
}

/** Incident Log monthly summary (AO-10F02 Summary sheet): counts only, no IR details, for the PSC and Management Review. */
export function IncidentPrint() {
  const [params] = useSearchParams();
  const year = params.get('year') ?? '';
  const { data, error } = useApi<IncidentList>(`/qms/registers/incidents?year=${year}`);
  if (error) return <p className={`p-8 ${MUTED}`}>{error}</p>;
  if (!data) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  const s = data.summary;
  const block = (label: string, rows: MonthRow[], total: number[]) => (
    <table className={T}>
      <thead><tr><th>{label}</th>{MONTHS.map(m => <th key={m} className="!text-right">{m}</th>)}<th className="!text-right">Total</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.key}><td>{r.key}</td>{r.months.map((n, j) => <td key={j} className="text-right">{n || ''}</td>)}<td className="text-right font-bold">{r.total || ''}</td></tr>)}
        <tr className="font-bold"><td>Total</td>{total.slice(0, 12).map((n, j) => <td key={j} className="text-right">{n || ''}</td>)}<td className="text-right">{total.slice(0, 12).reduce((a, b) => a + b, 0)}</td></tr></tbody>
    </table>);
  return (
    <Sheet code="BDH-ADM-AO-10F02 · Revision 0 · Summary" title="Incident Log: Monthly Summary (counts only)" back="/qms?tab=incidents"
      sub={<>Year {data.year} · open {s.status.open} · review overdue {s.status.reviewOverdue} · sentinel {s.status.sentinel} · needing RCA {s.status.rca} · as of {fmtDate(data.today)}</>}
      signatures={[['Prepared by:', 'Patient Safety Officer'], ['Reviewed by:', 'Patient Safety Committee'], ['Noted by:', 'Chief of Hospital']]}>
      {block('Category', s.byCategory, s.categoryTotal)}
      <div className="grid grid-cols-2 gap-3">{block('Harm level', s.byHarm, s.harmTotal)}{block('Person affected', s.byPerson, s.personTotal)}</div>
      <p className="text-[9px]">Confidential (AO-10). Counted by the date of the incident. No names or incident details are printed on this summary.</p>
    </Sheet>
  );
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function EquipmentPrint() {
  const { data } = useApi<EquipmentList>('/qms/registers/equipment');
  if (!data) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  const rows = data.rows.filter(e => e.calc.status !== 'Retired');
  const s = data.summary;
  return (
    <Sheet code="BDH-ADM-AO-14F01 · Revision 0" title="Calibration Master List and Schedule" back="/qms?tab=calibration"
      sub={<>As of {fmtDate(data.today)} · Calibrated {s.calibrated} · Due/ overdue/ do not use {s.dueOverdueDoNotUse} · % on time {s.pctCalibrated ?? '—'}%</>}
      signatures={[['Prepared by:', 'Engineering focal person'], ['Reviewed by:', 'QMS Coordinator'], ['Noted by:', 'Chief of Hospital']]}>
      <table className={T}>
        <thead><tr><th>Equipment no.</th><th>Equipment</th><th>Brand/ model</th><th>Serial no.</th><th>Unit/ location</th><th>Clinical use?</th><th>Type of check</th><th>Interval (months)</th>
          <th>Last calibrated/ verified</th><th>Next due</th><th>Status</th><th>Result</th><th>Calibrated by (provider)</th><th>Certificate no.</th><th>Action if out of calibration (incl. effect on earlier results, SIR/ IR no.)</th><th>Remarks</th></tr></thead>
        <tbody>{rows.length ? rows.map(e => { const l = e.calc.last; return (
          <tr key={e.id} className="break-inside-avoid"><td>{e.equipment_no}</td><td>{e.equipment}</td><td>{e.brand_model}</td><td>{e.serial_no}</td><td>{e.location}</td><td>{e.clinical_use}</td>
            <td>{e.check_type}</td><td>{e.interval_months}</td><td>{fmtDate(e.calc.lastOn)}</td><td>{fmtDate(e.calc.nextDue)}</td><td>{e.calc.status}</td><td>{l?.result}</td><td>{l?.provider}</td>
            <td>{l?.certificate_no}</td><td>{l?.action}{l?.sir_ref ? ` SIR ${l.sir_ref}.` : ''}</td><td>{e.remarks}</td></tr>); })
          : <tr><td colSpan={16}>No equipment listed.</td></tr>}</tbody>
      </table>
      <p className="text-[9px]">Next due = last calibrated + interval. Status: Do not use (last result out of calibration), Overdue, Due in 30 days, Calibrated, No record. % on time = calibrated ÷ items listed (AO-14F01).</p>
    </Sheet>
  );
}

export function ProvidersPrint() {
  const { data } = useApi<ProviderList>('/qms/registers/providers');
  if (!data) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  const rows = data.rows.filter(p => p.active);
  const s = data.summary;
  return (
    <Sheet code="BDH-ADM-AO-13F01 · Revision 0" title="Provider Register and Performance Evaluation" back="/qms?tab=providers"
      sub={<>As of {fmtDate(data.today)} · Acceptable {s.acceptable} · Improve {s.improve} · Not acceptable {s.notAcceptable} · not yet evaluated {s.notYetEvaluated}</>}
      signatures={[['Prepared by:', 'Compliance Focal Person'], ['Reviewed by:', 'QMS Coordinator'], ['Noted by:', 'Chief of Hospital']]}>
      <table className={T}>
        <thead><tr><th>No.</th><th>Provider name</th><th>Product or service provided</th><th>End-user unit</th><th>Critical? (Y/N)</th><th>Contract/ PO no.</th><th>Contract end</th>
          <th>Regulatory documents valid? (Y/N)</th><th>Evaluation period</th><th>Quality/ conformity (1–3)</th><th>Timeliness (1–3)</th><th>Documents (1–3)</th><th>Responsiveness (1–3)</th>
          <th>Safety and regulatory (1–3)</th><th>Total (5–15)</th><th>Rating</th><th>Next evaluation due</th><th>Problems noted/ SIR no./ action</th><th>Evaluated by/ date</th></tr></thead>
        <tbody>{rows.length ? rows.map((p, i) => { const v = p.calc.last; return (
          <tr key={p.id} className="break-inside-avoid"><td>{i + 1}</td><td>{p.name}</td><td>{p.product_service}</td><td>{p.end_user_unit || p.section_name}</td><td>{p.critical ? 'Y' : 'N'}</td>
            <td>{p.contract_no}</td><td>{fmtDate(p.contract_end)}</td><td>{p.reg_docs_valid}</td><td>{v?.period}</td><td>{v?.quality}</td><td>{v?.timeliness}</td><td>{v?.documents}</td>
            <td>{v?.responsiveness}</td><td>{v?.safety}</td><td>{v?.total}</td><td>{v?.rating}</td><td>{p.calc.nextText}</td>
            <td>{[v?.problems, v?.sir_ref && `SIR ${v.sir_ref}`].filter(Boolean).join(' · ')}</td><td>{v ? `${v.evaluated_by_name ?? ''} ${fmtDate(v.evaluated_on)}` : ''}</td></tr>); })
          : <tr><td colSpan={19}>No providers registered.</td></tr>}</tbody>
      </table>
      <p className="text-[9px]">Latest evaluation of each provider. Rating (AO-13 Attachment 1): 13–15 Acceptable, 9–12 Improvement required, 5–8 Not acceptable; any criterion scored 1 cannot be Acceptable.</p>
    </Sheet>
  );
}

export function FindingsPrint() {
  const [params] = useSearchParams();
  const { data } = useApi<FindingList>(`/qms/registers/findings${params.get('year') ? `?year=${params.get('year')}` : ''}`);
  if (!data) return <p className={`p-8 ${MUTED}`}>Loading…</p>;
  const rows = data.rows.filter(f => f.audit_date.startsWith(String(data.year))).sort((a, b) => a.finding_no.localeCompare(b.finding_no));
  const m = data.matrix;
  const audits = [...new Set(rows.map(f => f.audit_title))].join('; ');
  return (
    <Sheet code="BDH-ADM-AO-08F06 · Revision 1" title="Monitoring of Audit Findings" back="/qms?tab=findings"
      sub={<>Type of Audit: Internal Quality Audit{audits ? ` (${audits})` : ''} · Year {data.year} · As of {fmtDate(data.today)}</>}
      signatures={[['Prepared by:', 'Lead, Internal Audit'], ['Noted by:', 'Chief of Hospital']]}>
      <table className={T}>
        <thead><tr><th>No.</th><th>Audit finding statement</th><th>Type [PO/ MaNC/ MiNC/ OB/ OFI]</th><th>Clause (ISO 9001:2026)</th><th>Area/ process/ function</th>
          <th>Responsible function</th><th>Audit date</th><th>Auditors</th><th>Action taken (auditee)</th><th>Target completion date (auditee)</th>
          <th>Status/ auditor/ date [C/ OG/ E]</th><th>Remarks</th></tr></thead>
        <tbody>{rows.length ? rows.map(f => (
          <tr key={f.id} className="break-inside-avoid"><td>{f.finding_no}</td><td>{f.statement}</td><td>{f.type}</td><td>{f.clause}</td><td>{f.area}</td>
            <td>{f.section_name ?? f.section_code}</td><td>{fmtDate(f.audit_date)}</td><td>{f.auditors}</td><td>{f.action_taken}</td><td>{fmtDate(f.target_date)}</td>
            <td>{f.type === 'PO' ? '' : [f.status, f.verified_by_name, fmtDate(f.verified_on)].filter(Boolean).join(' / ')}</td>
            <td>{[f.remarks, f.sir_ref && `SIR ${f.sir_ref}`].filter(Boolean).join(' · ')}</td></tr>))
          : <tr><td colSpan={12}>No findings recorded for {data.year}.</td></tr>}</tbody>
      </table>
      <p className="text-[9px]">PO – Positive finding · MaNC – Major nonconformity · MiNC – Minor nonconformity · OB – Observation · OFI – Opportunity for improvement · C – Completed · OG – Action on-going · E – Escalated to the next level of audit finding/ management</p>
      <div className="break-before-page" />
      <h2 className="text-xs font-semibold">Summary of audit findings {data.year} (excluding positive findings)</h2>
      <table className={`${T} !text-[8px]`}>
        <thead><tr><th>Clause</th>{m.areas.map(a => <th key={a} className="!align-bottom">{a}</th>)}<th>TOTAL</th></tr></thead>
        <tbody>{m.clauses.map((c, i) => <tr key={c}><td>{c}</td>{m.cells[i].map((n, j) => <td key={j} className="text-center">{n || ''}</td>)}<td className="text-center font-semibold">{m.rowTotals[i]}</td></tr>)}
          <tr className="font-semibold"><td>TOTAL</td>{m.colTotals.map((n, j) => <td key={j} className="text-center">{n}</td>)}<td className="text-center">{m.total}</td></tr></tbody>
      </table>
      <p className="text-[9px]">Clause 8.3 (design and development) is not applicable per the Quality Manual.</p>
    </Sheet>
  );
}
