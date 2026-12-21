// QMS Monitoring > Compliance: Master List of Compliance Obligations (AO-04F01 Rev 1), quarterly evaluations (AO-04 Step 5),
// catch-up plan for P/NC items (AO-04F03 Rev 1), SIR link. Maintained by the Document Controller (admin) and the Compliance Focal Person.
import { ClipboardCheck, FilePlus2, Link2, Pencil, Printer, Save, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ControlNo, Drawer, Empty, Field, Modal, TD, TH, Table, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, INPUT, MUTED, ROW } from '../../lib/ui';
import ActionForm from './ActionForm';
import { HistoryList, Info, isRecorder } from './qmsBits';
import { clip, COMP_LABEL, COMP_TONE, Flags, type Obligation, type ObligationList, type RoaList } from './registerBits';

const STATUSES = ['F', 'P', 'NC', 'N/A'];
const CATCHUP = ['Not started', 'Ongoing', 'Completed'];
const ORIGINS = ['Statutory/ regulatory', 'Interested party', 'Other'];
const CompBadge = ({ s }: { s?: string | null }) => s ? <span title={COMP_LABEL[s]}><Badge tone={COMP_TONE[s] ?? 'gray'}>{s}</Badge></span> : <span className={`text-xs ${MUTED}`}>Not evaluated</span>;

/* ---------- add / edit ---------- */
const FIELDS = ['law', 'requirement', 'accountability', 'section_code', 'origin', 'remarks', 'roa_id', 'catchup_resources', 'catchup_department',
  'catchup_function', 'catchup_commit', 'catchup_status', 'catchup_remarks'] as const;
type F = Record<(typeof FIELDS)[number], string> & { active: boolean };

function ObligationForm({ edit, onClose, onSaved }: { edit?: Obligation; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const { data: roa } = useApi<RoaList>('/qms/registers/roa');
  const init = (): F => ({ ...Object.fromEntries(FIELDS.map(k => [k, edit ? String((edit as unknown as Record<string, unknown>)[k] ?? '') : ''])) as unknown as F,
    active: edit ? edit.active : true, ...(edit ? {} : { origin: 'Statutory/ regulatory' }) });
  const [f, setF] = useState<F>(init);
  const [start] = useState<F>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const sections = (ref?.sections ?? []).filter(s => s.active);
  const pOrNc = edit?.latest?.status === 'P' || edit?.latest?.status === 'NC';

  const save = async () => {
    if (!f.law.trim()) { setErrors({ law: 'Enter the law or regulation.' }); return; }
    const body: Record<string, unknown> = {};
    for (const k of FIELDS) if (f[k] !== start[k]) body[k] = f[k] === '' ? null : f[k];
    if (f.active !== start.active) body.active = f.active;
    try {
      if (edit) { if (Object.keys(body).length) await api('PATCH', `/qms/registers/obligations/${edit.id}`, body); toast('Saved'); onSaved(edit.id); }
      else { const r = await api<{ id: string }>('POST', '/qms/registers/obligations', body); toast('Obligation added'); onSaved(r.id); }
      notifyChanged(); onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };
  const text = (k: keyof F, rows = 2) => <textarea rows={rows} className={inputCls()} value={f[k] as string} onChange={set(k)} />;
  const H = ({ children }: { children: string }) => <h3 className={`sm:col-span-2 pt-2 text-xs font-semibold uppercase tracking-wide ${MUTED}`}>{children}</h3>;

  return (
    <Modal size="lg" title={edit ? `Edit obligation No. ${edit.seq}` : 'New compliance obligation'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <div className="grid sm:grid-cols-2 gap-3">
        <H>Obligation (AO-04F01)</H>
        <Field label="Law/ regulation" required className="sm:col-span-2">{text('law')}</Field>
        <Field label="Specific requirements" className="sm:col-span-2">{text('requirement', 3)}</Field>
        <Field label="Accountability (position/ office)">{text('accountability', 1)}</Field>
        <Field label="Section that complies">
          <select className={inputCls()} value={f.section_code} onChange={set('section_code')}><option value="">— Hospital-wide —</option>
            {sections.map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="Origin"><select className={inputCls()} value={f.origin} onChange={set('origin')}>{ORIGINS.map(o => <option key={o}>{o}</option>)}</select></Field>
        <Field label="Related ROA entry">
          <select className={inputCls()} value={f.roa_id} onChange={set('roa_id')}><option value="">—</option>
            {(roa?.rows ?? []).filter(x => x.validation !== 'Dropped' || x.id === f.roa_id).map(x => <option key={x.id} value={x.id}>{x.ref_no} · {clip(x.issue || x.risk_desc, 60)}</option>)}</select></Field>
        <Field label="Remarks" className="sm:col-span-2">{text('remarks', 1)}</Field>
        {edit && <label className={`sm:col-span-2 text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />
          Active (untick when the obligation no longer applies; it stays on record)</label>}
        {edit && <>
          <H>Catch-up plan (AO-04F03) — for P or NC</H>
          {!pOrNc && <p className={`sm:col-span-2 text-xs ${MUTED}`}>Needed only when the latest evaluation is P or NC.</p>}
          <Field label="Resources needed" className="sm:col-span-2">{text('catchup_resources')}</Field>
          <Field label="Department">{text('catchup_department', 1)}</Field>
          <Field label="Function responsible">{text('catchup_function', 1)}</Field>
          <Field label="Commit date (ETC)"><input type="date" className={inputCls()} value={f.catchup_commit} onChange={set('catchup_commit')} /></Field>
          <Field label="Status of the plan"><select className={inputCls()} value={f.catchup_status} onChange={set('catchup_status')}><option value="">—</option>{CATCHUP.map(o => <option key={o}>{o}</option>)}</select></Field>
          <Field label="Catch-up remarks" className="sm:col-span-2">{text('catchup_remarks', 1)}</Field>
        </>}
      </div>
    </Modal>
  );
}

/* ---------- record a quarterly evaluation ---------- */
function EvaluationForm({ o, onClose, onSaved }: { o: Obligation; onClose: () => void; onSaved: () => void }) {
  const { ref, toast } = useSession();
  const [v, setV] = useState({ status: o.latest?.status ?? '', details: '', evaluated_on: ref?.today ?? '' });
  const [err, setErr] = useState('');
  const save = async () => {
    if (!v.status) { setErr('Choose F, P, NC or N/A.'); return; }
    try { await api('POST', `/qms/registers/obligations/${o.id}/evaluations`, v); toast('Evaluation recorded'); notifyChanged(); onSaved(); onClose(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <Modal title={`Quarterly evaluation · No. ${o.seq}`} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><ClipboardCheck className="w-4 h-4" />Record</button></>}>
      <p className={`text-sm ${MUTED}`}>AO-04 Step 5. The quarter is taken from the date evaluated. Each evaluation is kept; the latest one is the current status.</p>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Status" required><select className={inputCls()} value={v.status} onChange={e => setV({ ...v, status: e.target.value })}><option value="">—</option>
          {STATUSES.map(s => <option key={s} value={s}>{s} · {COMP_LABEL[s]}</option>)}</select></Field>
        <Field label="Date evaluated" required><input type="date" max={ref?.today} className={inputCls()} value={v.evaluated_on} onChange={e => setV({ ...v, evaluated_on: e.target.value })} /></Field>
        <Field label="Details of compliance (evidence seen)" className="sm:col-span-2"><textarea rows={3} className={inputCls()} value={v.details} onChange={e => setV({ ...v, details: e.target.value })} /></Field>
      </div>
      {(v.status === 'P' || v.status === 'NC') && <p className="text-xs text-amber-800 dark:text-amber-300">P or NC: fill in the catch-up plan.{v.status === 'NC' ? ' NC also needs an SIR (AO-04 Step 6).' : ''}</p>}
      {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
    </Modal>
  );
}

/* ---------- one obligation ---------- */
function ObligationDrawer({ id, list, onClose, openAction }: { id: string; list: ObligationList; onClose: () => void; openAction: (id: string) => void }) {
  const { me, toast } = useSession();
  const { data: o, error, reload } = useApi<Obligation>(`/qms/registers/obligations/${id}`);
  const [edit, setEdit] = useState(false);
  const [evaluate, setEvaluate] = useState(false);
  const [openSir, setOpenSir] = useState(false);
  const [err, setErr] = useState('');
  if (error) return <Drawer label="Compliance obligation" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!o) return <Drawer label="Compliance obligation" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const link = async (actionId: string) => {
    try { await api('POST', `/qms/registers/obligations/${o.id}/link-sir`, { action_id: actionId }); toast('SIR linked'); reload(); notifyChanged(); }
    catch (e) { setErr((e as Error).message); }
  };
  const pOrNc = o.latest?.status === 'P' || o.latest?.status === 'NC';

  return (
    <Drawer label={`Compliance obligation ${o.seq}`} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><ControlNo>No. {o.seq}</ControlNo><CompBadge s={o.latest?.status} />
              {!o.active && <Badge tone="gray">Inactive</Badge>}{o.section_code && <span className={`text-xs ${MUTED}`}>{o.section_code}</span>}</div>
            <h2 className={`mt-1 font-semibold ${INK}`}>{o.law}</h2>
            <div className="mt-2"><Flags flags={o.flags} /></div>
          </div>
          {o.editable && <button className={BTN_G} onClick={() => setEdit(true)} aria-label="Edit"><Pencil className="w-4 h-4" /></button>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="p-5 space-y-6">
        <section className="space-y-3">
          <Info label="Specific requirements">{o.requirement}</Info>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Info label="Accountability">{o.accountability}</Info><Info label="Section">{o.section_name ?? 'Hospital-wide'}</Info><Info label="Origin">{o.origin}</Info>
            <Info label="Related ROA entry">{o.roa_ref ? `${o.roa_ref}${o.roa_comp_status ? ` (marked ${o.roa_comp_status})` : ''}` : null}</Info>
          </div>
          {o.remarks && <Info label="Remarks">{o.remarks}</Info>}
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className={`text-sm font-semibold ${INK} flex-1`}>Quarterly evaluations</h3>
            {o.editable && o.active && <button className={BTN_S} onClick={() => setEvaluate(true)}><ClipboardCheck className="w-4 h-4" />Record evaluation</button>}</div>
          {!o.evaluations?.length ? <p className={`text-sm ${MUTED}`}>Not yet evaluated.</p> : (
            <Table head={<><TH>Quarter</TH><TH>Status</TH><TH>Details</TH><TH>Evaluated</TH></>}>
              {o.evaluations.map(e => <tr key={e.id}><TD className="whitespace-nowrap">Q{e.quarter} {e.year}</TD><TD><CompBadge s={e.status} /></TD>
                <TD className="text-sm">{e.details || '—'}</TD><TD className="text-xs whitespace-nowrap">{fmtDate(e.evaluated_on)}<br />{e.recorded_by_name}</TD></tr>)}
            </Table>)}
        </section>

        {(pOrNc || o.catchup_commit) && <section className="space-y-3">
          <h3 className={`text-sm font-semibold ${INK}`}>Catch-up plan (AO-04F03)</h3>
          {!o.catchup_commit ? <p className="text-sm text-amber-800 dark:text-amber-300">No catch-up plan yet.{o.editable ? ' Use Edit to fill it in.' : ''}</p> : <>
            <Info label="Resources needed">{o.catchup_resources}</Info>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Info label="Department">{o.catchup_department}</Info><Info label="Function responsible">{o.catchup_function}</Info>
              <Info label="Commit date">{fmtDate(o.catchup_commit)}</Info><Info label="Status">{o.catchup_status}</Info></div>
            {o.catchup_remarks && <Info label="Remarks">{o.catchup_remarks}</Info>}</>}
        </section>}

        <section className="space-y-2">
          <h3 className={`text-sm font-semibold ${INK}`}>SIR</h3>
          {o.sir_action_id ? <button className={`${BTN_S} !py-1`} onClick={() => openAction(o.sir_action_id!)}><Link2 className="w-4 h-4" />{o.sir_ref}</button>
            : o.latest?.status === 'NC' && list.canLinkSir && isRecorder(me)
              ? <><p className={`text-xs ${MUTED}`}>Noncompliance: issue an SIR (AO-04 Step 6).</p><button className={BTN_S} onClick={() => setOpenSir(true)}><FilePlus2 className="w-4 h-4" />Open SIR</button></>
              : <p className={`text-sm ${MUTED}`}>{o.latest?.status === 'NC' ? 'None linked yet. The QMS Coordinator or Document Controller opens the SIR.' : 'None linked.'}</p>}
          {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
        </section>

        {!!o.licenses?.length && <section className="space-y-2">
          <h3 className={`text-sm font-semibold ${INK}`}>Licenses and permits under this obligation</h3>
          <ul className="text-sm space-y-1">{o.licenses.map(l => <li key={l.id}>{l.license_no || '—'} · {l.title} · expires {l.expiry_date ? fmtDate(l.expiry_date) : '—'}{l.superseded_by ? ' (superseded)' : ''}</li>)}</ul>
        </section>}

        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3><HistoryList rows={o.history} /></section>
      </div>
      {edit && <ObligationForm edit={o} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {evaluate && <EvaluationForm o={o} onClose={() => setEvaluate(false)} onSaved={() => reload()} />}
      {openSir && <ActionForm preset={{ kind: 'SIR', source: 'Compliance obligation', source_ref: `AO-04F01 No. ${o.seq}`, title: `Noncompliance: ${clip(o.law, 80)}`,
        section_code: o.section_code ?? '', detected_on: o.latest?.evaluated_on ?? '' }} onClose={() => setOpenSir(false)} onSaved={newId => link(newId)} />}
    </Drawer>
  );
}

/* ---------- master list ---------- */
interface Filter { q: string; status: string; flag: string; section: string; showInactive: boolean; }
const NO_FILTER: Filter = { q: '', status: '', flag: '', section: '', showInactive: false };

export default function ComplianceTab({ openAction }: { openAction: (id: string) => void }) {
  const { me } = useSession();
  const { data: d, error } = useApi<ObligationList>('/qms/registers/obligations');
  const [f, setF] = useState<Filter>(NO_FILTER);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (d?.rows ?? []).filter(o => {
    if (!f.showInactive && !o.active) return false;
    if (f.status === 'Not evaluated' ? !!o.latest : f.status && o.latest?.status !== f.status) return false;
    if (f.flag === 'Any flag' ? !o.flags.length : f.flag && !o.flags.some(x => x.startsWith(f.flag))) return false;
    if (f.section && (o.section_code ?? '—') !== f.section) return false;
    if (f.q) { const q = f.q.toLowerCase(); if (![o.law, o.requirement, o.accountability].some(s => s?.toLowerCase().includes(q))) return false; }
    return true;
  }), [d, f]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;
  const s = d.summary, qn = `Q${d.quarter.quarter} ${d.quarter.year}`;
  const show = (x: Partial<Filter>) => setF({ ...NO_FILTER, ...x });
  const sectionsUsed = [...new Set(d.rows.map(o => o.section_code ?? '—'))].sort();
  const flagNames = ['Not yet evaluated', 'Catch-up plan needed', 'Catch-up plan overdue', 'SIR needed', 'Linked ROA entry not marked NC'];
  const Stat = ({ label, value, tone, onClick }: { label: string; value: number; tone?: 'rose' | 'amber'; onClick: () => void }) => (
    <button onClick={onClick} className={`text-left rounded-lg border px-3 py-2.5 hover:border-moss ${tone && value ? (tone === 'rose' ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30') : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900'}`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div></button>);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className={`text-sm ${MUTED} flex-1 min-w-[240px]`}>Master List of Compliance Obligations (AO-04F01). Evaluate each active obligation every quarter; P and NC need a catch-up plan, NC also an SIR.
          {me?.role === 'owner' && !d.canEdit ? ` Showing the obligations of your section (${me.section_code}).` : ''}</p>
        <Link className={BTN_S} to="/qms/registers/obligations/print"><Printer className="w-4 h-4" />Print F01</Link>
        <Link className={BTN_S} to="/qms/registers/catchup/print"><Printer className="w-4 h-4" />Print catch-up plan</Link>
        {d.canEdit && <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />New obligation</button>}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
        <Stat label="Active obligations" value={s.active} onClick={() => show({})} />
        <Stat label={`Full (F), ${qn}`} value={s.F} onClick={() => show({ status: 'F' })} />
        <Stat label={`Partial (P), ${qn}`} value={s.P} tone="amber" onClick={() => show({ status: 'P' })} />
        <Stat label={`Noncompliance (NC), ${qn}`} value={s.NC} tone="rose" onClick={() => show({ status: 'NC' })} />
        <Stat label={`N/A, ${qn}`} value={s.NA} onClick={() => show({ status: 'N/A' })} />
        <Stat label={`Not yet evaluated for ${qn}`} value={s.notEvaluated} tone="amber" onClick={() => show({ flag: 'Not yet evaluated' })} />
        <Stat label="With a flag" value={s.flagged} tone="rose" onClick={() => show({ flag: 'Any flag' })} />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input aria-label="Search" placeholder="Search law, requirement, accountability" className={`${INPUT} !w-64 !py-1.5`} value={f.q} onChange={e => setF({ ...f, q: e.target.value })} />
          <select aria-label="Latest status" className={`${INPUT} !w-auto !py-1.5`} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>
            <option value="">All statuses</option>{STATUSES.map(x => <option key={x} value={x}>{x} · {COMP_LABEL[x]}</option>)}<option>Not evaluated</option></select>
          <select aria-label="Flag" className={`${INPUT} !w-auto !py-1.5`} value={f.flag} onChange={e => setF({ ...f, flag: e.target.value })}>
            <option value="">All obligations</option><option>Any flag</option>{flagNames.map(x => <option key={x}>{x}</option>)}</select>
          {sectionsUsed.length > 1 && <select aria-label="Section" className={`${INPUT} !w-auto !py-1.5`} value={f.section} onChange={e => setF({ ...f, section: e.target.value })}>
            <option value="">All sections</option>{sectionsUsed.map(x => <option key={x} value={x}>{x === '—' ? 'Hospital-wide' : x}</option>)}</select>}
          <label className={`text-xs ${MUTED} inline-flex items-center gap-1`}><input type="checkbox" checked={f.showInactive} onChange={e => setF({ ...f, showInactive: e.target.checked })} />Show inactive</label>
          {JSON.stringify(f) !== JSON.stringify(NO_FILTER) && <button className={`text-xs ${MUTED} underline`} onClick={() => setF(NO_FILTER)}>Clear filters</button>}
          <span className={`text-xs ${MUTED} ml-auto`}>{rows.length} of {d.rows.length}</span>
        </div>
        {!rows.length ? <Empty>No obligations match.</Empty> : (
          <Table head={<><TH>No.</TH><TH>Law/ regulation and requirement</TH><TH>Accountability</TH><TH>Latest status</TH><TH>Catch-up</TH><TH>Flags</TH></>}>
            {rows.map(o => (
              <tr key={o.id} className={`${ROW} cursor-pointer ${o.active ? '' : 'opacity-50'}`} onClick={() => setOpenId(o.id)}>
                <TD className="tabular-nums">{o.seq}</TD>
                <TD className="max-w-[440px]"><div className={`text-sm ${INK}`}>{clip(o.law, 100)}</div>{o.requirement && <div className={`text-xs ${MUTED}`}>{clip(o.requirement)}</div>}</TD>
                <TD className="text-xs max-w-[180px]">{o.accountability}{o.section_code && <div className={MUTED}>{o.section_code}</div>}</TD>
                <TD className="whitespace-nowrap"><CompBadge s={o.latest?.status} />{o.latest && <div className={`text-[11px] ${MUTED}`}>Q{o.latest.quarter} {o.latest.year}</div>}</TD>
                <TD className="text-xs whitespace-nowrap">{o.catchup_commit ? <>{o.catchup_status ?? '—'}<div className={MUTED}>Commit {fmtDate(o.catchup_commit)}</div></> : '—'}
                  {o.sir_ref && <div className={MUTED}>SIR {o.sir_ref}</div>}</TD>
                <TD className="max-w-[260px]"><Flags flags={o.flags} /></TD>
              </tr>))}
          </Table>)}
      </Card>
      {openId && <ObligationDrawer key={openId} id={openId} list={d} onClose={() => setOpenId(null)} openAction={openAction} />}
      {adding && <ObligationForm onClose={() => setAdding(false)} onSaved={id => setOpenId(id)} />}
    </div>
  );
}
