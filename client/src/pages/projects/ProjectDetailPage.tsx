// Project page: status update (the lead's main job), milestones, optional tasks, HRMU status workflow.
import { ArrowLeft, Check, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Card, ControlNo, Empty, Field, PageHeader, Person, ProgressBar, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate, fmtTs } from '../../lib/format';
import { useSession } from '../../lib/session';
import type { Milestone, Project, ProjectStatus, Task } from '../../lib/types';
import { BTN_P, BTN_S, BTN_XS, INK, INPUT, MUTED, SURF } from '../../lib/ui';
import ProjectForm from './ProjectForm';
import { HealthBadge, PSTATUS_TONE } from './projectBits';

const NEXT: Record<ProjectStatus, { to: ProjectStatus; label: string }[]> = {
  Approved: [{ to: 'Ongoing', label: 'Start' }, { to: 'Cancelled', label: 'Cancel' }],
  Ongoing: [{ to: 'On Hold', label: 'Put on hold' }, { to: 'Completed', label: 'Mark completed' }, { to: 'Cancelled', label: 'Cancel' }],
  'On Hold': [{ to: 'Ongoing', label: 'Resume' }, { to: 'Cancelled', label: 'Cancel' }],
  Completed: [{ to: 'Closed', label: 'Close project' }, { to: 'Ongoing', label: 'Reopen' }], Closed: [], Cancelled: []
};
const RAG_TONE = { 'On Track': 'green', 'At Risk': 'amber', Blocked: 'rose' } as const;
const RAG_DOT = { 'On Track': 'bg-moss', 'At Risk': 'bg-amber-500', Blocked: 'bg-rose-600' } as const;
const RAG_PICK = {
  'On Track': 'border-moss bg-moss/15 text-brand dark:text-pebble ring-1 ring-moss',
  'At Risk': 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-400 ring-1 ring-amber-500',
  Blocked: 'border-rose-600 bg-rose-500/15 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600'
} as const;
const TASK_TONE = { 'Not Started': 'gray', 'In Progress': 'blue', Blocked: 'rose', Completed: 'green', Cancelled: 'gray' } as const;

export default function ProjectDetailPage() {
  const { id } = useParams();
  const { is, toast, ref } = useSession();
  const { data: p, error, reload } = useApi<Project>(`/projects/${id}`);
  const [edit, setEdit] = useState(false);
  const [pending, setPending] = useState<ProjectStatus | null>(null);
  const [note, setNote] = useState('');
  const [upd, setUpd] = useState<{ rag: string; summary: string; next_steps: string } | null>(null);
  const [ms, setMs] = useState({ name: '', target_date: '', weight: 1 });
  const [tk, setTk] = useState({ title: '', workstream: '', assignee: '', due_date: '', weight: 1 });
  const [showTask, setShowTask] = useState(false);

  if (error) return <Card><Empty>{error} <Link to="/projects" className="underline">Back to projects</Link></Empty></Card>;
  if (!p) return <p className={`text-sm ${MUTED}`}>Loading…</p>;
  const open = !['Closed', 'Cancelled'].includes(p.status);
  const work = open && is('admin', 'hrmo', 'lead', 'owner');
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); toast(msg); notifyChanged(); reload(); return true; } catch (e) { toast((e as Error).message, 'error'); return false; }
  };
  const today = ref?.today ?? '';

  return (
    <>
      <Link to="/projects" className={`inline-flex items-center gap-1 text-sm mb-3 ${MUTED} hover:underline`}><ArrowLeft className="w-4 h-4" />Projects</Link>
      <PageHeader title={p.title}
        sub={<span className="inline-flex flex-wrap items-center gap-2"><ControlNo>{p.code}</ControlNo><Badge tone={PSTATUS_TONE[p.status]}>{p.status}</Badge><HealthBadge h={p.health} /><span>{p.category}</span></span>}
        actions={<>
          {work && <button className={BTN_P} onClick={() => setUpd({ rag: p.latest_rag ?? 'On Track', summary: '', next_steps: '' })}><Plus className="w-4 h-4" />Post status update</button>}
          {is('admin', 'hrmo') && open && NEXT[p.status].map(n => <button key={n.to} className={BTN_S} onClick={() => { setPending(n.to); setNote(''); }}>{n.label}</button>)}
          {is('admin', 'hrmo') && open && <button className={BTN_S} onClick={() => setEdit(true)}><Pencil className="w-4 h-4" />Edit</button>}
        </>} />

      {p.health === 'Not Updated' && <div className="mb-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200">
        No update for {p.days_since_update} days. {is('lead', 'owner') ? 'Please post your two-weekly status update.' : `Remind ${p.lead_name ?? 'the lead'} to post an update.`}</div>}

      {pending && (
        <div className={`${SURF} mb-4 rounded-lg p-4 space-y-2 shadow-sm`}>
          <p className={`text-sm ${INK}`}><b>Change status to “{pending}”.</b> {pending === 'Closed' ? 'Record who accepted the final deliverables and the reference document.' : pending === 'Completed' ? 'Allowed only when every milestone (or task) is done.' : ''}</p>
          <textarea rows={2} className={INPUT} value={note} onChange={e => setNote(e.target.value)} placeholder={pending === 'Closed' ? 'e.g. Final deliverables accepted by the COH, memo BDH-INT-2027-000045' : 'Note (optional)'} aria-label="Note" />
          <div className="flex gap-2">
            <button className={BTN_P} disabled={pending === 'Closed' && !note.trim()} onClick={async () => { if (await run(() => api('PATCH', `/projects/${p.id}`, { status: pending, closure_note: note || undefined }), `Status: ${pending}`)) setPending(null); }}><Check className="w-4 h-4" />Confirm</button>
            <button className={BTN_S} onClick={() => setPending(null)}><X className="w-4 h-4" />Cancel</button>
          </div>
        </div>
      )}

      {upd && (
        <div className={`${SURF} mb-4 rounded-lg p-4 space-y-3 shadow-sm`}>
          <h2 className={`text-sm font-semibold ${INK}`}>New status update</h2>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Overall status">
            {(['On Track', 'At Risk', 'Blocked'] as const).map(r => (
              <label key={r} className={`flex items-center gap-2 text-sm font-medium rounded-md border px-3 py-1.5 cursor-pointer transition-colors ${upd.rag === r ? RAG_PICK[r] : `border-slate-300 dark:border-slate-700 ${MUTED} hover:border-moss`}`}>
                <input type="radio" name="rag" className="sr-only" checked={upd.rag === r} onChange={() => setUpd({ ...upd, rag: r })} />
                <span className={`w-2.5 h-2.5 rounded-full ${RAG_DOT[r]}`} aria-hidden="true" />{r}</label>))}
          </div>
          <Field label="What happened since the last update?" required><textarea rows={3} className={inputCls()} value={upd.summary} onChange={e => setUpd({ ...upd, summary: e.target.value })} /></Field>
          <Field label="Next steps / help needed"><textarea rows={2} className={inputCls()} value={upd.next_steps} onChange={e => setUpd({ ...upd, next_steps: e.target.value })} /></Field>
          <div className="flex gap-2">
            <button className={BTN_P} disabled={!upd.summary.trim()} onClick={async () => { if (await run(() => api('POST', `/projects/${p.id}/updates`, upd), 'Update posted')) setUpd(null); }}>Post status update</button>
            <button className={BTN_S} onClick={() => setUpd(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="grid xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 space-y-4">
          <Card title="Milestones">
            {!p.milestones?.length ? <Empty>No milestones yet.{work ? ' Add the main checkpoints below.' : ''}</Empty> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {p.milestones.map((m: Milestone) => {
                  const late = m.status === 'Pending' && m.target_date < today;
                  return (
                    <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                      <div className="min-w-0 flex-1 basis-56"><div className={`text-sm ${INK}`}>{m.name}</div>
                        <div className={`text-xs ${late ? 'text-rose-700 dark:text-rose-400' : MUTED}`}>Target {fmtDate(m.target_date)}{m.actual_date ? ` · done ${fmtDate(m.actual_date)}` : ''} · weight {m.weight}</div></div>
                      <Badge tone={m.status === 'Achieved' ? 'green' : m.status === 'Missed' || late ? 'rose' : 'amber'}>{late ? 'Past target' : m.status}</Badge>
                      {work && m.status !== 'Achieved' && <button className={BTN_XS} onClick={() => run(() => api('PATCH', `/projects/${p.id}/milestones/${m.id}`, { status: 'Achieved' }), 'Milestone achieved')}>Mark achieved</button>}
                      {work && m.status === 'Pending' && late && <button className={BTN_XS} onClick={() => run(() => api('PATCH', `/projects/${p.id}/milestones/${m.id}`, { status: 'Missed' }), 'Marked missed')}>Mark missed</button>}
                      {work && m.status !== 'Pending' && <button className={BTN_XS} onClick={() => run(() => api('PATCH', `/projects/${p.id}/milestones/${m.id}`, { status: 'Pending' }), 'Reopened')}>Reopen</button>}
                    </li>
                  );
                })}
              </ul>
            )}
            {work && (
              <form className="grid sm:grid-cols-[1fr_auto_auto_auto] gap-2 p-3 border-t border-slate-100 dark:border-slate-800"
                onSubmit={async e => { e.preventDefault(); if (await run(() => api('POST', `/projects/${p.id}/milestones`, ms), 'Milestone added')) setMs({ name: '', target_date: '', weight: 1 }); }}>
                <input className={`${INPUT} !py-1.5`} placeholder="New milestone" value={ms.name} onChange={e => setMs({ ...ms, name: e.target.value })} aria-label="Milestone name" />
                <input type="date" className={`${INPUT} !py-1.5`} value={ms.target_date} onChange={e => setMs({ ...ms, target_date: e.target.value })} aria-label="Target date" />
                <select className={`${INPUT} !py-1.5`} value={ms.weight} onChange={e => setMs({ ...ms, weight: Number(e.target.value) })} aria-label="Weight" title="Weight (share of the work)">{[1, 2, 3, 4, 5].map(w => <option key={w} value={w}>Weight {w}</option>)}</select>
                <button className={BTN_S} disabled={!ms.name.trim() || !ms.target_date}><Plus className="w-4 h-4" />Add</button>
              </form>
            )}
          </Card>

          <Card title="Tasks (optional)" action={work && !showTask && <button className={BTN_XS} onClick={() => setShowTask(true)}><Plus className="w-3 h-3" />Add task</button>}>
            {!p.tasks?.length ? <Empty>No tasks. Progress is measured by milestones.</Empty> : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {p.tasks.map((t: Task) => {
                  const late = !['Completed', 'Cancelled'].includes(t.status) && t.due_date < today;
                  return (
                    <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                      <div className="min-w-0 flex-1 basis-56"><div className={`text-sm ${INK}`}>{t.title}</div>
                        <div className={`text-xs ${late ? 'text-rose-700 dark:text-rose-400' : MUTED}`}>{t.workstream ? `${t.workstream} · ` : ''}{t.assignee || 'Unassigned'} · due {fmtDate(t.due_date)} · weight {t.weight}</div></div>
                      {work ? <select aria-label={`Status of ${t.title}`} className={`${INPUT} !w-auto !py-1 !text-xs`} value={t.status}
                        onChange={e => run(() => api('PATCH', `/projects/${p.id}/tasks/${t.id}`, { status: e.target.value }), `Task: ${e.target.value}`)}>
                        {['Not Started', 'In Progress', 'Blocked', 'Completed', 'Cancelled'].map(s => <option key={s}>{s}</option>)}</select>
                        : <Badge tone={TASK_TONE[t.status]}>{t.status}</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}
            {showTask && (
              <form className="grid sm:grid-cols-2 gap-2 p-3 border-t border-slate-100 dark:border-slate-800"
                onSubmit={async e => { e.preventDefault(); if (await run(() => api('POST', `/projects/${p.id}/tasks`, tk), 'Task added')) { setTk({ title: '', workstream: '', assignee: '', due_date: '', weight: 1 }); setShowTask(false); } }}>
                <input className={`${INPUT} sm:col-span-2`} placeholder="Task" value={tk.title} onChange={e => setTk({ ...tk, title: e.target.value })} aria-label="Task" />
                <input className={INPUT} placeholder="Workstream (optional)" value={tk.workstream} onChange={e => setTk({ ...tk, workstream: e.target.value })} aria-label="Workstream" />
                <input className={INPUT} placeholder="Assigned to (name)" value={tk.assignee} onChange={e => setTk({ ...tk, assignee: e.target.value })} aria-label="Assigned to" />
                <input type="date" className={INPUT} value={tk.due_date} onChange={e => setTk({ ...tk, due_date: e.target.value })} aria-label="Due date" />
                <select className={INPUT} value={tk.weight} onChange={e => setTk({ ...tk, weight: Number(e.target.value) })} aria-label="Weight">{[1, 2, 3, 4, 5].map(w => <option key={w} value={w}>Weight {w}</option>)}</select>
                <div className="sm:col-span-2 flex gap-2"><button className={BTN_P} disabled={!tk.title.trim() || !tk.due_date}>Add task</button><button type="button" className={BTN_S} onClick={() => setShowTask(false)}>Cancel</button></div>
                <p className={`sm:col-span-2 text-xs ${MUTED}`}>Once a project has tasks, progress is measured by task weights instead of milestones.</p>
              </form>
            )}
          </Card>

          <Card title="Status updates">
            {!p.updates?.length ? <Empty>No updates yet.</Empty> : (
              <ol className="divide-y divide-slate-100 dark:divide-slate-800">
                {p.updates.map(u => (
                  <li key={u.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2"><Badge tone={RAG_TONE[u.rag]}>{u.rag}</Badge><span className={`text-sm ${INK}`}>{u.author}</span><span className={`text-xs ${MUTED}`}>{fmtTs(u.created_at)}</span></div>
                    <p className={`text-sm mt-1 whitespace-pre-line ${INK}`}>{u.summary}</p>
                    {u.next_steps && <p className={`text-sm mt-1 whitespace-pre-line ${MUTED}`}><b>Next:</b> {u.next_steps}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Overview" pad>
            <div className={`text-xs mb-1 ${MUTED}`}>Progress ({p.task_count ? 'by task weight' : 'by milestone weight'})</div>
            <ProgressBar value={p.progress} tone={p.health === 'Delayed' ? 'rose' : p.progress === 100 ? 'green' : 'brand'} />
            <dl className="grid grid-cols-2 gap-3 mt-4 text-sm">
              <div><dt className={`text-xs ${MUTED}`}>Lead</dt><dd><Person name={p.lead_name} /></dd></div>
              <div><dt className={`text-xs ${MUTED}`}>Owner section</dt><dd className={INK}>{p.owner_section ?? '—'}</dd></div>
              <div><dt className={`text-xs ${MUTED}`}>Start</dt><dd className={INK}>{fmtDate(p.start_date)}</dd></div>
              <div><dt className={`text-xs ${MUTED}`}>Target</dt><dd className={p.health === 'Delayed' ? 'text-rose-700 dark:text-rose-400 font-medium' : INK}>{fmtDate(p.target_date)}</dd></div>
              <div><dt className={`text-xs ${MUTED}`}>Sponsor</dt><dd className={INK}>{p.sponsor || '—'}</dd></div>
              <div><dt className={`text-xs ${MUTED}`}>Approval</dt><dd className={INK}>{p.approval_ref}</dd></div>
              {p.completed_on && <div><dt className={`text-xs ${MUTED}`}>Completed</dt><dd className={INK}>{fmtDate(p.completed_on)}</dd></div>}
            </dl>
            {p.objectives && <p className={`text-sm mt-4 ${INK}`}><b>Objectives:</b> {p.objectives}</p>}
            {p.description && <p className={`text-sm mt-2 ${MUTED}`}>{p.description}</p>}
            {p.closure_note && <p className={`text-sm mt-2 ${INK}`}><b>Closure:</b> {p.closure_note}</p>}
          </Card>
        </div>
      </div>
      {edit && <ProjectForm project={p} onClose={() => setEdit(false)} onSaved={() => reload()} />}
    </>
  );
}
