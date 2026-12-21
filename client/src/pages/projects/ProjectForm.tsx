// Create or edit a project (HRMU). Only CQI / Management Committee approved projects are entered.
import { Save } from 'lucide-react';
import { useState } from 'react';
import { Field, Modal, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { useSession } from '../../lib/session';
import type { Project, Role } from '../../lib/types';
import { BTN_P, BTN_S, MUTED } from '../../lib/ui';

export default function ProjectForm({ project, onClose, onSaved }: { project?: Project; onClose: () => void; onSaved?: (id: string) => void }) {
  const { ref, toast } = useSession();
  const { data: people } = useApi<{ id: string; full_name: string; position: string; role: Role }[]>('/users/directory');
  const [f, setF] = useState({
    title: project?.title ?? '', category: project?.category ?? ref?.projectCategories[0] ?? 'CQI', approval_ref: project?.approval_ref ?? '',
    lead_user_id: project?.lead_user_id ?? '', owner_section: project?.owner_section ?? '', sponsor: project?.sponsor ?? '',
    start_date: project?.start_date ?? ref?.today ?? '', target_date: project?.target_date ?? '', objectives: project?.objectives ?? '', description: project?.description ?? ''
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f, v: string) => { setF(x => ({ ...x, [k]: v })); setErrors(e => ({ ...e, [k]: '' })); };
  const leads = (people ?? []).filter(p => ['lead', 'owner', 'hrmo', 'admin'].includes(p.role));

  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.title.trim()) e.title = 'Title is required.';
    if (!f.approval_ref.trim()) e.approval_ref = 'Enter the approval reference (CQI resolution / ManCom minutes).';
    if (!f.lead_user_id) e.lead_user_id = 'Choose the project lead.';
    if (!f.start_date) e.start_date = 'Start date is required.';
    if (!f.target_date) e.target_date = 'Target completion is required.';
    else if (f.target_date < f.start_date) e.target_date = 'Target cannot be before the start date.';
    setErrors(e); if (Object.keys(e).length) return;
    try {
      const body = { ...f, owner_section: f.owner_section || null };
      if (project) { await api('PATCH', `/projects/${project.id}`, body); toast('Project saved'); notifyChanged(); onSaved?.(project.id); }
      else { const r = await api<{ id: string }>('POST', '/projects', body); toast('Project created'); notifyChanged(); onSaved?.(r.id); }
      onClose();
    } catch (err) { setErrors({ server: (err as Error).message }); }
  };

  return (
    <Modal title={project ? `Edit ${project.code}` : 'New project'} onClose={onClose} size="lg"
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />{project ? 'Save' : 'Create project'}</button></>}>
      <ValidationSummary errors={errors} />
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Project title" required error={errors.title} className="sm:col-span-2"><input className={inputCls(errors.title)} value={f.title} onChange={e => set('title', e.target.value)} /></Field>
        <Field label="Category" required><select className={inputCls()} value={f.category} onChange={e => set('category', e.target.value)}>{[...new Set([...(ref?.projectCategories ?? []), f.category])].map(c => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Approval reference" required error={errors.approval_ref} hint="e.g. CQI Resolution No. 3 s. 2027 / ManCom minutes 12 Jan 2027"><input className={inputCls(errors.approval_ref)} value={f.approval_ref} onChange={e => set('approval_ref', e.target.value)} /></Field>
        <Field label="Project lead" required error={errors.lead_user_id} hint="Needs a user account with the Project Lead role (Administration → Users)">
          <select className={inputCls(errors.lead_user_id)} value={f.lead_user_id} onChange={e => set('lead_user_id', e.target.value)}>
            <option value="">Choose…</option>{leads.map(p => <option key={p.id} value={p.id}>{p.full_name}{p.position ? ` — ${p.position}` : ''}</option>)}</select></Field>
        <Field label="Owner section"><select className={inputCls()} value={f.owner_section} onChange={e => set('owner_section', e.target.value)}>
          <option value="">—</option>{ref?.sections.filter(s => s.active).map(s => <option key={s.code} value={s.code}>{s.code} — {s.name}</option>)}</select></Field>
        <Field label="Start date" required error={errors.start_date}><input type="date" className={inputCls(errors.start_date)} value={f.start_date} onChange={e => set('start_date', e.target.value)} /></Field>
        <Field label="Target completion" required error={errors.target_date}><input type="date" className={inputCls(errors.target_date)} value={f.target_date} onChange={e => set('target_date', e.target.value)} /></Field>
        <Field label="Sponsor"><input className={inputCls()} value={f.sponsor} onChange={e => set('sponsor', e.target.value)} placeholder="e.g. Chief of Hospital" /></Field>
        <Field label="Objectives" className="sm:col-span-2"><textarea rows={2} className={inputCls()} value={f.objectives} onChange={e => set('objectives', e.target.value)} /></Field>
        <Field label="Description" className="sm:col-span-2"><textarea rows={2} className={inputCls()} value={f.description} onChange={e => set('description', e.target.value)} /></Field>
      </div>
      {!project && <p className={`text-xs ${MUTED}`}>The lead then adds milestones and posts a status update every two weeks.</p>}
    </Modal>
  );
}
