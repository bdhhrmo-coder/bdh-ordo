// Projects: HRMU creates approved projects; each project lead keeps their own
// project current (milestones, tasks, fortnightly status updates).
import { Router } from 'express';
import { diff, writeAudit } from '../audit.js';
import { clientIp, requireRole } from '../auth.js';
import { ah, bad, clean, forbidden, notFound } from '../common.js';
import { query, tx } from '../db.js';
import { nextNumber, projectCode } from '../numbering.js';
import { config, todayISO } from '../workdays.js';

const r = Router();
const STATUSES = ['Approved', 'Ongoing', 'On Hold', 'Completed', 'Closed', 'Cancelled'];
const TRANSITIONS = {
  Approved: ['Ongoing', 'Cancelled'], Ongoing: ['On Hold', 'Completed', 'Cancelled'], 'On Hold': ['Ongoing', 'Cancelled'],
  Completed: ['Closed', 'Ongoing'], Closed: [], Cancelled: []
};
const ACTIVE = new Set(['Approved', 'Ongoing', 'On Hold']);
const TASK_STATUSES = ['Not Started', 'In Progress', 'Blocked', 'Completed', 'Cancelled'];

// 'owner' (section head) accounts can lead projects and, like Project Leads, see only their own.
const LEADLIKE = new Set(['lead', 'owner']);
r.use(requireRole('admin', 'hrmo', 'viewer', 'lead', 'qms', 'owner'));

/* ---------- Progress & health (computed) ---------- */
export function progressOf(milestones, tasks) {
  const t = tasks.filter(x => x.status !== 'Cancelled');
  if (t.length) {
    const total = t.reduce((s, x) => s + x.weight, 0);
    return Math.round(100 * t.filter(x => x.status === 'Completed').reduce((s, x) => s + x.weight, 0) / total);
  }
  if (!milestones.length) return 0;
  const total = milestones.reduce((s, x) => s + x.weight, 0);
  return Math.round(100 * milestones.filter(x => x.status === 'Achieved').reduce((s, x) => s + x.weight, 0) / total);
}

export function healthOf(p, milestones, tasks, latestRag, staleDays, today) {
  if (!ACTIVE.has(p.status)) return '—';
  if (p.target_date < today) return 'Delayed';
  const lastUpdate = p.last_update_at ? new Date(p.last_update_at) : new Date(p.created_at);
  if ((Date.now() - lastUpdate.getTime()) / 864e5 > staleDays) return 'Not Updated';
  const missed = milestones.some(m => m.status === 'Missed' || (m.status === 'Pending' && m.target_date < today));
  const lateTask = tasks.some(t => !['Completed', 'Cancelled'].includes(t.status) && t.due_date < today);
  const blocked = tasks.some(t => t.status === 'Blocked');
  if (latestRag === 'Blocked' || latestRag === 'At Risk' || missed || lateTask || blocked) return 'At Risk';
  return 'On Track';
}

async function loadAll(where = '', params = []) {
  const { rows: projects } = await query(
    `SELECT p.*, u.full_name AS lead_name, (SELECT rag FROM project_updates pu WHERE pu.project_id = p.id ORDER BY created_at DESC LIMIT 1) AS latest_rag
       FROM projects p LEFT JOIN users u ON u.id = p.lead_user_id ${where} ORDER BY p.code`, params);
  if (!projects.length) return [];
  const ids = projects.map(p => p.id);
  const [ms, ts] = await Promise.all([
    query('SELECT * FROM milestones WHERE project_id = ANY($1) ORDER BY target_date', [ids]),
    query('SELECT * FROM tasks WHERE project_id = ANY($1) ORDER BY due_date', [ids])
  ]);
  const cfg = await config(); const today = todayISO(); const stale = Number(cfg.settings.PROJECT_STALE_DAYS ?? 14);
  return projects.map(p => {
    const m = ms.rows.filter(x => x.project_id === p.id), t = ts.rows.filter(x => x.project_id === p.id);
    const daysSinceUpdate = Math.floor((Date.now() - new Date(p.last_update_at ?? p.created_at).getTime()) / 864e5);
    return { ...p, progress: progressOf(m, t), health: healthOf(p, m, t, p.latest_rag, stale, today), days_since_update: daysSinceUpdate,
      milestone_count: m.length, task_count: t.length, next_milestone: m.find(x => x.status === 'Pending') ?? null };
  });
}

/** Lead accounts only see and touch their own projects. */
async function getProjectFor(user, id, { forUpdate = false, client = null } = {}) {
  const q = client ?? { query };
  const p = (await q.query(`SELECT * FROM projects WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`, [id])).rows[0];
  if (!p) throw notFound('Project not found.');
  if (LEADLIKE.has(user.role) && p.lead_user_id !== user.id) throw forbidden('This project is assigned to another lead.');
  return p;
}
const canEditWork = user => ['admin', 'hrmo', 'lead', 'owner'].includes(user.role);
const closedGuard = p => { if (['Closed', 'Cancelled'].includes(p.status)) throw bad(`Project is ${p.status.toLowerCase()}; it can no longer be changed.`); };

/* ---------- Read ---------- */
r.get('/', ah(async (req, res) => {
  res.json(LEADLIKE.has(req.user.role) ? await loadAll('WHERE p.lead_user_id = $1', [req.user.id]) : await loadAll());
}));

r.get('/:id', ah(async (req, res) => {
  await getProjectFor(req.user, req.params.id);
  const [p] = await loadAll('WHERE p.id = $1', [req.params.id]);
  const [m, t, u] = await Promise.all([
    query('SELECT * FROM milestones WHERE project_id = $1 ORDER BY target_date', [p.id]),
    query('SELECT * FROM tasks WHERE project_id = $1 ORDER BY due_date', [p.id]),
    query('SELECT pu.*, u.full_name AS author FROM project_updates pu JOIN users u ON u.id = pu.created_by WHERE project_id = $1 ORDER BY created_at DESC', [p.id])
  ]);
  res.json({ ...p, milestones: m.rows, tasks: t.rows, updates: u.rows });
}));

/* ---------- Create / edit (HRMU) ---------- */
const projectSpec = {
  title: { type: 'text', required: true, max: 200, label: 'Title' },
  category: { type: 'text', required: true, max: 60, label: 'Category' },
  description: { type: 'text', max: 4000 }, objectives: { type: 'text', max: 4000 },
  owner_section: { type: 'text', max: 8, label: 'Owner section' },
  lead_user_id: { type: 'uuid', required: true, label: 'Project lead' },
  sponsor: { type: 'text', max: 200 },
  approval_ref: { type: 'text', required: true, max: 200, label: 'Approval reference (CQI / ManCom)' },
  start_date: { type: 'date', required: true, label: 'Start date' },
  target_date: { type: 'date', required: true, label: 'Target completion' }
};
async function checkLead(client, id) {
  const u = (await client.query("SELECT role FROM users WHERE id = $1 AND active", [id])).rows[0];
  if (!u || !['lead', 'owner', 'hrmo', 'admin'].includes(u.role)) throw bad('Project lead must be an active user with the Project Lead, Section head, HRMU or Admin role.');
}

r.post('/', requireRole('admin', 'hrmo'), ah(async (req, res) => {
  const b = clean(req.body, projectSpec);
  if (b.target_date < b.start_date) throw bad('Target completion cannot be before the start date.');
  const id = await tx(async c => {
    await checkLead(c, b.lead_user_id);
    const year = Number(todayISO().slice(0, 4));
    const code = projectCode(year, await nextNumber(c, 'PRJ', year));
    const { rows } = await c.query(
      `INSERT INTO projects (code,title,category,description,objectives,owner_section,lead_user_id,sponsor,approval_ref,start_date,target_date,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [code, b.title, b.category, b.description ?? '', b.objectives ?? '', b.owner_section || null, b.lead_user_id, b.sponsor ?? '',
       b.approval_ref, b.start_date, b.target_date, req.user.id]);
    await writeAudit(c, req.user, { action: 'PROJECT_CREATED', entity: 'project', entityId: rows[0].id, target: code, next: { title: b.title, approval_ref: b.approval_ref }, ip: clientIp(req) });
    return rows[0].id;
  });
  res.status(201).json({ id });
}));

r.patch('/:id', requireRole('admin', 'hrmo'), ah(async (req, res) => {
  const b = clean(req.body, { ...projectSpec, status: { type: 'enum', values: STATUSES }, closure_note: { type: 'text', max: 2000 } }, { partial: true });
  await tx(async c => {
    const before = await getProjectFor(req.user, req.params.id, { forUpdate: true, client: c });
    closedGuard(before);
    const after = { ...before, ...b };
    if (after.target_date < after.start_date) throw bad('Target completion cannot be before the start date.');
    if (b.lead_user_id && b.lead_user_id !== before.lead_user_id) await checkLead(c, b.lead_user_id);
    if (b.status && b.status !== before.status) {
      if (!TRANSITIONS[before.status].includes(b.status)) throw bad(`Cannot change status from ${before.status} to ${b.status}.`);
      if (b.status === 'Completed') {
        const [m, t] = await Promise.all([c.query('SELECT status, weight FROM milestones WHERE project_id=$1', [before.id]), c.query('SELECT status, weight FROM tasks WHERE project_id=$1', [before.id])]);
        if (progressOf(m.rows, t.rows) < 100) throw bad('All milestones (or tasks) must be done before marking the project completed.');
        after.completed_on = todayISO();
      }
      if (b.status === 'Closed' && !(b.closure_note ?? '').trim()) throw bad('Closing needs a note: who accepted the final deliverables, and the reference.');
      if (b.status === 'Ongoing') after.completed_on = null;
    }
    await c.query(
      `UPDATE projects SET title=$1, category=$2, description=$3, objectives=$4, owner_section=$5, lead_user_id=$6, sponsor=$7, approval_ref=$8,
         start_date=$9, target_date=$10, status=$11, completed_on=$12, closure_note=$13 WHERE id=$14`,
      [after.title, after.category, after.description, after.objectives, after.owner_section || null, after.lead_user_id, after.sponsor, after.approval_ref,
       after.start_date, after.target_date, after.status, after.completed_on, after.closure_note, before.id]);
    const d = diff(before, after, ['title', 'category', 'description', 'objectives', 'owner_section', 'lead_user_id', 'sponsor', 'approval_ref', 'start_date', 'target_date', 'status', 'closure_note']);
    if (d) await writeAudit(c, req.user, { action: d.next.status ? 'PROJECT_STATUS_CHANGED' : 'PROJECT_UPDATED', entity: 'project', entityId: before.id, target: before.code, ...d, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* ---------- Milestones (HRMU or the project's lead) ---------- */
const msSpec = {
  name: { type: 'text', required: true, max: 200, label: 'Milestone' }, target_date: { type: 'date', required: true, label: 'Target date' },
  status: { type: 'enum', values: ['Pending', 'Achieved', 'Missed'] }, weight: { type: 'int', min: 1, max: 5 }, actual_date: { type: 'date' }
};
r.post('/:id/milestones', ah(async (req, res) => {
  if (!canEditWork(req.user)) throw forbidden();
  const b = clean(req.body, msSpec);
  await tx(async c => {
    const p = await getProjectFor(req.user, req.params.id, { forUpdate: true, client: c }); closedGuard(p);
    const { rows } = await c.query('INSERT INTO milestones (project_id,name,target_date,weight) VALUES ($1,$2,$3,$4) RETURNING id', [p.id, b.name, b.target_date, b.weight ?? 1]);
    await writeAudit(c, req.user, { action: 'MILESTONE_ADDED', entity: 'project', entityId: p.id, target: `${p.code} · ${b.name}`, next: { target_date: b.target_date }, ip: clientIp(req) });
    await c.query('UPDATE projects SET last_update_at = now() WHERE id = $1', [p.id]);
    return rows[0].id;
  });
  res.status(201).json({ ok: true });
}));

r.patch('/:id/milestones/:mid', ah(async (req, res) => {
  if (!canEditWork(req.user)) throw forbidden();
  const b = clean(req.body, msSpec, { partial: true });
  await tx(async c => {
    const p = await getProjectFor(req.user, req.params.id, { forUpdate: true, client: c }); closedGuard(p);
    const before = (await c.query('SELECT * FROM milestones WHERE id = $1 AND project_id = $2', [req.params.mid, p.id])).rows[0];
    if (!before) throw notFound('Milestone not found.');
    const after = { ...before, ...b };
    if (b.status === 'Achieved' && !b.actual_date && !before.actual_date) after.actual_date = todayISO();
    if (b.status && b.status !== 'Achieved') after.actual_date = null;
    await c.query('UPDATE milestones SET name=$1, target_date=$2, status=$3, weight=$4, actual_date=$5 WHERE id=$6',
      [after.name, after.target_date, after.status, after.weight, after.actual_date, before.id]);
    await c.query('UPDATE projects SET last_update_at = now() WHERE id = $1', [p.id]);
    const d = diff(before, after, ['name', 'target_date', 'status', 'weight', 'actual_date']);
    if (d) await writeAudit(c, req.user, { action: 'MILESTONE_UPDATED', entity: 'project', entityId: p.id, target: `${p.code} · ${before.name}`, ...d, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* ---------- Tasks (optional, HRMU or the project's lead) ---------- */
const taskSpec = {
  title: { type: 'text', required: true, max: 200, label: 'Task' }, workstream: { type: 'text', max: 80 }, assignee: { type: 'text', max: 120 },
  due_date: { type: 'date', required: true, label: 'Due date' }, status: { type: 'enum', values: TASK_STATUSES }, weight: { type: 'int', min: 1, max: 5 }
};
r.post('/:id/tasks', ah(async (req, res) => {
  if (!canEditWork(req.user)) throw forbidden();
  const b = clean(req.body, taskSpec);
  await tx(async c => {
    const p = await getProjectFor(req.user, req.params.id, { forUpdate: true, client: c }); closedGuard(p);
    await c.query('INSERT INTO tasks (project_id,title,workstream,assignee,due_date,weight) VALUES ($1,$2,$3,$4,$5,$6)',
      [p.id, b.title, b.workstream ?? '', b.assignee ?? '', b.due_date, b.weight ?? 1]);
    await c.query('UPDATE projects SET last_update_at = now() WHERE id = $1', [p.id]);
    await writeAudit(c, req.user, { action: 'TASK_ADDED', entity: 'project', entityId: p.id, target: `${p.code} · ${b.title}`, next: { due_date: b.due_date, assignee: b.assignee ?? '' }, ip: clientIp(req) });
  });
  res.status(201).json({ ok: true });
}));

r.patch('/:id/tasks/:tid', ah(async (req, res) => {
  if (!canEditWork(req.user)) throw forbidden();
  const b = clean(req.body, taskSpec, { partial: true });
  await tx(async c => {
    const p = await getProjectFor(req.user, req.params.id, { forUpdate: true, client: c }); closedGuard(p);
    const before = (await c.query('SELECT * FROM tasks WHERE id = $1 AND project_id = $2', [req.params.tid, p.id])).rows[0];
    if (!before) throw notFound('Task not found.');
    const after = { ...before, ...b };
    after.completed_on = after.status === 'Completed' ? (before.completed_on ?? todayISO()) : null;
    await c.query('UPDATE tasks SET title=$1, workstream=$2, assignee=$3, due_date=$4, status=$5, weight=$6, completed_on=$7 WHERE id=$8',
      [after.title, after.workstream, after.assignee, after.due_date, after.status, after.weight, after.completed_on, before.id]);
    await c.query('UPDATE projects SET last_update_at = now() WHERE id = $1', [p.id]);
    const d = diff(before, after, ['title', 'workstream', 'assignee', 'due_date', 'status', 'weight']);
    if (d) await writeAudit(c, req.user, { action: d.next.status ? 'TASK_STATUS_CHANGED' : 'TASK_UPDATED', entity: 'project', entityId: p.id, target: `${p.code} · ${before.title}`, ...d, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* ---------- Fortnightly status update (the lead's main job) ---------- */
r.post('/:id/updates', ah(async (req, res) => {
  if (!canEditWork(req.user)) throw forbidden();
  const b = clean(req.body, {
    rag: { type: 'enum', values: ['On Track', 'At Risk', 'Blocked'], required: true, label: 'Overall status' },
    summary: { type: 'text', required: true, max: 2000, label: 'What happened since the last update' },
    next_steps: { type: 'text', max: 2000 }
  });
  await tx(async c => {
    const p = await getProjectFor(req.user, req.params.id, { forUpdate: true, client: c }); closedGuard(p);
    await c.query('INSERT INTO project_updates (project_id, rag, summary, next_steps, created_by) VALUES ($1,$2,$3,$4,$5)', [p.id, b.rag, b.summary, b.next_steps ?? '', req.user.id]);
    await c.query("UPDATE projects SET last_update_at = now(), status = CASE WHEN status = 'Approved' THEN 'Ongoing' ELSE status END WHERE id = $1", [p.id]);
    await writeAudit(c, req.user, { action: 'PROJECT_UPDATE_POSTED', entity: 'project', entityId: p.id, target: p.code, next: { rag: b.rag }, details: b.summary.slice(0, 200), ip: clientIp(req) });
  });
  res.status(201).json({ ok: true });
}));

export default r;
