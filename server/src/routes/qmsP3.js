// QMS Phase 3 (v1.8.0): Quality Objectives and KPI Monitoring (AO-12F01) and the confidential Incident Log (AO-10F02).
// Mounted at /api/qms/registers. Access (approved Dec 21, 2026):
//   KPIs (K1): QMS Coordinator and Document Controller keep the list and may enter results for an owner who submits on paper;
//     a section head enters results and the explanation for their own section's KPIs only; HRMU encoder and AO/COH view.
//   Incidents (I1, I2): only the PSO (setting QMS_INCIDENT_PSO) encodes and updates; PSC members and the COH
//     (QMS_INCIDENT_READERS) read. Everyone else gets counts only. Audit entries for incidents carry the IR No. and the
//     names of the fields changed, never their values (the audit trail is open to more people than the log).
import { Router } from 'express';
import { diff, writeAudit } from '../audit.js';
import { clientIp, requireRole } from '../auth.js';
import { ah, bad, clean, forbidden, notFound, toCSV } from '../common.js';
import { query, tx } from '../db.js';
import { incidentCalc, incidentSummary, INCIDENT_LISTS, INCIDENT_SPEC, RCA } from '../incidents.js';
import { KPI_LISTS, KPI_OWNER_FIELDS, KPI_RESULT_SPEC, KPI_SPEC, kpiCalc, kpiDashboard } from '../kpi.js';
import { nextNumber } from '../numbering.js';
import { config, todayISO } from '../workdays.js';

const r = Router();
r.use(requireRole('admin', 'hrmo', 'qms', 'viewer', 'owner'));

const KPI_MANAGERS = ['admin', 'qms'];
const READ_ALL = ['admin', 'hrmo', 'qms', 'viewer'];
const list = v => String(v ?? '').split('|').map(s => s.trim().toLowerCase()).filter(Boolean);
export const isPSO = (user, cfg) => list(cfg.settings.QMS_INCIDENT_PSO).includes(user.username.toLowerCase());
export const isIncidentReader = (user, cfg) => isPSO(user, cfg) || list(cfg.settings.QMS_INCIDENT_READERS).includes(user.username.toLowerCase());
const historyOf = (entity, id) => query(
  'SELECT ts, username, role, action, prev, next, details FROM audit_log WHERE entity = $1 AND entity_id = $2 ORDER BY id DESC', [entity, id]).then(x => x.rows);
const yearOf = v => { const y = Number(v); if (!Number.isInteger(y) || y < 2020 || y > 2100) throw bad('Invalid year.'); return y; };
const NUMS = ['target', 'q1', 'q2', 'q3', 'q4'];
const numify = row => { for (const k of NUMS) if (row[k] != null) row[k] = Number(row[k]); return row; };

/* =====================================================================
   KPI Monitoring (AO-12F01)
   ===================================================================== */
const KPI_SQL = `SELECT k.*, s.name AS section_name, a.ref_no AS sir_ref,
    p.q1 AS p_q1, p.q2 AS p_q2, p.q3 AS p_q3, p.q4 AS p_q4, uu.full_name AS updated_by_name
  FROM qms_kpis k LEFT JOIN sections s ON s.code = k.section_code LEFT JOIN qms_actions a ON a.id = k.sir_action_id
  LEFT JOIN qms_kpis p ON p.id = k.prev_id LEFT JOIN users uu ON uu.id = k.updated_by`;
function decorateKpi(row, today, holidays) {
  const { p_q1, p_q2, p_q3, p_q4, ...k } = numify(row);
  const prior = k.prev_id ? { q1: p_q1, q2: p_q2, q3: p_q3, q4: p_q4 } : null;
  return { ...k, calc: kpiCalc(k, today, holidays, prior) };
}
const kpiVisible = user => READ_ALL.includes(user.role) ? { where: '', params: [] } : { where: 'AND k.section_code = $2', params: [user.section_code ?? '__none__'] };
async function kpiFor(c, user, id, lock = false) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
  const { rows: [k] } = await c.query(`SELECT * FROM qms_kpis WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!k) throw notFound();
  if (!READ_ALL.includes(user.role) && k.section_code !== user.section_code) throw notFound();
  return numify(k);
}
const kpiFields = (user, k) => KPI_MANAGERS.includes(user.role) ? [...Object.keys(KPI_SPEC), ...KPI_OWNER_FIELDS]
  : user.role === 'owner' && k?.section_code && k.section_code === user.section_code ? KPI_OWNER_FIELDS : [];
// AO-12: "Changes to a KPI formula or target need COH approval and are noted in F01."
const APPROVAL_FIELDS = ['kpi', 'definition', 'better', 'target', 'frequency'];

async function loadKpis(user, year) {
  const cfg = await config(); const today = todayISO();
  const v = kpiVisible(user);
  return (await query(`${KPI_SQL} WHERE k.year = $1 ${v.where} ORDER BY k.seq`, [year, ...v.params])).rows.map(k => decorateKpi(k, today, cfg.holidays));
}

r.get('/kpis', ah(async (req, res) => {
  const today = todayISO();
  const year = yearOf(req.query.year ?? today.slice(0, 4));
  const rows = await loadKpis(req.user, year);
  const { rows: years } = await query('SELECT y.year, y.approved_on, (SELECT count(*)::int FROM qms_kpis k WHERE k.year = y.year) AS n FROM qms_kpi_years y ORDER BY y.year DESC');
  res.json({ today, year, years, approved_on: years.find(y => y.year === year)?.approved_on ?? null, rows, dashboard: kpiDashboard(rows),
    lists: KPI_LISTS, canManage: KPI_MANAGERS.includes(req.user.role), ownerFields: KPI_OWNER_FIELDS,
    canLinkSir: ['admin', 'qms', 'hrmo'].includes(req.user.role) });
}));

r.get('/kpis.csv', requireRole(...READ_ALL), ah(async (req, res) => {
  const year = yearOf(req.query.year ?? todayISO().slice(0, 4));
  const rows = await loadKpis(req.user, year);
  const head = ['No.', 'Strategic direction', 'Quality objective/ KPI', 'Definition and formula', 'Data source', 'Unit', 'Indicator owner', 'Section', 'Better when',
    'Target', 'Frequency', 'Q1', 'Q2', 'Q3', 'Q4', 'Latest result', 'Status', 'Quarters below target', 'Review needed', 'Explanation and action', 'SIR', 'Flags'];
  const body = rows.map(k => [k.seq, k.direction, k.kpi, k.definition, k.data_source, k.unit, k.owner_position, k.section_code, k.better, k.target, k.frequency,
    k.q1, k.q2, k.q3, k.q4, k.calc.latest, k.calc.status, k.calc.quartersBelow, k.calc.reviewReasons.join('; '), k.explanation, k.sir_ref, k.calc.flags.join('; ')]);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="AO-12F01-KPI-${year}.csv"`);
  res.send('\ufeff' + toCSV([head, ...body]));
}));

r.get('/kpis/:id', ah(async (req, res) => {
  const cfg = await config();
  await kpiFor({ query }, req.user, req.params.id);
  const { rows: [k] } = await query(`${KPI_SQL} WHERE k.id = $1`, [req.params.id]);
  const { rows: [y] } = await query('SELECT approved_on FROM qms_kpi_years WHERE year = $1', [k.year]);
  res.json({ ...decorateKpi(k, todayISO(), cfg.holidays), approved_on: y?.approved_on ?? null, editable: kpiFields(req.user, k),
    history: await historyOf('qms_kpi', k.id) });
}));

async function checkSection(c, code) {
  if (code && !(await c.query('SELECT 1 FROM sections WHERE code = $1', [code])).rowCount) throw bad('Unknown section.');
}
const ensureYear = (c, year) => c.query('INSERT INTO qms_kpi_years (year) VALUES ($1) ON CONFLICT DO NOTHING', [year]);
/** AO-12 Step 5: a result below target is saved only with the explanation and action. */
function requireExplanation(after) {
  const calc = kpiCalc(after, todayISO());
  if (calc.status === 'Below target' && !String(after.explanation ?? '').trim())
    throw bad('The latest result is below target: enter the explanation and the action (AO-12 Step 5).');
}

r.post('/kpis', requireRole(...KPI_MANAGERS), ah(async (req, res) => {
  const year = yearOf(req.body?.year ?? todayISO().slice(0, 4));
  const out = await tx(async c => {
    const b = { ...clean(req.body, KPI_SPEC), ...clean(req.body, KPI_RESULT_SPEC, { partial: true }) };
    if ('section_code' in b) { b.section_code = b.section_code ? b.section_code.toUpperCase() : null; await checkSection(c, b.section_code); }
    requireExplanation(b);
    await ensureYear(c, year);
    await c.query('SELECT 1 FROM qms_kpi_years WHERE year = $1 FOR UPDATE', [year]);
    const { rows: [m] } = await c.query('SELECT coalesce(max(seq), 0) + 1 AS n FROM qms_kpis WHERE year = $1', [year]);
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(
      `INSERT INTO qms_kpis (year, seq, ${cols.join(',')}, created_by) VALUES ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(',')}, $${cols.length + 3}) RETURNING id`,
      [year, m.n, ...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_KPI_CREATED', entity: 'qms_kpi', entityId: row.id, target: `${year} No. ${m.n} · ${b.kpi.slice(0, 80)}`, next: b, ip: clientIp(req) });
    return { id: row.id, seq: m.n };
  });
  res.status(201).json(out);
}));

r.patch('/kpis/:id', ah(async (req, res) => {
  await tx(async c => {
    const before = await kpiFor(c, req.user, req.params.id, true);
    const allowed = kpiFields(req.user, before);
    if (!allowed.length) throw forbidden();
    const extra = Object.keys(req.body ?? {}).filter(k => !allowed.includes(k) && !['change_reason', 'change_approved_on'].includes(k));
    if (extra.length) throw forbidden(`You may change only the results and the explanation of your section's KPIs.`);
    const b = { ...clean(req.body, KPI_SPEC, { partial: true }), ...clean(req.body, KPI_RESULT_SPEC, { partial: true }) };
    if ('section_code' in b) { b.section_code = b.section_code ? b.section_code.toUpperCase() : null; await checkSection(c, b.section_code); }
    const after = { ...before, ...b };
    const d = diff(before, after, Object.keys(b));
    if (!d) return;
    // Changes to an approved list's formula or target need the reason and the COH approval date (AO-12 Section 5).
    const { rows: [y] } = await c.query('SELECT approved_on FROM qms_kpi_years WHERE year = $1', [before.year]);
    let details = '';
    if (y?.approved_on && APPROVAL_FIELDS.some(k => k in d.next)) {
      const a = clean(req.body, { change_reason: { type: 'text', label: 'Reason for the change', required: true, max: 500 },
        change_approved_on: { type: 'date', label: 'Date the COH approved the change', required: true } });
      if (a.change_approved_on > todayISO()) throw bad('The approval date cannot be in the future.');
      details = `Approved by the COH on ${a.change_approved_on}. Reason: ${a.change_reason}`;
    }
    if (KPI_OWNER_FIELDS.some(k => k in d.next)) requireExplanation(after);
    const cols = Object.keys(d.next);
    await c.query(`UPDATE qms_kpis SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map(k => d.next[k]), req.user.id, before.id]);
    const resultsOnly = cols.every(k => KPI_OWNER_FIELDS.includes(k));
    await writeAudit(c, req.user, { action: resultsOnly ? 'QMS_KPI_RESULT' : 'QMS_KPI_UPDATED', entity: 'qms_kpi', entityId: before.id,
      target: `${before.year} No. ${before.seq} · ${before.kpi.slice(0, 80)}`, ...d, details, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

// AO-12 Step 1: the COH approves the year's list on paper; the Coordinator records the date.
r.post('/kpis/years/:year/approve', requireRole(...KPI_MANAGERS), ah(async (req, res) => {
  const year = yearOf(req.params.year);
  const b = clean(req.body, { approved_on: { type: 'date', label: 'Date approved by the COH', required: true }, note: { type: 'text', label: 'Reason', max: 500 } });
  if (b.approved_on > todayISO()) throw bad('The approval date cannot be in the future.');
  await tx(async c => {
    const { rows: [y] } = await c.query('SELECT * FROM qms_kpi_years WHERE year = $1 FOR UPDATE', [year]);
    if (!y || !(await c.query('SELECT 1 FROM qms_kpis WHERE year = $1', [year])).rowCount) throw bad('Add the KPIs of the year first.');
    if (y.approved_on && !b.note) throw bad('The list was already approved: give the reason for changing the approval date.');
    await c.query('UPDATE qms_kpi_years SET approved_on = $1, recorded_by = $2, recorded_at = now() WHERE year = $3', [b.approved_on, req.user.id, year]);
    await writeAudit(c, req.user, { action: 'QMS_KPI_LIST_APPROVED', entity: 'qms_kpi_year', entityId: null, target: `KPI list ${year}`,
      prev: { approved_on: y.approved_on }, next: { approved_on: b.approved_on }, details: b.note ?? '', ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

// Decision K2: copy last year's list each January. Definitions and targets are copied; results are not.
r.post('/kpis/copy', requireRole(...KPI_MANAGERS), ah(async (req, res) => {
  const from = yearOf(req.body?.from), to = yearOf(req.body?.to);
  if (to !== from + 1) throw bad('Copy a list to the following year only.');
  const n = await tx(async c => {
    await ensureYear(c, to);
    await c.query('SELECT 1 FROM qms_kpi_years WHERE year = $1 FOR UPDATE', [to]);
    if ((await c.query('SELECT 1 FROM qms_kpis WHERE year = $1', [to])).rowCount) throw bad(`The ${to} list already has KPIs.`);
    const { rows } = await c.query('SELECT * FROM qms_kpis WHERE year = $1 AND active ORDER BY seq', [from]);
    if (!rows.length) throw bad(`The ${from} list has no active KPIs.`);
    let seq = 0;
    for (const k of rows) {
      seq++;
      await c.query(`INSERT INTO qms_kpis (year, seq, direction, kpi, definition, data_source, unit, section_code, owner_position, better, target, frequency, remarks, prev_id, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'',$13,$14)`,
        [to, seq, k.direction, k.kpi, k.definition, k.data_source, k.unit, k.section_code, k.owner_position, k.better, k.target, k.frequency, k.id, req.user.id]);
    }
    await writeAudit(c, req.user, { action: 'QMS_KPI_LIST_COPIED', entity: 'qms_kpi_year', entityId: null, target: `KPI list ${to}`,
      next: { from, to, kpis: rows.length }, ip: clientIp(req) });
    return rows.length;
  });
  res.status(201).json({ copied: n });
}));

r.post('/kpis/:id/link-sir', requireRole('admin', 'qms', 'hrmo'), ah(async (req, res) => {
  const b = clean(req.body, { action_id: { type: 'uuid', required: true, label: 'SIR' } });
  await tx(async c => {
    const k = await kpiFor(c, req.user, req.params.id, true);
    const { rows: [a] } = await c.query('SELECT id, ref_no, kind FROM qms_actions WHERE id = $1', [b.action_id]);
    if (!a) throw bad('Unknown SIR.');
    if (a.kind !== 'SIR') throw bad('Only an SIR can be linked.');
    await c.query('UPDATE qms_kpis SET sir_action_id = $1, updated_by = $2, updated_at = now() WHERE id = $3', [a.id, req.user.id, k.id]);
    await writeAudit(c, req.user, { action: 'QMS_SIR_LINKED', entity: 'qms_kpi', entityId: k.id, target: `${k.year} No. ${k.seq} · ${k.kpi.slice(0, 80)}`,
      prev: { sir_action_id: k.sir_action_id }, next: { sir_action_id: a.id }, details: `Linked ${a.ref_no}`, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* =====================================================================
   Incident Log (AO-10F02) — CONFIDENTIAL
   ===================================================================== */
const INC_SQL = `SELECT i.*, a.ref_no AS sir_ref, uu.full_name AS updated_by_name FROM qms_incidents i
  LEFT JOIN qms_actions a ON a.id = i.sir_action_id LEFT JOIN users uu ON uu.id = i.updated_by`;
const decorateInc = (i, today, holidays) => ({ ...i, calc: incidentCalc(i, today, holidays) });
const readerOnly = async req => { const cfg = await config(); if (!isIncidentReader(req.user, cfg)) throw forbidden('The Incident Log is confidential (AO-10): only the PSO, the PSC and the COH can open it.'); return cfg; };
const psoOnly = async req => { const cfg = await config(); if (!isPSO(req.user, cfg)) throw forbidden('Only the Patient Safety Officer encodes and updates the Incident Log.'); return cfg; };
async function incidentFor(c, id, lock = false) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound();
  const { rows: [i] } = await c.query(`SELECT * FROM qms_incidents WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!i) throw notFound();
  return i;
}
/** Field names only: the audit trail must not carry incident details. */
const fieldsOnly = keys => ({ fields: keys.join(', ') });
function checkIncident(after) {
  if (after.occurred_on && after.received_on && after.occurred_on > after.received_on) throw bad('The date of the incident cannot be after the date received.');
  if (after.received_on > todayISO()) throw bad('The date received cannot be in the future.');
  if (after.status === 'Closed' && !after.closed_on) throw bad('Enter the date closed (AO-10 Step 9).');
  if (after.closed_on && after.closed_on < after.received_on) throw bad('The date closed cannot be before the date received.');
  if (after.closed_on && after.status !== 'Closed') throw bad('Set the status to Closed, or leave the date closed blank.');
}

r.get('/incidents', ah(async (req, res) => {
  const cfg = await readerOnly(req); const today = todayISO();
  const year = yearOf(req.query.year ?? today.slice(0, 4));
  const rows = (await query(`${INC_SQL} ORDER BY i.received_on DESC, i.ir_no DESC`)).rows.map(i => decorateInc(i, today, cfg.holidays));
  res.json({ today, year, rows, summary: incidentSummary(rows, year, today), lists: INCIDENT_LISTS, canEdit: isPSO(req.user, cfg),
    units: String(cfg.settings.QMS_ROA_UNITS ?? '').split('|').map(s => s.trim()).filter(Boolean) });
}));

r.get('/incidents/:id', ah(async (req, res) => {
  const cfg = await readerOnly(req);
  await incidentFor({ query }, req.params.id);
  const { rows: [i] } = await query(`${INC_SQL} WHERE i.id = $1`, [req.params.id]);
  res.json({ ...decorateInc(i, todayISO(), cfg.holidays), editable: isPSO(req.user, cfg), history: await historyOf('qms_incident', i.id) });
}));

r.post('/incidents', ah(async (req, res) => {
  await psoOnly(req);
  const out = await tx(async c => {
    const b = clean(req.body, INCIDENT_SPEC);
    const after = { status: 'Open', ...b };
    checkIncident(after);
    const year = Number(b.received_on.slice(0, 4));   // IR-YYYY-NNN restarts every year (F02 Guide)
    const n = await nextNumber(c, 'IR', year);
    const irNo = `IR-${year}-${String(n).padStart(3, '0')}`;
    const cols = Object.keys(b);
    const { rows: [row] } = await c.query(
      `INSERT INTO qms_incidents (ir_no, ${cols.join(',')}, created_by) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(',')}, $${cols.length + 2}) RETURNING id`,
      [irNo, ...cols.map(k => b[k]), req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_INCIDENT_LOGGED', entity: 'qms_incident', entityId: row.id, target: irNo, next: fieldsOnly(cols), ip: clientIp(req) });
    return { id: row.id, ir_no: irNo };
  });
  res.status(201).json(out);
}));

r.patch('/incidents/:id', ah(async (req, res) => {
  await psoOnly(req);
  await tx(async c => {
    const before = await incidentFor(c, req.params.id, true);
    const b = clean(req.body, INCIDENT_SPEC, { partial: true });
    const after = { ...before, ...b };
    checkIncident(after);
    if (b.received_on && b.received_on.slice(0, 4) !== before.ir_no.slice(3, 7)) throw bad('The date received must stay in the year of the IR No.');
    const d = diff(before, after, Object.keys(b));
    if (!d) return;
    const cols = Object.keys(d.next);
    await c.query(`UPDATE qms_incidents SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map(k => d.next[k]), req.user.id, before.id]);
    await writeAudit(c, req.user, { action: d.next.status === 'Closed' ? 'QMS_INCIDENT_CLOSED' : 'QMS_INCIDENT_UPDATED', entity: 'qms_incident', entityId: before.id,
      target: before.ir_no, next: fieldsOnly(cols), details: 'status' in d.next ? `Status: ${d.next.status}` : '', ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

// The SIR is opened by the QMS Coordinator with a neutral title; the PSO links it here by its ACT number.
r.post('/incidents/:id/link-sir', ah(async (req, res) => {
  await psoOnly(req);
  const b = clean(req.body, { ref_no: { type: 'text', label: 'SIR reference (ACT-YYYY-NNN)', required: true, max: 30 } });
  await tx(async c => {
    const i = await incidentFor(c, req.params.id, true);
    const { rows: [a] } = await c.query('SELECT id, ref_no, kind, sir_no FROM qms_actions WHERE upper(ref_no) = upper($1)', [b.ref_no]);
    if (!a) throw bad('No SIR with that reference in the SIR tracker.');
    if (a.kind !== 'SIR') throw bad('Only an SIR can be linked.');
    await c.query(`UPDATE qms_incidents SET sir_action_id = $1, sir_no = CASE WHEN sir_no = '' THEN coalesce($2, '') ELSE sir_no END, updated_by = $3, updated_at = now() WHERE id = $4`,
      [a.id, a.sir_no, req.user.id, i.id]);
    await writeAudit(c, req.user, { action: 'QMS_SIR_LINKED', entity: 'qms_incident', entityId: i.id, target: i.ir_no, details: `Linked ${a.ref_no}`, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* =====================================================================
   Counts for the badge, the QMS dashboard and the quarterly report (I2: incident counts only, no details)
   ===================================================================== */
export async function p3Attention(user) {
  const cfg = await config(); const today = todayISO();
  const year = Number(today.slice(0, 4));
  const kpis = await loadKpis(user, year);
  const live = kpis.filter(k => k.active);
  const inc = (await query('SELECT * FROM qms_incidents')).rows.map(i => decorateInc(i, today, cfg.holidays));
  const out = {
    kpiBelow: live.filter(k => k.calc.status === 'Below target').length,
    kpiReview: live.filter(k => k.calc.flags.includes('Review needed')).length,
    kpiMissing: live.filter(k => k.calc.missing.length).length,
    incidentsOpen: inc.filter(i => i.status !== 'Closed').length,
    incidentReviewsOverdue: inc.filter(i => i.calc.flags.includes('Review overdue')).length,
    sentinelThisYear: inc.filter(i => i.sentinel && i.occurred_on?.startsWith(`${year}-`)).length,
    mine: 0,
  };
  out.summary = {
    asOf: today, year,
    kpi: { total: live.length, met: live.filter(k => k.calc.status === 'Met').length, below: out.kpiBelow, noData: live.filter(k => k.calc.status === 'No data').length,
      reviewNeeded: out.kpiReview, missing: out.kpiMissing },
    incidents: { open: out.incidentsOpen, reviewOverdue: out.incidentReviewsOverdue, sentinelThisYear: out.sentinelThisYear,
      rcaThisYear: inc.filter(i => i.calc.reviewLevel === RCA && i.occurred_on?.startsWith(`${year}-`)).length,
      thisYear: inc.filter(i => i.occurred_on?.startsWith(`${year}-`)).length },
  };
  // What this person must act on (menu badge)
  if (user.role === 'owner') out.mine += live.filter(k => k.section_code === user.section_code && (k.calc.missing.length || k.calc.flags.includes('Explanation needed'))).length;
  if (isPSO(user, cfg)) out.mine += inc.filter(i => i.calc.flags.length).length;
  return out;
}

export default r;
