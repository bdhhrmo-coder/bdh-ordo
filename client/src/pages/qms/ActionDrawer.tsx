// One SIR or action: stage dates, the section's updates, verification by another person, cancel, re-issue.
import { Ban, CheckCircle2, Pencil, RotateCcw, Save, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, ConfirmButton, ControlNo, Drawer, Empty, Field, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, BTN_XS, INK, INPUT, MUTED } from '../../lib/ui';
import ActionForm from './ActionForm';
import EscalationPanel from './EscalationPanel';
import { HistoryList, Info, isManager, isMineAction, isRecorder, StageBadge, type Action } from './qmsBits';

const WORK = ['correction', 'root_cause', 'corrective_action', 'rca_done_on', 'committed_date', 'completed_on', 'extension_reason'] as const;
type W = Record<(typeof WORK)[number], string>;

function Step({ label, due, done, note }: { label: string; due: string | null; done?: string | null; note?: string }) {
  return (
    <li className="flex items-start gap-3 py-1.5">
      <span className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${done ? 'bg-moss' : 'border-2 border-slate-400 dark:border-slate-500'}`} />
      <div className="flex-1 min-w-0 text-sm"><span className={INK}>{label}</span>{note && <span className={`text-xs ${MUTED}`}> · {note}</span>}</div>
      <div className={`text-xs text-right ${MUTED}`}>{done ? <>Done {fmtDate(done)}</> : due ? <>Due {fmtDate(due)}</> : '—'}</div>
    </li>
  );
}

export default function ActionDrawer({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const { me, ref, toast } = useSession();
  const { data: a, error, reload } = useApi<Action>(`/qms/actions/${id}`);
  const [w, setW] = useState<W | null>(null);
  const [edit, setEdit] = useState(false);
  const [reissue, setReissue] = useState(false);
  const [v, setV] = useState({ result: '', verified_on: '', remarks: '' });
  const [cancelReason, setCancelReason] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (a) setW(Object.fromEntries(WORK.map(k => [k, String(a[k] ?? '')])) as W); }, [a]);

  if (error) return <Drawer label="Action" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!a || !w) return <Drawer label="Action" onClose={onClose}><Empty>Loading…</Empty></Drawer>;

  const today = ref?.today ?? '';
  const mgr = isManager(me);
  const canWork = a.open && (isRecorder(me) || (me?.role === 'owner' && isMineAction(me, a)));
  const implLocked = a.impl_result === 'Implemented';
  const extending = !!a.committed_date && w.committed_date !== a.committed_date;
  const verifyStage = ['For implementation check', 'For verification'].includes(a.stage) ? 'implementation' : a.stage === 'For effectiveness check' ? 'effectiveness' : null;
  const isVerifier = mgr || a.verifier_user_id === me?.id;
  const selfBlocked = a.completed_by === me?.id || a.responsible_user_id === me?.id;
  const sir = a.kind === 'SIR';
  const changed = WORK.some(k => w[k] !== String(a[k] ?? ''));

  const saveWork = async () => {
    setErr('');
    const body: Record<string, string | null> = {};
    for (const k of WORK) if (w[k] !== String(a[k] ?? '')) body[k] = ['rca_done_on', 'committed_date', 'completed_on'].includes(k) ? (w[k] || null) : w[k];
    try { await api('PATCH', `/qms/actions/${a.id}`, body); toast(extending ? 'Committed date extended' : 'Saved'); reload(); notifyChanged(); }
    catch (e) { setErr((e as Error).message); }
  };
  const verify = async () => {
    setErr('');
    try { await api('POST', `/qms/actions/${a.id}/verify`, { stage: verifyStage, ...v }); toast('Verification recorded'); setV({ result: '', verified_on: '', remarks: '' }); reload(); notifyChanged(); }
    catch (e) { setErr((e as Error).message); }
  };
  const cancel = async () => {
    setErr('');
    try { await api('POST', `/qms/actions/${a.id}/cancel`, { reason: cancelReason }); toast('Cancelled'); reload(); notifyChanged(); }
    catch (e) { setErr((e as Error).message); }
  };
  const ta = (k: keyof W, label: string, hint?: string) => (
    <Field label={label} hint={hint}><textarea rows={2} disabled={!canWork} className={inputCls()} value={w[k]} onChange={e => setW({ ...w, [k]: e.target.value })} /></Field>
  );
  const date = (k: keyof W, label: string, opts: { max?: string; disabled?: boolean; hint?: string } = {}) => (
    <Field label={label} hint={opts.hint}><input type="date" max={opts.max} disabled={!canWork || opts.disabled} className={inputCls()} value={w[k]} onChange={e => setW({ ...w, [k]: e.target.value })} /></Field>
  );

  return (
    <Drawer label={a.ref_no} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><ControlNo>{a.ref_no}</ControlNo><Badge>{a.kind}{a.sir_no ? ` ${a.sir_no}` : ''}</Badge>
            {a.classification && <Badge tone={a.classification === 'Minor' ? 'gray' : 'rose'}>{a.classification}</Badge>}<StageBadge stage={a.stage} overdue={a.overdue} /></div>
          <h2 className={`mt-1 font-semibold ${INK}`}>{a.title}</h2>
          {a.flags.map(f => <p key={f} className="text-xs font-medium text-rose-700 dark:text-rose-400">{f}</p>)}
          {a.last_escalation && <p className={`text-xs ${MUTED}`}>Escalated to {a.last_escalation}{a.escalations_awaiting ? ' · awaiting management response' : ''}</p>}
        </div>
        {isRecorder(me) && a.open && <button className={BTN_G} onClick={() => setEdit(true)} aria-label="Edit"><Pencil className="w-4 h-4" /></button>}
        {mgr && a.open && <button className={BTN_G} onClick={() => setCancelOpen(o => !o)} title="Cancel an item entered twice or by mistake"><Ban className="w-4 h-4" />Cancel item</button>}
        <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
      </header>
      {mgr && a.open && cancelOpen && (
        <div className="mx-5 mt-4 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 p-3 space-y-2">
          <p className={`text-sm font-semibold ${INK}`}>Cancel this item</p>
          <p className={`text-xs ${MUTED}`}>Use only for an item entered twice or by mistake. It is kept in the register as Cancelled, with the reason.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${INPUT} flex-1 min-w-[200px]`} placeholder="Reason for cancelling (e.g. entered twice)" value={cancelReason} onChange={e => setCancelReason(e.target.value)} aria-label="Reason for cancelling" />
            <ConfirmButton label="Cancel item" confirmLabel="Yes, cancel" icon={<Ban className="w-4 h-4" />} disabled={!cancelReason.trim()} onConfirm={cancel} />
          </div>
        </div>)}

      <div className="p-5 space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <Info label="Issued to">{a.section_name ?? a.section_code}</Info>
          <Info label="Responsible">{a.responsible_name}</Info>
          <Info label="Source">{[a.source, a.source_ref].filter(Boolean).join(' · ')}</Info>
          <Info label="Verifier">{a.verifier_name ?? 'QMS Coordinator'}</Info>
          {a.description && <div className="col-span-2"><Info label="Description">{a.description}</Info></div>}
          {a.reissue_of_ref && <Info label="Re-issue of"><button className="underline" onClick={() => a.reissue_of && onOpen(a.reissue_of)}>{a.reissue_of_ref}</button></Info>}
          {a.reissued_as && <Info label="Re-issued as">{a.reissued_as}</Info>}
          {a.cancelled && <div className="col-span-2"><Info label="Cancelled">{a.cancel_reason}</Info></div>}
        </div>

        <section>
          <h3 className={`text-sm font-semibold mb-1 ${INK}`}>Stages</h3>
          <ol className="divide-y divide-slate-100 dark:divide-slate-800">
            {sir && <Step label="SIR issued" due={a.issue_due} done={a.issued_on} note="3 working days from detection" />}
            {sir && <Step label="Root cause analysis" due={a.rca_due} done={a.rca_done_on} note={a.classification === 'Sentinel' ? '30 days from detection' : a.classification === 'Major' ? '15 working days' : '10 working days'} />}
            <Step label={sir ? 'Corrective action completed' : a.kind === 'Change review' ? 'Post-implementation review' : 'Action completed'} due={a.action_due} done={a.completed_on} />
            <Step label={sir ? 'Implementation verified' : 'Verified'} due={a.impl_check_due} done={a.impl_result === 'Implemented' ? a.impl_verified_on : null} note={a.impl_verified_by_name ?? undefined} />
            {sir && <Step label="Effectiveness verified" due={a.eff_due} done={a.eff_verified_on} note={a.eff_from ? `from ${fmtDate(a.eff_from)}${a.eff_result ? ` · ${a.eff_result}` : ''}` : '3 to 6 months after completion'} />}
          </ol>
          {a.verify_remarks && <p className={`mt-2 text-xs ${MUTED}`}>Verifier's remarks: “{a.verify_remarks}”</p>}
        </section>

        <section className="space-y-3">
          <h3 className={`text-sm font-semibold ${INK}`}>{sir ? 'Correction, root cause and corrective action' : 'Action'}</h3>
          {sir && ta('correction', 'Correction (immediate fix)')}
          {sir && ta('root_cause', 'Root cause')}
          {ta('corrective_action', sir ? 'Corrective action' : 'What was done')}
          <div className="grid sm:grid-cols-3 gap-3">
            {sir && date('rca_done_on', 'Root cause done on', { max: today })}
            {date('committed_date', sir ? 'Committed date' : 'Target date', { disabled: implLocked || (!!a.committed_date && !mgr), hint: a.committed_date && !mgr ? 'Only the QMS Coordinator extends' : undefined })}
            {date('completed_on', 'Completed on', { max: today, disabled: implLocked })}
          </div>
          {(extending || a.extension_reason) && <Field label="Reason for extension" hint="Only for delays beyond the section's control">
            <input disabled={!canWork || !mgr} className={inputCls()} value={w.extension_reason} onChange={e => setW({ ...w, extension_reason: e.target.value })} /></Field>}
          {canWork && changed && <div className="flex gap-2"><button className={BTN_P} onClick={saveWork}><Save className="w-4 h-4" />Save</button>
            <button className={BTN_S} onClick={() => setW(Object.fromEntries(WORK.map(k => [k, String(a[k] ?? '')])) as W)}>Undo</button></div>}
        </section>

        {verifyStage && isVerifier && (
          <section className="rounded-lg border border-moss/50 p-4 space-y-3">
            <h3 className={`text-sm font-semibold ${INK}`}>{verifyStage === 'implementation' ? 'Verify implementation' : 'Verify effectiveness'}</h3>
            {selfBlocked ? <p className={`text-sm ${MUTED}`}>You completed or are responsible for this item, so another person must verify it.</p> : <>
              {verifyStage === 'effectiveness' && a.eff_from && today < a.eff_from && <p className={`text-sm ${MUTED}`}>Effectiveness can be checked from {fmtDate(a.eff_from)}.</p>}
              <div className="flex flex-wrap gap-2">
                {(verifyStage === 'implementation' ? ['Implemented', 'Not implemented'] : ['Effective', 'Not effective']).map(r =>
                  <label key={r} className={`${BTN_XS} cursor-pointer ${v.result === r ? '!border-moss !text-brand dark:!text-pebble' : ''}`}>
                    <input type="radio" className="sr-only" name="result" checked={v.result === r} onChange={() => setV({ ...v, result: r })} />{r}</label>)}
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <Field label="Date verified"><input type="date" max={today} className={inputCls()} value={v.verified_on} onChange={e => setV({ ...v, verified_on: e.target.value })} /></Field>
                <Field label="Remarks" className="sm:col-span-2" hint={v.result.startsWith('Not') ? 'Required' : undefined}><input className={inputCls()} value={v.remarks} onChange={e => setV({ ...v, remarks: e.target.value })} /></Field>
              </div>
              <button className={BTN_P} disabled={!v.result || !v.verified_on} onClick={verify}><CheckCircle2 className="w-4 h-4" />Record verification</button>
            </>}
          </section>
        )}

        <EscalationPanel key={(a.escalations ?? []).length} a={a} onChange={reload} />

        {a.flags.includes('Re-issue the SIR') && isRecorder(me) && <button className={BTN_S} onClick={() => setReissue(true)}><RotateCcw className="w-4 h-4" />Re-issue the SIR</button>}

        {err && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}

        <section><h3 className={`text-sm font-semibold mb-2 ${INK}`}>History</h3><HistoryList rows={a.history} /></section>
      </div>
      {edit && <ActionForm edit={a} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {reissue && <ActionForm reissue={a} onClose={() => setReissue(false)} onSaved={nid => onOpen(nid)} />}
    </Drawer>
  );
}
