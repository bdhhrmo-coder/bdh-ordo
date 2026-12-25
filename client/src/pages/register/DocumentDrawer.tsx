// Document detail panel with quick actions and history.
import { Ban, CheckCheck, Lock, Pencil, Send, X } from 'lucide-react';
import { useState } from 'react';
import { Badge, ConfirmButton, ControlNo, Drawer, Empty } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { DIRECTION, fmtDate, fmtTs } from '../../lib/format';
import { useSession } from '../../lib/session';
import type { Doc } from '../../lib/types';
import { BTN_G, BTN_P, BTN_S, FAINT, INK, INPUT, MUTED } from '../../lib/ui';
import DocumentForm from './DocumentForm';
import EmailResponse from './EmailResponse';
import { DeadlineCell, DocFlags } from './docBits';

const LABELS: Record<string, string> = {
  status: 'Status', referred: 'Referred', direction: 'Direction', date_of_document: 'Date of document', updated: 'Updated', acknowledged_on: 'Acknowledged', released_on: 'Released', deadline: 'Deadline', ack_due: 'Ack. due', subject: 'Subject',
  transaction_type: 'Transaction', classification: 'Class', referred_to: 'Referred to', referral_date: 'Referral date', endorsement_no: 'Endorsement No.',
  action_taken: 'Action taken', remarks: 'Remarks', confidential: 'Confidential', office_code: 'Office', sender: 'From', addressee: 'To', doc_type: 'Type', clock_start: 'Clock start'
};
// History in plain words; the exact code stays in the tooltip and in the Audit Trail.
const ACTIONS: Record<string, string> = {
  DOC_REGISTERED: 'Registered', DOC_UPDATED: 'Edited', DOC_VOIDED: 'Voided', STATUS_CHANGED: 'Status changed', ENDORSEMENT_ISSUED: 'Endorsement issued'
};
const show = (v: unknown) => v === null || v === '' ? '—' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v);

export default function DocumentDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { is, ref, toast } = useSession();
  const { data: d, error, reload } = useApi<Doc>(`/documents/${id}`);
  const [editing, setEditing] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const today = ref?.today ?? '';

  const patch = async (body: Record<string, unknown>, msg: string) => {
    try { await api('PATCH', `/documents/${id}`, body); toast(msg); notifyChanged(); reload(); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  const doVoid = async () => {
    try { await api('POST', `/documents/${id}/void`, { reason }); toast('Record voided'); setVoiding(false); notifyChanged(); reload(); }
    catch (e) { toast((e as Error).message, 'error'); }
  };

  const canEdit = !!d && d.status !== 'Void' && (is('admin', 'hrmo') || (is('pacd') && !d.confidential));
  const Meta = ({ label, children }: { label: string; children: React.ReactNode }) =>
    <div className="min-w-0"><dt className={`text-xs ${MUTED}`}>{label}</dt><dd className={`text-sm mt-0.5 break-words ${INK}`}>{children}</dd></div>;

  return (
    <Drawer label="Document details" onClose={onClose}>
      {error && <div className="p-6"><p className="text-sm text-rose-700">{error}</p><button className={BTN_S} onClick={onClose}>Close</button></div>}
      {!d ? !error && <div className={`p-6 text-sm ${MUTED}`}>Loading…</div> : <>
        <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5"><ControlNo>{d.control_no}</ControlNo><Badge tone={d.direction === 'IN' ? 'blue' : d.direction === 'OUT' ? 'brand' : 'gray'}>{DIRECTION[d.direction]}</Badge><DocFlags d={d} /></div>
              <h2 className={`mt-1.5 text-lg font-semibold leading-snug ${INK}`}>{d.subject}</h2>
              {d.masked && <p className={`text-sm flex items-center gap-1.5 ${MUTED}`}><Lock className="w-3.5 h-3.5" />Details are visible to HRMU, AO and COH only.</p>}
            </div>
            <button className={BTN_G} onClick={onClose} aria-label="Close panel"><X className="w-4 h-4" /></button>
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-center gap-1.5 mt-3 [&>button]:!px-2.5 [&>button]:!py-1.5 [&>button]:!text-[13px] [&>button]:!gap-1">
              {d.transaction_type && !d.acknowledged_on && <button className={BTN_P} onClick={() => patch({ acknowledged_on: today }, 'Acknowledgement recorded')}><CheckCheck className="w-4 h-4" />Acknowledged today</button>}
              {d.is_open && <button className={BTN_S} onClick={() => patch({ status: 'Released', released_on: today }, `${d.control_no} released`)}><Send className="w-4 h-4" />Released today</button>}
              {d.is_open && <select aria-label="Change status" className={`${INPUT} !w-auto !py-1.5 !pl-2.5 !text-[13px]`} value="" onChange={e => e.target.value && patch({ status: e.target.value }, `Status: ${e.target.value}`)}>
                <option value="">Status…</option>{['Received', 'In Progress', 'For Signature', 'For Release', 'Returned', 'Closed'].filter(s => s !== d.status).map(s => <option key={s}>{s}</option>)}</select>}
              <button className={BTN_S} onClick={() => setEditing(true)}><Pencil className="w-4 h-4" />Edit</button>
              {is('admin', 'hrmo') && !voiding && <ConfirmButton label="Void" confirmLabel="Void this record…" icon={<Ban className="w-4 h-4" />} onConfirm={() => setVoiding(true)} />}
            </div>
          )}
          {voiding && (
            <div className="flex flex-wrap gap-2 mt-3">
              <input className={`${INPUT} flex-1 min-w-[220px]`} placeholder="Reason for voiding (e.g. encoded twice)" value={reason} onChange={e => setReason(e.target.value)} autoFocus />
              <button className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium px-3 py-2 bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40" disabled={reason.trim().length < 5} onClick={doVoid}>Confirm void</button>
              <button className={BTN_S} onClick={() => setVoiding(false)}>Cancel</button>
            </div>
          )}
        </header>

        <div className="p-5 space-y-6">
          {d.status === 'Void' && <div className="rounded-md border border-rose-300 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 px-3 py-2 text-sm"><b>Void.</b> {d.void_reason}</div>}
          {!d.masked && <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3">
            <Meta label="Date received">{fmtTs(d.date_received)}</Meta>
            <Meta label="Document type">{d.doc_type}</Meta>
            <Meta label="Responsible office">{d.office_code ?? '—'}</Meta>
            {d.direction !== 'OUT' && <Meta label="From">{d.sender || '—'}</Meta>}
            {d.direction !== 'IN' && <Meta label="To">{d.addressee || '—'}</Meta>}
            <Meta label="Date of document">{fmtDate(d.date_of_document)}</Meta>
            <Meta label="Encoded by">{d.created_by_name}</Meta>
            {d.updated_at && <Meta label="Last updated">{fmtTs(d.updated_at)} · {d.updated_by_name}</Meta>}
          </dl>}
          {d.transaction_type && (
            <section className="rounded-lg border border-pebble dark:border-moss/40 bg-pebble/25 dark:bg-moss/10 p-4">
              <h3 className="text-sm font-semibold mb-3 text-brand dark:text-pebble">ARTA · {d.transaction_type}{d.classification ? ` · ${d.classification}` : ''}</h3>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Meta label="Clock start">{fmtDate(d.clock_start)}</Meta>
                <Meta label="Acknowledge by"><span className={d.ack_overdue ? 'text-rose-700 dark:text-rose-400 font-medium' : ''}>{fmtDate(d.ack_due)}</span></Meta>
                <Meta label="Acknowledged">{fmtDate(d.acknowledged_on)}</Meta>
                <Meta label="Deadline"><DeadlineCell d={d} /></Meta>
              </dl>
            </section>
          )}
          {!d.masked && <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-3">
            <Meta label="Action taken">{d.action_taken || '—'}</Meta>
            <Meta label="Released on">{fmtDate(d.released_on)}</Meta>
            {d.referred && <Meta label="Referred to">{d.referred_to} · {fmtDate(d.referral_date)}</Meta>}
            {d.endorsement_no && <Meta label="Endorsement No."><Badge tone="brand">{d.endorsement_no}</Badge></Meta>}
            {d.remarks && <Meta label="Remarks">{d.remarks}</Meta>}
          </dl>}

          {!d.masked && d.direction === 'IN' && d.status !== 'Void' && <EmailResponse key={`${d.id}-${d.status}-${d.acknowledged_on}`} doc={d} />}

          {!d.masked && <section>
            <h3 className={`text-sm font-semibold mb-3 ${INK}`}>History</h3>
            {!d.history?.length ? <Empty>No history.</Empty> : (
              <ol className="relative space-y-3 border-l-2 border-pebble dark:border-slate-800 ml-1.5">
                {d.history.map((h, i) => (
                  <li key={i} className="text-sm pl-4 relative before:absolute before:-left-[7px] before:top-1.5 before:w-3 before:h-3 before:rounded-full before:bg-moss before:ring-2 before:ring-white dark:before:ring-gray-900">
                    <div className="flex flex-wrap items-center gap-2"><span title={h.action}><Badge tone="brand">{ACTIONS[h.action] ?? h.action}</Badge></span><span className={INK}>{h.username}</span><span className={`text-xs ${MUTED}`}>{fmtTs(h.ts)}</span></div>
                    {h.next && <ul className={`text-xs mt-0.5 ${MUTED}`}>{Object.keys(h.next).map(k => <li key={k}>{LABELS[k] ?? k}: {h.prev ? `${show(h.prev[k])} → ` : ''}{show(h.next![k])}</li>)}</ul>}
                    {h.details && <div className={`text-xs ${FAINT}`}>{h.details}</div>}
                  </li>
                ))}
              </ol>
            )}
          </section>}
        </div>
        {editing && <DocumentForm doc={d} onClose={() => setEditing(false)} onSaved={() => reload()} />}
      </>}
    </Drawer>
  );
}
