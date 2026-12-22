// QMS Monitoring > Calibration: Calibration Master List and Schedule (BDH-ADM-AO-14F01 Rev 0), procedure BDH-ADM-AO-14.
// The Engineering focal person and the Document Controller keep the list; each section head records calibration results
// and the follow-up of out-of-calibration results for equipment of their own section (decision C1). Every result is kept
// (decision C2). Next due, status and flags are calculated by the server (src/calibration.js), as in the F01 Excel.
import { Archive, Download, FilePlus2, Link2, Pencil, Printer, Save, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ControlNo, Drawer, Empty, Field, Modal, TD, TH, Table, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, INPUT, MUTED, ROW } from '../../lib/ui';
import ActionForm from './ActionForm';
import { HistoryList, Info, isRecorder } from './qmsBits';
import { CAL_TONE, Flags, type CalRecord, type CalStatus, type Equipment, type EquipmentList } from './registerBits';

const OUT = 'Out of calibration';
export const CalBadge = ({ s }: { s: CalStatus }) => <Badge tone={CAL_TONE[s] ?? 'gray'}>{s}</Badge>;
const FIELDS = ['equipment_no', 'equipment', 'brand_model', 'serial_no', 'location', 'section_code', 'clinical_use', 'check_type', 'interval_months', 'remarks'] as const;
type F = Record<(typeof FIELDS)[number], string>;

/* ---------- add / edit equipment (Engineering focal person, Document Controller) ---------- */
function EquipmentForm({ edit, list, onClose, onSaved }: { edit?: Equipment; list: EquipmentList; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const init = (): F => Object.fromEntries(FIELDS.map(k => [k, edit ? String((edit as unknown as Record<string, unknown>)[k] ?? '') : k === 'check_type' ? 'Calibration' : k === 'interval_months' ? '12' : ''])) as F;
  const [f, setF] = useState<F>(init);
  const [start] = useState<F>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.equipment_no.trim()) e.equipment_no = 'Enter the equipment no. (as on its label).';
    if (!f.equipment.trim()) e.equipment = 'Enter the equipment.';
    if (f.interval_months && !/^\d{1,3}$/.test(f.interval_months)) e.interval_months = 'The interval is a whole number of months.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    for (const k of FIELDS) if (f[k] !== start[k] || !edit) body[k] = f[k] === '' ? null : k === 'interval_months' ? Number(f[k]) : f[k];
    try {
      if (edit) { await api('PATCH', `/qms/registers/equipment/${edit.id}`, body); toast('Saved'); onSaved(edit.id); }
      else { const r = await api<{ id: string }>('POST', '/qms/registers/equipment', body); toast(`${f.equipment_no} added`); onSaved(r.id); }
      notifyChanged(); onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };
  return (
    <Modal size="lg" title={edit ? `Edit ${edit.equipment_no}` : 'Add equipment to the master list'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Equipment no." required hint="As on the equipment label, e.g. ER-BP-01"><input className={inputCls()} value={f.equipment_no} onChange={set('equipment_no')} /></Field>
        <Field label="Equipment" required><input className={inputCls()} value={f.equipment} onChange={set('equipment')} /></Field>
        <Field label="Brand/ model"><input className={inputCls()} value={f.brand_model} onChange={set('brand_model')} /></Field>
        <Field label="Serial no."><input className={inputCls()} value={f.serial_no} onChange={set('serial_no')} /></Field>
        <Field label="Unit/ location"><input className={inputCls()} value={f.location} onChange={set('location')} /></Field>
        <Field label="Section" hint="Its head records the results">
          <select className={inputCls()} value={f.section_code} onChange={set('section_code')}><option value="">— None (Engineering records) —</option>
            {(ref?.sections ?? []).filter(s => s.active).map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="Clinical use?"><select className={inputCls()} value={f.clinical_use} onChange={set('clinical_use')}><option value="">—</option><option>Y</option><option>N</option></select></Field>
        <Field label="Type of check"><select className={inputCls()} value={f.check_type} onChange={set('check_type')}><option value="">—</option>{list.lists.check.map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Interval (months)" hint="Manufacturer's recommendation; at least yearly if none (AO-14)"><input inputMode="numeric" className={inputCls()} value={f.interval_months} onChange={set('interval_months')} /></Field>
        <Field label="Remarks"><input className={inputCls()} value={f.remarks} onChange={set('remarks')} /></Field>
      </div>
    </Modal>
  );
}

/* ---------- follow-up of an out-of-calibration record ---------- */
function OutFollowUp({ k, canRecord, canLinkSir, e, reload }: { k: CalRecord; canRecord: boolean; canLinkSir: boolean; e: Equipment; reload: () => void }) {
  const { toast } = useSession();
  const [action, setAction] = useState(k.action);
  const [aff, setAff] = useState(k.patients_may_be_affected);
  const [sir, setSir] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    try { await api('PATCH', `/qms/registers/calibrations/${k.id}`, { action, patients_may_be_affected: aff }); toast('Saved'); reload(); notifyChanged(); }
    catch (x) { setErr((x as Error).message); }
  };
  const link = async (id: string) => {
    try { await api('POST', `/qms/registers/calibrations/${k.id}/link-sir`, { action_id: id }); toast('SIR linked'); reload(); notifyChanged(); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <div className="mt-2 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/20 p-3 space-y-2">
      {canRecord ? <>
        <Field label="Action taken, incl. effect on earlier results (SIR/ IR no.)"><textarea rows={2} className={inputCls()} value={action} onChange={x => setAction(x.target.value)} /></Field>
        <label className={`text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={aff} onChange={x => setAff(x.target.checked)} />Earlier results may have affected patients (an SIR is needed)</label>
        <div><button className={`${BTN_S} !py-1`} disabled={action === k.action && aff === k.patients_may_be_affected} onClick={save}><Save className="w-4 h-4" />Save follow-up</button></div>
      </> : <Info label="Action taken">{k.action || '—'}</Info>}
      <div className="text-sm">{k.sir_ref ? <span className={INK}><Link2 className="inline w-4 h-4 mr-1" />{k.sir_ref}</span>
        : k.patients_may_be_affected && canLinkSir
          ? <button className={`${BTN_S} !py-1`} onClick={() => setSir(true)}><FilePlus2 className="w-4 h-4" />Open SIR</button>
          : <span className={MUTED}>{k.patients_may_be_affected ? 'SIR not yet linked: the QMS Coordinator opens it.' : 'No SIR.'}</span>}</div>
      <p className={`text-xs ${MUTED}`}>An incident report, if any, is written here by its IR No. only. The Incident Log stays confidential.</p>
      {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
      {sir && <ActionForm preset={{ kind: 'SIR', source: 'Other', source_ref: `AO-14F01 ${e.equipment_no}`, title: `Out-of-calibration equipment: ${e.equipment_no} ${e.equipment}`.slice(0, 300),
        section_code: e.section_code ?? '', detected_on: k.done_on }} onClose={() => setSir(false)} onSaved={id => link(id)} />}
    </div>
  );
}

/* ---------- one equipment item ---------- */
function EquipmentDrawer({ id, list, onClose }: { id: string; list: EquipmentList; onClose: () => void }) {
  const { me, ref, toast } = useSession();
  const { data: e, error, reload } = useApi<Equipment>(`/qms/registers/equipment/${id}`);
  const [edit, setEdit] = useState(false);
  const [retire, setRetire] = useState(false);
  const [rt, setRt] = useState({ retired_on: '', retired_reason: '' });
  const [w, setW] = useState({ done_on: '', result: 'Within limits', provider: '', certificate_no: '', remarks: '', action: '' });
  const [aff, setAff] = useState(false);
  const [err, setErr] = useState('');
  if (error) return <Drawer label="Equipment" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!e) return <Drawer label="Equipment" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const record = async () => {
    setErr('');
    if (!w.done_on) { setErr('Enter the date calibrated or verified.'); return; }
    const body: Record<string, unknown> = { done_on: w.done_on, result: w.result, provider: w.provider, certificate_no: w.certificate_no, remarks: w.remarks };
    if (w.result === OUT) Object.assign(body, { action: w.action, patients_may_be_affected: aff });
    try {
      await api('POST', `/qms/registers/equipment/${e.id}/calibrations`, body); toast('Result recorded');
      setW({ done_on: '', result: 'Within limits', provider: '', certificate_no: '', remarks: '', action: '' }); setAff(false); reload(); notifyChanged();
    } catch (x) { setErr((x as Error).message); }
  };
  const doRetire = async () => {
    setErr('');
    try { await api('POST', `/qms/registers/equipment/${e.id}/retire`, rt); toast('Retired'); setRetire(false); reload(); notifyChanged(); } catch (x) { setErr((x as Error).message); }
  };
  const canLinkSir = list.canLinkSir && isRecorder(me);
  return (
    <Drawer label={e.equipment_no} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><ControlNo>{e.equipment_no}</ControlNo><CalBadge s={e.calc.status} />{e.section_code && <span className={`text-xs ${MUTED}`}>{e.section_code}</span>}</div>
            <h2 className={`mt-1 font-semibold ${INK}`}>{e.equipment}</h2>
            <div className="mt-2"><Flags flags={e.calc.flags} /></div>
          </div>
          {e.canEdit && <><button className={BTN_G} onClick={() => setEdit(true)} aria-label="Edit"><Pencil className="w-4 h-4" /></button>
            <button className={BTN_G} onClick={() => { setRt({ retired_on: ref?.today ?? '', retired_reason: '' }); setRetire(true); }} aria-label="Retire" title="Retire (disposed of)"><Archive className="w-4 h-4" /></button></>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="p-5 space-y-6">
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Info label="Brand/ model">{e.brand_model}</Info><Info label="Serial no.">{e.serial_no}</Info><Info label="Unit/ location">{e.location}</Info>
          <Info label="Clinical use">{e.clinical_use}</Info><Info label="Type of check">{e.check_type}</Info><Info label="Interval">{e.interval_months ? `${e.interval_months} months` : ''}</Info>
          <Info label="Last calibrated/ verified">{fmtDate(e.calc.lastOn)}</Info><Info label="Next due">{fmtDate(e.calc.nextDue)}</Info>
          {e.retired_on && <Info label="Retired">{`${fmtDate(e.retired_on)} · ${e.retired_reason}`}</Info>}
          {e.remarks && <Info label="Remarks">{e.remarks}</Info>}
        </section>

        {e.canRecord && <section className="space-y-3">
          <h3 className={`text-sm font-semibold ${INK}`}>Record a calibration or verification</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Date calibrated/ verified" required><input type="date" max={ref?.today} className={inputCls()} value={w.done_on} onChange={x => setW({ ...w, done_on: x.target.value })} /></Field>
            <Field label="Result" required><select className={inputCls()} value={w.result} onChange={x => setW({ ...w, result: x.target.value })}>{list.lists.result.map(r => <option key={r}>{r}</option>)}</select></Field>
            <Field label="Calibrated by (provider)"><input className={inputCls()} value={w.provider} onChange={x => setW({ ...w, provider: x.target.value })} /></Field>
            <Field label="Certificate no."><input className={inputCls()} value={w.certificate_no} onChange={x => setW({ ...w, certificate_no: x.target.value })} /></Field>
            <Field label="Remarks" className="sm:col-span-2"><input className={inputCls()} value={w.remarks} onChange={x => setW({ ...w, remarks: x.target.value })} /></Field>
            {w.result === OUT && <div className="sm:col-span-2 rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 space-y-2">
              <p className="text-xs text-rose-900 dark:text-rose-200">Tag the equipment “Do Not Use” and remove it from service. Check whether earlier results may have been wrong (AO-14 Section 5). You can write the action now or later.</p>
              <Field label="Action taken, incl. effect on earlier results (SIR/ IR no.)"><textarea rows={2} className={inputCls()} value={w.action} onChange={x => setW({ ...w, action: x.target.value })} /></Field>
              <label className={`text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={aff} onChange={x => setAff(x.target.checked)} />Earlier results may have affected patients (an SIR is needed)</label>
            </div>}
          </div>
          {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
          <div><button className={BTN_P} onClick={record}><Save className="w-4 h-4" />Record result</button>
            <span className={`ml-3 text-xs ${MUTED}`}>Keep the certificate on file (AO-02). No uploads.</span></div>
        </section>}

        <section className="space-y-2">
          <h3 className={`text-sm font-semibold ${INK}`}>Calibration history</h3>
          {!e.records?.length ? <p className={`text-sm ${MUTED}`}>No record yet.</p> : <ul className="space-y-3">{e.records.map(k => (
            <li key={k.id} className="rounded-md border border-slate-200 dark:border-slate-800 p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm"><b className={INK}>{fmtDate(k.done_on)}</b>
                <Badge tone={k.result === OUT ? 'rose' : 'green'}>{k.result}</Badge>
                <span className={MUTED}>{[k.provider, k.certificate_no && `Cert. ${k.certificate_no}`, k.recorded_by_name && `recorded by ${k.recorded_by_name}`].filter(Boolean).join(' · ')}</span></div>
              {k.remarks && <p className={`text-xs ${MUTED} mt-1`}>{k.remarks}</p>}
              {k.result === OUT && <OutFollowUp k={k} e={e} canRecord={!!e.canRecord} canLinkSir={canLinkSir} reload={reload} />}
            </li>))}</ul>}
        </section>
        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3><HistoryList rows={e.history} /></section>
      </div>
      {edit && <EquipmentForm edit={e} list={list} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {retire && <Modal title={`Retire ${e.equipment_no}`} onClose={() => setRetire(false)}
        footer={<><button className={BTN_S} onClick={() => setRetire(false)}>Cancel</button><button className={BTN_P} onClick={doRetire}><Archive className="w-4 h-4" />Retire</button></>}>
        <p className={`text-sm ${MUTED}`}>For equipment disposed of or permanently out of service. It stays on record with its history but is no longer monitored.</p>
        <Field label="Date retired" required><input type="date" max={ref?.today} className={inputCls()} value={rt.retired_on} onChange={x => setRt({ ...rt, retired_on: x.target.value })} /></Field>
        <Field label="Reason" required><input className={inputCls()} value={rt.retired_reason} onChange={x => setRt({ ...rt, retired_reason: x.target.value })} /></Field>
        {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
      </Modal>}
    </Drawer>
  );
}

/* ---------- the tab ---------- */
export default function CalibrationTab() {
  const { me } = useSession();
  const { data: d, error, reload } = useApi<EquipmentList>('/qms/registers/equipment');
  const [q, setQ] = useState('');
  const [show, setShow] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (d?.rows ?? []).filter(e => {
    if (show === 'Retired') { if (e.calc.status !== 'Retired') return false; }
    else if (e.calc.status === 'Retired') return false;
    else if (show === 'Flagged' ? !e.calc.flags.length : show && e.calc.status !== show) return false;
    if (q) { const s = q.toLowerCase(); if (![e.equipment_no, e.equipment, e.location, e.section_code ?? '', e.brand_model].some(x => x.toLowerCase().includes(s))) return false; }
    return true;
  }), [d, q, show]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;
  const s = d.summary;
  const Stat = ({ label, value, f, tone }: { label: string; value: string | number; f: string; tone?: 'rose' | 'amber' }) => (
    <button onClick={() => setShow(f)} className={`text-left rounded-lg border px-3 py-2.5 hover:border-moss ${show === f ? 'ring-2 ring-moss/40' : ''} ${tone && Number(value) ? (tone === 'rose' ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30') : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900'}`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div></button>);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
        <Stat label="Items listed" value={s.items} f="" /><Stat label="Calibrated" value={s.calibrated} f="Calibrated" />
        <Stat label="% currently calibrated" value={s.pctCalibrated == null ? '—' : `${s.pctCalibrated}%`} f="Calibrated" />
        <Stat label="Due in 30 days" value={s.dueSoon} f="Due in 30 days" tone="amber" /><Stat label="Overdue" value={s.overdue} f="Overdue" tone="rose" />
        <Stat label="Do not use" value={s.doNotUse} f="Do not use" tone="rose" /><Stat label="No record yet" value={s.noRecord} f="No record" tone="amber" />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input aria-label="Search" placeholder="Search no., equipment, location" className={`${INPUT} !w-64 !py-1.5`} value={q} onChange={x => setQ(x.target.value)} />
          <select aria-label="Show" className={`${INPUT} !w-auto !py-1.5`} value={show} onChange={x => setShow(x.target.value)}>
            <option value="">All in service</option>{['Calibrated', 'Due in 30 days', 'Overdue', 'Do not use', 'No record', 'Flagged', 'Retired'].map(x => <option key={x}>{x}</option>)}</select>
          <span className={`text-xs ${MUTED}`}>{rows.length} shown</span>
          <span className="flex-1" />
          {(me?.role !== 'owner' || d.canManage) && <><Link className={BTN_S} to="/qms/registers/equipment/print"><Printer className="w-4 h-4" />Print F01</Link>
            <a className={BTN_S} href="/api/qms/registers/equipment.csv"><Download className="w-4 h-4" />CSV</a></>}
          {d.canManage && <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />Add equipment</button>}
        </div>
        {!rows.length ? <Empty>{d.rows.length ? 'No equipment matches.' : 'No equipment listed yet.'}</Empty> : (
          <Table head={<><TH>Equipment no.</TH><TH>Equipment</TH><TH>Unit/ location</TH><TH>Check</TH><TH>Last</TH><TH>Next due</TH><TH>Status</TH><TH>Flags</TH></>}>
            {rows.map(e => (
              <tr key={e.id} className={`${ROW} cursor-pointer`} onClick={() => setOpenId(e.id)}>
                <TD><ControlNo>{e.equipment_no}</ControlNo></TD>
                <TD className="max-w-[260px]"><div className={`text-sm ${INK}`}>{e.equipment}</div>{e.brand_model && <div className={`text-[11px] ${MUTED}`}>{e.brand_model}</div>}</TD>
                <TD className="text-sm">{e.location}{e.section_code && <div className={`text-[11px] ${MUTED}`}>{e.section_code}</div>}</TD>
                <TD className="text-xs whitespace-nowrap">{e.check_type}{e.interval_months ? ` · ${e.interval_months} mo` : ''}</TD>
                <TD className="text-sm whitespace-nowrap">{fmtDate(e.calc.lastOn)}</TD>
                <TD className="text-sm whitespace-nowrap">{fmtDate(e.calc.nextDue)}</TD>
                <TD><CalBadge s={e.calc.status} /></TD><TD className="max-w-[220px]"><Flags flags={e.calc.flags} /></TD>
              </tr>))}
          </Table>)}
      </Card>
      <p className={`text-xs ${MUTED}`}>Status as in AO-14F01: Do not use (last result out of calibration), Overdue (next due passed), Due in 30 days, Calibrated, No record (no date or no interval). “% currently calibrated” is the F01 “% on time” figure: calibrated ÷ all items listed.</p>
      {openId && <EquipmentDrawer key={openId} id={openId} list={d} onClose={() => { setOpenId(null); reload(); }} />}
      {adding && <EquipmentForm list={d} onClose={() => setAdding(false)} onSaved={id => { reload(); setOpenId(id); }} />}
    </div>
  );
}
