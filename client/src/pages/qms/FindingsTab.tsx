// QMS Monitoring > Audit findings: Monitoring of Audit Findings (BDH-ADM-AO-08F06 Rev 1), procedure BDH-ADM-AO-08.
// The internal auditors (setting QMS_AUDITORS) and the Document Controller record findings and verify them, never for
// their own section; the head of the responsible section enters the action taken and target date (decision A1).
// "Overdue, escalate" is shown by the system; the auditor sets Escalated when it has been raised (A2). The F06 Summary
// (clause x area, PO excluded) and the area score/ audit frequency (AO-08 Attachments 1-2) are calculated by the server.
import { CheckCircle2, Download, FilePlus2, Link2, Pencil, Printer, RotateCcw, Save, Siren, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, CancelButton, Card, Drawer, Empty, Field, Modal, Row, TD, TH, Table, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, INPUT, MUTED, ROW } from '../../lib/ui';
import ActionForm from './ActionForm';
import { HistoryList, Info } from './qmsBits';
import { clip, Flags, FSTATUS_TONE, TYPE_TONE, type Finding, type FindingList } from './registerBits';

export const TypeBadge = ({ t, label }: { t: Finding['type']; label?: string }) => <span title={label}><Badge tone={TYPE_TONE[t]}>{t}</Badge></span>;
const StatusBadge = ({ f, labels }: { f: Finding; labels: Record<string, string> }) => f.type === 'PO'
  ? <span className={`text-xs ${MUTED}`}>No action needed</span> : <Badge tone={FSTATUS_TONE[f.status]}>{labels[f.status]}</Badge>;
const FIELDS = ['audit_title', 'audit_date', 'auditors', 'statement', 'type', 'clause', 'area', 'section_code', 'action_taken', 'target_date', 'remarks'] as const;
type F = Record<(typeof FIELDS)[number], string>;

/* ---------- record / correct a finding (auditors, Document Controller) ---------- */
function FindingForm({ edit, list, onClose, onSaved }: { edit?: Finding; list: FindingList; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const last = list.rows[0];
  const init = (): F => edit ? Object.fromEntries(FIELDS.map(k => [k, String((edit as unknown as Record<string, unknown>)[k] ?? '')])) as F
    : { audit_title: last?.audit_title ?? '', audit_date: last?.audit_date ?? ref?.today ?? '', auditors: last?.auditors ?? '', statement: '', type: '', clause: '', area: '',
      section_code: '', action_taken: '', target_date: '', remarks: '' };
  const [f, setF] = useState<F>(init);
  const [start] = useState<F>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const e: Record<string, string> = {};
    for (const [k, m] of [['audit_title', 'Enter the audit (e.g. IQA 2027 1st cycle).'], ['audit_date', 'Enter the audit date.'], ['auditors', 'Enter the auditors.'],
      ['statement', 'Enter the finding statement.'], ['type', 'Choose the type.'], ['clause', 'Choose the clause.'], ['area', 'Choose the area.'], ['section_code', 'Choose the responsible function.']] as const)
      if (!f[k].trim()) e[k] = m;
    setErrors(e);
    if (Object.keys(e).length) return;
    const keys = edit ? FIELDS.filter(k => !['action_taken', 'target_date'].includes(k)) : FIELDS;
    const body: Record<string, unknown> = {};
    for (const k of keys) if (f[k] !== start[k] || !edit) body[k] = f[k] === '' ? null : f[k];
    if (!edit && f.type === 'PO') { delete body.action_taken; delete body.target_date; }
    try {
      if (edit) { await api('PATCH', `/qms/registers/findings/${edit.id}`, body); toast('Saved'); onSaved(edit.id); }
      else { const r = await api<{ id: string; finding_no: string }>('POST', '/qms/registers/findings', body); toast(`${r.finding_no} recorded`); onSaved(r.id); }
      notifyChanged(); onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };
  return (
    <Modal size="lg" title={edit ? `Correct ${edit.finding_no}` : 'Record an audit finding'} onClose={onClose}
      footer={<><CancelButton /><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Audit" required className="sm:col-span-1"><input className={inputCls()} placeholder="IQA 2027 1st cycle" value={f.audit_title} onChange={set('audit_title')} /></Field>
        <Field label="Audit date" required><input type="date" max={ref?.today} className={inputCls()} value={f.audit_date} onChange={set('audit_date')} /></Field>
        <Field label="Auditors" required><input className={inputCls()} value={f.auditors} onChange={set('auditors')} /></Field>
        <Field label="Audit finding statement" required className="sm:col-span-3" hint="State the requirement, the evidence and what was not met. Do not write names of persons.">
          <textarea rows={3} className={inputCls()} value={f.statement} onChange={set('statement')} /></Field>
        <Field label="Type" required><select className={inputCls()} value={f.type} onChange={set('type')}><option value="">—</option>
          {list.lists.types.map(t => <option key={t} value={t}>{t} · {list.lists.typeLabel[t]}</option>)}</select></Field>
        <Field label="Clause (ISO 9001:2026)" required><select className={inputCls()} value={f.clause} onChange={set('clause')}><option value="">—</option>
          {list.lists.clauses.map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Area/ process/ function" required><select className={inputCls()} value={f.area} onChange={set('area')}><option value="">—</option>
          {list.lists.areas.map(a => <option key={a}>{a}</option>)}</select></Field>
        <Field label="Responsible function" required hint="Its head enters the action" className="sm:col-span-2">
          <select className={inputCls()} value={f.section_code} onChange={set('section_code')}><option value="">—</option>
            {(ref?.sections ?? []).filter(s => s.active && s.code !== 'EXT').map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="Remarks"><input className={inputCls()} value={f.remarks} onChange={set('remarks')} /></Field>
        {!edit && f.type !== 'PO' && <>
          <Field label="Action taken (if agreed at the closing meeting)" className="sm:col-span-2"><input className={inputCls()} value={f.action_taken} onChange={set('action_taken')} /></Field>
          <Field label="Target completion date"><input type="date" className={inputCls()} value={f.target_date} onChange={set('target_date')} /></Field></>}
      </div>
      <p className={`text-xs ${MUTED} mt-3`}>MaNC/ MiNC: an SIR is issued and followed up under AO-09. Not acted on by the target date: escalate to the next level of management (AO-08).</p>
    </Modal>
  );
}

/* ---------- one finding ---------- */
function FindingDrawer({ id, list, onClose }: { id: string; list: FindingList; onClose: () => void }) {
  const { toast } = useSession();
  const { data: f, error, reload } = useApi<Finding>(`/qms/registers/findings/${id}`);
  const [edit, setEdit] = useState(false);
  const [sir, setSir] = useState(false);
  const [act, setAct] = useState<{ action_taken: string; target_date: string } | null>(null);
  const [err, setErr] = useState('');
  if (error) return <Drawer label="Finding" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!f) return <Drawer label="Finding" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const run = async (fn: () => Promise<unknown>, msg: string) => { setErr(''); try { await fn(); toast(msg); reload(); notifyChanged(); } catch (x) { setErr((x as Error).message); } };
  const verify = (status: 'C' | 'E' | 'OG', msg: string) => run(() => api('POST', `/qms/registers/findings/${f.id}/verify`, { status }), msg);
  const nc = f.type === 'MaNC' || f.type === 'MiNC';
  return (
    <Drawer label={f.finding_no} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><b className={`font-mono text-sm ${INK}`}>{f.finding_no}</b><TypeBadge t={f.type} />
              <span className={`text-xs ${MUTED}`}>{list.lists.typeLabel[f.type]}</span><StatusBadge f={f} labels={list.lists.statusLabel} /></div>
            <p className={`mt-1.5 text-sm ${INK}`}>{f.statement}</p>
            <div className="mt-2"><Flags flags={f.calc.flags} /></div>
          </div>
          {f.canEdit && <button className={BTN_G} onClick={() => setEdit(true)} aria-label="Correct"><Pencil className="w-4 h-4" /></button>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="p-5 space-y-6">
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Info label="Audit">{f.audit_title}</Info><Info label="Audit date">{fmtDate(f.audit_date)}</Info><Info label="Auditors">{f.auditors}</Info>
          <Info label="Clause (ISO 9001:2026)">{f.clause}</Info><Info label="Area/ process/ function">{f.area}</Info>
          <Info label="Responsible function">{[f.section_code, f.section_name].filter(Boolean).join(' · ')}</Info>
          {f.remarks && <Info label="Remarks">{f.remarks}</Info>}
        </section>
        {f.type !== 'PO' && <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className={`text-sm font-semibold ${INK} flex-1`}>Action (auditee)</h3>
            {f.canAct && !act && <button className={BTN_S} onClick={() => setAct({ action_taken: f.action_taken, target_date: f.target_date ?? '' })}><Pencil className="w-4 h-4" />Enter action</button>}</div>
          {act ? <div className="grid sm:grid-cols-3 gap-3 rounded-md border border-slate-200 dark:border-slate-800 p-3">
            <Field label="Action taken" className="sm:col-span-2"><textarea rows={2} className={inputCls()} value={act.action_taken} onChange={x => setAct({ ...act, action_taken: x.target.value })} /></Field>
            <Field label="Target completion date"><input type="date" className={inputCls()} value={act.target_date} onChange={x => setAct({ ...act, target_date: x.target.value })} /></Field>
            <div className="sm:col-span-3 flex justify-end gap-2"><button className={BTN_S} onClick={() => setAct(null)}>Cancel</button>
              <button className={BTN_P} onClick={() => run(() => api('PATCH', `/qms/registers/findings/${f.id}`, { action_taken: act.action_taken, target_date: act.target_date || null }), 'Action saved').then(() => setAct(null))}>
                <Save className="w-4 h-4" />Save</button></div></div>
            : <div className="grid grid-cols-2 gap-3"><Info label="Action taken">{f.action_taken || <span className={MUTED}>Not yet entered</span>}</Info>
              <Info label="Target completion date">{fmtDate(f.target_date)}{f.calc.daysOverdue ? <span className="text-rose-700 dark:text-rose-400"> · {f.calc.daysOverdue} days overdue</span> : null}</Info></div>}
        </section>}
        {f.type !== 'PO' && <section className="space-y-2">
          <h3 className={`text-sm font-semibold ${INK}`}>Verification (auditor)</h3>
          {f.verified_on ? <p className="text-sm">{list.lists.statusLabel[f.status]} · {f.verified_by_name} · {fmtDate(f.verified_on)}</p>
            : <p className={`text-sm ${MUTED}`}>Not yet verified.</p>}
          {f.canVerify ? <div className="flex flex-wrap gap-2">
            {f.status !== 'C' && <button className={BTN_P} onClick={() => verify('C', 'Marked completed')}><CheckCircle2 className="w-4 h-4" />Completed (verified)</button>}
            {f.status === 'OG' && <button className={BTN_S} onClick={() => verify('E', 'Marked escalated')}><Siren className="w-4 h-4" />Escalated to next level</button>}
            {f.status !== 'OG' && <button className={BTN_S} onClick={() => verify('OG', 'Back to on-going')}><RotateCcw className="w-4 h-4" />Back to on-going</button>}
          </div> : f.canEdit ? <p className={`text-xs ${MUTED}`}>Another auditor verifies findings of your own section.</p> : null}
        </section>}
        {nc && <section className="space-y-2"><h3 className={`text-sm font-semibold ${INK}`}>SIR (AO-09)</h3>
          {f.sir_ref ? <p className={`text-sm ${INK}`}><Link2 className="inline w-4 h-4 mr-1" />{f.sir_ref}</p>
            : f.canLinkSir ? <button className={BTN_S} onClick={() => setSir(true)}><FilePlus2 className="w-4 h-4" />Open SIR</button>
            : <p className={`text-xs ${MUTED}`}>The auditor or QMS Coordinator opens the SIR.</p>}</section>}
        {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3><HistoryList rows={f.history} /></section>
      </div>
      {edit && <FindingForm edit={f} list={list} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {sir && <ActionForm preset={{ kind: 'SIR', source: 'Internal audit', source_ref: `${f.finding_no} (AO-08F06)`, title: clip(f.statement, 280),
        classification: f.type === 'MaNC' ? 'Major' : 'Minor', section_code: f.section_code, detected_on: f.audit_date }}
        onClose={() => setSir(false)} onSaved={aid => run(() => api('POST', `/qms/registers/findings/${f.id}/link-sir`, { action_id: aid }), 'SIR linked')} />}
    </Drawer>
  );
}

/* ---------- F06 Summary and area scores ---------- */
function SummaryView({ d }: { d: FindingList }) {
  const m = d.matrix;
  const rows = m.clauses.map((c, i) => ({ c, cells: m.cells[i], t: m.rowTotals[i] })).filter(r => r.t);
  const cols = m.areas.map((a, j) => ({ a, j })).filter(x => m.colTotals[x.j]);
  return (
    <div className="space-y-4">
      <Card><div className="p-3"><h3 className={`text-sm font-semibold ${INK}`}>Summary of audit findings {d.year}</h3>
        <p className={`text-xs ${MUTED}`}>By clause and area, excluding positive findings (F06 Summary). Only clauses and areas with findings are shown; the printout shows all.</p></div>
        {!m.total ? <Empty>No findings in {d.year}.</Empty> : (
          <Table head={<><TH>Clause</TH>{cols.map(x => <TH key={x.a} className="text-center">{x.a}</TH>)}<TH className="text-center">Total</TH></>}>
            {rows.map(r => <tr key={r.c} className={ROW}><TD className="font-mono text-sm">{r.c}</TD>
              {cols.map(x => <TD key={x.a} className="text-center tabular-nums">{r.cells[x.j] || ''}</TD>)}<TD className="text-center font-semibold tabular-nums">{r.t}</TD></tr>)}
            <tr className="font-semibold"><TD>Total</TD>{cols.map(x => <TD key={x.a} className="text-center tabular-nums">{m.colTotals[x.j]}</TD>)}<TD className="text-center tabular-nums">{m.total}</TD></tr>
          </Table>)}
      </Card>
      <Card><div className="p-3"><h3 className={`text-sm font-semibold ${INK}`}>Area score and suggested audit frequency for {d.year + 1}</h3>
        <p className={`text-xs ${MUTED}`}>AO-08 Attachments 1–2: PO 0, OFI 1, OB 3, MiNC 5, MaNC 7. The Chair, CQIC raises the frequency by one level for High risk in the ROA Register, a major change, or a sentinel event or regulatory finding.</p></div>
        <Table head={<><TH>Area</TH><TH className="text-right">Findings {d.year}</TH><TH className="text-right">Score (S)</TH><TH>Suggested frequency</TH></>}>
          {[...d.areaScores].sort((a, b) => b.score - a.score || a.area.localeCompare(b.area)).map(a => (
            <tr key={a.area} className={ROW}><TD className="text-sm">{a.area}</TD><TD className="text-right tabular-nums">{a.findings}</TD>
              <TD className="text-right tabular-nums font-semibold">{a.score}</TD><TD className="text-sm">{a.frequency}</TD></tr>))}
        </Table>
      </Card>
    </div>
  );
}

/* ---------- the tab ---------- */
export default function FindingsTab() {
  const { me } = useSession();
  const [year, setYear] = useState('');
  const { data: d, error, reload } = useApi<FindingList>(`/qms/registers/findings${year ? `?year=${year}` : ''}`);
  const [view, setView] = useState<'list' | 'summary'>('list');
  const [q, setQ] = useState('');
  const [show, setShow] = useState('Open');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (d?.rows ?? []).filter(f => {
    if (show === 'Open' ? !f.calc.open : (d?.lists.types as string[] ?? []).includes(show) ? f.type !== show
      : show === 'Completed' ? f.status !== 'C' || f.type === 'PO' : show === 'Escalated' ? f.status !== 'E' : show && !f.calc.flags.includes(show)) return false;
    if (q) { const s = q.toLowerCase(); if (![f.finding_no, f.statement, f.area, f.section_code, f.clause, f.audit_title].some(x => x.toLowerCase().includes(s))) return false; }
    return true;
  }), [d, q, show]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;
  const s = d.summary;
  const Stat = ({ label, value, f, tone }: { label: string; value: number; f: string; tone?: 'rose' | 'amber' }) => (
    <button onClick={() => { setShow(f); setView('list'); }} className={`text-left rounded-lg border px-3 py-2.5 hover:border-moss ${show === f && view === 'list' ? 'ring-2 ring-moss/40' : ''} ${tone && value ? (tone === 'rose' ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30') : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900'}`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div></button>);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
        <Stat label="All findings" value={s.findings} f="" /><Stat label="Open" value={s.open} f="Open" />
        <Stat label="Overdue, escalate" value={s.overdue} f="Overdue, escalate" tone="rose" /><Stat label="SIR needed" value={s.sirNeeded} f="SIR needed" tone="rose" />
        <Stat label="Major NC" value={s.major} f="MaNC" /><Stat label="Minor NC" value={s.minor} f="MiNC" />
        <Stat label="Escalated" value={s.escalated} f="Escalated" tone="amber" /><Stat label="Completed" value={s.completed} f="Completed" />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-sm">
            {([['list', 'Findings'], ['summary', 'Summary and area scores']] as const).map(([v, l]) => <button key={v} onClick={() => setView(v)}
              className={`px-3 py-1.5 ${view === v ? 'bg-brand text-white dark:bg-moss dark:text-night' : `${INK} hover:bg-slate-50 dark:hover:bg-slate-800`}`}>{l}</button>)}</div>
          {view === 'list' ? <>
            <input aria-label="Search" placeholder="Search no., finding, area, clause" className={`${INPUT} !w-60 !py-1.5`} value={q} onChange={x => setQ(x.target.value)} />
            <select aria-label="Show" className={`${INPUT} !w-auto !py-1.5`} value={show} onChange={x => setShow(x.target.value)}>
              <option value="">All findings</option>{['Open', 'Overdue, escalate', 'SIR needed', 'No action entered', 'Escalated', 'Completed', ...d.lists.types].map(x => <option key={x} value={x}>{d.lists.typeLabel[x] ? `${x} · ${d.lists.typeLabel[x]}` : x}</option>)}</select>
            <span className={`text-xs ${MUTED}`}>{rows.length} shown</span></>
            : <select aria-label="Year" className={`${INPUT} !w-auto !py-1.5`} value={String(d.year)} onChange={x => setYear(x.target.value)}>
              {[...new Set([d.year, ...d.years])].sort((a, b) => b - a).map(y => <option key={y}>{y}</option>)}</select>}
          <span className="flex-1" />
          {(me?.role !== 'owner' || d.canRecord) && <><Link className={BTN_S} to={`/qms/registers/findings/print?year=${d.year}`}><Printer className="w-4 h-4" />Print F06</Link>
            <a className={BTN_S} href="/api/qms/registers/findings.csv"><Download className="w-4 h-4" />CSV</a></>}
          {d.canRecord && <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />Record finding</button>}
        </div>
        {view === 'list' && (!rows.length ? <Empty>{d.rows.length ? 'No findings match.' : 'No audit findings recorded yet.'}</Empty> : (
          <Table head={<><TH>No.</TH><TH>Finding</TH><TH>Type</TH><TH>Clause</TH><TH>Area</TH><TH>Responsible</TH><TH>Target</TH><TH>Status</TH><TH>Flags</TH></>}>
            {rows.map(f => (
              <Row key={f.id} id={f.id} className={`${ROW} cursor-pointer`} onClick={() => setOpenId(f.id)}>
                <TD className="font-mono text-xs whitespace-nowrap">{f.finding_no}<div className={MUTED}>{fmtDate(f.audit_date)}</div></TD>
                <TD className="max-w-[360px]"><div className={`text-sm ${INK}`}>{clip(f.statement, 140)}</div><div className={`text-[11px] ${MUTED}`}>{f.audit_title}</div></TD>
                <TD><TypeBadge t={f.type} label={d.lists.typeLabel[f.type]} /></TD><TD className="font-mono text-sm">{f.clause}</TD>
                <TD className="text-sm">{f.area}</TD><TD className="text-sm">{f.section_code}</TD>
                <TD className="text-sm whitespace-nowrap">{fmtDate(f.target_date)}</TD><TD><StatusBadge f={f} labels={d.lists.statusLabel} /></TD>
                <TD className="max-w-[200px]"><Flags flags={f.calc.flags} /></TD>
              </Row>))}
          </Table>))}
      </Card>
      {view === 'summary' && <SummaryView d={d} />}
      {openId && <FindingDrawer key={openId} id={openId} list={d} onClose={() => { setOpenId(null); reload(); }} />}
      {adding && <FindingForm list={d} onClose={() => setAdding(false)} onSaved={id => { reload(); setOpenId(id); }} />}
    </div>
  );
}
