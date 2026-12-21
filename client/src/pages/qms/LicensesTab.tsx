// QMS Monitoring > Licenses and permits: Master List of Licenses and Permits (AO-04F02 Rev 1).
// Renewal is filed not later than 1 month before expiry (AO-04), or the lead time set for the license. The status is calculated, never typed.
// A renewed license is recorded as a new row; the old one is kept and marked superseded. Maintained by the Document Controller and the Compliance Focal Person.
import { CalendarCheck, FilePlus2, Pencil, Printer, RefreshCw, Save, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, Drawer, Empty, Field, Modal, TD, TH, Table, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, INPUT, MUTED, ROW } from '../../lib/ui';
import { HistoryList, Info } from './qmsBits';
import { clip, LICENSE_TONE, type License, type LicenseList, type LicenseStatus, type ObligationList } from './registerBits';

const StatusBadge = ({ s }: { s: LicenseStatus }) => <Badge tone={LICENSE_TONE[s]}>{s}</Badge>;
const FIELDS = ['license_no', 'title', 'agency', 'section_code', 'obligation_id', 'date_issued', 'expiry_date', 'lead_months', 'copy_holder', 'copy_issued_on',
  'copy_retrieved_on', 'remarks'] as const;
type F = Record<(typeof FIELDS)[number], string>;

/* ---------- add / edit / renew ---------- */
function LicenseForm({ edit, renew, onClose, onSaved }: { edit?: License; renew?: License; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const { data: obl } = useApi<ObligationList>('/qms/registers/obligations');
  const init = (): F => {
    const o = Object.fromEntries(FIELDS.map(k => [k, edit ? String((edit as unknown as Record<string, unknown>)[k] ?? '') : ''])) as unknown as F;
    if (!edit) o.lead_months = renew ? String(renew.lead_months) : '1';
    return o;
  };
  const [f, setF] = useState<F>(init);
  const [start] = useState<F>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const sections = (ref?.sections ?? []).filter(s => s.active);

  const save = async () => {
    const e: Record<string, string> = {};
    if (!renew && !f.title.trim()) e.title = 'Enter the title of the license or permit.';
    if (renew && !f.expiry_date && !f.date_issued) e.expiry_date = 'Enter the date issued and the expiry date of the new license.';
    if (f.date_issued && f.expiry_date && f.expiry_date < f.date_issued) e.expiry_date = 'The expiry date cannot be earlier than the date issued.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    for (const k of FIELDS) if (renew ? f[k] !== '' : f[k] !== start[k]) body[k] = f[k] === '' ? null : k === 'lead_months' ? Number(f[k]) : f[k];
    try {
      if (edit) { if (Object.keys(body).length) await api('PATCH', `/qms/registers/licenses/${edit.id}`, body); toast('Saved'); onSaved(edit.id); }
      else if (renew) { const r = await api<{ id: string }>('POST', `/qms/registers/licenses/${renew.id}/renew`, body); toast('New license recorded; the old one is kept as superseded'); onSaved(r.id); }
      else { const r = await api<{ id: string }>('POST', '/qms/registers/licenses', body); toast('License added'); onSaved(r.id); }
      notifyChanged(); onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };
  const input = (k: keyof F, type = 'text') => <input type={type} className={inputCls()} value={f[k]} onChange={set(k)} />;

  return (
    <Modal size="lg" title={edit ? `Edit ${edit.title}` : renew ? `Record the renewed license: ${renew.title}` : 'New license or permit'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      {renew && <p className={`text-sm ${MUTED}`}>Enter the details of the new license. Title, agency, section and obligation are copied from {renew.license_no || 'the old license'}; the old one is kept and marked superseded.</p>}
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Permit/ license no.">{input('license_no')}</Field>
        {!renew && <Field label="Title" required>{input('title')}</Field>}
        {!renew && <Field label="Issuing agency">{input('agency')}</Field>}
        {!renew && <Field label="Section that holds it">
          <select className={inputCls()} value={f.section_code} onChange={set('section_code')}><option value="">— Hospital-wide —</option>
            {sections.map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>}
        {!renew && <Field label="Compliance obligation (AO-04F01)" className="sm:col-span-2">
          <select className={inputCls()} value={f.obligation_id} onChange={set('obligation_id')}><option value="">—</option>
            {(obl?.rows ?? []).filter(o => o.active || o.id === f.obligation_id).map(o => <option key={o.id} value={o.id}>No. {o.seq} · {clip(o.law, 80)}</option>)}</select></Field>}
        <Field label="Date issued">{input('date_issued', 'date')}</Field>
        <Field label="Expiry date" hint="Leave blank if the license does not expire">{input('expiry_date', 'date')}</Field>
        <Field label="File renewal how many months before expiry" hint="AO-04: 1 month unless the agency requires more">
          <input type="number" min={1} max={24} className={inputCls()} value={f.lead_months} onChange={set('lead_months')} /></Field>
        <Field label="Copy holder (position/ office)">{input('copy_holder')}</Field>
        <Field label="Copy issued on">{input('copy_issued_on', 'date')}</Field>
        <Field label="Copy retrieved on">{input('copy_retrieved_on', 'date')}</Field>
        <Field label="Remarks" className="sm:col-span-2">{input('remarks')}</Field>
      </div>
    </Modal>
  );
}

/* ---------- one license ---------- */
function LicenseDrawer({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const { ref, toast } = useSession();
  const { data: l, error, reload } = useApi<License>(`/qms/registers/licenses/${id}`);
  const [edit, setEdit] = useState(false);
  const [renew, setRenew] = useState(false);
  const [filed, setFiled] = useState<string | null>(null);
  const [err, setErr] = useState('');
  if (error) return <Drawer label="License" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!l) return <Drawer label="License" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const saveFiled = async () => {
    setErr('');
    try { await api('PATCH', `/qms/registers/licenses/${l.id}`, { renewal_filed_on: filed || null }); toast('Renewal filing recorded'); setFiled(null); reload(); notifyChanged(); }
    catch (e) { setErr((e as Error).message); }
  };

  return (
    <Drawer label={`License ${l.title}`} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge s={l.status} />{l.license_no && <span className={`text-xs font-mono ${MUTED}`}>{l.license_no}</span>}
              {l.section_code && <span className={`text-xs ${MUTED}`}>{l.section_code}</span>}</div>
            <h2 className={`mt-1 font-semibold ${INK}`}>{l.title}</h2>
          </div>
          {l.editable && <button className={BTN_G} onClick={() => setEdit(true)} aria-label="Edit"><Pencil className="w-4 h-4" /></button>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="p-5 space-y-6">
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Info label="Issuing agency">{l.agency}</Info><Info label="Section">{l.section_name ?? 'Hospital-wide'}</Info>
          <Info label="Compliance obligation">{l.obligation_law}</Info>
          <Info label="Date issued">{fmtDate(l.date_issued)}</Info><Info label="Expiry date">{l.expiry_date ? fmtDate(l.expiry_date) : 'Does not expire'}</Info>
          <Info label={`File renewal by (${l.lead_months} month${l.lead_months > 1 ? 's' : ''} before expiry)`}>{fmtDate(l.renewal_date)}</Info>
          <Info label="Renewal filed on">{fmtDate(l.renewal_filed_on)}</Info>
          <Info label="Copy holder">{l.copy_holder}</Info><Info label="Copy issued · retrieved">{l.copy_issued_on ? `${fmtDate(l.copy_issued_on)}${l.copy_retrieved_on ? ` · ${fmtDate(l.copy_retrieved_on)}` : ''}` : null}</Info>
        </section>
        {l.remarks && <Info label="Remarks">{l.remarks}</Info>}
        {(l.previous_id || l.superseded_by) && <section className="space-y-1 text-sm">
          {l.previous_id && <div>Renewal of <button className="underline" onClick={() => onOpen(l.previous_id!)}>{l.previous_no || 'the previous license'}</button></div>}
          {l.superseded_by && <div>Superseded by <button className="underline" onClick={() => onOpen(l.superseded_by!)}>{l.superseded_by_no || 'the renewed license'}</button></div>}
        </section>}

        {l.editable && l.expiry_date && <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-3">
          <h3 className={`text-sm font-semibold ${INK}`}>Renewal</h3>
          <p className={`text-xs ${MUTED}`}>1. When the renewal application is filed, record the date. 2. When the new license arrives, record it as a new license; this one is kept as superseded.</p>
          {filed !== null ? <div className="flex flex-wrap items-end gap-2">
            <Field label="Renewal filed on"><input type="date" max={ref?.today} className={inputCls()} value={filed} onChange={e => setFiled(e.target.value)} /></Field>
            <button className={BTN_P} onClick={saveFiled}><Save className="w-4 h-4" />Save</button><button className={BTN_S} onClick={() => setFiled(null)}>Cancel</button></div>
            : <div className="flex flex-wrap gap-2">
              <button className={BTN_S} onClick={() => setFiled(l.renewal_filed_on ?? ref?.today ?? '')}><CalendarCheck className="w-4 h-4" />{l.renewal_filed_on ? 'Change filing date' : 'Record renewal filed'}</button>
              <button className={BTN_P} onClick={() => setRenew(true)}><RefreshCw className="w-4 h-4" />Record new license</button></div>}
          {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
        </section>}

        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3><HistoryList rows={l.history} /></section>
      </div>
      {edit && <LicenseForm edit={l} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {renew && <LicenseForm renew={l} onClose={() => setRenew(false)} onSaved={newId => onOpen(newId)} />}
    </Drawer>
  );
}

/* ---------- master list ---------- */
export default function LicensesTab() {
  const { me } = useSession();
  const { data: d, error } = useApi<LicenseList>('/qms/registers/licenses');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (d?.rows ?? []).filter(l => {
    if (!showOld && l.status === 'Superseded' && status !== 'Superseded') return false;
    if (status === 'Needs attention' ? !['Renewal due', 'Renewal overdue', 'Expired'].includes(l.status) : status && l.status !== status) return false;
    if (q) { const s = q.toLowerCase(); if (![l.title, l.license_no, l.agency, l.copy_holder].some(x => x?.toLowerCase().includes(s))) return false; }
    return true;
  }), [d, q, status, showOld]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;
  const s = d.summary;
  const Stat = ({ label, value, tone, st }: { label: string; value: number; tone?: 'rose' | 'amber'; st: string }) => (
    <button onClick={() => { setStatus(st); setQ(''); }} className={`text-left rounded-lg border px-3 py-2.5 hover:border-moss ${tone && value ? (tone === 'rose' ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30') : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900'}`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div></button>);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className={`text-sm ${MUTED} flex-1 min-w-[240px]`}>Master List of Licenses and Permits (AO-04F02). File each renewal not later than one month before expiry. “Renewal due” starts {d.dueDays} days before that date.
          {me?.role === 'owner' && !d.canEdit ? ` Showing the licenses of your section (${me.section_code}).` : ''}</p>
        <Link className={BTN_S} to="/qms/registers/licenses/print"><Printer className="w-4 h-4" />Print F02</Link>
        {d.canEdit && <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />New license</button>}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
        <Stat label="Current licenses" value={s.current} st="" />
        <Stat label="Valid" value={s.valid} st="Valid" />
        <Stat label="Renewal due" value={s.due} tone="amber" st="Renewal due" />
        <Stat label="Renewal overdue (not filed)" value={s.overdue} tone="rose" st="Renewal overdue" />
        <Stat label="Filed, awaiting new license" value={s.filed} st="Filed, awaiting new license" />
        <Stat label="Expired" value={s.expired} tone="rose" st="Expired" />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input aria-label="Search" placeholder="Search title, number, agency" className={`${INPUT} !w-60 !py-1.5`} value={q} onChange={e => setQ(e.target.value)} />
          <select aria-label="Status" className={`${INPUT} !w-auto !py-1.5`} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">All statuses</option><option>Needs attention</option>
            {(['Valid', 'Renewal due', 'Renewal overdue', 'Filed, awaiting new license', 'Expired', 'No expiry', 'Superseded'] as const).map(x => <option key={x}>{x}</option>)}</select>
          <label className={`text-xs ${MUTED} inline-flex items-center gap-1`}><input type="checkbox" checked={showOld} onChange={e => setShowOld(e.target.checked)} />Show superseded</label>
          <span className={`text-xs ${MUTED} ml-auto`}>{rows.length} shown</span>
        </div>
        {!rows.length ? <Empty>No licenses match.</Empty> : (
          <Table head={<><TH>License or permit</TH><TH>Agency</TH><TH>Expiry</TH><TH>File renewal by</TH><TH>Status</TH><TH>Copy holder</TH></>}>
            {rows.map(l => (
              <tr key={l.id} className={`${ROW} cursor-pointer ${l.status === 'Superseded' ? 'opacity-50' : ''}`} onClick={() => setOpenId(l.id)}>
                <TD className="max-w-[360px]"><div className={`text-sm ${INK}`}>{l.title}</div><div className={`text-xs ${MUTED}`}>{[l.license_no, l.section_code].filter(Boolean).join(' · ')}</div></TD>
                <TD className="text-xs max-w-[180px]">{l.agency}</TD>
                <TD className="whitespace-nowrap text-sm">{l.expiry_date ? fmtDate(l.expiry_date) : '—'}</TD>
                <TD className="whitespace-nowrap text-sm">{l.renewal_date ? fmtDate(l.renewal_date) : '—'}</TD>
                <TD className="whitespace-nowrap"><StatusBadge s={l.status} />{l.renewal_filed_on && <div className={`text-[11px] ${MUTED}`}>Filed {fmtDate(l.renewal_filed_on)}</div>}</TD>
                <TD className="text-xs">{l.copy_holder || '—'}</TD>
              </tr>))}
          </Table>)}
      </Card>
      {openId && <LicenseDrawer key={openId} id={openId} onClose={() => setOpenId(null)} onOpen={setOpenId} />}
      {adding && <LicenseForm onClose={() => setAdding(false)} onSaved={id => setOpenId(id)} />}
    </div>
  );
}
