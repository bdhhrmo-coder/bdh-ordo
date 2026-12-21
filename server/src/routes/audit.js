import { Router } from 'express';
import { verifyChain } from '../audit.js';
import { requireRole } from '../auth.js';
import { ah } from '../common.js';
import { pool, query } from '../db.js';

const r = Router();
r.use(requireRole('admin', 'hrmo', 'viewer', 'qms'));

r.get('/', ah(async (req, res) => {
  const { q = '', entity = '', action = '', user = '', page = '1' } = req.query;
  const p = Math.max(1, Number(page) || 1), size = 50;
  const cond = [], params = [];
  if (q) { params.push(`%${q}%`); cond.push(`(target ILIKE $${params.length} OR details ILIKE $${params.length} OR username ILIKE $${params.length})`); }
  if (entity) { params.push(entity); cond.push(`entity = $${params.length}`); }
  if (action) { params.push(action); cond.push(`action = $${params.length}`); }
  if (user) { params.push(user); cond.push(`username = $${params.length}`); }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const total = Number((await query(`SELECT count(*) FROM audit_log ${where}`, params)).rows[0].count);
  const { rows } = await query(`SELECT id, ts, username, role, action, entity, entity_id, target, prev, next, details, ip FROM audit_log ${where}
    ORDER BY id DESC LIMIT ${size} OFFSET ${(p - 1) * size}`, params);
  const actions = (await query('SELECT DISTINCT action FROM audit_log ORDER BY action')).rows.map(x => x.action);
  res.json({ total, page: p, pages: Math.max(1, Math.ceil(total / size)), rows, actions });
}));

r.get('/verify', ah(async (_req, res) => res.json(await verifyChain(pool))));

export default r;
