// Quarterly (or yearly) QMS monitoring report, for printing. Signatures stay on paper.
import { ArrowLeft, Printer } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import seal from '../../assets/bdh-seal.png';
import { useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_P, BTN_S, MUTED } from '../../lib/ui';
import { groupLabel, type Summary } from './qmsBits';

const T = 'w-full text-[12px] border-collapse [&_th]:border [&_td]:border [&_th]:border-slate-400 [&_td]:border-slate-400 [&_th]:px-2 [&_td]:px-2 [&_th]:py-1 [&_td]:py-1 [&_th]:text-left [&_th]:bg-slate-100 dark:[&_th]:bg-slate-800 print:[&_th]:bg-slate-100';

export default function QmsReport() {
  const { ref } = useSession();
  const [params] = useSearchParams();
  const year = Number(params.get('year') ?? ref?.today.slice(0, 4) ?? new Date().getFullYear());
  const quarter = Number(params.get('quarter') ?? 0);
  const { data: d, error } = useApi<Summary>(`/qms/dashboard?year=${year}${quarter ? `&quarter=${quarter}` : ''}`);
  const period = quarter ? `${['First', 'Second', 'Third', 'Fourth'][quarter - 1]} Quarter ${year}` : `Calendar Year ${year}`;
  if (error) return <p>{error}</p>;
  if (!d) return <p className={`text-sm ${MUTED}`}>Loading…</p>;
  const s = d.schedule, a = d.actions;
  const pct = (p: number | null) => p == null ? '—' : `${p}%`;
  return (
    <>
      <div className="print:hidden flex flex-wrap gap-2 mb-4">
        <Link to="/qms?tab=dashboard" className={BTN_S}><ArrowLeft className="w-4 h-4" />Back</Link>
        <button className={BTN_P} onClick={() => window.print()}><Printer className="w-4 h-4" />Print</button>
        <span className={`text-xs ${MUTED} self-center`}>Print on A4 or Folio. Figures are as of {fmtDate(d.today)}.</span>
      </div>
      <article className="bg-white text-black dark:bg-white dark:text-black max-w-[820px] mx-auto p-8 print:p-0 shadow-sm print:shadow-none rounded-lg print:rounded-none space-y-5">
        <header className="flex items-center gap-4 border-b-2 border-black pb-3">
          <img src={seal} alt="" className="w-16 h-16" />
          <div><div className="text-[13px]">Republic of the Philippines · Province of Palawan</div><div className="text-lg font-bold">BATARAZA DISTRICT HOSPITAL</div><div className="text-[13px]">CQI Committee / Quality Management System</div></div>
        </header>
        <div className="text-center"><h1 className="text-base font-bold uppercase">QMS Monitoring Report</h1><p className="text-[13px]">{period} ({fmtDate(d.from)} to {fmtDate(d.to)}) · as of {fmtDate(d.today)}</p></div>

        <section><h2 className="font-semibold text-sm mb-1">1. Summary</h2>
          <table className={T}><tbody>
            <tr><th>Monitoring activities due in the period</th><td className="text-right">{s.due}</td><th>Done on time</th><td className="text-right">{s.onTime} ({pct(s.pct)})</td></tr>
            <tr><th>Done late</th><td className="text-right">{s.late}</td><th>Overdue (not done)</th><td className="text-right">{s.overdue}</td></tr>
            <tr><th>Recorded, waiting for verification</th><td className="text-right">{s.awaitingVerification}</td><th>Open SIRs and actions (as of today)</th><td className="text-right">{a.open} ({a.overdue} overdue)</td></tr>
            <tr><th>Open SIRs</th><td className="text-right">{a.sirOpen}</td><th>Items closed in the period</th><td className="text-right">{a.closedInRange}</td></tr>
          </tbody></table>
          <p className="text-[11px] mt-1">On-time rate = activities done on or before the due date ÷ activities already due in the period (not-applicable lines excluded).</p>
        </section>

        {[{ t: '2. On-time rate by manual', k: 'Manual', rows: s.byManual }, { t: '3. On-time rate by section', k: 'Section', rows: s.bySection }].map(g => (
          <section key={g.t}><h2 className="font-semibold text-sm mb-1">{g.t}</h2>
            <table className={T}><thead><tr><th>{g.k}</th><th className="!text-right">Due</th><th className="!text-right">On time</th><th className="!text-right">Late</th><th className="!text-right">Overdue</th><th className="!text-right">Rate</th></tr></thead>
              <tbody>{g.rows.length ? g.rows.map(r => <tr key={r.key}><td>{groupLabel(r.key)}</td><td className="text-right">{r.due}</td><td className="text-right">{r.onTime}</td><td className="text-right">{r.late}</td><td className="text-right">{r.overdue}</td><td className="text-right font-semibold">{pct(r.pct)}</td></tr>)
                : <tr><td colSpan={6}>No activities due in the period.</td></tr>}</tbody></table>
          </section>
        ))}

        <section><h2 className="font-semibold text-sm mb-1">4. Overdue monitoring activities ({year} to date, any quarter)</h2>
          <table className={T}><thead><tr><th>Code</th><th>Activity</th><th>Period</th><th>Responsible</th><th>Due</th></tr></thead>
            <tbody>{s.overdueList.length ? s.overdueList.map(l => <tr key={l.id}><td className="whitespace-nowrap">{l.code}</td><td>{l.title}</td><td className="whitespace-nowrap">{l.period_label}</td><td>{l.accountable}</td><td className="whitespace-nowrap">{fmtDate(l.due_date)}</td></tr>)
              : <tr><td colSpan={5}>None.</td></tr>}</tbody></table>
        </section>

        <section><h2 className="font-semibold text-sm mb-1">5. Open SIRs and actions</h2>
          <table className={T}><thead><tr><th>Ref. no.</th><th>Title</th><th>Issued to</th><th>Stage</th><th>Next due</th></tr></thead>
            <tbody>{a.openList.length ? a.openList.map(x => <tr key={x.id}><td className="whitespace-nowrap">{x.ref_no}{x.sir_no ? <><br />SIR {x.sir_no}</> : null}</td><td>{x.title}{x.flags.length ? <div className="text-[11px] italic">{x.flags.join('; ')}</div> : null}</td>
              <td>{x.section_name ?? x.responsible_name}</td><td>{x.stage}</td><td className="whitespace-nowrap">{x.next_due ? fmtDate(x.next_due) : '—'}</td></tr>)
              : <tr><td colSpan={5}>None.</td></tr>}</tbody></table>
        </section>

        <section className="grid grid-cols-2 gap-10 pt-8 text-[13px] break-inside-avoid">
          {[['Prepared by:', 'QMS Coordinator'], ['Noted by:', 'Chief of Hospital']].map(([l, r]) => (
            <div key={l}><div>{l}</div><div className="mt-10 border-b border-black" /><div className="text-center">{r}</div><div className="mt-1">Date: ____________________</div></div>))}
        </section>
      </article>
    </>
  );
}
