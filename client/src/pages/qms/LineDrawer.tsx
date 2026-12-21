// One monitoring line: record that it was done, verify or return it, mark not applicable, move the due date.
import { CalendarClock, CheckCircle2, CircleSlash, Save, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { ControlNo, Drawer, Empty, Field, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate, fmtTs } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, MUTED } from '../../lib/ui';
import { canRecordLine, HistoryList, Info, isManager, LINE_HINT, LineBadge, manualFull, manualName, type Line } from './qmsBits';

type Panel = null | 'record' | 'return' | 'na' | 'due';

export default function LineDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { me, ref, toast } = useSession();
  const { data: l, error, reload } = useApi<Line>(`/qms/schedule/${id}`);
  const [panel, setPanel] = useState<Panel>(null);
  const [f, setF] = useState({ done_on: '', record_ref: '', remarks: '', remark: '', reason: '', due_date: '' });
  const [err, setErr] = useState('');
  const today = ref?.today ?? '';

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setErr('');
    try { await fn(); toast(ok); setPanel(null); reload(); notifyChanged(); } catch (e) { setErr((e as Error).message); }
  };
  const open = (p: Panel) => {
    setErr(''); setPanel(p);
    if (p === 'record' && l) setF(x => ({ ...x, done_on: l.done_on ?? today, record_ref: l.record_ref, remarks: l.remarks }));
    if (p === 'due' && l) setF(x => ({ ...x, due_date: l.due_date, reason: '' }));
    if (p === 'na' || p === 'return') setF(x => ({ ...x, reason: '', remark: '' }));
  };

  if (error) return <Drawer label="Monitoring line" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!l) return <Drawer label="Monitoring line" onClose={onClose}><Empty>Loading…</Empty></Drawer>;

  const mgr = isManager(me);
  const canRecord = canRecordLine(me, l) && !l.not_applicable && l.verify_result !== 'Verified';
  const canVerify = mgr && !!l.done_on && !l.verify_result && l.recorded_by !== me?.id;
  const verifyBlockedSelf = mgr && !!l.done_on && !l.verify_result && l.recorded_by === me?.id;

  return (
    <Drawer label={`${l.code} ${l.period_label}`} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><ControlNo>{l.code}</ControlNo><span className={`text-xs ${MUTED}`} title={manualFull(l.manual)}>{manualName(l.manual)}{l.clause ? ` · ${l.clause}` : ''}</span><LineBadge s={l.status} late={l.late} /></div>
          <h2 className={`mt-1 font-semibold ${INK}`}>{l.title}</h2>
          <p className={`text-xs ${MUTED}`}>{LINE_HINT[l.status]}</p>
        </div>
        <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
      </header>

      <div className="p-5 space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <Info label="Period">{l.period_label}</Info>
          <Info label="Due date">{fmtDate(l.due_date)}{l.due_moved && <span className={`block text-xs ${MUTED}`}>Moved: {l.due_move_reason}</span>}</Info>
          <Info label={l.per_section ? 'Section' : 'Responsible'}>{l.accountable ?? l.responsible}</Info>
          <Info label="Record to keep">{l.record_form}</Info>
        </div>

        {l.not_applicable && <div className="rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm">Not applicable: {l.na_reason}</div>}

        {l.done_on && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-2 gap-4">
            <Info label="Date done">{fmtDate(l.done_on)}{l.late && <span className="block text-xs text-amber-700 dark:text-amber-400">After the due date</span>}</Info>
            <Info label="Record reference">{l.record_ref}</Info>
            <Info label="Recorded by">{l.recorded_by_name} <span className={`text-xs ${MUTED}`}>{fmtTs(l.recorded_at)}</span></Info>
            <Info label="Verification">{l.verify_result ? `${l.verify_result} by ${l.verified_by_name}` : 'Waiting'}{l.verify_remark && <span className={`block text-xs ${MUTED}`}>“{l.verify_remark}”</span>}</Info>
            {l.remarks && <div className="col-span-2"><Info label="Remarks">{l.remarks}</Info></div>}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {canRecord && <button className={BTN_P} onClick={() => open('record')}><Save className="w-4 h-4" />{l.done_on ? 'Correct the record' : 'Record as done'}</button>}
          {canVerify && <button className={BTN_P} onClick={() => run(() => api('POST', `/qms/schedule/${l.id}/verify`, { result: 'Verified' }), 'Verified')}><CheckCircle2 className="w-4 h-4" />Verify</button>}
          {canVerify && <button className={BTN_S} onClick={() => open('return')}><Undo2 className="w-4 h-4" />Return</button>}
          {mgr && !l.done_on && !l.not_applicable && <button className={BTN_S} onClick={() => open('due')}><CalendarClock className="w-4 h-4" />Move due date</button>}
          {mgr && !l.done_on && <button className={BTN_S} onClick={() => l.not_applicable
            ? run(() => api('POST', `/qms/schedule/${l.id}/not-applicable`, { not_applicable: false }), 'Line applies again')
            : open('na')}><CircleSlash className="w-4 h-4" />{l.not_applicable ? 'Applies again' : 'Not applicable'}</button>}
        </div>
        {verifyBlockedSelf && <p className={`text-xs ${MUTED}`}>You recorded this line, so another person must verify it.</p>}

        {panel && (
          <form className="rounded-lg border border-moss/50 p-4 space-y-3" onSubmit={e => {
            e.preventDefault();
            if (panel === 'record') run(() => api('PATCH', `/qms/schedule/${l.id}/record`, { done_on: f.done_on, record_ref: f.record_ref, remarks: f.remarks }), 'Recorded');
            if (panel === 'return') run(() => api('POST', `/qms/schedule/${l.id}/verify`, { result: 'Returned', remark: f.remark }), 'Returned to the section');
            if (panel === 'na') run(() => api('POST', `/qms/schedule/${l.id}/not-applicable`, { not_applicable: true, reason: f.reason }), 'Marked not applicable');
            if (panel === 'due') run(() => api('POST', `/qms/schedule/${l.id}/due`, { due_date: f.due_date, reason: f.reason }), 'Due date moved');
          }}>
            {panel === 'record' && <>
              <Field label="Date done" required><input type="date" max={today} className={inputCls()} value={f.done_on} onChange={e => setF({ ...f, done_on: e.target.value })} /></Field>
              <Field label="Record reference" required hint="Where the signed record is: form no., minutes date, report title, or file location."><input className={inputCls()} value={f.record_ref} onChange={e => setF({ ...f, record_ref: e.target.value })} /></Field>
              <Field label="Remarks"><textarea rows={2} className={inputCls()} value={f.remarks} onChange={e => setF({ ...f, remarks: e.target.value })} /></Field>
            </>}
            {panel === 'return' && <Field label="Why is it returned?" required><textarea rows={2} className={inputCls()} value={f.remark} onChange={e => setF({ ...f, remark: e.target.value })} /></Field>}
            {panel === 'na' && <Field label="Why does it not apply this period?" required><textarea rows={2} className={inputCls()} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></Field>}
            {panel === 'due' && <>
              <Field label="New due date" required><input type="date" className={inputCls()} value={f.due_date} onChange={e => setF({ ...f, due_date: e.target.value })} /></Field>
              <Field label="Reason" required><input className={inputCls()} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></Field>
            </>}
            {err && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
            <div className="flex gap-2"><button className={BTN_P}>Save</button><button type="button" className={BTN_S} onClick={() => setPanel(null)}>Cancel</button></div>
          </form>
        )}
        {!panel && err && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}

        <section><h3 className={`text-sm font-semibold mb-2 ${INK}`}>History</h3><HistoryList rows={l.history} /></section>
      </div>
    </Drawer>
  );
}
