// User management (admin only). No deletes — deactivate instead.
import crypto from 'node:crypto';
import { Router } from 'express';
import { diff, writeAudit } from '../audit.js';
import { clientIp, hashPassword, requireRole } from '../auth.js';
import { ah, bad, clean, notFound } from '../common.js';
import { query, tx } from '../db.js';

const r = Router();
const ROLES = ['admin', 'hrmo', 'pacd', 'viewer', 'lead', 'qms', 'owner'];
const FIELDS = 'id, username, full_name, position, role, section_code, active, must_change_password, created_at, last_login_at';
const tempPassword = () => 'Bdh' + crypto.randomInt(100000, 999999) + crypto.randomBytes(2).toString('hex');

/** Light list for dropdowns (e.g. choosing a project lead) — any signed-in user. */
r.get('/directory', ah(async (_req, res) => {
  const { rows } = await query("SELECT id, full_name, position, role, section_code FROM users WHERE active ORDER BY full_name");
  res.json(rows);
}));

r.use(requireRole('admin'));

async function checkSection(code) {
  if (code && !(await query('SELECT 1 FROM sections WHERE code = $1', [code])).rowCount) throw bad('Unknown section.');
}

r.get('/', ah(async (_req, res) => {
  res.json((await query(`SELECT ${FIELDS} FROM users ORDER BY active DESC, full_name`)).rows);
}));

r.post('/', ah(async (req, res) => {
  const b = clean(req.body, {
    username: { type: 'text', required: true, max: 40, label: 'Username' },
    full_name: { type: 'text', required: true, max: 120, label: 'Full name' },
    position: { type: 'text', max: 120 },
    role: { type: 'enum', values: ROLES, required: true, label: 'Role' },
    section_code: { type: 'text', max: 8, label: 'Section' }
  });
  if ('section_code' in b) b.section_code = b.section_code ? b.section_code.toUpperCase() : null;
  await checkSection(b.section_code);
  if (b.role === 'owner' && !b.section_code) throw bad('A section head account needs a section.');
  b.username = b.username.toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(b.username)) throw bad('Username: 3–40 letters, numbers, dot, dash or underscore.');
  const exists = await query('SELECT 1 FROM users WHERE username = $1', [b.username]);
  if (exists.rowCount) throw bad('That username is already taken.');
  const temp = tempPassword();
  const user = await tx(async c => {
    const { rows } = await c.query(
      `INSERT INTO users (username, full_name, position, role, section_code, password_hash) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${FIELDS}`,
      [b.username, b.full_name, b.position ?? '', b.role, b.section_code ?? null, await hashPassword(temp)]);
    await writeAudit(c, req.user, { action: 'USER_CREATED', entity: 'user', entityId: rows[0].id, target: b.username, next: { role: b.role, full_name: b.full_name, section_code: b.section_code ?? null }, ip: clientIp(req) });
    return rows[0];
  });
  res.status(201).json({ user, temporaryPassword: temp });
}));

r.patch('/:id', ah(async (req, res) => {
  const b = clean(req.body, {
    full_name: { type: 'text', required: true, max: 120 }, position: { type: 'text', max: 120 },
    role: { type: 'enum', values: ROLES, required: true }, active: { type: 'bool' },
    section_code: { type: 'text', max: 8 }
  }, { partial: true });
  if ('section_code' in b) b.section_code = b.section_code ? b.section_code.toUpperCase() : null;
  await checkSection(b.section_code);
  if (req.params.id === req.user.id && (b.active === false || (b.role && b.role !== 'admin'))) throw bad('You cannot deactivate yourself or remove your own admin role.');
  const user = await tx(async c => {
    const before = (await c.query(`SELECT ${FIELDS} FROM users WHERE id = $1 FOR UPDATE`, [req.params.id])).rows[0];
    if (!before) throw notFound('User not found.');
    const after = { ...before, ...b };
    if (after.role === 'owner' && !after.section_code) throw bad('A section head account needs a section.');
    const { rows } = await c.query(`UPDATE users SET full_name=$1, position=$2, role=$3, active=$4, section_code=$5 WHERE id=$6 RETURNING ${FIELDS}`,
      [after.full_name, after.position, after.role, after.active, after.section_code, req.params.id]);
    if (!after.active) await c.query('DELETE FROM sessions WHERE user_id = $1', [req.params.id]);
    const d = diff(before, after, ['full_name', 'position', 'role', 'active', 'section_code']);
    if (d) await writeAudit(c, req.user, { action: 'USER_UPDATED', entity: 'user', entityId: req.params.id, target: before.username, ...d, ip: clientIp(req) });
    return rows[0];
  });
  res.json(user);
}));

r.post('/:id/reset-password', ah(async (req, res) => {
  const u = (await query('SELECT username FROM users WHERE id = $1', [req.params.id])).rows[0];
  if (!u) throw notFound('User not found.');
  const temp = tempPassword();
  await tx(async c => {
    await c.query('UPDATE users SET password_hash=$1, must_change_password=true WHERE id=$2', [await hashPassword(temp), req.params.id]);
    await c.query('DELETE FROM sessions WHERE user_id = $1', [req.params.id]);
    await writeAudit(c, req.user, { action: 'PASSWORD_RESET', entity: 'user', entityId: req.params.id, target: u.username, ip: clientIp(req) });
  });
  res.json({ temporaryPassword: temp });
}));

export default r;
