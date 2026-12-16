// Reference data for forms (all users) and configuration (admin only).
import { Router } from 'express';
import { writeAudit } from '../audit.js';
import { clientIp, requireRole } from '../auth.js';
import { ah, bad, clean, isDate, notFound } from '../common.js';
import { query, tx } from '../db.js';
import { invalidateConfig, todayISO } from '../workdays.js';

const r = Router();

r.get('/reference', ah(async (_req, res) => {
  const [sections, settings, holidays] = await Promise.all([
    query('SELECT code, name, active FROM sections ORDER BY code'),
    query('SELECT key, value, description FROM settings ORDER BY key'),
    query('SELECT day, name FROM holidays ORDER BY day')
  ]);
  const s = Object.fromEntries(settings.rows.map(x => [x.key, x.value]));
  res.json({
    today: todayISO(),
    sections: sections.rows,
    settings: settings.rows,
    holidays: holidays.rows,
    docTypes: (s.DOC_TYPES ?? '').split('|').filter(Boolean),
    projectCategories: (s.PROJECT_CATEGORIES ?? '').split('|').filter(Boolean)
  });
}));

r.use(requireRole('admin'));

r.put('/settings/:key', ah(async (req, res) => {
  const value = String(req.body?.value ?? '').trim();
  if (!value) throw bad('Value is required.');
  const before = (await query('SELECT value FROM settings WHERE key = $1', [req.params.key])).rows[0];
  if (!before) throw notFound('Unknown setting.');
  if (/^(SLA_|ACK_|DUE_|PROJECT_STALE)/.test(req.params.key) && !/^\d{1,3}$/.test(value)) throw bad('Enter a whole number of days.');
  await tx(async c => {
    await c.query('UPDATE settings SET value = $1 WHERE key = $2', [value, req.params.key]);
    await writeAudit(c, req.user, { action: 'SETTING_CHANGED', entity: 'setting', entityId: req.params.key, target: req.params.key, prev: { value: before.value }, next: { value }, ip: clientIp(req) });
  });
  invalidateConfig();
  res.json({ ok: true, note: 'Applies to deadlines computed from now on; existing deadlines are not changed.' });
}));

r.post('/holidays', ah(async (req, res) => {
  const { day, name } = req.body ?? {};
  if (!isDate(day) || !String(name ?? '').trim()) throw bad('Enter a date and a name.');
  await tx(async c => {
    await c.query('INSERT INTO holidays(day, name) VALUES ($1,$2) ON CONFLICT (day) DO UPDATE SET name = EXCLUDED.name', [day, String(name).trim()]);
    await writeAudit(c, req.user, { action: 'HOLIDAY_SET', entity: 'setting', entityId: day, target: `Holiday ${day}`, next: { name }, ip: clientIp(req) });
  });
  invalidateConfig();
  res.status(201).json({ ok: true });
}));

r.delete('/holidays/:day', ah(async (req, res) => {
  const h = (await query('SELECT name FROM holidays WHERE day = $1', [req.params.day])).rows[0];
  if (!h) throw notFound();
  await tx(async c => {
    await c.query('DELETE FROM holidays WHERE day = $1', [req.params.day]);
    await writeAudit(c, req.user, { action: 'HOLIDAY_REMOVED', entity: 'setting', entityId: req.params.day, target: `Holiday ${req.params.day}`, prev: { name: h.name }, ip: clientIp(req) });
  });
  invalidateConfig();
  res.json({ ok: true });
}));

r.post('/sections', ah(async (req, res) => {
  const b = clean(req.body, { code: { type: 'text', required: true, max: 8 }, name: { type: 'text', required: true, max: 120 } });
  b.code = b.code.toUpperCase();
  await tx(async c => {
    await c.query('INSERT INTO sections(code, name) VALUES ($1,$2) ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, active = true', [b.code, b.name]);
    await writeAudit(c, req.user, { action: 'SECTION_SET', entity: 'setting', entityId: b.code, target: `Section ${b.code}`, next: b, ip: clientIp(req) });
  });
  res.status(201).json({ ok: true });
}));

r.patch('/sections/:code', ah(async (req, res) => {
  const active = req.body?.active === true;
  await tx(async c => {
    const u = await c.query('UPDATE sections SET active = $1 WHERE code = $2', [active, req.params.code]);
    if (!u.rowCount) throw notFound();
    await writeAudit(c, req.user, { action: 'SECTION_SET', entity: 'setting', entityId: req.params.code, target: `Section ${req.params.code}`, next: { active }, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* Number series — admin can only move a counter forward (to continue from an earlier register). */
r.get('/sequences', ah(async (_req, res) => {
  res.json((await query('SELECT series, year, last_value FROM sequences ORDER BY year DESC, series')).rows);
}));

r.put('/sequences', ah(async (req, res) => {
  const b = clean(req.body, {
    series: { type: 'enum', values: ['IN', 'OUT', 'INT', 'END', 'PRJ'], required: true },
    year: { type: 'int', min: 2020, max: 2100, required: true },
    last_value: { type: 'int', min: 0, max: 999999, required: true, label: 'Last issued number' }
  });
  await tx(async c => {
    await c.query('INSERT INTO sequences(series, year, last_value) VALUES ($1,$2,0) ON CONFLICT DO NOTHING', [b.series, b.year]);
    const cur = (await c.query('SELECT last_value FROM sequences WHERE series=$1 AND year=$2 FOR UPDATE', [b.series, b.year])).rows[0].last_value;
    if (b.last_value < cur) throw bad(`Counter can only move forward (currently ${cur}). Numbers are never reused.`);
    await c.query('UPDATE sequences SET last_value=$1 WHERE series=$2 AND year=$3', [b.last_value, b.series, b.year]);
    await writeAudit(c, req.user, { action: 'SEQUENCE_SET', entity: 'setting', entityId: `${b.series}-${b.year}`, target: `Number series ${b.series} ${b.year}`, prev: { last_value: cur }, next: { last_value: b.last_value }, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

export default r;
