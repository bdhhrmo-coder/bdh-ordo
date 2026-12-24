// QMS Monitoring > Incident Log (BDH-ADM-AO-10F02 Rev 0). CONFIDENTIAL (decisions I1-I3):
//   - only the Patient Safety Officer (setting QMS_INCIDENT_PSO) encodes and updates;
//   - PSC members and the COH (QMS_INCIDENT_READERS) read;
//   - everyone else does not see this tab; the QMS dashboard and report show counts only.
// No names of patients, staff or reporters are entered (RA 10173). The review level, review due date, days open and
// flags are calculated by the server (src/incidents.js), the same way as the F02 Excel. No CSV export: the log is
// confidential and a file would leave the system's access control.
import { FilePlus2, Link2, Pencil, Printer, Save, ShieldAlert, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ControlNo, Drawer, Empty, Field, Modal, TD, TH, Table, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, INPUT, MUTED, ROW, pill } from '../../lib/ui';
import { HistoryList, Info } from './qmsBits';
import { clip, Flags, INC_STATUS_TONE, type Incident, type IncidentList, type MonthRow } from './registerBits';

const names = (v?: string) => String(v ?? '').split('|').map(s => s.trim().toLowerCase()).filter(Boolean);
/** Decision of 2026-12-24: incident reports are kept in Kaagapay only, so there is one Incident Log. The tab, its
 *  dashboard counts and its line in the report are hidden here. Nothing is deleted; true shows them again. */
export const INCIDENTS_IN_ORDO = false;
/** Who may open the Incident Log (same rule as the server: the PSO edits; PSC and COH read). */
export function incidentAccess(username: string | undefined, settings: { key: string; value: string }[] | undefined) {
  const get = (k: string) => names(settings?.find(s => s.key === k)?.value);
  const u = (username ?? '').toLowerCase();
  const pso = !!u && get('QMS_INCIDENT_PSO').includes(u);
  if (!INCIDENTS_IN_ORDO) return { pso: false, read: false };
  return { pso, read: pso || (!!u && get('QMS_INCIDENT_READERS').includes(u)) };
}

const FIELDS = ['received_on', 'occurred_on', 'unit', 'person', 'category', 'description', 'harm', 'severity', 'external', 'disclosed', 'status', 'closed_on', 'sir_no', 'roa_ref', 'remarks'] as const;
type F = Record<(typeof FIELDS)[number], string> & { sentinel: boolean };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SEVERITY = ['1 Slight', '2 Minor', '3 Serious', '4 Major', '5 Catastrophic'];
const SUGGESTED: Record<string, number> = { Death: 5, Severe: 4, Moderate: 3, Mild: 2, 'No harm': 1, 'Near miss': 1 };
export const StatusBadge = ({ s }: { s: string }) => <Badge tone={INC_STATUS_TONE[s] ?? 'gray'}>{s}</Badge>;

/* ---------- log / update an incident (PSO only) ---------- */
function IncidentForm({ edit, list, onClose, onSaved }: { edit?: Incident; list: IncidentList; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const init = (): F => ({ ...Object.fromEntries(FIELDS.map(k => [k, edit ? String((edit as unknown as Record<string, unknown>)[k] ?? '') : ''])) as unknown as F,
    sentinel: edit?.sentinel ?? false, ...(edit ? {} : { received_on: ref?.today ?? '', status: 'Open' }) });
  const [f, setF] = useState<F>(init);
  const [start] = useState<F>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const sel = (k: keyof F, values: string[]) => <select className={inputCls()} value={f[k] as string} onChange={set(k)}><option value="">—</option>{values.map(v => <option key={v}>{v}</option>)}</select>;
  const suggested = SUGGESTED[f.harm];

  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.received_on) e.received_on = 'Enter the date received.';
    if (f.occurred_on && f.received_on && f.occurred_on > f.received_on) e.occurred_on = 'The date of the incident cannot be after the date received.';
    if (f.status === 'Closed' && !f.closed_on) e.closed_on = 'Enter the date closed (AO-10 Step 9).';
    if (f.closed_on && f.status !== 'Closed') e.status = 'Set the status to Closed, or leave the date closed blank.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    for (const k of FIELDS) if (f[k] !== start[k]) body[k] = f[k] === '' ? null : k === 'severity' ? Number(f[k]) : f[k];
    if (f.sentinel !== start.sentinel) body.sentinel = f.sentinel;
    try {
      if (edit) { if (Object.keys(body).length) await api('PATCH', `/qms/registers/incidents/${edit.id}`, body); toast('Saved'); onSaved(edit.id); }
      else { const r = await api<{ id: string; ir_no: string }>('POST', '/qms/registers/incidents', body); toast(`${r.ir_no} logged`); onSaved(r.id); }
      notifyChanged(); onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };

  return (
    <Modal size="lg" title={edit ? `Update ${edit.ir_no}` : 'Log an incident report'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <p className="mb-3 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-xs text-amber-900 dark:text-amber-200">
        Do not enter names of patients, staff or reporters (RA 10173). The signed incident report form stays with the PSO.</p>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Date received by the PSO" required hint={edit ? 'Must stay in the year of the IR No.' : 'Sets the year of the IR No.'}>
          <input type="date" max={ref?.today} className={inputCls()} value={f.received_on} onChange={set('received_on')} /></Field>
        <Field label="Date of incident"><input type="date" max={f.received_on || ref?.today} className={inputCls()} value={f.occurred_on} onChange={set('occurred_on')} /></Field>
        <Field label="Unit/ area"><input list="inc-units" className={inputCls()} value={f.unit} onChange={set('unit')} />
          <datalist id="inc-units">{list.units.map(u => <option key={u} value={u} />)}</datalist></Field>
        <Field label="Person affected">{sel('person', list.lists.person)}</Field>
        <Field label="Category" className="sm:col-span-2">{sel('category', list.lists.category)}</Field>
        <Field label="Brief description (no names)" className="sm:col-span-2"><textarea rows={2} maxLength={1000} className={inputCls()} value={f.description} onChange={set('description')} /></Field>
        <Field label="Harm level">{sel('harm', list.lists.harm)}</Field>
        <Field label="A01 Severity" hint={suggested ? `Suggested from harm level: ${suggested}. The PSO confirms (Severe may be 5 if permanent).` : 'Sets the review level (AO-10 Section 5)'}>
          <select className={inputCls()} value={f.severity} onChange={set('severity')}><option value="">—</option>{SEVERITY.map((s, i) => <option key={s} value={i + 1}>{s}</option>)}</select></Field>
        <label className={`sm:col-span-2 text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={f.sentinel} onChange={e => setF({ ...f, sentinel: e.target.checked })} />
          Sentinel event (always needs an RCA by the PSC)</label>
        <Field label="External report">{sel('external', list.lists.external)}</Field>
        <Field label="Disclosed to patient/ family">{sel('disclosed', list.lists.disclosed)}</Field>
        <Field label="Status">{sel('status', list.lists.status)}</Field>
        <Field label="Date closed" hint="Required when Closed"><input type="date" max={ref?.today} className={inputCls()} value={f.closed_on} onChange={set('closed_on')} /></Field>
        <Field label="SIR No. (AO-09F01)" hint="Filled in when an SIR is linked"><input className={inputCls()} value={f.sir_no} onChange={set('sir_no')} /></Field>
        <Field label="Linked ROA ref."><input className={inputCls()} value={f.roa_ref} onChange={set('roa_ref')} /></Field>
        <Field label="Remarks" className="sm:col-span-2"><input className={inputCls()} value={f.remarks} onChange={set('remarks')} /></Field>
      </div>
    </Modal>
  );
}

/* ---------- one incident ---------- */
function IncidentDrawer({ id, list, onClose }: { id: string; list: IncidentList; onClose: () => void }) {
  const { toast } = useSession();
  const { data: i, error, reload } = useApi<Incident>(`/qms/registers/incidents/${id}`);
  const [edit, setEdit] = useState(false);
  const [refNo, setRefNo] = useState('');
  const [err, setErr] = useState('');
  if (error) return <Drawer label="Incident" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!i) return <Drawer label="Incident" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const link = async () => {
    setErr('');
    try { await api('POST', `/qms/registers/incidents/${i.id}/link-sir`, { ref_no: refNo.trim() }); toast('SIR linked'); setRefNo(''); reload(); notifyChanged(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <Drawer label={i.ir_no} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><ControlNo>{i.ir_no}</ControlNo><StatusBadge s={i.status} />{i.sentinel && <Badge tone="rose">Sentinel</Badge>}
              {i.calc.reviewLevel && <Badge tone={i.calc.reviewLevel.startsWith('RCA') ? 'rose' : 'gray'}>{i.calc.reviewLevel}</Badge>}</div>
            <h2 className={`mt-1 font-semibold ${INK}`}>{i.category ?? 'Category not set'}{i.unit ? ` · ${i.unit}` : ''}</h2>
            <div className="mt-2"><Flags flags={i.calc.flags} /></div>
          </div>
          {i.editable && <button className={BTN_G} onClick={() => setEdit(true)} aria-label="Edit"><Pencil className="w-4 h-4" /></button>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="p-5 space-y-6">
        <section className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Info label="Date received">{fmtDate(i.received_on)}</Info><Info label="Date of incident">{fmtDate(i.occurred_on)}</Info><Info label="Person affected">{i.person}</Info>
            <Info label="Harm level">{i.harm}</Info><Info label="A01 Severity">{i.severity ? SEVERITY[i.severity - 1] : ''}</Info>
            <Info label="Review due">{i.calc.reviewDue ? fmtDate(i.calc.reviewDue) : ''}</Info>
            <Info label="External report">{i.external}</Info><Info label="Disclosed">{i.disclosed}</Info>
            <Info label={i.status === 'Closed' ? 'Date closed' : 'Days open'}>{i.status === 'Closed' ? fmtDate(i.closed_on) : i.calc.daysOpen != null ? String(i.calc.daysOpen) : ''}</Info>
          </div>
          <Info label="Brief description">{i.description}</Info>
          {i.roa_ref && <Info label="Linked ROA ref.">{i.roa_ref}</Info>}
          {i.remarks && <Info label="Remarks">{i.remarks}</Info>}
        </section>
        <section className="space-y-2">
          <h3 className={`text-sm font-semibold ${INK}`}>SIR</h3>
          {i.sir_ref ? <p className={`text-sm ${INK}`}><Link2 className="inline w-4 h-4 mr-1" />{i.sir_ref}{i.sir_no ? ` · SIR No. ${i.sir_no}` : ''}</p>
            : <p className={`text-sm ${MUTED}`}>{i.sir_no ? `SIR No. ${i.sir_no} (not linked to the tracker)` : 'None linked.'}</p>}
          {i.editable && <>
            <p className={`text-xs ${MUTED}`}>The QMS Coordinator opens the SIR in the SIR tracker with a neutral title (e.g., "Follow-up of {i.ir_no}"). Enter its ACT number to link it.</p>
            <div className="flex gap-2"><input placeholder="ACT-YYYY-NNN" className={`${INPUT} !w-44 !py-1.5`} value={refNo} onChange={e => setRefNo(e.target.value)} />
              <button className={BTN_S} disabled={!refNo.trim()} onClick={link}><Link2 className="w-4 h-4" />Link SIR</button></div>
            {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
          </>}
        </section>
        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3>
          <p className={`text-xs ${MUTED} mb-2`}>The audit trail records which fields changed, never their content.</p><HistoryList rows={i.history} /></section>
      </div>
      {edit && <IncidentForm edit={i} list={list} onClose={() => setEdit(false)} onSaved={() => reload()} />}
    </Drawer>
  );
}

/* ---------- monthly summary (F02 Summary sheet) ---------- */
export function MonthTable({ title, rows, total }: { title: string; rows: MonthRow[]; total: number[] }) {
  return (
    <Card title={title}>
      <Table head={<><TH>{title.replace(/^By /, '')}</TH>{MONTHS.map(m => <TH key={m} className="text-right">{m}</TH>)}<TH className="text-right">Total</TH></>}>
        {rows.map(r => <tr key={r.key} className={`${ROW} ${r.total ? '' : 'opacity-50'}`}><TD className="text-sm whitespace-nowrap">{r.key}</TD>
          {r.months.map((n, j) => <TD key={j} className="text-right tabular-nums">{n || ''}</TD>)}<TD className="text-right tabular-nums font-semibold">{r.total || ''}</TD></tr>)}
        <tr className="font-semibold"><TD>Total</TD>{total.slice(0, 12).map((n, j) => <TD key={j} className="text-right tabular-nums">{n || ''}</TD>)}
          <TD className="text-right tabular-nums">{total.slice(0, 12).reduce((a, b) => a + b, 0)}</TD></tr>
      </Table>
    </Card>
  );
}

function Summary({ d }: { d: IncidentList }) {
  const s = d.summary;
  const Stat = ({ label, value, tone }: { label: string; value: number; tone?: boolean }) => (
    <div className={`rounded-lg border px-3 py-2.5 ${tone && value ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900'}`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div></div>);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Stat label="Open (all years)" value={s.status.open} /><Stat label="Review overdue" value={s.status.reviewOverdue} tone />
        <Stat label={`Sentinel events ${d.year}`} value={s.status.sentinel} tone /><Stat label={`Needing RCA ${d.year}`} value={s.status.rca} />
      </div>
      <MonthTable title="By category" rows={s.byCategory} total={s.categoryTotal} />
      <div className="grid xl:grid-cols-2 gap-4"><MonthTable title="By harm level" rows={s.byHarm} total={s.harmTotal} /><MonthTable title="By person affected" rows={s.byPerson} total={s.personTotal} /></div>
      <Card title={`Last 12 months by category (for the ROA likelihood review), from ${fmtDate(s.last12From)}`}>
        {!s.last12.length ? <Empty>No incidents in the last 12 months.</Empty> : <ul className="p-3 grid sm:grid-cols-2 gap-x-6 gap-y-1">
          {s.last12.map(x => <li key={x.key} className={`text-sm ${INK} flex justify-between`}><span>{x.key}</span><b className="tabular-nums">{x.count}</b></li>)}</ul>}
      </Card>
      <p className={`text-xs ${MUTED}`}>Counted by the date of the incident. Incidents without a date of incident are not counted here.</p>
    </div>
  );
}

/* ---------- the tab ---------- */
export default function IncidentTab() {
  const { ref } = useSession();
  const thisYear = Number((ref?.today ?? new Date().toISOString()).slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const { data: d, error, reload } = useApi<IncidentList>(`/qms/registers/incidents?year=${year}`);
  const [view, setView] = useState<'log' | 'summary'>('log');
  const [q, setQ] = useState('');
  const [show, setShow] = useState('open');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (d?.rows ?? []).filter(i => {
    if (show === 'open' && i.status === 'Closed') return false;
    if (show === 'overdue' && !i.calc.flags.includes('Review overdue')) return false;
    if (show === 'year' && !i.received_on.startsWith(`${year}-`)) return false;
    if (q) { const s = q.toLowerCase(); if (![i.ir_no, i.unit, i.category ?? '', i.description].some(x => x.toLowerCase().includes(s))) return false; }
    return true;
  }), [d, q, show, year]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-800 dark:text-rose-300"><ShieldAlert className="w-4 h-4" />Confidential: PSO, PSC and COH only</span>
        {(['log', 'summary'] as const).map(v => <button key={v} className={pill(view === v)} onClick={() => setView(v)}>{v === 'log' ? 'Log' : 'Monthly summary'}</button>)}
        <select aria-label="Year" className={`${INPUT} !w-auto !py-1.5`} value={year} onChange={e => setYear(Number(e.target.value))}>
          {[thisYear, thisYear - 1, thisYear - 2].map(y => <option key={y}>{y}</option>)}</select>
        <span className="flex-1" />
        <Link className={BTN_S} to={`/qms/registers/incidents/print?year=${year}`}><Printer className="w-4 h-4" />Print summary</Link>
        {d.canEdit && <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />Log incident</button>}
      </div>
      {view === 'summary' ? <Summary d={d} /> : <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input aria-label="Search" placeholder="Search IR No., unit, category" className={`${INPUT} !w-60 !py-1.5`} value={q} onChange={e => setQ(e.target.value)} />
          <select aria-label="Show" className={`${INPUT} !w-auto !py-1.5`} value={show} onChange={e => setShow(e.target.value)}>
            <option value="open">Not closed</option><option value="overdue">Review overdue</option><option value="year">Received in {year}</option><option value="all">All</option></select>
          <span className={`text-xs ${MUTED} ml-auto`}>{rows.length} of {d.rows.length}</span>
        </div>
        {!rows.length ? <Empty>{d.rows.length ? 'No incidents match.' : 'No incidents logged yet.'}</Empty> : (
          <Table head={<><TH>IR No.</TH><TH>Received</TH><TH>Unit</TH><TH>Category</TH><TH>Harm</TH><TH>Review</TH><TH>Status</TH><TH>Flags</TH></>}>
            {rows.map(i => (
              <tr key={i.id} className={`${ROW} cursor-pointer`} onClick={() => setOpenId(i.id)}>
                <TD><ControlNo>{i.ir_no}</ControlNo></TD><TD className="text-sm whitespace-nowrap">{fmtDate(i.received_on)}</TD><TD className="text-sm">{i.unit}</TD>
                <TD className="max-w-[260px]"><div className={`text-sm ${INK}`}>{i.category}</div>{i.description && <div className={`text-[11px] ${MUTED}`}>{clip(i.description, 80)}</div>}</TD>
                <TD className="text-sm">{i.harm}{i.sentinel && <div><Badge tone="rose">Sentinel</Badge></div>}</TD>
                <TD className="text-xs">{i.calc.reviewLevel}{i.calc.reviewDue && i.status !== 'Closed' && <div className={MUTED}>due {fmtDate(i.calc.reviewDue)}</div>}</TD>
                <TD><StatusBadge s={i.status} /></TD><TD className="max-w-[200px]"><Flags flags={i.calc.flags} /></TD>
              </tr>))}
          </Table>)}
      </Card>}
      {openId && <IncidentDrawer key={openId} id={openId} list={d} onClose={() => setOpenId(null)} />}
      {adding && <IncidentForm list={d} onClose={() => setAdding(false)} onSaved={id => { reload(); setOpenId(id); }} />}
    </div>
  );
}
