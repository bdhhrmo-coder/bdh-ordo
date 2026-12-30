// Register a new document, or edit an existing one.
// The server assigns the control number and computes ARTA dates; the form previews them.
import { Save } from 'lucide-react';
import { useState } from 'react';
import { Badge, Field, Modal, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged } from '../../lib/api';
import { DIRECTION, fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { CLASSIFICATIONS, DOC_STATUSES, TRANSACTION_TYPES, type Doc } from '../../lib/types';
import { BTN_P, BTN_S, INK, MUTED } from '../../lib/ui';
import { previewDates } from '../../lib/workdays';

type F = {
  direction: 'IN' | 'OUT' | 'INT'; doc_type: string; subject: string; sender: string; addressee: string; date_of_document: string;
  office_code: string; transaction_type: string; classification: string; clock_start: string; status: string; acknowledged_on: string;
  action_taken: string; released_on: string; referred: boolean; referred_to: string; referral_date: string; confidential: boolean; remarks: string;
};

export default function DocumentForm({ doc, onClose, onSaved }: { doc?: Doc; onClose: () => void; onSaved?: (d: Doc) => void }) {
  const { ref, me, is, toast } = useSession();
  const editing = !!doc;
  const [f, setF] = useState<F>({
    direction: doc?.direction ?? 'IN', doc_type: doc?.doc_type ?? ref?.docTypes[0] ?? 'Letter', subject: doc?.subject ?? '',
    sender: doc?.sender ?? '', addressee: doc?.addressee ?? '', date_of_document: doc?.date_of_document ?? '', office_code: doc?.office_code ?? 'HRM',
    transaction_type: doc?.transaction_type ?? '', classification: doc?.classification ?? '', clock_start: doc?.clock_start ?? '',
    status: doc?.status ?? 'Received', acknowledged_on: doc?.acknowledged_on ?? '', action_taken: doc?.action_taken ?? '',
    released_on: doc?.released_on ?? '', referred: doc?.referred ?? false, referred_to: doc?.referred_to ?? '',
    referral_date: doc?.referral_date ?? '', confidential: doc?.confidential ?? false, remarks: doc?.remarks ?? ''
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof F>(k: K, v: F[K]) => { setF(x => ({ ...x, [k]: v })); setErrors(e => ({ ...e, [k]: '' })); };
  if (!ref) return null;

  const isIn = f.direction === 'IN';
  const arta = isIn && !!f.transaction_type;
  const start = f.clock_start || doc?.received_on || ref.today;
  const preview = previewDates(ref, start, arta ? f.transaction_type : null, f.transaction_type === 'Complaint' ? null : f.classification || null);
  const pacdLocked = is('pacd') && editing && doc?.confidential;

  const validate = () => {
    const e: Record<string, string> = {};
    if (!f.subject.trim()) e.subject = 'Subject is required.';
    if (isIn && !f.sender.trim()) e.sender = 'Enter who the document is from.';
    if (f.direction === 'OUT' && !f.addressee.trim()) e.addressee = 'Enter who the document is addressed to.';
    if (arta && f.transaction_type !== 'Complaint' && !f.classification) e.classification = 'Choose a classification.';
    if (f.referred && !f.referred_to.trim()) e.referred_to = 'Enter where it was referred.';
    setErrors(e); return !Object.keys(e).length;
  };

  const save = async () => {
    if (!validate()) return;
    setBusy(true);
    const body: Record<string, unknown> = {
      doc_type: f.doc_type, subject: f.subject, sender: f.sender, addressee: f.addressee, date_of_document: f.date_of_document || null,
      office_code: f.office_code || null, transaction_type: isIn ? f.transaction_type || null : null,
      classification: isIn && f.transaction_type && f.transaction_type !== 'Complaint' ? f.classification || null : null,
      confidential: f.confidential, remarks: f.remarks
    };
    if (!editing) body.direction = f.direction;
    if (editing) Object.assign(body, {
      seen_updated_at: doc!.updated_at ?? null, clock_start: f.clock_start || null, status: f.status, acknowledged_on: f.acknowledged_on || null, action_taken: f.action_taken,
      released_on: f.released_on || null, referred: f.referred, referred_to: f.referred_to, referral_date: f.referral_date || null
    });
    try {
      const saved = editing ? await api<Doc>('PATCH', `/documents/${doc!.id}`, body) : await api<Doc>('POST', '/documents', body);
      toast(editing ? `${saved.control_no} saved${saved.endorsement_no && !doc?.endorsement_no ? ` · Endorsement ${saved.endorsement_no} issued` : ''}` : `Registered as ${saved.control_no}`);
      notifyChanged(); onSaved?.(saved); onClose();
    } catch (e) { setErrors({ server: (e as Error).message }); }
    finally { setBusy(false); }
  };

  return (
    <Modal title={editing ? `Edit ${doc!.control_no}` : 'Register document'} onClose={onClose} size="lg"
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} disabled={busy || !!pacdLocked} onClick={save}><Save className="w-4 h-4" />{busy ? 'Saving…' : editing ? 'Save changes' : 'Register'}</button></>}>
      <ValidationSummary errors={errors} />
      {!editing && (
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-1 sm:max-w-sm" role="radiogroup" aria-label="Direction">
          {(['IN', 'OUT', 'INT'] as const).map(d => (
            <button key={d} role="radio" aria-checked={f.direction === d} onClick={() => set('direction', d)}
              className={`px-3 py-1.5 text-sm rounded-md font-medium transition-colors ${f.direction === d ? 'bg-brand text-white shadow-sm dark:bg-moss dark:text-night' : `${MUTED} hover:text-ink dark:hover:text-slate-50`}`}>{DIRECTION[d]}</button>
          ))}
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Document type" required><select className={inputCls()} value={f.doc_type} onChange={e => set('doc_type', e.target.value)}>
          {[...new Set([...ref.docTypes, f.doc_type])].map(t => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Responsible office"><select className={inputCls()} value={f.office_code} onChange={e => set('office_code', e.target.value)}>
          <option value="">—</option>{ref.sections.filter(s => s.active || s.code === f.office_code).map(s => <option key={s.code} value={s.code}>{s.code} — {s.name}</option>)}</select></Field>
        <Field label="Subject / particulars" required error={errors.subject} className="sm:col-span-2">
          <textarea rows={2} className={inputCls(errors.subject)} value={f.subject} onChange={e => set('subject', e.target.value)} /></Field>
        {f.direction !== 'OUT' && <Field label="From (sender / origin)" required={isIn} error={errors.sender}><input className={inputCls(errors.sender)} value={f.sender} onChange={e => set('sender', e.target.value)} /></Field>}
        {f.direction !== 'IN' && <Field label="To (addressee)" required={f.direction === 'OUT'} error={errors.addressee}><input className={inputCls(errors.addressee)} value={f.addressee} onChange={e => set('addressee', e.target.value)} /></Field>}
        <Field label="Date of document"><input type="date" className={inputCls()} value={f.date_of_document} onChange={e => set('date_of_document', e.target.value)} /></Field>
      </div>

      {isIn && (
        <fieldset className="rounded-lg border border-pebble dark:border-moss/40 bg-pebble/25 dark:bg-moss/10 p-3.5 space-y-3">
          <legend className="px-1.5 text-xs font-semibold text-brand dark:text-pebble">ARTA (RA 11032)</legend>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Transaction type" hint="Leave blank if outside ARTA scope"><select className={inputCls()} value={f.transaction_type} onChange={e => set('transaction_type', e.target.value)}>
              <option value="">Not ARTA-covered</option>{TRANSACTION_TYPES.map(t => <option key={t}>{t}</option>)}</select></Field>
            {f.transaction_type && f.transaction_type !== 'Complaint' && (
              <Field label="Classification" required error={errors.classification}><select className={inputCls(errors.classification)} value={f.classification} onChange={e => set('classification', e.target.value)}>
                <option value="">Choose…</option>{CLASSIFICATIONS.map(c => <option key={c}>{c}</option>)}</select></Field>)}
            {editing && arta && is('admin', 'hrmo') && (
              <Field label="Clock start" hint="Change only if the clock legally starts later (e.g. incomplete request)"><input type="date" className={inputCls()} value={f.clock_start} onChange={e => set('clock_start', e.target.value)} /></Field>)}
          </div>
          {arta && (
            <div className="grid grid-cols-2 gap-2" aria-live="polite">
              <div className="rounded-md bg-white dark:bg-gray-900 border border-pebble dark:border-slate-800 px-3 py-2">
                <div className={`text-[11px] ${MUTED}`}>Acknowledge by</div><div className={`text-sm font-semibold tabular-nums ${INK}`}>{fmtDate(preview.ack)}</div></div>
              <div className="rounded-md bg-white dark:bg-gray-900 border border-pebble dark:border-slate-800 px-3 py-2">
                <div className={`text-[11px] ${MUTED}`}>Deadline</div>
                <div className={`text-sm font-semibold tabular-nums ${INK}`}>{preview.deadline ? <>{fmtDate(preview.deadline)} <span className={`font-normal text-xs ${MUTED}`}>({preview.days} working days)</span></> : f.transaction_type === 'Complaint' ? <span className="font-normal text-xs">Complaints follow RACCS (no working-day clock)</span> : '—'}</div></div>
            </div>
          )}
        </fieldset>
      )}

      {editing && (
        <fieldset className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-3">
          <legend className={`px-1 text-xs font-semibold ${INK}`}>Action and status</legend>
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Status"><select className={inputCls()} value={f.status} onChange={e => set('status', e.target.value)}>{DOC_STATUSES.map(s => <option key={s}>{s}</option>)}</select></Field>
            {arta && <Field label="Acknowledged on"><input type="date" className={inputCls()} value={f.acknowledged_on} onChange={e => set('acknowledged_on', e.target.value)} /></Field>}
            <Field label="Released on" hint={f.status === 'Released' && !f.released_on ? 'Today, if left blank' : undefined}><input type="date" className={inputCls()} value={f.released_on} onChange={e => set('released_on', e.target.value)} /></Field>
            <Field label="Action taken" className="sm:col-span-3"><textarea rows={2} className={inputCls()} value={f.action_taken} onChange={e => set('action_taken', e.target.value)} /></Field>
          </div>
          <label className={`flex items-center gap-2 text-sm ${INK}`}><input type="checkbox" className="w-4 h-4 accent-[#404E3B] dark:accent-[#7B9669]" checked={f.referred} disabled={!!doc?.endorsement_no} onChange={e => set('referred', e.target.checked)} />Referred / endorsed to another office or agency</label>
          {f.referred && (
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Referred to" required error={errors.referred_to} className="sm:col-span-2"><input className={inputCls(errors.referred_to)} value={f.referred_to} onChange={e => set('referred_to', e.target.value)} /></Field>
              <Field label="Referral date"><input type="date" className={inputCls()} value={f.referral_date} onChange={e => set('referral_date', e.target.value)} /></Field>
              <p className={`sm:col-span-3 text-xs ${MUTED}`}>
                {doc?.endorsement_no ? <>Endorsement No. <Badge tone="brand">{doc.endorsement_no}</Badge> — issued and permanent.</>
                  : arta ? 'An Endorsement No. (C-YYYY-0000) is issued automatically once the referral date is entered.' : 'Endorsement numbers apply to ARTA-covered items only.'}
              </p>
            </div>
          )}
        </fieldset>
      )}

      <div className="grid sm:grid-cols-[auto_1fr] gap-3 items-start">
        <label className={`flex items-center gap-2 text-sm pt-6 ${INK}`}>
          <input type="checkbox" className="w-4 h-4 accent-[#404E3B] dark:accent-[#7B9669]" checked={f.confidential} disabled={editing && !is('admin', 'hrmo') && f.confidential}
            onChange={e => set('confidential', e.target.checked)} />Confidential</label>
        <Field label="Remarks"><input className={inputCls()} value={f.remarks} onChange={e => set('remarks', e.target.value)} /></Field>
      </div>
      {f.confidential && <p className={`text-xs ${MUTED}`}>Confidential records are hidden from Public Assistance accounts (they see the number, date and status only).{is('pacd') ? ' After saving you will no longer see the details.' : ''}</p>}
      {!editing && <p className={`text-xs ${MUTED}`}>Encoded by {me?.full_name}. The control number is assigned on saving and is never reused.</p>}
    </Modal>
  );
}
