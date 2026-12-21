// QMS registers (Phase 2): Risks and Opportunities Register (AO-03F03), Compliance Obligations (AO-04F01, F03),
// Licenses and Permits (AO-04F02). Formulas: src/registers.js. Rules: docs/QMS.md.
//
// Who does what (decided Dec 21, 2026)
//   ROA Register        admin (Document Controller) and hrmo (HRMU encoder) encode and edit; admin records approved versions;
//                       owner (Risk Owner) sees their section's entries and updates only action status and completion dates;
//                       qms links SIRs; everyone else with QMS access reads.
//   Compliance/Licenses admin (Document Controller) and the Compliance Focal Person(s) named in QMS_COMPLIANCE_FOCAL maintain;
//                       owner sees their section's items; hrmo, qms, viewer read.
// Rows are never deleted (database trigger). Every change is written to the audit trail.
import { Router } from 'express';
import { diff, writeAudit } from '../audit.js';
import { clientIp, requireRole } from '../auth.js';
import { ah, bad, clean, forbidden, notFound, toCSV } from '../common.js';
import { query, tx } from '../db.js';
import {
  cleanScores, EVALUATION_SPEC, LICENSE_ATTENTION, LICENSE_SPEC, licenseStatus, OBLIGATION_SPEC, obligationFlags, OPP_INDICATORS,
  quarterOf, renewalDate, ROA_LISTS, ROA_OWNER_FIELDS, ROA_SPEC, roaCalc, roaDashboard
} from '../registers.js';
import { config, todayISO } from '../workdays.js';

const r = Router();
r.use(requireRole('admin', 'hrmo', 'qms', 'viewer', 'owner'));

const ROA_EDITORS = ['admin', 'hrmo'];
const READ_ALL = ['admin', 'hrmo', 'qms', 'viewer'];
const list = v => String(v ?? '').split('|').map(s => s.trim()).filter(Boolean);
export const isFocal = (user, cfg) => list(cfg.settings.QMS_COMPLIANCE_FOCAL).map(s => s.toLowerCase()).includes(user.username.toLowerCase());
const canMaintainCompliance = (user, cfg) => user.role === 'admin' || isFocal(user, cfg);
const historyOf = (entity, id) => query(
  'SELECT ts, username, role, action, prev, next, details FROM audit_log WHERE entity = $1 AND entity_id = $2 ORDER BY id DESC', [entity, id]).then(x => x.rows);
async function checkSection(c, code) {
  if (code && !(await c.query('SELECT 1 FROM sections WHERE code = $1', [code])).rowCount) throw bad('Unknown section.');
}

/* =====================================================================
   Risks and Opportunities Register
   ===================================================================== */
const ROA_SQL = `SELECT x.*, s.name AS owner_section_name, a.ref_no AS sir_ref, cu.full_name AS created_by_name, uu.full_name AS updated_by_name
  FROM qms_roa x LEFT JOIN sections s ON s.code = x.owner_section LEFT JOIN qms_actions a ON a.id = x.sir_action_id
  LEFT JOIN users cu ON cu.id = x.created_by LEFT JOIN users uu ON uu.id = x.updated_by`;
const roaVisible = (user, cfg) => READ_ALL.includes(user.role) || isFocal(user, cfg)
  ? { where: '', params: [] } : { where: 'WHERE x.owner_section = $1', params: [user.section_code ?? '__none__'] };
const byRef = (a, b) => a.ref_no.localeCompare(b.ref_no, 'en', { numeric: true });
const withCalc = (row, today) => ({ ...row, calc: roaCalc(row, today) });

async function roaFor(c, user, cfg, id, lock = false) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
  const { rows: [x] } = await c.query(`SELECT x.* FROM qms_roa x WHERE x.id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!x) throw notFound();
  if (!(READ_ALL.includes(user.role) || isFocal(user, cfg)) && x.owner_section !== user.section_code) throw notFound();
  return x;
}
function roaPermissions(user, row) {
  if (ROA_EDITORS.includes(user.role)) return Object.keys(ROA_SPEC);
  if (user.role === 'owner' && row?.owner_section && row.owner_section === user.section_code) return ROA_OWNER_FIELDS;
  return [];
}
async function cleanRoa(c, body, cfg, { partial }) {
  const b = clean(body, ROA_SPEC, { partial });
  if ('opp_scores' in b) { try { b.opp_scores = cleanScores(body.opp_scores); } catch (e) { throw bad(e); } }
  if (b.unit && !list(cfg.settings.QMS_ROA_UNITS).includes(b.unit)) throw bad('Unit/ Process is not in the Units list (Administration > Deadlines & lists, QMS_ROA_UNITS).');
  if ('owner_section' in b) { b.owner_section = b.owner_section ? b.owner_section.toUpperCase() : null; await checkSection(c, b.owner_section); }
  for (const k of ['risk_desc', 'issue', 'opp_desc', 'rtap', 'contingency', 'existing_controls', 'causal_factors', 'remarks', 'opp_plan']) {
    if (typeof b[k] === 'string' && b[k].length > 4000) throw bad('Text is too long.');
  }
  return b;
}

r.get('/roa', ah(async (req, res) => {
  const cfg = await config(); const today = todayISO();
  const v = roaVisible(req.user, cfg);
  const rows = (await query(`${ROA_SQL} ${v.where}`, v.params)).rows.sort(byRef).map(x => withCalc(x, today));
  res.json({
    today, rows, dashboard: roaDashboard(rows, today), units: list(cfg.settings.QMS_ROA_UNITS), lists: ROA_LISTS, indicators: OPP_INDICATORS,
    canCreate: ROA_EDITORS.includes(req.user.role), ownerFields: ROA_OWNER_FIELDS, canApprove: req.user.role === 'admin',
    canLinkSir: [...ROA_EDITORS, 'qms'].includes(req.user.role),
  });
}));

r.get('/roa.csv', requireRole(...READ_ALL), ah(async (req, res) => {
  const today = todayISO();
  const rows = (await query(ROA_SQL)).rows.sort(byRef).map(x => withCalc(x, today));
  const head = ['Ref. No.', 'Validation Status', 'Source', 'Unit/ Process', 'Issue', 'Compliance Status', 'Existing Controls', 'Risk Type', 'Causal Factor(s)',
    'Description of Risk', 'Occurrence', 'Severity', 'Control', 'RS', 'Risk Rating', 'Basis of Rating', 'Date Reported to COH', 'RTAP', 'Resid. O', 'Resid. S', 'Resid. C',
    'Resid. RS', 'Residual Risk Rating', 'Contingency Plan', 'Risk Owner (position)', 'Risk Owner section', 'RTAP Target Date', 'RTAP Status', 'RTAP Date Completed',
    'RTAP Effectiveness', 'Flags', 'Description of Opportunity', ...OPP_INDICATORS.map(i => i[0]), 'OS', 'Opportunity Rating', 'Management Decision',
    'Opportunity Action Plan and Expected Result', 'Opp. Action Owner (position)', 'Opp. Target Date', 'Opp. Action Status', 'Opp. Date Completed', 'Opp. Result', 'Remarks', 'SIR'];
  const body = rows.map(x => [x.ref_no, x.validation, x.source, x.unit, x.issue, x.comp_status, x.existing_controls, x.risk_type, x.causal_factors, x.risk_desc,
    x.occ, x.sev, x.ctl, x.calc.rs, x.calc.rating, x.basis, x.coh_reported_on, x.rtap, x.r_occ, x.r_sev, x.r_ctl, x.calc.residualRs, x.calc.residualRating,
    x.contingency, x.risk_owner, x.owner_section, x.rtap_target, x.rtap_status, x.rtap_done_on, x.rtap_effect, x.calc.flags.join('; '), x.opp_desc,
    ...(x.opp_scores ?? Array(10).fill(null)), x.calc.os, x.calc.oppRating, x.opp_decision, x.opp_plan, x.opp_owner, x.opp_target, x.opp_status, x.opp_done_on,
    x.opp_result, x.remarks, x.sir_ref]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ROA-Register-${today}.csv"`);
  res.send('\ufeff' + toCSV([head, ...body]));
}));

r.get('/roa/versions', requireRole(...READ_ALL), ah(async (_req, res) => {
  const { rows } = await query(`SELECT v.id, v.version, v.as_of, v.approved_on, v.note, v.recorded_at, u.full_name AS recorded_by_name,
      jsonb_array_length(v.rows) AS entries FROM qms_register_snapshots v JOIN users u ON u.id = v.recorded_by WHERE v.register = 'roa' ORDER BY v.version DESC`);
  res.json(rows);
}));
r.get('/roa/versions/:id', requireRole(...READ_ALL), ah(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound();
  const { rows: [v] } = await query(`SELECT v.*, u.full_name AS recorded_by_name FROM qms_register_snapshots v JOIN users u ON u.id = v.recorded_by
    WHERE v.id = $1 AND v.register = 'roa'`, [req.params.id]);
  if (!v) throw notFound();
  const { rows: [m] } = await query("SELECT max(version) AS latest FROM qms_register_snapshots WHERE register = 'roa'");
  res.json({ ...v, latest_version: m.latest });
}));
// AO-03 Step 12: the COH approves the register (paper or e-signature); the Document Controller records the approved version.
r.post('/roa/versions', requireRole('admin'), ah(async (req, res) => {
  const b = clean(req.body, { as_of: { type: 'date', required: true, label: 'As-of date' }, approved_on: { type: 'date', required: true, label: 'Date approved by the COH' },
    note: { type: 'text', max: 1000 } });
  const today = todayISO();
  if (b.approved_on > today || b.as_of > today) throw bad('Dates cannot be in the future.');
  if (b.approved_on < b.as_of) throw bad('The approval date cannot be earlier than the as-of date.');
  const out = await tx(async c => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext('qms_register_snapshots:roa'))");
    const { rows: [m] } = await c.query("SELECT coalesce(max(version), 0) AS v FROM qms_register_snapshots WHERE register = 'roa'");
    const version = m.v + 1;
    if (version > 1 && !b.note) throw bad('Give the reason for recording a new approved version.');
    const rows = (await c.query(ROA_SQL)).rows.sort(byRef).map(x => withCalc(x, today));
    const summary = roaDashboard(rows, today);
    const { rows: [s] } = await c.query(`INSERT INTO qms_register_snapshots (register, version, as_of, approved_on, rows, summary, recorded_by, note)
      VALUES ('roa', $1, $2, $3, $4, $5, $6, $7) RETURNING id`, [version, b.as_of, b.approved_on, JSON.stringify(rows), JSON.stringify(summary), req.user.id, b.note ?? '']);
    await writeAudit(c, req.user, { action: 'QMS_ROA_VERSION_RECORDED', entity: 'qms_register_snapshot', entityId: s.id, target: `ROA Register version ${version}`,
      next: { version, as_of: b.as_of, approved_on: b.approved_on, entries: rows.length }, details: b.note ?? '', ip: clientIp(req) });
    return { id: s.id, version };
  });
  res.status(201).json(out);
}));

r.get('/roa/:id', ah(async (req, res) => {
  const cfg = await config();
  await roaFor({ query }, req.user, cfg, req.params.id);
  const { rows: [x] } = await query(`${ROA_SQL} WHERE x.id = $1`, [req.params.id]);
  res.json({ ...withCalc(x, todayISO()), editable: roaPermissions(req.user, x), history: await historyOf('qms_roa', x.id) });
}));

r.post('/roa', requireRole(...ROA_EDITORS), ah(async (req, res) => {
  const cfg = await config();
  const out = await tx(async c => {
    const b = await cleanRoa(c, req.body, cfg, { partial: false });
    if (!b.issue && !b.risk_desc && !b.opp_desc) throw bad('Enter the issue, a risk or an opportunity.');
    b.validation = 'For validation'; // AO-03 Step 4: every new entry starts For validation
    await c.query("SELECT pg_advisory_xact_lock(hashtext('qms_roa:ref_no'))");
    const { rows: [m] } = await c.query("SELECT coalesce(max(substring(ref_no from 4)::int), 0) AS n FROM qms_roa");
    const ref = `RO-${String(m.n + 1).padStart(3, '0')}`;
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(
      `INSERT INTO qms_roa (ref_no, ${cols.join(',')}, created_by) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(',')}, $${cols.length + 2}) RETURNING id`,
      [ref, ...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_ROA_CREATED', entity: 'qms_roa', entityId: row.id, target: ref, next: b, ip: clientIp(req) });
    return { id: row.id, ref_no: ref };
  });
  res.status(201).json(out);
}));

r.patch('/roa/:id', ah(async (req, res) => {
  const cfg = await config();
  await tx(async c => {
    const before = await roaFor(c, req.user, cfg, req.params.id, true);
    const allowed = roaPermissions(req.user, before);
    if (!allowed.length) throw forbidden();
    const sent = Object.keys(req.body ?? {}).filter(k => k in ROA_SPEC);
    const refused = sent.filter(k => !allowed.includes(k));
    if (refused.length) throw forbidden('Risk Owners can update only the action status and completion dates. Other changes go through the Document Controller.');
    const b = await cleanRoa(c, req.body, cfg, { partial: true });
    const after = { ...before, ...b };
    if (!after.issue && !after.risk_desc && !after.opp_desc) throw bad('Enter the issue, a risk or an opportunity.');
    const d = diff(before, after, Object.keys(b));
    if (!d) return;
    const cols = Object.keys(d.next);
    await c.query(`UPDATE qms_roa SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map(k => d.next[k]), req.user.id, before.id]);
    const action = 'validation' in d.next ? (after.validation === 'Dropped' ? 'QMS_ROA_DROPPED' : 'QMS_ROA_VALIDATION') : 'QMS_ROA_UPDATED';
    await writeAudit(c, req.user, { action, entity: 'qms_roa', entityId: before.id, target: before.ref_no, ...d, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

// Link an SIR opened in the SIR and Action Tracker (e.g. "RTAP not effective", AO-03 Step 15).
async function linkSir(c, req, table, entity, id, fetchRow) {
  const b = clean(req.body, { action_id: { type: 'uuid', required: true, label: 'SIR' } });
  const row = await fetchRow(c);
  const { rows: [a] } = await c.query('SELECT id, ref_no, kind FROM qms_actions WHERE id = $1', [b.action_id]);
  if (!a) throw bad('Unknown SIR.');
  if (a.kind !== 'SIR') throw bad('Only an SIR can be linked.');
  await c.query(`UPDATE ${table} SET sir_action_id = $1, updated_by = $2, updated_at = now() WHERE id = $3`, [a.id, req.user.id, id]);
  await writeAudit(c, req.user, { action: 'QMS_SIR_LINKED', entity, entityId: id, target: row.ref_no ?? row.law?.slice(0, 80),
    prev: { sir_action_id: row.sir_action_id }, next: { sir_action_id: a.id }, details: `Linked ${a.ref_no}`, ip: clientIp(req) });
}
r.post('/roa/:id/link-sir', requireRole(...ROA_EDITORS, 'qms'), ah(async (req, res) => {
  const cfg = await config();
  await tx(c => linkSir(c, req, 'qms_roa', 'qms_roa', req.params.id, c2 => roaFor(c2, req.user, cfg, req.params.id, true)));
  res.json({ ok: true });
}));

/* =====================================================================
   Compliance obligations (F01), quarterly evaluations, catch-up plan (F03)
   ===================================================================== */
const OBL_SQL = `SELECT o.*, s.name AS section_name, x.ref_no AS roa_ref, x.comp_status AS roa_comp_status, a.ref_no AS sir_ref,
    e.year AS e_year, e.quarter AS e_quarter, e.status AS e_status, e.details AS e_details, e.evaluated_on AS e_on, eu.full_name AS e_by
  FROM qms_obligations o LEFT JOIN sections s ON s.code = o.section_code LEFT JOIN qms_roa x ON x.id = o.roa_id
  LEFT JOIN qms_actions a ON a.id = o.sir_action_id
  LEFT JOIN LATERAL (SELECT * FROM qms_obligation_evaluations ev WHERE ev.obligation_id = o.id
                     ORDER BY ev.year DESC, ev.quarter DESC, ev.recorded_at DESC LIMIT 1) e ON true
  LEFT JOIN users eu ON eu.id = e.recorded_by`;
function decorateObligation(o, today) {
  const latest = o.e_status ? { year: o.e_year, quarter: o.e_quarter, status: o.e_status, details: o.e_details, evaluated_on: o.e_on, by: o.e_by } : null;
  const { e_year, e_quarter, e_status, e_details, e_on, e_by, ...rest } = o;
  return { ...rest, latest, flags: obligationFlags({ ...rest, latest }, today) };
}
const complianceVisible = (user, cfg) => READ_ALL.includes(user.role) || isFocal(user, cfg)
  ? { where: '', params: [] } : { where: 'WHERE o.section_code = $1', params: [user.section_code ?? '__none__'] };
async function obligationFor(c, user, cfg, id, lock = false) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
  const { rows: [o] } = await c.query(`SELECT * FROM qms_obligations WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!o) throw notFound();
  if (!(READ_ALL.includes(user.role) || isFocal(user, cfg)) && o.section_code !== user.section_code) throw notFound();
  return o;
}
const maintainCompliance = async req => { const cfg = await config(); if (!canMaintainCompliance(req.user, cfg)) throw forbidden(); return cfg; };
async function cleanObligation(c, body, partial) {
  const b = clean(body, OBLIGATION_SPEC, { partial });
  if ('section_code' in b) { b.section_code = b.section_code ? b.section_code.toUpperCase() : null; await checkSection(c, b.section_code); }
  if (b.roa_id && !(await c.query('SELECT 1 FROM qms_roa WHERE id = $1', [b.roa_id])).rowCount) throw bad('Unknown ROA entry.');
  return b;
}

r.get('/obligations', ah(async (req, res) => {
  const cfg = await config(); const today = todayISO();
  const v = complianceVisible(req.user, cfg);
  const rows = (await query(`${OBL_SQL} ${v.where} ORDER BY o.seq`, v.params)).rows.map(o => decorateObligation(o, today));
  const q = quarterOf(today);
  const active = rows.filter(o => o.active);
  const st = k => active.filter(o => o.latest?.year === q.year && o.latest?.quarter === q.quarter && o.latest.status === k).length;
  res.json({
    today, quarter: q, rows, canEdit: canMaintainCompliance(req.user, cfg), canLinkSir: canMaintainCompliance(req.user, cfg) || req.user.role === 'qms',
    summary: { active: active.length, F: st('F'), P: st('P'), NC: st('NC'), NA: st('N/A'), notEvaluated: active.filter(o => o.flags.some(f => f.startsWith('Not yet evaluated'))).length,
      flagged: active.filter(o => o.flags.length).length },
  });
}));

r.get('/obligations/:id', ah(async (req, res) => {
  const cfg = await config();
  await obligationFor({ query }, req.user, cfg, req.params.id);
  const { rows: [o] } = await query(`${OBL_SQL} WHERE o.id = $1`, [req.params.id]);
  const { rows: evaluations } = await query(`SELECT e.*, u.full_name AS recorded_by_name FROM qms_obligation_evaluations e JOIN users u ON u.id = e.recorded_by
    WHERE e.obligation_id = $1 ORDER BY e.year DESC, e.quarter DESC, e.recorded_at DESC`, [o.id]);
  const { rows: licenses } = await query('SELECT id, license_no, title, expiry_date, superseded_by FROM qms_licenses WHERE obligation_id = $1 ORDER BY expiry_date DESC NULLS LAST', [o.id]);
  res.json({ ...decorateObligation(o, todayISO()), evaluations, licenses, editable: canMaintainCompliance(req.user, cfg), history: await historyOf('qms_obligation', o.id) });
}));

r.post('/obligations', ah(async (req, res) => {
  await maintainCompliance(req);
  const out = await tx(async c => {
    const b = await cleanObligation(c, req.body, false);
    const { rows: [m] } = await c.query('SELECT coalesce(max(seq), 0) + 1 AS n FROM qms_obligations');
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(
      `INSERT INTO qms_obligations (seq, ${cols.join(',')}, created_by) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(',')}, $${cols.length + 2}) RETURNING id`,
      [m.n, ...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_OBLIGATION_CREATED', entity: 'qms_obligation', entityId: row.id, target: b.law.slice(0, 80), next: b, ip: clientIp(req) });
    return { id: row.id };
  });
  res.status(201).json(out);
}));

r.patch('/obligations/:id', ah(async (req, res) => {
  const cfg = await maintainCompliance(req);
  await tx(async c => {
    const before = await obligationFor(c, req.user, cfg, req.params.id, true);
    const b = await cleanObligation(c, req.body, true);
    const d = diff(before, { ...before, ...b }, Object.keys(b));
    if (!d) return;
    const cols = Object.keys(d.next);
    await c.query(`UPDATE qms_obligations SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map(k => d.next[k]), req.user.id, before.id]);
    await writeAudit(c, req.user, { action: 'QMS_OBLIGATION_UPDATED', entity: 'qms_obligation', entityId: before.id, target: before.law.slice(0, 80), ...d, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

// AO-04 Step 5: quarterly evaluation. Each evaluation is kept; the latest one is the current status.
r.post('/obligations/:id/evaluations', ah(async (req, res) => {
  const cfg = await maintainCompliance(req);
  const b = clean(req.body, EVALUATION_SPEC);
  if (b.evaluated_on > todayISO()) throw bad('The evaluation date cannot be in the future.');
  const q = quarterOf(b.evaluated_on);
  await tx(async c => {
    const o = await obligationFor(c, req.user, cfg, req.params.id, true);
    if (!o.active) throw bad('This obligation is inactive.');
    const { rows: [e] } = await c.query(`INSERT INTO qms_obligation_evaluations (obligation_id, year, quarter, status, details, evaluated_on, recorded_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [o.id, q.year, q.quarter, b.status, b.details ?? '', b.evaluated_on, req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_OBLIGATION_EVALUATED', entity: 'qms_obligation', entityId: o.id, target: o.law.slice(0, 80),
      next: { quarter: `Q${q.quarter} ${q.year}`, status: b.status, details: b.details ?? '', evaluated_on: b.evaluated_on, evaluation_id: e.id }, ip: clientIp(req) });
  });
  res.status(201).json({ ok: true });
}));

r.post('/obligations/:id/link-sir', ah(async (req, res) => {
  const cfg = await config();
  if (!(canMaintainCompliance(req.user, cfg) || req.user.role === 'qms')) throw forbidden();
  await tx(c => linkSir(c, req, 'qms_obligations', 'qms_obligation', req.params.id, c2 => obligationFor(c2, req.user, cfg, req.params.id, true)));
  res.json({ ok: true });
}));

/* =====================================================================
   Licenses and permits (F02)
   ===================================================================== */
const LIC_SQL = `SELECT l.*, s.name AS section_name, o.law AS obligation_law, n.license_no AS superseded_by_no, p.license_no AS previous_no
  FROM qms_licenses l LEFT JOIN sections s ON s.code = l.section_code LEFT JOIN qms_obligations o ON o.id = l.obligation_id
  LEFT JOIN qms_licenses n ON n.id = l.superseded_by LEFT JOIN qms_licenses p ON p.id = l.previous_id`;
const decorateLicense = (l, today, dueDays) => ({ ...l, renewal_date: renewalDate(l), status: licenseStatus(l, today, dueDays) });
const dueDaysOf = cfg => { const n = Number(cfg.settings.QMS_LICENSE_DUE_DAYS); return Number.isInteger(n) && n >= 0 && n <= 365 ? n : 30; };
async function licenseFor(c, user, cfg, id, lock = false) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
  const { rows: [l] } = await c.query(`SELECT * FROM qms_licenses WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!l) throw notFound();
  if (!(READ_ALL.includes(user.role) || isFocal(user, cfg)) && l.section_code !== user.section_code) throw notFound();
  return l;
}
async function cleanLicense(c, body, partial) {
  const b = clean(body, LICENSE_SPEC, { partial });
  if ('section_code' in b) { b.section_code = b.section_code ? b.section_code.toUpperCase() : null; await checkSection(c, b.section_code); }
  if (b.obligation_id && !(await c.query('SELECT 1 FROM qms_obligations WHERE id = $1', [b.obligation_id])).rowCount) throw bad('Unknown compliance obligation.');
  if (b.date_issued && b.expiry_date && b.expiry_date < b.date_issued) throw bad('The expiry date cannot be earlier than the date issued.');
  if ('lead_months' in b && b.lead_months == null) b.lead_months = 1;
  return b;
}
async function insertLicense(c, user, b, extra = {}) {
  const v = { ...b, ...extra };
  const cols = Object.keys(v);
  const { rows: [row] } = await c.query(
    `INSERT INTO qms_licenses (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`,
    [...cols.map(k => v[k]), user.id]);
  return row.id;
}

r.get('/licenses', ah(async (req, res) => {
  const cfg = await config(); const today = todayISO();
  const v = READ_ALL.includes(req.user.role) || isFocal(req.user, cfg) ? { where: '', params: [] } : { where: 'WHERE l.section_code = $1', params: [req.user.section_code ?? '__none__'] };
  const rows = (await query(`${LIC_SQL} ${v.where} ORDER BY l.expiry_date NULLS LAST, l.title`, v.params)).rows.map(l => decorateLicense(l, today, dueDaysOf(cfg)));
  const current = rows.filter(l => l.status !== 'Superseded');
  const n = s => current.filter(l => l.status === s).length;
  res.json({ today, rows, canEdit: canMaintainCompliance(req.user, cfg), dueDays: dueDaysOf(cfg),
    summary: { current: current.length, valid: n('Valid'), due: n('Renewal due'), overdue: n('Renewal overdue'), filed: n('Filed, awaiting new license'),
      expired: n('Expired'), noExpiry: n('No expiry'), attention: current.filter(l => LICENSE_ATTENTION.has(l.status)).length } });
}));

r.get('/licenses/:id', ah(async (req, res) => {
  const cfg = await config();
  await licenseFor({ query }, req.user, cfg, req.params.id);
  const { rows: [l] } = await query(`${LIC_SQL} WHERE l.id = $1`, [req.params.id]);
  res.json({ ...decorateLicense(l, todayISO(), dueDaysOf(cfg)), editable: canMaintainCompliance(req.user, cfg) && !l.superseded_by, history: await historyOf('qms_license', l.id) });
}));

r.post('/licenses', ah(async (req, res) => {
  await maintainCompliance(req);
  const id = await tx(async c => {
    const b = await cleanLicense(c, req.body, false);
    const id = await insertLicense(c, req.user, b);
    await writeAudit(c, req.user, { action: 'QMS_LICENSE_CREATED', entity: 'qms_license', entityId: id, target: `${b.title}${b.license_no ? ` (${b.license_no})` : ''}`, next: b, ip: clientIp(req) });
    return id;
  });
  res.status(201).json({ id });
}));

r.patch('/licenses/:id', ah(async (req, res) => {
  const cfg = await maintainCompliance(req);
  await tx(async c => {
    const before = await licenseFor(c, req.user, cfg, req.params.id, true);
    if (before.superseded_by) throw bad('This license was superseded by a newer one; it can no longer be changed.');
    const b = await cleanLicense(c, req.body, true);
    const after = { ...before, ...b };
    if (after.date_issued && after.expiry_date && after.expiry_date < after.date_issued) throw bad('The expiry date cannot be earlier than the date issued.');
    const d = diff(before, after, Object.keys(b));
    if (!d) return;
    const cols = Object.keys(d.next);
    await c.query(`UPDATE qms_licenses SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map(k => d.next[k]), req.user.id, before.id]);
    await writeAudit(c, req.user, { action: 'QMS_LICENSE_UPDATED', entity: 'qms_license', entityId: before.id, target: before.title, ...d, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

// The renewed license arrived: record it as a new row; the old one is kept and marked superseded.
r.post('/licenses/:id/renew', ah(async (req, res) => {
  const cfg = await maintainCompliance(req);
  const id = await tx(async c => {
    const old = await licenseFor(c, req.user, cfg, req.params.id, true);
    if (old.superseded_by) throw bad('This license was already renewed.');
    const b = await cleanLicense(c, { title: old.title, agency: old.agency, section_code: old.section_code, obligation_id: old.obligation_id,
      lead_months: old.lead_months, ...req.body }, false);
    if (!b.expiry_date && !b.date_issued) throw bad('Enter the date issued and the expiry date of the new license.');
    const id = await insertLicense(c, req.user, b, { previous_id: old.id });
    await c.query('UPDATE qms_licenses SET superseded_by = $1, updated_by = $2, updated_at = now() WHERE id = $3', [id, req.user.id, old.id]);
    await writeAudit(c, req.user, { action: 'QMS_LICENSE_RENEWED', entity: 'qms_license', entityId: old.id, target: old.title,
      prev: { license_no: old.license_no, expiry_date: old.expiry_date }, next: { license_no: b.license_no ?? '', expiry_date: b.expiry_date ?? null, new_license_id: id }, ip: clientIp(req) });
    await writeAudit(c, req.user, { action: 'QMS_LICENSE_CREATED', entity: 'qms_license', entityId: id, target: `${b.title}${b.license_no ? ` (${b.license_no})` : ''}`,
      next: b, details: `Renewal of ${old.license_no || old.title}`, ip: clientIp(req) });
    return id;
  });
  res.status(201).json({ id });
}));

/* =====================================================================
   Attention counts for the menu badge and the QMS dashboard
   ===================================================================== */
export async function registersAttention(user) {
  const cfg = await config(); const today = todayISO();
  const out = { roaFlagged: 0, roaOverdueActions: 0, obligationsNC: 0, obligationsFlagged: 0, licensesAttention: 0, mine: 0 };
  const seeAll = READ_ALL.includes(user.role) || isFocal(user, cfg);
  const roa = (await query(`SELECT * FROM qms_roa ${seeAll ? '' : 'WHERE owner_section = $1'}`, seeAll ? [] : [user.section_code ?? '__none__'])).rows
    .map(x => ({ ...x, calc: roaCalc(x, today) }));
  out.roaFlagged = roa.filter(x => x.calc.flags.length).length;
  out.roaOverdueActions = roa.filter(x => x.calc.flags.includes('RTAP overdue') || x.calc.flags.includes('Opp. action overdue')).length;
  const v = seeAll ? { where: '', params: [] } : { where: 'WHERE o.section_code = $1', params: [user.section_code ?? '__none__'] };
  const obl = (await query(`${OBL_SQL} ${v.where}`, v.params)).rows.map(o => decorateObligation(o, today)).filter(o => o.active);
  out.obligationsNC = obl.filter(o => o.latest?.status === 'NC').length;
  out.obligationsFlagged = obl.filter(o => o.flags.length).length;
  const lic = (await query(`SELECT * FROM qms_licenses ${seeAll ? '' : 'WHERE section_code = $1'}`, seeAll ? [] : [user.section_code ?? '__none__'])).rows;
  out.licensesAttention = lic.filter(l => LICENSE_ATTENTION.has(licenseStatus(l, today, dueDaysOf(cfg)))).length;
  // Short summary for the QMS dashboard and the quarterly report (current state, as of today)
  const live = roa.filter(x => x.validation !== 'Dropped');
  const rated = k => live.filter(x => x.calc.rating === k).length;
  const cur = lic.map(l => licenseStatus(l, today, dueDaysOf(cfg))).filter(st => st !== 'Superseded');
  const q = quarterOf(today);
  const inQ = obl.filter(o => o.latest?.year === q.year && o.latest?.quarter === q.quarter);
  out.summary = {
    asOf: today,
    roa: { entries: live.length, forValidation: live.filter(x => x.validation === 'For validation').length, high: rated('High'), moderate: rated('Moderate'), low: rated('Low'),
      flagged: out.roaFlagged, overdueActions: out.roaOverdueActions,
      opportunitiesPursued: live.filter(x => x.opp_decision === 'Pursue').length },
    compliance: { quarter: `Q${q.quarter} ${q.year}`, active: obl.length, F: inQ.filter(o => o.latest.status === 'F').length, P: inQ.filter(o => o.latest.status === 'P').length,
      NC: inQ.filter(o => o.latest.status === 'NC').length, NA: inQ.filter(o => o.latest.status === 'N/A').length, notEvaluated: obl.length - inQ.length,
      catchupOverdue: obl.filter(o => o.flags.includes('Catch-up plan overdue')).length, sirNeeded: obl.filter(o => o.flags.includes('SIR needed')).length },
    licenses: { current: cur.length, due: cur.filter(st => st === 'Renewal due').length, overdue: cur.filter(st => st === 'Renewal overdue').length,
      filed: cur.filter(st => st === 'Filed, awaiting new license').length, expired: cur.filter(st => st === 'Expired').length },
  };
  // What this person is expected to act on (menu badge)
  if (user.role === 'owner') out.mine += out.roaOverdueActions;
  if (ROA_EDITORS.includes(user.role)) out.mine += roa.filter(x => x.calc.flags.some(f => f === 'Report to COH' || f === 'RTAP overdue')).length;
  if (canMaintainCompliance(user, cfg)) out.mine += out.licensesAttention + obl.filter(o => o.flags.some(f => f === 'SIR needed' || f === 'Catch-up plan needed')).length;
  return out;
}

export default r;
