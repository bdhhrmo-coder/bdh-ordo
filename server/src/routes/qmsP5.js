// QMS Phase 5 (v1.10.0): Monitoring of Audit Findings (AO-08F06) and Competence Matrix (AO-15F01, to be AO-05F01).
// Mounted at /api/qms/registers. Access (plan decisions A1 and C1):
//   Audit findings: the Lead, Internal Audit and internal auditors (setting QMS_AUDITORS) and the Document Controller
//     (admin) record findings and verify them (Completed/ Escalated), never for their own section. The head of the
//     responsible section enters the action taken and target date. Admin, HRMU, QMS Coordinator, viewers and auditors
//     see all findings; a section head sees their own section's.
//   Competence: personal data (RA 10173). HRMU (hrmo) keeps the matrix and pastes the monthly staff list; a section
//     head sees and assesses only their own section's staff. Everyone else sees counts by section only. The audit
//     trail records which fields changed, never names or values; values are kept in qms_personnel_history.
// Nothing is deleted.
import { Router } from 'express';
import { diff, writeAudit } from '../audit.js';
import { clientIp, requireRole } from '../auth.js';
import { AUDITEE_SPEC, areaScores, CLAUSES, findingCalc, findingNo, FINDING_SPEC, findingSummary, NC, STATUS_LABEL, summaryMatrix, TYPE_LABEL, TYPES, VERIFY_SPEC } from '../auditFindings.js';
import { ah, bad, clean, forbidden, notFound, toCSV } from '../common.js';
import { ASSESS_SPEC, competenceBySection, competenceSummary, parseStaffList, PERSON_SPEC, personCalc, REQUIREMENT_SPEC, requirementCalc } from '../competence.js';
import { query, tx } from '../db.js';
import { nextNumber } from '../numbering.js';
import { config, todayISO } from '../workdays.js';

const r = Router();
r.use(requireRole('admin', 'hrmo', 'qms', 'viewer', 'owner'));

const READ_ALL = ['admin', 'hrmo', 'qms', 'viewer'];
const SIR_LINKERS = ['admin', 'qms', 'hrmo'];
const list = v => String(v ?? '').split('|').map(s => s.trim()).filter(Boolean);
export const isAuditor = (user, cfg) => list(cfg.settings.QMS_AUDITORS).map(s => s.toLowerCase()).includes(user.username.toLowerCase());
export const auditAreas = cfg => list(cfg.settings.QMS_AUDIT_AREAS);
const canRecordFindings = (user, cfg) => user.role === 'admin' || isAuditor(user, cfg);
const ownSection = (user, row) => user.role === 'owner' && !!row?.section_code && row.section_code === user.section_code;
const isId = id => /^[0-9a-f-]{36}$/i.test(id);
const notFuture = (d, label) => { if (d && d > todayISO()) throw bad(`${label} cannot be in the future.`); };
async function checkSection(c, code) {
  if (!code || !(await c.query('SELECT 1 FROM sections WHERE code = $1', [code])).rowCount) throw bad('Unknown section.');
}
const sendCsv = (res, name, rows) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send('\ufeff' + toCSV(rows));
};
const setCols = (c, table, id, next, userId) => {
  const cols = Object.keys(next);
  return c.query(`UPDATE ${table} SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
    [...cols.map(k => next[k]), userId, id]);
};

/* =====================================================================
   Monitoring of Audit Findings (AO-08F06)
   ===================================================================== */
const F_SQL = `SELECT f.*, s.name AS section_name, a.ref_no AS sir_ref, v.full_name AS verified_by_name, uu.full_name AS updated_by_name
  FROM qms_audit_findings f LEFT JOIN sections s ON s.code = f.section_code LEFT JOIN qms_actions a ON a.id = f.sir_action_id
  LEFT JOIN users v ON v.id = f.verified_by LEFT JOIN users uu ON uu.id = f.updated_by`;
const seeAllFindings = (user, cfg) => READ_ALL.includes(user.role) || isAuditor(user, cfg);

async function loadFindings(user, cfg, id = null) {
  const today = todayISO();
  const where = [], params = [];
  if (id) { params.push(id); where.push(`f.id = $${params.length}`); }
  if (!seeAllFindings(user, cfg)) { params.push(user.section_code ?? '__none__'); where.push(`f.section_code = $${params.length}`); }
  const rows = (await query(`${F_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY f.audit_date DESC, f.finding_no DESC`, params)).rows;
  return rows.map(f => ({ ...f, calc: findingCalc(f, today) }));
}
async function findingFor(c, user, cfg, id, lock = false) {
  if (!isId(id)) throw notFound();
  const { rows: [f] } = await c.query(`SELECT * FROM qms_audit_findings WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!f || (!seeAllFindings(user, cfg) && f.section_code !== user.section_code)) throw notFound();
  return f;
}
const fTarget = f => `${f.finding_no} · ${f.type} · ${f.area}`.slice(0, 120);
const canVerify = (user, cfg, f) => canRecordFindings(user, cfg) && f.type !== 'PO' && !(user.section_code && user.section_code === f.section_code);
const canAct = (user, cfg, f) => f.type !== 'PO' && f.status !== 'C' && (canRecordFindings(user, cfg) || ownSection(user, f));

async function checkFinding(cfg, b) {
  if ('area' in b && !auditAreas(cfg).includes(b.area)) throw bad('Choose an audit area from the list (setting QMS_AUDIT_AREAS).');
}

r.get('/findings', ah(async (req, res) => {
  const cfg = await config();
  const rows = await loadFindings(req.user, cfg);
  const years = [...new Set(rows.map(f => Number(f.audit_date.slice(0, 4))))].sort((a, b) => b - a);
  const year = Number(req.query.year) || years[0] || Number(todayISO().slice(0, 4));
  const ofYear = rows.filter(f => f.audit_date.startsWith(String(year)));
  const areas = auditAreas(cfg);
  res.json({ today: todayISO(), year, years, rows, summary: findingSummary(rows),
    matrix: summaryMatrix(ofYear, areas, CLAUSES), areaScores: areaScores(rows, year, areas),
    lists: { types: TYPES, typeLabel: TYPE_LABEL, statusLabel: STATUS_LABEL, clauses: CLAUSES, areas },
    canRecord: canRecordFindings(req.user, cfg), canLinkSir: SIR_LINKERS.includes(req.user.role) || isAuditor(req.user, cfg) });
}));

r.get('/findings.csv', ah(async (req, res) => {
  const cfg = await config();
  if (!seeAllFindings(req.user, cfg)) throw forbidden();
  const rows = await loadFindings(req.user, cfg);
  const head = ['No.', 'Audit', 'Audit finding statement', 'Type', 'Clause (ISO 9001:2026)', 'Area/ process/ function', 'Responsible function', 'Audit date', 'Auditors',
    'Action taken (auditee)', 'Target completion date', 'Status', 'Verified by', 'Date verified', 'SIR', 'Remarks', 'Flags'];
  sendCsv(res, 'AO-08F06-Audit-findings.csv', [head, ...rows.map(f => [f.finding_no, f.audit_title, f.statement, f.type, f.clause, f.area, f.section_name ?? f.section_code,
    f.audit_date, f.auditors, f.action_taken, f.target_date, f.type === 'PO' ? '' : f.status, f.verified_by_name, f.verified_on, f.sir_ref, f.remarks, f.calc.flags.join('; ')])]);
}));

r.get('/findings/:id', ah(async (req, res) => {
  const cfg = await config();
  await findingFor({ query }, req.user, cfg, req.params.id);
  const [f] = await loadFindings(req.user, cfg, req.params.id);
  const history = (await query('SELECT ts, username, role, action, prev, next, details FROM audit_log WHERE entity = $1 AND entity_id = $2 ORDER BY id DESC', ['qms_audit_finding', f.id])).rows;
  res.json({ ...f, canEdit: canRecordFindings(req.user, cfg), canAct: canAct(req.user, cfg, f), canVerify: canVerify(req.user, cfg, f),
    canLinkSir: SIR_LINKERS.includes(req.user.role) || isAuditor(req.user, cfg), history });
}));

r.post('/findings', ah(async (req, res) => {
  const cfg = await config();
  if (!canRecordFindings(req.user, cfg)) throw forbidden('Only the internal auditors (setting QMS_AUDITORS) and the Document Controller record audit findings (AO-08 Step 13).');
  const out = await tx(async c => {
    const b = { ...clean(req.body, FINDING_SPEC), ...clean(req.body, AUDITEE_SPEC, { partial: true }) };
    b.section_code = b.section_code.toUpperCase();
    await checkSection(c, b.section_code);
    await checkFinding(cfg, b);
    notFuture(b.audit_date, 'The audit date');
    if (b.type === 'PO') { b.status = 'C'; delete b.target_date; delete b.action_taken; }   // positive findings need no action
    const year = Number(b.audit_date.slice(0, 4));
    const no = findingNo(year, await nextNumber(c, 'AF', year));
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(
      `INSERT INTO qms_audit_findings (finding_no, ${cols.join(',')}, created_by) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(',')}, $${cols.length + 2}) RETURNING id`,
      [no, ...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_FINDING_RECORDED', entity: 'qms_audit_finding', entityId: row.id, target: fTarget({ ...b, finding_no: no }), next: b, ip: clientIp(req) });
    return { id: row.id, finding_no: no };
  });
  res.status(201).json(out);
}));

// Auditors correct the finding; the auditee (or an auditor on their behalf) enters the action taken and target date.
r.patch('/findings/:id', ah(async (req, res) => {
  const cfg = await config();
  await tx(async c => {
    const before = await findingFor(c, req.user, cfg, req.params.id, true);
    const fix = clean(req.body, FINDING_SPEC, { partial: true });
    const act = clean(req.body, AUDITEE_SPEC, { partial: true });
    if (Object.keys(fix).length && !canRecordFindings(req.user, cfg)) throw forbidden('Only the internal auditors and the Document Controller correct a finding.');
    if (Object.keys(act).length && !canAct(req.user, cfg, before)) throw forbidden(before.status === 'C' ? 'This finding is completed.' : 'Only the head of the responsible section and the auditors enter the action.');
    if ('section_code' in fix) { fix.section_code = fix.section_code.toUpperCase(); await checkSection(c, fix.section_code); }
    await checkFinding(cfg, fix);
    notFuture(fix.audit_date, 'The audit date');
    if (fix.audit_date && fix.audit_date.slice(0, 4) !== before.finding_no.slice(3, 7)) throw bad('The audit date must stay in the year of the finding no.');
    if (fix.type === 'PO' && before.type !== 'PO' && before.status !== 'C') fix.status = 'C';
    const d = diff(before, { ...before, ...fix, ...act }, [...Object.keys(fix), ...Object.keys(act)]);
    if (!d) return;
    await setCols(c, 'qms_audit_findings', before.id, d.next, req.user.id);
    await writeAudit(c, req.user, { action: Object.keys(fix).length ? 'QMS_FINDING_CORRECTED' : 'QMS_FINDING_ACTION', entity: 'qms_audit_finding', entityId: before.id,
      target: fTarget({ ...before, ...fix }), prev: d.prev, next: d.next, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

// Completed / Escalated / back to On-going: an auditor, never for their own section (decisions A1, A2).
r.post('/findings/:id/verify', ah(async (req, res) => {
  const cfg = await config();
  const b = clean(req.body, VERIFY_SPEC);
  await tx(async c => {
    const f = await findingFor(c, req.user, cfg, req.params.id, true);
    if (f.type === 'PO') throw bad('A positive finding needs no action.');
    if (!canRecordFindings(req.user, cfg)) throw forbidden('Only the internal auditors and the Document Controller verify findings.');
    if (!canVerify(req.user, cfg, f)) throw forbidden('An auditor does not verify a finding of their own section.');
    if (b.status === 'C' && f.type !== 'OFI' && !f.action_taken.trim()) throw bad('The action taken must be entered before the finding is completed.');
    const next = { status: b.status, verified_by: b.status === 'OG' ? null : req.user.id, verified_on: b.status === 'OG' ? null : todayISO() };
    if (req.body && 'remarks' in req.body) next.remarks = b.remarks;
    const d = diff(f, { ...f, ...next }, Object.keys(next));
    if (!d) return;
    await setCols(c, 'qms_audit_findings', f.id, d.next, req.user.id);
    await writeAudit(c, req.user, { action: { C: 'QMS_FINDING_COMPLETED', E: 'QMS_FINDING_ESCALATED', OG: 'QMS_FINDING_REOPENED' }[b.status], entity: 'qms_audit_finding',
      entityId: f.id, target: fTarget(f), prev: d.prev, next: d.next, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

r.post('/findings/:id/link-sir', ah(async (req, res) => {
  const cfg = await config();
  if (!(SIR_LINKERS.includes(req.user.role) || isAuditor(req.user, cfg))) throw forbidden();
  const b = clean(req.body, { action_id: { type: 'uuid', required: true, label: 'SIR' } });
  await tx(async c => {
    const f = await findingFor(c, req.user, cfg, req.params.id, true);
    if (!NC.has(f.type)) throw bad('Only a nonconformity (MaNC or MiNC) is linked to an SIR.');
    const { rows: [a] } = await c.query('SELECT id, ref_no, kind FROM qms_actions WHERE id = $1', [b.action_id]);
    if (!a) throw bad('Unknown SIR.');
    if (a.kind !== 'SIR') throw bad('Only an SIR can be linked.');
    await c.query('UPDATE qms_audit_findings SET sir_action_id = $1, updated_by = $2, updated_at = now() WHERE id = $3', [a.id, req.user.id, f.id]);
    await writeAudit(c, req.user, { action: 'QMS_SIR_LINKED', entity: 'qms_audit_finding', entityId: f.id, target: fTarget(f),
      prev: { sir_action_id: f.sir_action_id }, next: { sir_action_id: a.id }, details: `Linked ${a.ref_no}`, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* =====================================================================
   Competence Matrix (AO-15F01)
   ===================================================================== */
const isHR = user => user.role === 'hrmo';
const seesNames = user => isHR(user) || user.role === 'owner';   // owner: own section only
const P_SQL = `SELECT p.*, s.name AS section_name, cb.full_name AS checked_by_name FROM qms_personnel p
  LEFT JOIN sections s ON s.code = p.section_code LEFT JOIN users cb ON cb.id = p.checked_by`;
const R_SQL = `SELECT q.*, s.name AS section_name FROM qms_competence_requirements q LEFT JOIN sections s ON s.code = q.section_code`;
const PERSON_COLS = [...Object.keys(PERSON_SPEC), ...Object.keys(ASSESS_SPEC), 'active'];
const snap = (p, keys = PERSON_COLS) => Object.fromEntries(keys.map(k => [k, p[k] ?? null]));

async function allPersonnel(sectionCode = null) {
  const today = todayISO();
  const rows = (await query(`${P_SQL} ${sectionCode ? 'WHERE p.section_code = $1' : ''} ORDER BY p.section_code, lower(p.name)`, sectionCode ? [sectionCode] : [])).rows;
  return rows.map(p => ({ ...p, calc: personCalc(p, today) }));
}
async function loadRequirements() {
  const today = todayISO();
  return (await query(`${R_SQL} ORDER BY q.section_code, lower(q.position)`)).rows.map(q => ({ ...q, calc: requirementCalc(q, today) }));
}
async function personFor(c, user, id, lock = false) {
  if (!isId(id)) throw notFound();
  const { rows: [p] } = await c.query(`SELECT * FROM qms_personnel WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!p || !(isHR(user) || ownSection(user, p))) throw notFound();
  return p;
}
async function writeHistory(c, user, id, how, prev, next) {
  await c.query('INSERT INTO qms_personnel_history (personnel_id, changed_by, how, prev, next) VALUES ($1, $2, $3, $4, $5)',
    [id, user.id, how, prev ? JSON.stringify(prev) : null, next ? JSON.stringify(next) : null]);
}
// Audit trail: which fields changed, never their values (RA 10173).
const fieldsOnly = keys => Object.fromEntries(keys.map(k => [k, '(changed)']));

r.get('/competence', ah(async (req, res) => {
  const u = req.user;
  const all = await allPersonnel();
  const requirements = await loadRequirements();
  const out = { today: todayISO(), summary: competenceSummary(all), bySection: competenceBySection(all), requirements,
    requirementsReviewDue: requirements.filter(q => q.active && q.calc.flags.length).length,
    canManage: isHR(u), canEditRequirements: isHR(u) || u.role === 'owner', seesNames: seesNames(u) };
  if (isHR(u)) out.rows = all;
  else if (u.role === 'owner') {
    out.rows = all.filter(p => p.section_code === u.section_code);
    out.summary = competenceSummary(out.rows);
    out.bySection = competenceBySection(out.rows);
  }
  res.json(out);
}));

r.get('/competence.csv', ah(async (req, res) => {
  if (!isHR(req.user)) throw forbidden('The Competence Matrix holds personal data; only HRMU exports it.');
  const rows = await allPersonnel();
  const head = ['Employee No.', 'Name', 'Position', 'Unit', 'License expiry', 'License status', 'Meets education? (Y/N)', 'Meets training? (Y/N)', 'Meets experience? (Y/N)',
    'Critical competencies current? (Y/N)', 'Orientation date', 'Last awareness refresher', 'Refresher due', 'Competence gap?', 'Gap description', 'Action', 'Target date',
    'Effectiveness result', 'Date checked', 'Checked by', 'Active', 'Flags'];
  sendCsv(res, 'AO-15F01-Competence-matrix.csv', [head, ...rows.map(p => [p.employee_no, p.name, p.position, p.section_code, p.license_expiry, p.calc.license,
    p.meets_education, p.meets_training, p.meets_experience, p.critical_current, p.oriented_on, p.refresher_on, p.calc.refresherDue, p.calc.gap, p.gap_description,
    p.action, p.target_date, p.effectiveness, p.checked_on, p.checked_by_name, p.active ? 'Y' : 'N', p.calc.flags.join('; ')])]);
}));

r.get('/competence/personnel/:id', ah(async (req, res) => {
  await personFor({ query }, req.user, req.params.id);
  const today = todayISO();
  const p = (await query(`${P_SQL} WHERE p.id = $1`, [req.params.id])).rows[0];
  const reqs = (await query(`${R_SQL} WHERE q.active AND q.section_code = $1 AND lower(q.position) = lower($2)`, [p.section_code, p.position])).rows;
  const history = (await query(`SELECT h.changed_at, h.how, h.prev, h.next, u.full_name AS changed_by_name FROM qms_personnel_history h
    JOIN users u ON u.id = h.changed_by WHERE h.personnel_id = $1 ORDER BY h.id DESC`, [p.id])).rows;
  res.json({ ...p, calc: personCalc(p, today), requirement: reqs[0] ? { ...reqs[0], calc: requirementCalc(reqs[0], today) } : null,
    canEdit: isHR(req.user), canAssess: p.active && (isHR(req.user) || ownSection(req.user, p)), history });
}));

function checkAssess(next) {
  notFuture(next.checked_on, 'The date checked');
  if (next.effectiveness && !next.checked_on) throw bad('Give the date the effectiveness was checked.');
}

r.post('/competence/personnel', ah(async (req, res) => {
  if (!isHR(req.user)) throw forbidden('Only HRMU adds personnel to the Competence Matrix.');
  const out = await tx(async c => {
    const b = { ...clean(req.body, PERSON_SPEC), ...clean(req.body, ASSESS_SPEC, { partial: true }) };
    b.section_code = b.section_code.toUpperCase();
    await checkSection(c, b.section_code);
    if ((await c.query('SELECT 1 FROM qms_personnel WHERE lower(employee_no) = lower($1)', [b.employee_no])).rowCount) throw bad(`Employee No. ${b.employee_no} is already in the matrix.`);
    checkAssess(b);
    if (b.effectiveness) b.checked_by = req.user.id;
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(`INSERT INTO qms_personnel (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`,
      [...cols.map(k => b[k]), req.user.id]);
    await writeHistory(c, req.user, row.id, 'Added', null, snap(b, Object.keys(b)));
    await writeAudit(c, req.user, { action: 'QMS_PERSONNEL_ADDED', entity: 'qms_personnel', entityId: row.id, target: b.employee_no, next: fieldsOnly(cols), ip: clientIp(req) });
    return { id: row.id };
  });
  res.status(201).json(out);
}));

r.patch('/competence/personnel/:id', ah(async (req, res) => {
  await tx(async c => {
    const before = await personFor(c, req.user, req.params.id, true);
    const hr = isHR(req.user);
    const info = hr ? clean(req.body, { ...PERSON_SPEC, active: { type: 'bool', label: 'Active' } }, { partial: true }) : {};
    if (!hr && Object.keys(PERSON_SPEC).concat('active').some(k => k in (req.body ?? {}))) throw forbidden('Only HRMU changes the personal details, license and orientation dates.');
    const assess = clean(req.body, ASSESS_SPEC, { partial: true });
    if (!before.active && Object.keys(assess).length && !hr) throw bad('This person is no longer on the staff list.');
    if ('section_code' in info) { info.section_code = info.section_code.toUpperCase(); await checkSection(c, info.section_code); }
    if (info.employee_no && (await c.query('SELECT 1 FROM qms_personnel WHERE lower(employee_no) = lower($1) AND id <> $2', [info.employee_no, before.id])).rowCount)
      throw bad(`Employee No. ${info.employee_no} is already in the matrix.`);
    const after = { ...before, ...info, ...assess };
    checkAssess(after);
    if ('effectiveness' in assess || 'checked_on' in assess) after.checked_by = after.effectiveness || after.checked_on ? req.user.id : null;
    const keys = [...Object.keys(info), ...Object.keys(assess), ...('checked_by' in after && after.checked_by !== before.checked_by ? ['checked_by'] : [])];
    const d = diff(before, after, keys);
    if (!d) return;
    await setCols(c, 'qms_personnel', before.id, d.next, req.user.id);
    const how = Object.keys(info).length ? ('active' in d.next ? (d.next.active ? 'Reactivated' : 'Inactivated') : 'Updated') : 'Assessed';
    await writeHistory(c, req.user, before.id, how, d.prev, d.next);
    await writeAudit(c, req.user, { action: `QMS_PERSONNEL_${how.toUpperCase()}`, entity: 'qms_personnel', entityId: before.id, target: after.employee_no,
      next: fieldsOnly(Object.keys(d.next)), ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* ---------- Monthly staff list from the Kaagapay export (decision C2): preview, then apply ---------- */
const TRACKED = ['name', 'position', 'section_code', 'license_expiry'];
async function staffPlan(c, text) {
  const parsed = parseStaffList(text);
  const errors = [...parsed.errors];
  const codes = new Set((await c.query('SELECT code FROM sections')).rows.map(x => x.code));
  for (const row of parsed.rows) if (!codes.has(row.section_code)) errors.push(`${row.employee_no}: unknown section "${row.section_code}".`);
  const existing = (await c.query('SELECT * FROM qms_personnel')).rows;
  const byNo = new Map(existing.map(p => [p.employee_no.toLowerCase(), p]));
  const keys = parsed.hasLicenseColumn ? TRACKED : TRACKED.filter(k => k !== 'license_expiry');
  const added = [], changed = [], reactivated = [], unchanged = [];
  for (const row of parsed.rows) {
    const p = byNo.get(row.employee_no.toLowerCase());
    if (!p) { added.push(row); continue; }
    const d = diff(p, { ...p, ...row }, keys);
    if (!p.active) reactivated.push({ id: p.id, employee_no: p.employee_no, name: row.name, changes: d?.next ?? {} });
    else if (d) changed.push({ id: p.id, employee_no: p.employee_no, name: row.name, prev: d.prev, next: d.next });
    else unchanged.push(p.employee_no);
  }
  const listed = new Set(parsed.rows.map(x => x.employee_no.toLowerCase()));
  const inactivated = existing.filter(p => p.active && !listed.has(p.employee_no.toLowerCase())).map(p => ({ id: p.id, employee_no: p.employee_no, name: p.name, section_code: p.section_code }));
  return { errors, added, changed, reactivated, inactivated, unchanged: unchanged.length, hasLicenseColumn: !!parsed.hasLicenseColumn };
}

r.post('/competence/staff-list/preview', ah(async (req, res) => {
  if (!isHR(req.user)) throw forbidden();
  res.json(await staffPlan({ query: (...a) => query(...a) }, req.body?.text));
}));

r.post('/competence/staff-list/apply', ah(async (req, res) => {
  if (!isHR(req.user)) throw forbidden();
  const out = await tx(async c => {
    const plan = await staffPlan(c, req.body?.text);
    if (plan.errors.length) throw bad(`Fix the staff list first: ${plan.errors.slice(0, 5).join(' ')}`);
    if (!plan.added.length && !plan.changed.length && !plan.reactivated.length && !plan.inactivated.length) return { ...plan, applied: true };
    if (plan.inactivated.length && !plan.added.length && !plan.changed.length && plan.unchanged === 0 && !plan.reactivated.length) throw bad('The list would mark everyone inactive. Check that the right list was pasted.');
    for (const row of plan.added) {
      const cols = Object.keys(row).filter(k => row[k] !== undefined);
      const { rows: [x] } = await c.query(`INSERT INTO qms_personnel (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`,
        [...cols.map(k => row[k]), req.user.id]);
      await writeHistory(c, req.user, x.id, 'Staff list', null, row);
    }
    for (const ch of plan.changed) { await setCols(c, 'qms_personnel', ch.id, ch.next, req.user.id); await writeHistory(c, req.user, ch.id, 'Staff list', ch.prev, ch.next); }
    for (const ch of plan.reactivated) {
      await setCols(c, 'qms_personnel', ch.id, { ...ch.changes, active: true }, req.user.id);
      await writeHistory(c, req.user, ch.id, 'Staff list', { active: false }, { ...ch.changes, active: true });
    }
    for (const p of plan.inactivated) { await setCols(c, 'qms_personnel', p.id, { active: false }, req.user.id); await writeHistory(c, req.user, p.id, 'Staff list', { active: true }, { active: false }); }
    await writeAudit(c, req.user, { action: 'QMS_STAFF_LIST_APPLIED', entity: 'qms_personnel', target: 'Competence Matrix staff list',
      details: `Added ${plan.added.length}, changed ${plan.changed.length}, back on the list ${plan.reactivated.length}, no longer on the list ${plan.inactivated.length}`, ip: clientIp(req) });
    return { ...plan, applied: true };
  });
  res.json({ added: out.added.length, changed: out.changed.length, reactivated: out.reactivated.length, inactivated: out.inactivated.length, unchanged: out.unchanged });
}));

/* ---------- Position requirements (F01 Requirements tab): HRMU and the section head ---------- */
const canEditReq = (user, sectionCode) => isHR(user) || (user.role === 'owner' && user.section_code === sectionCode);
const reqTarget = q => `${q.position} · ${q.section_code}`.slice(0, 120);
r.post('/competence/requirements', ah(async (req, res) => {
  const out = await tx(async c => {
    const b = clean(req.body, REQUIREMENT_SPEC);
    b.section_code = b.section_code.toUpperCase();
    if (!canEditReq(req.user, b.section_code)) throw forbidden('HRMU and the head of the section define position requirements (AO-15 Step 1).');
    await checkSection(c, b.section_code);
    notFuture(b.last_reviewed, 'The date last reviewed');
    if ((await c.query('SELECT 1 FROM qms_competence_requirements WHERE lower(position) = lower($1) AND section_code = $2', [b.position, b.section_code])).rowCount)
      throw bad('This position already has requirements for this unit.');
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(`INSERT INTO qms_competence_requirements (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`,
      [...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_REQUIREMENT_ADDED', entity: 'qms_competence_requirement', entityId: row.id, target: reqTarget(b), next: b, ip: clientIp(req) });
    return { id: row.id };
  });
  res.status(201).json(out);
}));

r.patch('/competence/requirements/:id', ah(async (req, res) => {
  if (!isId(req.params.id)) throw notFound();
  await tx(async c => {
    const { rows: [before] } = await c.query('SELECT * FROM qms_competence_requirements WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!before) throw notFound();
    if (!canEditReq(req.user, before.section_code)) throw forbidden('HRMU and the head of the section edit position requirements.');
    const b = clean(req.body, { ...REQUIREMENT_SPEC, active: { type: 'bool', label: 'Active' } }, { partial: true });
    if ('section_code' in b) {
      b.section_code = b.section_code.toUpperCase();
      if (!canEditReq(req.user, b.section_code)) throw forbidden();
      await checkSection(c, b.section_code);
    }
    notFuture(b.last_reviewed, 'The date last reviewed');
    const d = diff(before, { ...before, ...b }, Object.keys(b));
    if (!d) return;
    await setCols(c, 'qms_competence_requirements', before.id, d.next, req.user.id);
    await writeAudit(c, req.user, { action: 'QMS_REQUIREMENT_UPDATED', entity: 'qms_competence_requirement', entityId: before.id, target: reqTarget({ ...before, ...b }),
      prev: d.prev, next: d.next, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* =====================================================================
   Counts for the QMS dashboard, menu badge and quarterly report (definitions 1.5)
   ===================================================================== */
export async function p5Attention(user) {
  const cfg = await config();
  const today = todayISO();
  const findings = await loadFindings(user, cfg);
  let people = await allPersonnel();
  if (user.role === 'owner') people = people.filter(p => p.section_code === user.section_code);
  const fs = findingSummary(findings), cs = competenceSummary(people);
  const year = Number(today.slice(0, 4));
  const out = {
    findingsOpen: fs.open, findingsOverdue: fs.overdue,
    competenceAttention: cs.licenseExpired + cs.gapsOpen,
    summary: { findings: { ...fs, areaScores: areaScores(findings, year, auditAreas(cfg)).filter(a => a.findings) }, competence: { ...cs, bySection: competenceBySection(people) } },
    mine: 0,
  };
  if (canRecordFindings(user, cfg)) out.mine += fs.overdue + fs.sirNeeded;
  if (user.role === 'owner') {
    out.mine += findings.filter(f => f.section_code === user.section_code && f.calc.flags.some(x => x === 'Overdue, escalate' || x === 'No action entered')).length;
    out.mine += people.filter(p => p.calc.flags.some(x => ['Gap, no action yet', 'Past target date', 'Effectiveness check overdue'].includes(x))).length;
  }
  if (isHR(user)) out.mine += cs.licenseExpired + cs.licenseExpiring;
  return out;
}

export default r;
