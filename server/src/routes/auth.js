import { Router } from 'express';
import { writeAudit } from '../audit.js';
import {
  checkPassword, clearFailures, clientIp, createSession, destroySession, hashPassword, isLocked, noteFailure, passwordProblem, REMEMBER_DAYS, sessionToken
} from '../auth.js';
import { ah, bad } from '../common.js';
import { query, tx } from '../db.js';

const r = Router();

r.post('/login', ah(async (req, res) => {
  const username = String(req.body?.username ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!username || !password) throw bad('Enter your username and password.');
  if (isLocked(username)) return res.status(429).json({ error: 'Too many failed attempts. Try again in 5 minutes.' });
  const { rows } = await query('SELECT * FROM users WHERE username = $1 AND active', [username]);
  const u = rows[0];
  if (!u || !(await checkPassword(password, u.password_hash))) {
    noteFailure(username);
    await tx(c => writeAudit(c, { username, role: 'unknown' }, { action: 'LOGIN_FAILED', entity: 'auth', target: username, ip: clientIp(req) }));
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  clearFailures(username);
  const remember = req.body?.remember === true;
  await createSession(res, u.id, remember);
  await tx(async c => {
    await c.query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
    await writeAudit(c, u, { action: 'LOGIN', entity: 'auth', entityId: u.id, target: u.username, ip: clientIp(req), details: remember ? `Remember me (${REMEMBER_DAYS} days)` : '' });
  });
  res.json({ id: u.id, username: u.username, full_name: u.full_name, position: u.position, role: u.role, section_code: u.section_code, must_change_password: u.must_change_password });
}));

r.post('/logout', ah(async (req, res) => {
  if (req.user) await tx(c => writeAudit(c, req.user, { action: 'LOGOUT', entity: 'auth', entityId: req.user.id, target: req.user.username, ip: clientIp(req) }));
  await destroySession(req, res);
  res.json({ ok: true });
}));

r.get('/me', (req, res) => req.user ? res.json(req.user) : res.status(401).json({ error: 'Not signed in.' }));

r.post('/change-password', ah(async (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
  const { current, next } = req.body ?? {};
  const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await checkPassword(String(current ?? ''), rows[0].password_hash))) throw bad('Current password is wrong.');
  const problem = passwordProblem(next);
  if (problem) throw bad(problem);
  if (next === current) throw bad('Choose a password different from the current one.');
  await tx(async c => {
    await c.query('UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2', [await hashPassword(next), req.user.id]);
    // End this user's other sessions (e.g. a remembered sign-in on another PC).
    await c.query('DELETE FROM sessions WHERE user_id = $1 AND token <> $2', [req.user.id, sessionToken(req) ?? '']);
    await writeAudit(c, req.user, { action: 'PASSWORD_CHANGED', entity: 'user', entityId: req.user.id, target: req.user.username, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

export default r;
