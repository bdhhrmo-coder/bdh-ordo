// Dashboard figures for the current year (role-aware).
import { Router } from 'express';
import { requireRole } from '../auth.js';
import { ah } from '../common.js';
import { query } from '../db.js';
import { config, todayISO, workdaysBetween, ymd } from '../workdays.js';
import { healthOf, progressOf } from './projects.js';
import { qmsSummary } from './qms.js';

const r = Router();
const CLOSED = new Set(['Released', 'Closed', 'Void']);

r.get('/', requireRole('admin', 'hrmo', 'pacd', 'viewer', 'lead', 'qms', 'owner'), ah(async (req, res) => {
  const cfg = await config(); const today = todayISO(); const year = Number(today.slice(0, 4));
  const out = { today, year, role: req.user.role };

  const leadlike = ['lead', 'owner'].includes(req.user.role);
  if (['admin', 'hrmo', 'pacd', 'viewer'].includes(req.user.role)) {
    const { rows } = await query(
      `SELECT id, control_no, subject, status, transaction_type, deadline, ack_due, acknowledged_on, released_on, confidential,
              to_char(date_received,'YYYY-MM-DD') AS received_on, to_char(updated_at,'YYYY-MM-DD') AS updated_on
         FROM documents WHERE date_part('year', date_received) = $1`, [year]);
    const docs = rows.filter(d => d.status !== 'Void');
    const open = docs.filter(d => !CLOSED.has(d.status));
    const overdue = open.filter(d => d.deadline && d.deadline < today);
    const dueSoonWd = Number(cfg.settings.DUE_SOON_WD ?? 3);
    const dueSoon = open.filter(d => d.deadline && d.deadline >= today && workdaysBetween(today, d.deadline, cfg.holidays) <= dueSoonWd);
    const ackOverdue = docs.filter(d => d.transaction_type && !d.acknowledged_on && d.ack_due && d.ack_due < today);
    const finishedWithDeadline = docs.filter(d => CLOSED.has(d.status) && d.deadline);
    const met = finishedWithDeadline.filter(d => (d.released_on ?? d.updated_on ?? d.received_on) <= d.deadline);
    const month = today.slice(0, 7);
    const hide = d => req.user.role === 'pacd' && d.confidential ? { ...d, subject: 'Confidential record' } : d;
    out.documents = {
      total: docs.length,
      thisMonth: docs.filter(d => d.received_on.startsWith(month)).length,
      open: open.length,
      overdue: overdue.length,
      dueSoon: dueSoon.length,
      ackOverdue: ackOverdue.length,
      artaScope: docs.filter(d => d.transaction_type).length,
      compliance: finishedWithDeadline.length ? Math.round(100 * met.length / finishedWithDeadline.length) : null,
      complianceBase: finishedWithDeadline.length,
      byStatus: Object.entries(docs.reduce((a, d) => ({ ...a, [d.status]: (a[d.status] ?? 0) + 1 }), {})).map(([status, count]) => ({ status, count })),
      byMonth: Array.from({ length: 12 }, (_, i) => {
        const m = `${year}-${String(i + 1).padStart(2, '0')}`;
        return { month: m, received: docs.filter(d => d.received_on.startsWith(m)).length, completed: docs.filter(d => CLOSED.has(d.status) && (d.released_on ?? d.updated_on ?? '').startsWith(m)).length };
      }),
      attention: [...overdue, ...ackOverdue.filter(a => !overdue.includes(a)), ...dueSoon]
        .slice(0, 12).map(hide).map(d => ({ id: d.id, control_no: d.control_no, subject: d.subject, status: d.status, deadline: d.deadline,
          reason: overdue.includes(d) ? 'Overdue' : ackOverdue.includes(d) ? 'Acknowledgement overdue' : 'Due soon' }))
    };
  }

  if (req.user.role !== 'pacd') {
    const where = leadlike ? 'WHERE p.lead_user_id = $1' : '';
    const { rows: projects } = await query(
      `SELECT p.*, u.full_name AS lead_name, (SELECT rag FROM project_updates pu WHERE pu.project_id = p.id ORDER BY created_at DESC LIMIT 1) AS latest_rag
         FROM projects p LEFT JOIN users u ON u.id = p.lead_user_id ${where} ORDER BY p.code`, leadlike ? [req.user.id] : []);
    const ids = projects.map(p => p.id);
    const [ms, ts] = ids.length ? await Promise.all([
      query('SELECT * FROM milestones WHERE project_id = ANY($1)', [ids]), query('SELECT * FROM tasks WHERE project_id = ANY($1)', [ids])
    ]) : [{ rows: [] }, { rows: [] }];
    const stale = Number(cfg.settings.PROJECT_STALE_DAYS ?? 14);
    const list = projects.map(p => {
      const m = ms.rows.filter(x => x.project_id === p.id), t = ts.rows.filter(x => x.project_id === p.id);
      return { id: p.id, code: p.code, title: p.title, status: p.status, lead_name: p.lead_name, target_date: p.target_date,
        progress: progressOf(m, t), health: healthOf(p, m, t, p.latest_rag, stale, today),
        days_since_update: Math.floor((Date.now() - new Date(p.last_update_at ?? p.created_at).getTime()) / 864e5) };
    });
    const horizon = new Date(); horizon.setDate(horizon.getDate() + 30);
    const h = ymd(horizon);
    out.projects = {
      active: list.filter(p => ['Approved', 'Ongoing', 'On Hold'].includes(p.status)).length,
      delayed: list.filter(p => p.health === 'Delayed').length,
      atRisk: list.filter(p => p.health === 'At Risk').length,
      notUpdated: list.filter(p => p.health === 'Not Updated').length,
      completed: list.filter(p => ['Completed', 'Closed'].includes(p.status)).length,
      upcomingMilestones: ms.rows.filter(m => m.status === 'Pending' && m.target_date >= today && m.target_date <= h).length,
      list, staleDays: stale
    };
  }
  if (['admin', 'hrmo', 'qms', 'viewer', 'owner'].includes(req.user.role)) {
    const q = await qmsSummary(req.user, year, Math.ceil(Number(today.slice(5, 7)) / 3));
    out.qms = { quarter: q.quarter, scheduleExists: q.scheduleExists, onTimePct: q.schedule.pct, due: q.schedule.due, overdue: q.schedule.overdueAll,
      dueSoon: q.schedule.dueSoon, awaitingVerification: q.schedule.awaitingVerification, actionsOpen: q.actions.open, actionsOverdue: q.actions.overdue };
  }
  res.json(out);
}));

export default r;
