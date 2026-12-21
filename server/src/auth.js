// Sessions (httpOnly cookie → sessions table), login throttling, role guards.
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { query } from './db.js';

const COOKIE = 'bdh_session';
const HOURS = Number(process.env.SESSION_HOURS || 10);

export const hashPassword = pw => bcrypt.hash(pw, 10);
export const checkPassword = (pw, hash) => bcrypt.compare(pw, hash);

/** Password rule: at least 8 characters with a letter and a digit. */
export const passwordProblem = pw =>
  !pw || pw.length < 8 ? 'Password must be at least 8 characters.' :
  !/[A-Za-z]/.test(pw) || !/\d/.test(pw) ? 'Password must contain letters and numbers.' : null;

export const REMEMBER_DAYS = Number(process.env.REMEMBER_DAYS || 7);

/**
 * Normal sign-in: the cookie ends when the browser closes (and the server ends it after SESSION_HOURS).
 * "Remember me": the cookie and the server session last REMEMBER_DAYS, even after the browser closes.
 * A password change or reset, or deactivation, ends every remembered session at once.
 */
export async function createSession(res, userId, remember = false) {
  const token = crypto.randomBytes(32).toString('hex');
  const hours = remember ? REMEMBER_DAYS * 24 : HOURS;
  await query("INSERT INTO sessions(token, user_id, expires_at) VALUES ($1,$2, now() + ($3 || ' hours')::interval)", [token, userId, String(hours)]);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', ...(remember ? { maxAge: hours * 3600_000 } : {}) });
}

export const sessionToken = req => req.cookies?.[COOKIE];

export async function destroySession(req, res) {
  const t = req.cookies?.[COOKIE];
  if (t) await query('DELETE FROM sessions WHERE token = $1', [t]);
  res.clearCookie(COOKIE, { path: '/' });
}

/** Attach req.user when a valid session cookie is present. */
export async function loadUser(req, _res, next) {
  try {
    const t = req.cookies?.[COOKIE];
    if (t) {
      const { rows } = await query(
        `SELECT u.id, u.username, u.full_name, u.position, u.role, u.section_code, u.must_change_password
           FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token = $1 AND s.expires_at > now() AND u.active`, [t]);
      if (rows[0]) req.user = rows[0];
    }
    next();
  } catch (e) { next(e); }
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
  if (req.user.must_change_password && !req.path.startsWith('/auth')) return res.status(403).json({ error: 'Change your password first.', code: 'MUST_CHANGE_PASSWORD' });
  next();
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ error: 'Your role cannot do this.' });

/* ---- Login throttling: 5 failures → 5-minute lock per username (in memory) ---- */
const fails = new Map();
export const isLocked = u => { const f = fails.get(u); return f && f.until > Date.now(); };
export const noteFailure = u => {
  const f = fails.get(u) ?? { n: 0, until: 0 };
  f.n += 1; if (f.n >= 5) { f.until = Date.now() + 5 * 60_000; f.n = 0; }
  fails.set(u, f);
};
export const clearFailures = u => fails.delete(u);

/** Mutations must carry this header — blocks cross-site form posts (CSRF). */
export function requireAjax(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'ordo') return res.status(400).json({ error: 'Bad request.' });
  next();
}

export const clientIp = req => (req.ip || '').replace('::ffff:', '');
