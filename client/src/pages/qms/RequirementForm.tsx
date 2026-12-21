// Add or edit a monitoring requirement (Document Controller only). Saving builds this year's lines.
import { Save } from 'lucide-react';
import { useState } from 'react';
import { Field, Modal, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { useSession } from '../../lib/session';
import { BTN_P, BTN_S, MUTED } from '../../lib/ui';
import type { Person } from './ActionForm';
import { MONTHS, type Requirement } from './qmsBits';

export default function RequirementForm({ edit, onClose }: { edit?: Requirement; onClose: () => void }) {
  const { ref, toast } = useSession();
  const { data: people } = useApi<Person[]>('/users/directory');
  const [f, setF] = useState({
    manual: edit?.manual ?? 'AO-', clause: edit?.clause ?? '', title: edit?.title ?? '', record_form: edit?.record_form ?? '', responsible: edit?.responsible ?? '',
    owner_user_id: edit?.owner_user_id ?? '', per_section: edit?.per_section ?? false, sections: edit?.sections ?? [] as string[],
    frequency: edit?.frequency ?? 'Quarterly', due_rule: edit?.due_rule ?? 'end', due_wd: edit?.due_wd ?? 10,
    due_month: edit?.due_month ?? 1, due_day: edit?.due_day ?? '' as number | '', notes: edit?.notes ?? '', active: edit?.active ?? true
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const sections = (ref?.sections ?? []).filter(s => s.active);

  const save = async () => {
    const body = {
      ...f, owner_user_id: f.per_section ? null : (f.owner_user_id || null), sections: f.per_section ? f.sections : null,
      due_month: f.due_rule === 'fixed' ? Number(f.due_month) : null, due_day: f.due_rule === 'fixed' && f.due_day !== '' ? Number(f.due_day) : null,
      due_wd: Number(f.due_wd) || 0
    };
    try {
      if (edit) await api('PATCH', `/qms/requirements/${edit.id}`, body); else await api('POST', '/qms/requirements', body);
      toast(edit ? 'Requirement saved; open lines updated' : 'Requirement added to this year\'s schedule'); notifyChanged(); onClose();
    } catch (e) { setErrors({ server: (e as Error).message }); }
  };

  return (
    <Modal size="lg" title={edit ? `Edit ${edit.code}` : 'New monitoring requirement'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Manual" required><input className={inputCls()} value={f.manual} onChange={e => setF({ ...f, manual: e.target.value })} /></Field>
        <Field label="Section of the manual"><input className={inputCls()} value={f.clause} onChange={e => setF({ ...f, clause: e.target.value })} /></Field>
        <Field label="Record / form"><input className={inputCls()} value={f.record_form} onChange={e => setF({ ...f, record_form: e.target.value })} /></Field>
        <Field label="What must be done" required className="sm:col-span-3"><input className={inputCls()} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Frequency" required><select className={inputCls()} value={f.frequency} onChange={e => setF({ ...f, frequency: e.target.value as Requirement['frequency'], due_rule: e.target.value === 'Yearly' ? f.due_rule : 'end' })}>
          {['Monthly', 'Quarterly', 'Semestral', 'Yearly'].map(x => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Due" required><select className={inputCls()} value={f.due_rule} onChange={e => setF({ ...f, due_rule: e.target.value as 'end' | 'fixed' })}>
          <option value="end">After the end of each period</option>{f.frequency === 'Yearly' && <option value="fixed">On a fixed date each year</option>}</select></Field>
        {f.due_rule === 'end'
          ? <Field label="Working days after" hint="0 = by the last working day of the period"><input type="number" min={0} max={60} className={inputCls()} value={f.due_wd} onChange={e => setF({ ...f, due_wd: Number(e.target.value) })} /></Field>
          : <div className="grid grid-cols-2 gap-2">
              <Field label="Month"><select className={inputCls()} value={f.due_month} onChange={e => setF({ ...f, due_month: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m.slice(0, 3)}</option>)}</select></Field>
              <Field label="Day" hint="Empty = last day"><input type="number" min={1} max={31} className={inputCls()} value={f.due_day} onChange={e => setF({ ...f, due_day: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
            </div>}
        <Field label="Who is responsible (as written in the manual)" className="sm:col-span-3"><input className={inputCls()} value={f.responsible} onChange={e => setF({ ...f, responsible: e.target.value })} /></Field>
        <label className="sm:col-span-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={f.per_section} onChange={e => setF({ ...f, per_section: e.target.checked })} />One line for each section (e.g. every section submits KPI results)</label>
        {f.per_section ? (
          <div className="sm:col-span-3">
            <p className={`text-xs mb-1 ${MUTED}`}>Sections (none ticked = every section that has a section head account)</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">{sections.map(s => <label key={s.code} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={f.sections.includes(s.code)} onChange={e => setF({ ...f, sections: e.target.checked ? [...f.sections, s.code] : f.sections.filter(x => x !== s.code) })} />{s.code}</label>)}</div>
          </div>
        ) : (
          <Field label="Responsible person (account)" className="sm:col-span-3" hint="Their My items page lists this requirement."><select className={inputCls()} value={f.owner_user_id} onChange={e => setF({ ...f, owner_user_id: e.target.value })}>
            <option value="">—</option>{(people ?? []).map(p => <option key={p.id} value={p.id}>{p.full_name}{p.position ? ` · ${p.position}` : ''}</option>)}</select></Field>
        )}
        <Field label="Notes" className="sm:col-span-3"><textarea rows={2} className={inputCls()} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></Field>
        {edit && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />Active</label>}
      </div>
      <p className={`text-xs ${MUTED}`}>Changing the due rule updates open lines (except dates moved by hand). Changing the frequency or deactivating marks future open lines not applicable.</p>
    </Modal>
  );
}
