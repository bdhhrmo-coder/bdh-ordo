// Escalation history of one SIR or action (Phase 1.1). Records the escalations the SIR procedure already
// requires; it adds no new step. Rows are never changed or deleted; the management response is recorded once.
import { Megaphone, Save } from 'lucide-react';
import { useState } from 'react';
import { Field, inputCls } from '../../components/ui';
import { api, notifyChanged } from '../../lib/api';
import { fmtDate, fmtTs } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_P, BTN_S, BTN_XS, INK, MUTED } from '../../lib/ui';
import { isManager, type Action, type Escalation } from './qmsBits';

function Response({ actionId, e, onDone }: { actionId: string; e: Escalation; onDone: () => void }) {
  const { ref, toast } = useSession();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ response: '', response_on: ref?.today ?? '' });
  const [err, setErr] = useState('');
  if (!open) return <button className={BTN_XS} onClick={() => setOpen(true)}>Record management response</button>;
  const save = async () => {
    setErr('');
    try { await api('POST', `/qms/actions/${actionId}/escalations/${e.id}/response`, f); toast('Response recorded'); setOpen(false); onDone(); notifyChanged(); }
    catch (x) { setErr((x as Error).message); }
  };
  return (
    <div className="mt-2 space-y-2">
      <Field label="Management response" required hint="Recorded once; it cannot be changed later."><textarea rows={2} className={inputCls()} value={f.response} onChange={x => setF({ ...f, response: x.target.value })} /></Field>
      <Field label="Date of the response" required><input type="date" max={ref?.today} className={`${inputCls()} !w-auto`} value={f.response_on} onChange={x => setF({ ...f, response_on: x.target.value })} /></Field>
      {err && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
      <div className="flex gap-2"><button className={BTN_P} disabled={!f.response.trim() || !f.response_on} onClick={save}><Save className="w-4 h-4" />Save response</button><button className={BTN_S} onClick={() => setOpen(false)}>Cancel</button></div>
    </div>
  );
}

export default function EscalationPanel({ a, onChange }: { a: Action; onChange: () => void }) {
  const { me, ref, toast } = useSession();
  const list = a.escalations ?? [];
  const nextLevel = list.reduce((m, e) => Math.max(m, e.level), 0) + 1;
  const targets = (ref?.settings.find(s => s.key === 'QMS_ESCALATION_TO')?.value ?? '').split('|').map(s => s.trim()).filter(Boolean);
  const [form, setForm] = useState(false);
  const now = new Date();
  const [f, setF] = useState({ level: nextLevel, escalated_to: '', other: '', escalated_on: ref?.today ?? '', escalated_time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, remarks: '' });
  const [err, setErr] = useState('');
  const mgr = isManager(me);
  if (!list.length && !mgr) return null;
  const to = f.escalated_to === 'Other' ? f.other.trim() : f.escalated_to;
  const save = async () => {
    setErr('');
    try {
      await api('POST', `/qms/actions/${a.id}/escalations`, { level: f.level, escalated_to: to, escalated_on: f.escalated_on, escalated_time: f.escalated_time, remarks: f.remarks });
      toast('Escalation recorded'); setForm(false); onChange(); notifyChanged();
    } catch (x) { setErr((x as Error).message); }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className={`text-sm font-semibold ${INK}`}>Escalation history</h3>
        {mgr && !a.cancelled && !form && <button className={BTN_XS} onClick={() => { setF(x => ({ ...x, level: nextLevel })); setForm(true); }}><Megaphone className="w-3 h-3" />Record escalation</button>}
      </div>
      {!list.length ? <p className={`text-sm ${MUTED}`}>No escalation recorded.</p> : (
        <ol className="space-y-3 border-l-2 border-slate-200 dark:border-slate-800 pl-4">
          {list.map(e => (
            <li key={e.id} className="text-sm">
              <div className={INK}><b>Level {e.level}: {e.escalated_to}</b> <span className={`text-xs ${MUTED}`}>· {fmtTs(e.escalated_at)} · by {e.initiated_by_name}</span></div>
              <div className={`text-xs ${MUTED}`}>“{e.remarks}”</div>
              {e.response
                ? <div className="mt-1 rounded bg-slate-50 dark:bg-slate-800/60 px-2 py-1 text-xs"><b>Response ({fmtDate(e.response_on)}):</b> {e.response} <span className={MUTED}>· recorded by {e.response_recorded_by_name}</span></div>
                : mgr ? <div className="mt-1"><Response actionId={a.id} e={e} onDone={onChange} /></div> : <div className="text-xs text-amber-700 dark:text-amber-400">Awaiting management response</div>}
            </li>))}
        </ol>)}
      {form && (
        <div className="rounded-lg border border-moss/50 p-4 space-y-3">
          <p className={`text-xs ${MUTED}`}>Record an escalation that has been made (e.g. memo or verbal report). This is evidence only; it does not change the SIR steps.</p>
          <div className="grid sm:grid-cols-4 gap-3">
            <Field label="Level"><input type="number" min={1} max={9} className={inputCls()} value={f.level} onChange={x => setF({ ...f, level: Number(x.target.value) })} /></Field>
            <Field label="Escalated to" required className="sm:col-span-3"><select className={inputCls()} value={f.escalated_to} onChange={x => setF({ ...f, escalated_to: x.target.value })}>
              <option value="">Choose…</option>{targets.map(t => <option key={t}>{t}</option>)}<option>Other</option></select></Field>
            {f.escalated_to === 'Other' && <Field label="Name the office or position" required className="sm:col-span-4"><input className={inputCls()} value={f.other} onChange={x => setF({ ...f, other: x.target.value })} /></Field>}
            <Field label="Date" required className="sm:col-span-2"><input type="date" max={ref?.today} className={inputCls()} value={f.escalated_on} onChange={x => setF({ ...f, escalated_on: x.target.value })} /></Field>
            <Field label="Time" className="sm:col-span-2"><input type="time" className={inputCls()} value={f.escalated_time} onChange={x => setF({ ...f, escalated_time: x.target.value })} /></Field>
            <Field label="Remarks" required className="sm:col-span-4" hint="Why and how it was escalated"><textarea rows={2} className={inputCls()} value={f.remarks} onChange={x => setF({ ...f, remarks: x.target.value })} /></Field>
          </div>
          {err && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
          <div className="flex gap-2"><button className={BTN_P} disabled={!to || !f.escalated_on || !f.remarks.trim()} onClick={save}><Save className="w-4 h-4" />Save escalation</button>
            <button className={BTN_S} onClick={() => setForm(false)}>Cancel</button></div>
        </div>)}
    </section>
  );
}
