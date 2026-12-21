// Open (or edit the heading of) a SIR, management review action, change review or other action.
import { Save } from 'lucide-react';
import { useState } from 'react';
import { Field, Modal, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { useSession } from '../../lib/session';
import { BTN_P, BTN_S, MUTED } from '../../lib/ui';
import { KINDS, type Action, type Kind } from './qmsBits';

export interface Person { id: string; full_name: string; position: string; role: string; section_code: string | null; }

const HEAD = ['kind', 'sir_no', 'source', 'source_ref', 'classification', 'title', 'description', 'section_code', 'responsible_user_id', 'verifier_user_id', 'issued_by', 'detected_on', 'issued_on', 'committed_date', 'reissue_of'] as const;
type F = Record<(typeof HEAD)[number], string>;

const DETECTED_LABEL: Record<Kind, string> = { SIR: 'Date detected', 'MR action': 'Date of the review', 'Change review': 'Date the change was implemented', Other: 'Date raised' };

export default function ActionForm({ edit, reissue, preset, onClose, onSaved }: { edit?: Action; reissue?: Action; preset?: Partial<Record<string, string>>; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const { data: people } = useApi<Person[]>('/users/directory');
  const src = edit ?? reissue;
  const [f, setF] = useState<F>(() => {
    const o = Object.fromEntries(HEAD.map(k => [k, src ? String((src as unknown as Record<string, unknown>)[k] ?? '') : ''])) as F;
    if (!src) { o.kind = 'SIR'; o.classification = 'Minor'; Object.assign(o, preset ?? {}); } // preset: opened from a register (source, reference, section)
    if (reissue) { o.sir_no = ''; o.reissue_of = reissue.id; o.issued_on = ''; o.committed_date = ''; o.detected_on = ref?.today ?? ''; o.source_ref = reissue.sir_no ? `Re-issue of ${reissue.sir_no}` : reissue.source_ref; }
    return o;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const sources = (ref?.settings.find(s => s.key === 'QMS_SIR_SOURCES')?.value ?? '').split('|').map(s => s.trim()).filter(Boolean);
  const sections = (ref?.sections ?? []).filter(s => s.active);
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const sir = f.kind === 'SIR';

  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.title.trim()) e.title = 'Enter the title.';
    if (!f.section_code && !f.responsible_user_id) e.section_code = 'Choose the section or the person responsible.';
    if ((sir || f.kind === 'Change review') && !f.detected_on) e.detected_on = `Enter the ${DETECTED_LABEL[f.kind as Kind].toLowerCase()}.`;
    if (!sir && f.kind !== 'Change review' && !f.committed_date) e.committed_date = 'Enter the target date.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, string | null> = {};
    for (const k of HEAD) {
      if (k === 'committed_date' && edit) continue;   // changed from the drawer (extension rules)
      if (k === 'reissue_of' && !f.reissue_of) continue;
      const v = f[k];
      body[k] = ['responsible_user_id', 'verifier_user_id', 'detected_on', 'issued_on', 'committed_date', 'classification'].includes(k) ? (v || null) : v;
    }
    if (!sir) body.classification = null;
    try {
      if (edit) { await api('PATCH', `/qms/actions/${edit.id}`, body); toast('Saved'); notifyChanged(); onSaved(edit.id); }
      else { const r = await api<{ id: string }>('POST', '/qms/actions', body); toast('Item opened'); notifyChanged(); onSaved(r.id); }
      onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };

  return (
    <Modal size="lg" title={edit ? `Edit ${edit.ref_no}` : reissue ? `Re-issue ${reissue.sir_no ?? reissue.ref_no}` : 'New SIR or action'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Type" required><select className={inputCls()} value={f.kind} onChange={set('kind')} disabled={!!reissue}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></Field>
        {sir && <Field label="SIR no." hint="As written on the signed SIR form (AO-09F02)"><input className={inputCls()} value={f.sir_no} onChange={set('sir_no')} /></Field>}
        <Field label="Source"><select className={inputCls()} value={f.source} onChange={set('source')}><option value="">—</option>{sources.map(s => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Source reference" hint="e.g. audit no., complaint no., MR minutes date"><input className={inputCls()} value={f.source_ref} onChange={set('source_ref')} /></Field>
        {sir && <Field label="Classification" required><select className={inputCls()} value={f.classification} onChange={set('classification')}>
          <option>Minor</option><option>Major</option><option>Sentinel</option></select></Field>}
        <Field label="Title" required error={errors.title} className="sm:col-span-2"><input className={inputCls(errors.title)} value={f.title} onChange={set('title')} /></Field>
        <Field label="Description" className="sm:col-span-2" hint="No patient or employee names."><textarea rows={3} className={inputCls()} value={f.description} onChange={set('description')} /></Field>
        <Field label="Issued to (section)" error={errors.section_code}><select className={inputCls(errors.section_code)} value={f.section_code} onChange={set('section_code')}>
          <option value="">—</option>{sections.map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="Person responsible"><select className={inputCls()} value={f.responsible_user_id} onChange={set('responsible_user_id')}>
          <option value="">—</option>{(people ?? []).map(p => <option key={p.id} value={p.id}>{p.full_name}{p.section_code ? ` (${p.section_code})` : ''}</option>)}</select></Field>
        <Field label="Verifier" hint="Leave empty for the QMS Coordinator. For audit SIRs, the internal auditor."><select className={inputCls()} value={f.verifier_user_id} onChange={set('verifier_user_id')}>
          <option value="">QMS Coordinator</option>{(people ?? []).map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
        {sir && <Field label="Issued by"><input className={inputCls()} value={f.issued_by} onChange={set('issued_by')} /></Field>}
        <Field label={DETECTED_LABEL[f.kind as Kind] ?? 'Date'} required={sir || f.kind === 'Change review'} error={errors.detected_on}>
          <input type="date" max={ref?.today} className={inputCls(errors.detected_on)} value={f.detected_on} onChange={set('detected_on')} /></Field>
        {sir && <Field label="Date issued" hint="Within 3 working days of detection"><input type="date" max={ref?.today} className={inputCls()} value={f.issued_on} onChange={set('issued_on')} /></Field>}
        {!edit && <Field label={sir ? 'Committed completion date' : f.kind === 'Change review' ? 'Review date (default: 3 months after)' : 'Target date'} required={!sir && f.kind !== 'Change review'} error={errors.committed_date}>
          <input type="date" className={inputCls(errors.committed_date)} value={f.committed_date} onChange={set('committed_date')} /></Field>}
      </div>
      <p className={`text-xs ${MUTED}`}>The signed SIR form stays on paper (or e-signature). This register tracks dates and status only.</p>
    </Modal>
  );
}
