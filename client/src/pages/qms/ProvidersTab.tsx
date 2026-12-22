// QMS Monitoring > Providers: Provider Register and Performance Evaluation (BDH-ADM-AO-13F01 Rev 0), procedure BDH-ADM-AO-13.
// The Compliance Focal Person and the Document Controller keep the register (Step 4); the end-user unit head rates the
// providers of their own section (Step 8; decision P1). Each evaluation is kept (P3). Total, rating, next evaluation and
// flags are calculated by the server (src/providers.js), as in the F01 Excel and Attachment 1.
import { Download, FilePlus2, Link2, Pencil, Printer, Save, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, Drawer, Empty, Field, Modal, TD, TH, Table, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, INPUT, MUTED, ROW } from '../../lib/ui';
import ActionForm from './ActionForm';
import { HistoryList, Info, isRecorder } from './qmsBits';
import { Flags, previewRating, PROV_RATING_TONE, type Provider, type ProviderEval, type ProviderList } from './registerBits';

export const RatingBadge = ({ r, total }: { r: string | null; total?: number | null }) => r
  ? <Badge tone={PROV_RATING_TONE[r] ?? 'gray'}>{r}{total != null ? ` (${total})` : ''}</Badge> : <span className={`text-xs ${MUTED}`}>Not yet evaluated</span>;
const FIELDS = ['name', 'product_service', 'section_code', 'end_user_unit', 'contract_no', 'contract_end', 'reg_docs_valid', 'remarks'] as const;
type F = Record<(typeof FIELDS)[number], string> & { critical: boolean; active: boolean };

/* ---------- add / edit a provider (Compliance Focal Person, Document Controller) ---------- */
function ProviderForm({ edit, onClose, onSaved }: { edit?: Provider; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const init = (): F => ({ ...Object.fromEntries(FIELDS.map(k => [k, edit ? String((edit as unknown as Record<string, unknown>)[k] ?? '') : ''])) as unknown as F,
    critical: edit?.critical ?? false, active: edit?.active ?? true });
  const [f, setF] = useState<F>(init);
  const [start] = useState<F>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = 'Enter the provider name.';
    if (!f.product_service.trim()) e.product_service = 'Enter the product or service provided.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    for (const k of FIELDS) if (f[k] !== start[k] || !edit) body[k] = f[k] === '' ? null : f[k];
    if (f.critical !== start.critical || !edit) body.critical = f.critical;
    if (edit && f.active !== start.active) body.active = f.active;
    try {
      if (edit) { await api('PATCH', `/qms/registers/providers/${edit.id}`, body); toast('Saved'); onSaved(edit.id); }
      else { const r = await api<{ id: string }>('POST', '/qms/registers/providers', body); toast('Provider registered'); onSaved(r.id); }
      notifyChanged(); onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };
  return (
    <Modal size="lg" title={edit ? `Edit ${edit.name}` : 'Register a provider'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Provider name" required><input className={inputCls()} value={f.name} onChange={set('name')} /></Field>
        <Field label="Product or service provided" required><input className={inputCls()} value={f.product_service} onChange={set('product_service')} /></Field>
        <Field label="End-user unit (section)" hint="Its head evaluates the provider">
          <select className={inputCls()} value={f.section_code} onChange={set('section_code')}><option value="">— None (Compliance Focal Person evaluates) —</option>
            {(ref?.sections ?? []).filter(s => s.active).map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="End-user unit (as written on F01)"><input className={inputCls()} value={f.end_user_unit} onChange={set('end_user_unit')} /></Field>
        <Field label="Contract/ PO no."><input className={inputCls()} value={f.contract_no} onChange={set('contract_no')} /></Field>
        <Field label="Contract end"><input type="date" className={inputCls()} value={f.contract_end} onChange={set('contract_end')} /></Field>
        <Field label="Regulatory documents valid?" hint="e.g. FDA registration, DENR permit, ISO/IEC 17025"><select className={inputCls()} value={f.reg_docs_valid} onChange={set('reg_docs_valid')}>
          <option value="">— Not yet checked —</option><option>Y</option><option>N</option></select></Field>
        <Field label="Remarks"><input className={inputCls()} value={f.remarks} onChange={set('remarks')} /></Field>
        <label className={`sm:col-span-2 text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={f.critical} onChange={e => setF({ ...f, critical: e.target.checked })} />
          Critical: failure could directly affect patient safety, essential services or compliance (evaluated after each delivery or service period)</label>
        {edit && <label className={`sm:col-span-2 text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />
          Active (untick when the provider no longer supplies BDH; it stays on record)</label>}
      </div>
    </Modal>
  );
}

/* ---------- evaluation form (AO-13 Attachment 1) ---------- */
function EvaluationForm({ p, criteria, onClose, onSaved }: { p: Provider; criteria: ProviderList['criteria']; onClose: () => void; onSaved: () => void }) {
  const { ref, toast } = useSession();
  const [sc, setSc] = useState<Record<string, number | null>>(Object.fromEntries(criteria.map(c => [c[0], null])));
  const [w, setW] = useState({ period: '', evaluated_on: ref?.today ?? '', problems: '' });
  const [err, setErr] = useState('');
  const pv = previewRating(criteria.map(c => sc[c[0]]));
  const save = async () => {
    setErr('');
    if (!w.period.trim()) { setErr('Enter the evaluation period (e.g., 1st Quarter 2027, or the delivery or PO).'); return; }
    if (pv.total == null) { setErr('Score all five criteria.'); return; }
    try { const r = await api<{ rating: string }>('POST', `/qms/registers/providers/${p.id}/evaluations`, { ...w, ...sc }); toast(`Rated ${r.rating}`); notifyChanged(); onSaved(); onClose(); }
    catch (x) { setErr((x as Error).message); }
  };
  return (
    <Modal size="lg" title={`Evaluate ${p.name}`} onClose={onClose}
      footer={<><span className="mr-auto text-sm">{pv.total != null ? <>Total <b>{pv.total}</b> · <RatingBadge r={pv.rating} /></> : <span className={MUTED}>Score all five criteria</span>}</span>
        <button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save evaluation</button></>}>
      <div className="grid sm:grid-cols-2 gap-3 mb-3">
        <Field label="Evaluation period" required><input placeholder="e.g. 1st Quarter 2027 / PO 2027-014" className={inputCls()} value={w.period} onChange={x => setW({ ...w, period: x.target.value })} /></Field>
        <Field label="Date evaluated" required><input type="date" max={ref?.today} className={inputCls()} value={w.evaluated_on} onChange={x => setW({ ...w, evaluated_on: x.target.value })} /></Field>
      </div>
      <div className="space-y-3">{criteria.map(([k, label, words]) => (
        <fieldset key={k} className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5">
          <legend className={`px-1 text-sm font-medium ${INK}`}>{label}</legend>
          <div className="grid sm:grid-cols-3 gap-2">{[3, 2, 1].map(n => (
            <label key={n} className={`flex gap-2 rounded-md p-2 text-xs cursor-pointer border ${sc[k] === n ? 'border-moss bg-moss/10' : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}>
              <input type="radio" name={k} checked={sc[k] === n} onChange={() => setSc({ ...sc, [k]: n })} />
              <span><b>{n} – {n === 3 ? 'Good' : n === 2 ? 'Fair' : 'Poor'}</b><br /><span className={MUTED}>{words[n - 1]}</span></span></label>))}</div>
        </fieldset>))}</div>
      <Field label="Problems noted/ action" className="mt-3"><textarea rows={2} className={inputCls()} value={w.problems} onChange={x => setW({ ...w, problems: x.target.value })} /></Field>
      <p className={`text-xs ${MUTED} mt-2`}>13–15 Acceptable, 9–12 Improvement required, 5–8 Not acceptable. A provider with any score of 1 cannot be Acceptable. Below Acceptable: an SIR is raised and the BAC and COH are informed (AO-13 Step 9).</p>
      {err && <p className="text-sm text-rose-700 dark:text-rose-400 mt-2">{err}</p>}
    </Modal>
  );
}

/* ---------- one provider ---------- */
function ProviderDrawer({ id, list, onClose }: { id: string; list: ProviderList; onClose: () => void }) {
  const { me, toast } = useSession();
  const { data: p, error, reload } = useApi<Provider>(`/qms/registers/providers/${id}`);
  const [edit, setEdit] = useState(false);
  const [rate, setRate] = useState(false);
  const [sirFor, setSirFor] = useState<ProviderEval | null>(null);
  const [err, setErr] = useState('');
  if (error) return <Drawer label="Provider" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!p) return <Drawer label="Provider" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const link = async (v: ProviderEval, actionId: string) => {
    try { await api('POST', `/qms/registers/evaluations/${v.id}/link-sir`, { action_id: actionId }); toast('SIR linked'); reload(); notifyChanged(); } catch (x) { setErr((x as Error).message); }
  };
  const canSir = list.canLinkSir && isRecorder(me);
  return (
    <Drawer label={p.name} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><RatingBadge r={p.calc.rating} total={p.calc.total} />{p.critical && <Badge tone="blue">Critical</Badge>}
              {!p.active && <Badge tone="gray">Inactive</Badge>}{p.section_code && <span className={`text-xs ${MUTED}`}>{p.section_code}</span>}</div>
            <h2 className={`mt-1 font-semibold ${INK}`}>{p.name}</h2><div className={`text-sm ${MUTED}`}>{p.product_service}</div>
            <div className="mt-2"><Flags flags={p.calc.flags} /></div>
          </div>
          {p.canEdit && <button className={BTN_G} onClick={() => setEdit(true)} aria-label="Edit"><Pencil className="w-4 h-4" /></button>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="p-5 space-y-6">
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Info label="End-user unit">{[p.end_user_unit, p.section_name].filter(Boolean).join(' · ')}</Info><Info label="Contract/ PO no.">{p.contract_no}</Info>
          <Info label="Contract end">{fmtDate(p.contract_end)}</Info><Info label="Regulatory documents valid">{p.reg_docs_valid ?? 'Not yet checked'}</Info>
          <Info label="Next evaluation">{p.calc.nextText}</Info><Info label="At the latest by">{fmtDate(p.calc.evalDue)}</Info>
          <Info label="Registered">{fmtDate(p.registered_on)}</Info>{p.remarks && <Info label="Remarks">{p.remarks}</Info>}
        </section>
        <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className={`text-sm font-semibold ${INK} flex-1`}>Evaluations</h3>
            {p.canEvaluate && <button className={BTN_P} onClick={() => setRate(true)}><Star className="w-4 h-4" />Evaluate</button>}</div>
          {!p.evaluations?.length ? <p className={`text-sm ${MUTED}`}>Not yet evaluated.</p> : <ul className="space-y-3">{p.evaluations.map(v => (
            <li key={v.id} className="rounded-md border border-slate-200 dark:border-slate-800 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2"><b className={INK}>{v.period}</b><RatingBadge r={v.rating} total={v.total} />
                <span className={`text-xs ${MUTED}`}>{fmtDate(v.evaluated_on)}{v.evaluated_by_name ? ` · ${v.evaluated_by_name}` : ''}</span></div>
              <div className={`mt-1 text-xs ${MUTED}`}>Quality {v.quality} · Timeliness {v.timeliness} · Documents {v.documents} · Responsiveness {v.responsiveness} · Safety {v.safety}</div>
              {v.problems && <p className={`mt-1 ${INK}`}>{v.problems}</p>}
              <div className="mt-2">{v.sir_ref ? <span className={INK}><Link2 className="inline w-4 h-4 mr-1" />{v.sir_ref}</span>
                : v.rating && v.rating !== 'Acceptable' ? (canSir ? <button className={`${BTN_S} !py-1`} onClick={() => setSirFor(v)}><FilePlus2 className="w-4 h-4" />Open SIR</button>
                  : <span className={`text-xs ${MUTED}`}>Below Acceptable: the QMS Coordinator opens the SIR.</span>) : null}</div>
            </li>))}</ul>}
          {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
        </section>
        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3><HistoryList rows={p.history} /></section>
      </div>
      {edit && <ProviderForm edit={p} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {rate && <EvaluationForm p={p} criteria={list.criteria} onClose={() => setRate(false)} onSaved={() => reload()} />}
      {sirFor && <ActionForm preset={{ kind: 'SIR', source: 'Provider performance', source_ref: `AO-13F01 ${p.name} · ${sirFor.period}`.slice(0, 120),
        title: `Provider rated ${sirFor.rating}: ${p.name}`.slice(0, 300), section_code: p.section_code ?? '', detected_on: sirFor.evaluated_on }}
        onClose={() => setSirFor(null)} onSaved={aid => link(sirFor, aid)} />}
    </Drawer>
  );
}

/* ---------- the tab ---------- */
export default function ProvidersTab() {
  const { me } = useSession();
  const { data: d, error, reload } = useApi<ProviderList>('/qms/registers/providers');
  const [q, setQ] = useState('');
  const [show, setShow] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (d?.rows ?? []).filter(p => {
    if (show === 'Inactive') { if (p.active) return false; }
    else if (!p.active) return false;
    else if (show === 'Critical' ? !p.critical : show === 'Not yet evaluated' ? !p.calc.notYetEvaluated
      : ['Acceptable', 'Improvement required', 'Not acceptable'].includes(show) ? p.calc.rating !== show : show && !p.calc.flags.includes(show)) return false;
    if (q) { const s = q.toLowerCase(); if (![p.name, p.product_service, p.end_user_unit, p.section_code ?? '', p.contract_no].some(x => x.toLowerCase().includes(s))) return false; }
    return true;
  }), [d, q, show]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;
  const s = d.summary;
  const Stat = ({ label, value, f, tone }: { label: string; value: number; f: string; tone?: 'rose' | 'amber' }) => (
    <button onClick={() => setShow(f)} className={`text-left rounded-lg border px-3 py-2.5 hover:border-moss ${show === f ? 'ring-2 ring-moss/40' : ''} ${tone && value ? (tone === 'rose' ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30') : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900'}`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div></button>);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
        <Stat label="Active providers" value={s.providers} f="" /><Stat label="Critical" value={s.critical} f="Critical" />
        <Stat label="Acceptable" value={s.acceptable} f="Acceptable" /><Stat label="Improvement required" value={s.improve} f="Improvement required" tone="amber" />
        <Stat label="Not acceptable" value={s.notAcceptable} f="Not acceptable" tone="rose" /><Stat label="Not yet evaluated" value={s.notYetEvaluated} f="Not yet evaluated" />
        <Stat label="Evaluation due" value={s.evaluationDue} f="Evaluation due" tone="amber" /><Stat label="SIR needed" value={s.sirNeeded} f="SIR needed" tone="rose" />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input aria-label="Search" placeholder="Search provider, product, unit" className={`${INPUT} !w-64 !py-1.5`} value={q} onChange={x => setQ(x.target.value)} />
          <select aria-label="Show" className={`${INPUT} !w-auto !py-1.5`} value={show} onChange={x => setShow(x.target.value)}>
            <option value="">All active</option>{['Critical', 'Acceptable', 'Improvement required', 'Not acceptable', 'Not yet evaluated', 'Evaluation due', 'Regulatory documents not valid', 'Contract ends in 30 days', 'SIR needed', 'Inactive'].map(x => <option key={x}>{x}</option>)}</select>
          <span className={`text-xs ${MUTED}`}>{rows.length} shown</span>
          <span className="flex-1" />
          {(me?.role !== 'owner' || d.canManage) && <><Link className={BTN_S} to="/qms/registers/providers/print"><Printer className="w-4 h-4" />Print F01</Link>
            <a className={BTN_S} href="/api/qms/registers/providers.csv"><Download className="w-4 h-4" />CSV</a></>}
          {d.canManage && <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />Register provider</button>}
        </div>
        {!rows.length ? <Empty>{d.rows.length ? 'No providers match.' : 'No providers registered yet.'}</Empty> : (
          <Table head={<><TH>Provider</TH><TH>End-user unit</TH><TH>Contract end</TH><TH>Latest rating</TH><TH>Next evaluation</TH><TH>Flags</TH></>}>
            {rows.map(p => (
              <tr key={p.id} className={`${ROW} cursor-pointer`} onClick={() => setOpenId(p.id)}>
                <TD className="max-w-[300px]"><div className={`text-sm ${INK}`}>{p.name}{p.critical && <Badge tone="blue" className="ml-2">Critical</Badge>}</div><div className={`text-[11px] ${MUTED}`}>{p.product_service}</div></TD>
                <TD className="text-sm">{p.end_user_unit || p.section_name}{p.section_code && <div className={`text-[11px] ${MUTED}`}>{p.section_code}</div>}</TD>
                <TD className="text-sm whitespace-nowrap">{fmtDate(p.contract_end)}</TD>
                <TD><RatingBadge r={p.calc.rating} total={p.calc.total} />{p.calc.lastOn && <div className={`text-[11px] ${MUTED}`}>{fmtDate(p.calc.lastOn)}</div>}</TD>
                <TD className="text-xs">{p.calc.nextText}<div className={MUTED}>at the latest {fmtDate(p.calc.evalDue)}</div></TD>
                <TD className="max-w-[220px]"><Flags flags={p.calc.flags} /></TD>
              </tr>))}
          </Table>)}
      </Card>
      {openId && <ProviderDrawer key={openId} id={openId} list={d} onClose={() => { setOpenId(null); reload(); }} />}
      {adding && <ProviderForm onClose={() => setAdding(false)} onSaved={id => { reload(); setOpenId(id); }} />}
    </div>
  );
}
