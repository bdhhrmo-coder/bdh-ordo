// QMS Phase 4 (v1.9.0): Calibration Master List and Schedule (AO-14F01) and Provider Register and Performance
// Evaluation (AO-13F01). Mounted at /api/qms/registers. Access (plan decisions C1 and P1):
//   Calibration: the Engineering focal person (setting QMS_CALIBRATION_FOCAL) and the Document Controller (admin) add,
//     edit and retire equipment and correct records; a section head records calibration results and the follow-up of
//     out-of-calibration results for equipment of their own section. Admin, HRMU, QMS Coordinator and AO/COH view all.
//   Providers: the Compliance Focal Person (QMS_COMPLIANCE_FOCAL) and the Document Controller keep the register
//     (AO-13 Step 4); the end-user unit head evaluates providers of their own section (Step 8). The HRMU encoder views.
//   SIRs are opened by the Coordinator/ Document Controller/ HRMU in the SIR tracker and linked here.
// Nothing is deleted: equipment is retired, providers become inactive, calibration records and evaluations stay.
import { Router } from 'express';
import { diff, writeAudit } from '../audit.js';
import { clientIp, requireRole } from '../auth.js';
import { ah, bad, clean, forbidden, notFound, toCSV } from '../common.js';
import { CAL_ACTION_SPEC, CAL_LISTS, CALIBRATION_SPEC, calSummary, EQUIPMENT_SPEC, equipmentCalc, OUT } from '../calibration.js';
import { query, tx } from '../db.js';
import { CRITERIA, EVALUATION_SPEC, evalRating, evalTotal, PROVIDER_SPEC, providerCalc, providerSummary } from '../providers.js';
import { config, todayISO } from '../workdays.js';
import { isFocal as isComplianceFocal } from './qmsRegisters.js';

const r = Router();
r.use(requireRole('admin', 'hrmo', 'qms', 'viewer', 'owner'));

const READ_ALL = ['admin', 'hrmo', 'qms', 'viewer'];
const SIR_LINKERS = ['admin', 'qms', 'hrmo'];
const list = v => String(v ?? '').split('|').map(s => s.trim().toLowerCase()).filter(Boolean);
export const isCalFocal = (user, cfg) => list(cfg.settings.QMS_CALIBRATION_FOCAL).includes(user.username.toLowerCase());
const canManageCal = (user, cfg) => user.role === 'admin' || isCalFocal(user, cfg);
const canManageProv = (user, cfg) => user.role === 'admin' || isComplianceFocal(user, cfg);
const ownSection = (user, row) => user.role === 'owner' && !!row?.section_code && row.section_code === user.section_code;
const historyOf = (entity, id) => query(
  'SELECT ts, username, role, action, prev, next, details FROM audit_log WHERE entity = $1 AND entity_id = $2 ORDER BY id DESC', [entity, id]).then(x => x.rows);
const isId = id => /^[0-9a-f-]{36}$/i.test(id);
async function checkSection(c, code) {
  if (code && !(await c.query('SELECT 1 FROM sections WHERE code = $1', [code])).rowCount) throw bad('Unknown section.');
}
const notFuture = (d, label) => { if (d && d > todayISO()) throw bad(`${label} cannot be in the future.`); };
async function sirOf(c, actionId) {
  const { rows: [a] } = await c.query('SELECT id, ref_no, kind FROM qms_actions WHERE id = $1', [actionId]);
  if (!a) throw bad('Unknown SIR.');
  if (a.kind !== 'SIR') throw bad('Only an SIR can be linked.');
  return a;
}
const sendCsv = (res, name, rows) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send('\ufeff' + toCSV(rows));
};

/* =====================================================================
   Calibration Master List (AO-14F01)
   ===================================================================== */
const EQ_SQL = `SELECT e.*, s.name AS section_name, uu.full_name AS updated_by_name FROM qms_equipment e
  LEFT JOIN sections s ON s.code = e.section_code LEFT JOIN users uu ON uu.id = e.updated_by`;
const CAL_SQL = `SELECT k.*, a.ref_no AS sir_ref, u.full_name AS recorded_by_name FROM qms_calibrations k
  LEFT JOIN qms_actions a ON a.id = k.sir_action_id LEFT JOIN users u ON u.id = k.created_by`;
const seeAllCal = (user, cfg) => READ_ALL.includes(user.role) || isCalFocal(user, cfg);

async function loadEquipment(user, cfg, id = null) {
  const today = todayISO();
  const all = seeAllCal(user, cfg);
  const where = [], params = [];
  if (id) { params.push(id); where.push(`e.id = $${params.length}`); }
  if (!all) { params.push(user.section_code ?? '__none__'); where.push(`e.section_code = $${params.length}`); }
  const eq = (await query(`${EQ_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.equipment_no`, params)).rows;
  if (!eq.length) return [];
  const recs = (await query(`${CAL_SQL} WHERE k.equipment_id = ANY($1) ORDER BY k.done_on, k.created_at`, [eq.map(e => e.id)])).rows;
  return eq.map(e => {
    const mine = recs.filter(k => k.equipment_id === e.id);
    return { ...e, records: mine, calc: equipmentCalc(e, mine, today) };
  });
}
async function equipmentFor(c, user, cfg, id, lock = false) {
  if (!isId(id)) throw notFound();
  const { rows: [e] } = await c.query(`SELECT * FROM qms_equipment WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!e || (!seeAllCal(user, cfg) && e.section_code !== user.section_code)) throw notFound();
  return e;
}
const canRecord = (user, cfg, e) => !e.retired_on && (canManageCal(user, cfg) || ownSection(user, e));
const eqTarget = e => `${e.equipment_no} · ${e.equipment}`.slice(0, 120);

r.get('/equipment', ah(async (req, res) => {
  const cfg = await config();
  const rows = (await loadEquipment(req.user, cfg)).map(({ records, ...e }) => e);
  res.json({ today: todayISO(), rows, summary: calSummary(rows), lists: CAL_LISTS, canManage: canManageCal(req.user, cfg),
    canLinkSir: SIR_LINKERS.includes(req.user.role) });
}));

r.get('/equipment.csv', ah(async (req, res) => {
  const cfg = await config();
  if (!seeAllCal(req.user, cfg)) throw forbidden();
  const rows = await loadEquipment(req.user, cfg);
  const head = ['Equipment no.', 'Equipment', 'Brand/ model', 'Serial no.', 'Unit/ location', 'Section', 'Clinical use? (Y/N)', 'Type of check', 'Interval (months)',
    'Last calibrated/ verified', 'Next due', 'Status', 'Result', 'Calibrated by (provider)', 'Certificate no.', 'Action if out of calibration', 'SIR', 'Remarks', 'Flags'];
  sendCsv(res, 'AO-14F01-Calibration.csv', [head, ...rows.map(e => {
    const l = e.calc.last;
    return [e.equipment_no, e.equipment, e.brand_model, e.serial_no, e.location, e.section_code, e.clinical_use, e.check_type, e.interval_months,
      e.calc.lastOn, e.calc.nextDue, e.calc.status, l?.result, l?.provider, l?.certificate_no, l?.action, l?.sir_ref, e.remarks, e.calc.flags.join('; ')];
  })]);
}));

r.get('/equipment/:id', ah(async (req, res) => {
  const cfg = await config();
  await equipmentFor({ query }, req.user, cfg, req.params.id);
  const [e] = await loadEquipment(req.user, cfg, req.params.id);
  res.json({ ...e, records: [...e.records].reverse(), canEdit: canManageCal(req.user, cfg) && !e.retired_on, canRecord: canRecord(req.user, cfg, e),
    history: await historyOf('qms_equipment', e.id) });
}));

const uniqueNo = async (c, no, except = null) => {
  if ((await c.query('SELECT 1 FROM qms_equipment WHERE lower(equipment_no) = lower($1) AND id IS DISTINCT FROM $2', [no, except])).rowCount)
    throw bad(`Equipment no. ${no} is already in the list.`);
};

r.post('/equipment', ah(async (req, res) => {
  const cfg = await config();
  if (!canManageCal(req.user, cfg)) throw forbidden('Only the Engineering focal person and the Document Controller add equipment (AO-14 Step 1).');
  const out = await tx(async c => {
    const b = clean(req.body, EQUIPMENT_SPEC);
    b.section_code = b.section_code ? b.section_code.toUpperCase() : null;
    await checkSection(c, b.section_code);
    await uniqueNo(c, b.equipment_no);
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(`INSERT INTO qms_equipment (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`,
      [...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_EQUIPMENT_ADDED', entity: 'qms_equipment', entityId: row.id, target: eqTarget(b), next: b, ip: clientIp(req) });
    return { id: row.id };
  });
  res.status(201).json(out);
}));

r.patch('/equipment/:id', ah(async (req, res) => {
  const cfg = await config();
  if (!canManageCal(req.user, cfg)) throw forbidden('Only the Engineering focal person and the Document Controller edit the equipment list.');
  await tx(async c => {
    const before = await equipmentFor(c, req.user, cfg, req.params.id, true);
    if (before.retired_on) throw bad('This equipment is retired.');
    const b = clean(req.body, EQUIPMENT_SPEC, { partial: true });
    if ('section_code' in b) { b.section_code = b.section_code ? b.section_code.toUpperCase() : null; await checkSection(c, b.section_code); }
    if (b.equipment_no) await uniqueNo(c, b.equipment_no, before.id);
    const d = diff(before, { ...before, ...b }, Object.keys(b));
    if (!d) return;
    const cols = Object.keys(d.next);
    await c.query(`UPDATE qms_equipment SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map(k => d.next[k]), req.user.id, before.id]);
    await writeAudit(c, req.user, { action: 'QMS_EQUIPMENT_UPDATED', entity: 'qms_equipment', entityId: before.id, target: eqTarget({ ...before, ...b }), prev: d.prev, next: d.next, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

r.post('/equipment/:id/retire', ah(async (req, res) => {
  const cfg = await config();
  if (!canManageCal(req.user, cfg)) throw forbidden();
  const b = clean(req.body, { retired_on: { type: 'date', label: 'Date retired', required: true }, retired_reason: { type: 'text', label: 'Reason', required: true, max: 300 } });
  notFuture(b.retired_on, 'The date retired');
  await tx(async c => {
    const e = await equipmentFor(c, req.user, cfg, req.params.id, true);
    if (e.retired_on) throw bad('Already retired.');
    await c.query('UPDATE qms_equipment SET retired_on = $1, retired_reason = $2, updated_by = $3, updated_at = now() WHERE id = $4', [b.retired_on, b.retired_reason, req.user.id, e.id]);
    await writeAudit(c, req.user, { action: 'QMS_EQUIPMENT_RETIRED', entity: 'qms_equipment', entityId: e.id, target: eqTarget(e), next: b, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

r.post('/equipment/:id/calibrations', ah(async (req, res) => {
  const cfg = await config();
  const out = await tx(async c => {
    const e = await equipmentFor(c, req.user, cfg, req.params.id, true);
    if (!canRecord(req.user, cfg, e)) throw forbidden('Only the head of this equipment\'s section, the Engineering focal person and the Document Controller record results.');
    const b = { ...clean(req.body, CALIBRATION_SPEC), ...clean(req.body, CAL_ACTION_SPEC, { partial: true }) };
    notFuture(b.done_on, 'The date calibrated');
    if (b.result !== OUT && (b.action || b.patients_may_be_affected)) throw bad('The action fields are for out-of-calibration results only.');
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(
      `INSERT INTO qms_calibrations (equipment_id, ${cols.join(',')}, created_by) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(',')}, $${cols.length + 2}) RETURNING id`,
      [e.id, ...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: b.result === OUT ? 'QMS_OUT_OF_CALIBRATION' : 'QMS_CALIBRATION_RECORDED', entity: 'qms_equipment', entityId: e.id,
      target: eqTarget(e), next: { calibration_id: row.id, ...b }, ip: clientIp(req) });
    return { id: row.id };
  });
  res.status(201).json(out);
}));

// Follow-up of an out-of-calibration result (section head or managers), or correction of a record (managers, with reason).
r.patch('/calibrations/:id', ah(async (req, res) => {
  const cfg = await config();
  if (!isId(req.params.id)) throw notFound();
  await tx(async c => {
    const { rows: [k] } = await c.query('SELECT * FROM qms_calibrations WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!k) throw notFound();
    const e = await equipmentFor(c, req.user, cfg, k.equipment_id);
    if (!canRecord(req.user, cfg, e)) throw forbidden();
    const act = clean(req.body, CAL_ACTION_SPEC, { partial: true });
    const fix = clean(req.body, CALIBRATION_SPEC, { partial: true });
    const fixes = diff(k, { ...k, ...fix }, Object.keys(fix));
    let reason = '';
    if (fixes) {
      if (!canManageCal(req.user, cfg)) throw forbidden('Only the Engineering focal person and the Document Controller correct a recorded result.');
      reason = String(req.body?.change_reason ?? '').trim();
      if (!reason) throw bad('Give the reason for correcting this record.');
      notFuture(fix.done_on, 'The date calibrated');
    }
    const after = { ...k, ...fix, ...act };
    if (after.result !== OUT && (after.action || after.patients_may_be_affected)) throw bad('The action fields are for out-of-calibration results only.');
    const d = diff(k, after, [...Object.keys(fix), ...Object.keys(act)]);
    if (!d) return;
    const cols = Object.keys(d.next);
    await c.query(`UPDATE qms_calibrations SET ${cols.map((x, i) => `${x} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map(x => d.next[x]), req.user.id, k.id]);
    await writeAudit(c, req.user, { action: fixes ? 'QMS_CALIBRATION_CORRECTED' : 'QMS_CALIBRATION_ACTION', entity: 'qms_equipment', entityId: e.id, target: eqTarget(e),
      prev: { calibration_id: k.id, ...d.prev }, next: { calibration_id: k.id, ...d.next }, details: reason, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

r.post('/calibrations/:id/link-sir', requireRole(...SIR_LINKERS), ah(async (req, res) => {
  const cfg = await config();
  const b = clean(req.body, { action_id: { type: 'uuid', required: true, label: 'SIR' } });
  if (!isId(req.params.id)) throw notFound();
  await tx(async c => {
    const { rows: [k] } = await c.query('SELECT * FROM qms_calibrations WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!k) throw notFound();
    const e = await equipmentFor(c, req.user, cfg, k.equipment_id);
    const a = await sirOf(c, b.action_id);
    await c.query('UPDATE qms_calibrations SET sir_action_id = $1, updated_by = $2, updated_at = now() WHERE id = $3', [a.id, req.user.id, k.id]);
    await writeAudit(c, req.user, { action: 'QMS_SIR_LINKED', entity: 'qms_equipment', entityId: e.id, target: eqTarget(e),
      prev: { calibration_id: k.id, sir_action_id: k.sir_action_id }, next: { calibration_id: k.id, sir_action_id: a.id }, details: `Linked ${a.ref_no}`, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* =====================================================================
   Provider Register (AO-13F01)
   ===================================================================== */
const PROV_SQL = `SELECT p.*, s.name AS section_name, uu.full_name AS updated_by_name FROM qms_providers p
  LEFT JOIN sections s ON s.code = p.section_code LEFT JOIN users uu ON uu.id = p.updated_by`;
const EVAL_SQL = `SELECT v.*, a.ref_no AS sir_ref, u.full_name AS evaluated_by_name FROM qms_provider_evaluations v
  LEFT JOIN qms_actions a ON a.id = v.sir_action_id LEFT JOIN users u ON u.id = v.created_by`;
const seeAllProv = (user, cfg) => READ_ALL.includes(user.role) || isComplianceFocal(user, cfg);
const withScore = v => ({ ...v, total: evalTotal(v), rating: evalRating(v) });

async function loadProviders(user, cfg, id = null) {
  const today = todayISO();
  const where = [], params = [];
  if (id) { params.push(id); where.push(`p.id = $${params.length}`); }
  if (!seeAllProv(user, cfg)) { params.push(user.section_code ?? '__none__'); where.push(`p.section_code = $${params.length}`); }
  const ps = (await query(`${PROV_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY lower(p.name)`, params)).rows;
  if (!ps.length) return [];
  const evs = (await query(`${EVAL_SQL} WHERE v.provider_id = ANY($1) ORDER BY v.evaluated_on, v.created_at`, [ps.map(p => p.id)])).rows.map(withScore);
  return ps.map(p => {
    const mine = evs.filter(v => v.provider_id === p.id);
    return { ...p, evaluations: mine, calc: providerCalc(p, mine, today) };
  });
}
async function providerFor(c, user, cfg, id, lock = false) {
  if (!isId(id)) throw notFound();
  const { rows: [p] } = await c.query(`SELECT * FROM qms_providers WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!p || (!seeAllProv(user, cfg) && p.section_code !== user.section_code)) throw notFound();
  return p;
}
const canEvaluate = (user, cfg, p) => p.active && (canManageProv(user, cfg) || ownSection(user, p));
const provTarget = p => `${p.name} · ${p.product_service}`.slice(0, 120);

r.get('/providers', ah(async (req, res) => {
  const cfg = await config();
  const rows = (await loadProviders(req.user, cfg)).map(({ evaluations, ...p }) => p);
  res.json({ today: todayISO(), rows, summary: providerSummary(rows), criteria: CRITERIA, canManage: canManageProv(req.user, cfg),
    canLinkSir: SIR_LINKERS.includes(req.user.role) });
}));

r.get('/providers.csv', ah(async (req, res) => {
  const cfg = await config();
  if (!seeAllProv(req.user, cfg)) throw forbidden();
  const rows = await loadProviders(req.user, cfg);
  const head = ['Provider name', 'Product or service provided', 'End-user unit', 'Section', 'Critical? (Y/N)', 'Contract/ PO no.', 'Contract end', 'Regulatory documents valid? (Y/N)',
    'Evaluation period', 'Quality/ conformity', 'Timeliness', 'Documents', 'Responsiveness', 'Safety and regulatory', 'Total', 'Rating', 'Next evaluation due',
    'Problems noted/ SIR/ action', 'Evaluated by/ date', 'Active', 'Flags'];
  sendCsv(res, 'AO-13F01-Providers.csv', [head, ...rows.map(p => {
    const v = p.calc.last;
    return [p.name, p.product_service, p.end_user_unit, p.section_code, p.critical ? 'Y' : 'N', p.contract_no, p.contract_end, p.reg_docs_valid, v?.period,
      v?.quality, v?.timeliness, v?.documents, v?.responsiveness, v?.safety, v?.total, v?.rating, p.calc.nextText,
      [v?.problems, v?.sir_ref].filter(Boolean).join(' · '), v ? `${v.evaluated_by_name ?? ''} ${v.evaluated_on}` : '', p.active ? 'Y' : 'N', p.calc.flags.join('; ')];
  })]);
}));

r.get('/providers/:id', ah(async (req, res) => {
  const cfg = await config();
  await providerFor({ query }, req.user, cfg, req.params.id);
  const [p] = await loadProviders(req.user, cfg, req.params.id);
  res.json({ ...p, evaluations: [...p.evaluations].reverse(), canEdit: canManageProv(req.user, cfg), canEvaluate: canEvaluate(req.user, cfg, p),
    history: await historyOf('qms_provider', p.id) });
}));

r.post('/providers', ah(async (req, res) => {
  const cfg = await config();
  if (!canManageProv(req.user, cfg)) throw forbidden('Only the Compliance Focal Person and the Document Controller register providers (AO-13 Step 4).');
  const out = await tx(async c => {
    const b = clean(req.body, PROVIDER_SPEC);
    b.section_code = b.section_code ? b.section_code.toUpperCase() : null;
    await checkSection(c, b.section_code);
    const reg = clean(req.body, { registered_on: { type: 'date', label: 'Date registered' } }).registered_on;
    if (reg) { notFuture(reg, 'The date registered'); b.registered_on = reg; }   // else today (AO-13 Step 4)
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(`INSERT INTO qms_providers (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`,
      [...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_PROVIDER_ADDED', entity: 'qms_provider', entityId: row.id, target: provTarget(b), next: b, ip: clientIp(req) });
    return { id: row.id };
  });
  res.status(201).json(out);
}));

r.patch('/providers/:id', ah(async (req, res) => {
  const cfg = await config();
  if (!canManageProv(req.user, cfg)) throw forbidden('Only the Compliance Focal Person and the Document Controller edit the register.');
  await tx(async c => {
    const before = await providerFor(c, req.user, cfg, req.params.id, true);
    const b = clean(req.body, { ...PROVIDER_SPEC, active: { type: 'bool', label: 'Active' } }, { partial: true });
    if ('section_code' in b) { b.section_code = b.section_code ? b.section_code.toUpperCase() : null; await checkSection(c, b.section_code); }
    const d = diff(before, { ...before, ...b }, Object.keys(b));
    if (!d) return;
    const cols = Object.keys(d.next);
    await c.query(`UPDATE qms_providers SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map(k => d.next[k]), req.user.id, before.id]);
    await writeAudit(c, req.user, { action: 'active' in d.next ? (d.next.active ? 'QMS_PROVIDER_REACTIVATED' : 'QMS_PROVIDER_INACTIVATED') : 'QMS_PROVIDER_UPDATED',
      entity: 'qms_provider', entityId: before.id, target: provTarget({ ...before, ...b }), prev: d.prev, next: d.next, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

r.post('/providers/:id/evaluations', ah(async (req, res) => {
  const cfg = await config();
  const out = await tx(async c => {
    const p = await providerFor(c, req.user, cfg, req.params.id, true);
    if (!canEvaluate(req.user, cfg, p)) throw forbidden('Only the end-user unit head, the Compliance Focal Person and the Document Controller evaluate this provider.');
    const b = clean(req.body, EVALUATION_SPEC);
    notFuture(b.evaluated_on, 'The date evaluated');
    const rating = evalRating(b);
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(
      `INSERT INTO qms_provider_evaluations (provider_id, ${cols.join(',')}, created_by) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(',')}, $${cols.length + 2}) RETURNING id`,
      [p.id, ...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_PROVIDER_EVALUATED', entity: 'qms_provider', entityId: p.id, target: provTarget(p),
      next: { evaluation_id: row.id, ...b, total: evalTotal(b), rating }, ip: clientIp(req) });
    return { id: row.id, total: evalTotal(b), rating };
  });
  res.status(201).json(out);
}));

r.post('/evaluations/:id/link-sir', requireRole(...SIR_LINKERS), ah(async (req, res) => {
  const cfg = await config();
  const b = clean(req.body, { action_id: { type: 'uuid', required: true, label: 'SIR' } });
  if (!isId(req.params.id)) throw notFound();
  await tx(async c => {
    const { rows: [v] } = await c.query('SELECT * FROM qms_provider_evaluations WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!v) throw notFound();
    const p = await providerFor(c, req.user, cfg, v.provider_id);
    const a = await sirOf(c, b.action_id);
    await c.query('UPDATE qms_provider_evaluations SET sir_action_id = $1 WHERE id = $2', [a.id, v.id]);
    await writeAudit(c, req.user, { action: 'QMS_SIR_LINKED', entity: 'qms_provider', entityId: p.id, target: provTarget(p),
      prev: { evaluation_id: v.id, sir_action_id: v.sir_action_id }, next: { evaluation_id: v.id, sir_action_id: a.id }, details: `Linked ${a.ref_no}`, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* =====================================================================
   Counts for the QMS dashboard, menu badge and quarterly report (definitions 1.4)
   ===================================================================== */
export async function p4Attention(user) {
  const cfg = await config();
  const eq = (await loadEquipment(user, cfg)).map(({ records, ...e }) => e);
  const pv = (await loadProviders(user, cfg)).map(({ evaluations, ...p }) => p);
  const cal = calSummary(eq), prov = providerSummary(pv);
  const out = {
    calAttention: cal.dueSoon + cal.overdue + cal.doNotUse,
    providersBelow: prov.improve + prov.notAcceptable,
    summary: { calibration: cal, providers: prov },
    mine: 0,
  };
  // What this person must act on (menu badge)
  if (canManageCal(user, cfg)) out.mine += cal.overdue + cal.doNotUse + eq.filter(e => e.calc.flags.includes('Check effect on earlier results')).length;
  else if (user.role === 'owner') out.mine += eq.filter(e => e.section_code === user.section_code && (['Overdue', 'Do not use'].includes(e.calc.status) || e.calc.flags.includes('Check effect on earlier results'))).length;
  if (canManageProv(user, cfg)) out.mine += prov.evaluationDue + prov.docsNotValid;
  else if (user.role === 'owner') out.mine += pv.filter(p => p.section_code === user.section_code && p.calc.flags.includes('Evaluation due')).length;
  return out;
}

export default r;
