// QMS Monitoring: requirements list, yearly monitoring schedule, SIR and Action Tracker,
// QMS dashboard and quarterly report. Rules: docs/QMS.md.
//
// Who does what
//   admin (Document Controller)  everything, including the requirements list
//   qms   (QMS Coordinator)      schedule and tracker follow-up, verification, report
//   hrmo  (HRMU encoder)         records lines and actions from submissions received; no verification
//   owner (section head/ focal)  only lines and actions of their section or assigned to them
//   viewer (AO/ COH)             read only
import { Router } from 'express';
import { diff, writeAudit } from '../audit.js';
import { clientIp, requireRole } from '../auth.js';
import { ah, bad, clean, forbidden, notFound, toCSV } from '../common.js';
import { query, tx } from '../db.js';
import { nextNumber } from '../numbering.js';
import {
  accountKeys, ACTION_CLOSED, addCalendarDays, actionAnalytics, actionState, DEFINITIONS_VERSION, dueDateOf, lastMonths, lineDone, lineLate, lineStatus, LINE_OPEN,
  monthlyTrend, onTime, PERIOD_LABEL, periodsOf, rateGroups
} from '../qms.js';
import { config, todayISO } from '../workdays.js';
import { registersAttention } from './qmsRegisters.js';
import { p3Attention } from './qmsP3.js';
import { p4Attention } from './qmsP4.js';
import { isAuditor, p5Attention } from './qmsP5.js';

const r = Router();
const QMS_ROLES = ['admin', 'hrmo', 'qms', 'viewer', 'owner'];
const MANAGERS = ['admin', 'qms'];          // follow up, verify, move due dates
const RECORDERS = ['admin', 'qms', 'hrmo']; // record on behalf of any section
r.use(requireRole(...QMS_ROLES));

const FREQUENCIES = ['Monthly', 'Quarterly', 'Semestral', 'Yearly'];
const KINDS = ['SIR', 'MR action', 'Change review', 'Other'];
const soonDays = cfg => Number(cfg.settings.QMS_DUE_SOON_DAYS ?? 7);
const quarterRange = (year, q) => [`${year}-${String(q * 3 - 2).padStart(2, '0')}-01`, `${year}-${String(q * 3).padStart(2, '0')}-${q === 1 || q === 4 ? 31 : 30}`];
const yearOf = v => { const y = Number(v); if (!Number.isInteger(y) || y < 2020 || y > 2100) throw bad('Year is out of range.'); return y; };

/* =====================================================================
   Requirements
   ===================================================================== */
const reqSpec = {
  manual: { type: 'text', required: true, max: 12, label: 'Manual' },
  clause: { type: 'text', max: 40 },
  title: { type: 'text', required: true, max: 300, label: 'What must be done' },
  record_form: { type: 'text', max: 200 },
  responsible: { type: 'text', max: 200 },
  owner_user_id: { type: 'uuid', label: 'Responsible person' },
  per_section: { type: 'bool' },
  frequency: { type: 'enum', values: FREQUENCIES, required: true, label: 'Frequency' },
  due_rule: { type: 'enum', values: ['end', 'fixed'], required: true, label: 'Due rule' },
  due_wd: { type: 'int', min: 0, max: 60, label: 'Working days after the period' },
  due_month: { type: 'int', min: 1, max: 12, label: 'Due month' },
  due_day: { type: 'int', min: 1, max: 31, label: 'Due day' },
  notes: { type: 'text', max: 1000 },
  active: { type: 'bool' }
};
const REQ_KEYS = Object.keys(reqSpec).concat('sections');

function checkRule(q) {
  if (q.due_rule === 'fixed') {
    if (q.frequency !== 'Yearly') throw bad('A fixed month and day can only be used for yearly requirements.');
    if (!q.due_month) throw bad('Choose the due month.');
  }
  if (q.per_section && q.owner_user_id) throw bad('A requirement for each section has no single responsible person; leave the person empty.');
}
function cleanSections(v) {
  if (v == null || v === '') return null;
  if (!Array.isArray(v) || v.some(x => typeof x !== 'string' || x.length > 8)) throw bad('Sections are invalid.');
  return v.length ? [...new Set(v.map(x => x.toUpperCase()))] : null;
}

r.get('/requirements', ah(async (_req, res) => {
  const { rows } = await query(
    `SELECT q.*, u.full_name AS owner_name, u.section_code AS owner_section, cu.full_name AS due_confirmed_by_name
       FROM qms_requirements q LEFT JOIN users u ON u.id = q.owner_user_id LEFT JOIN users cu ON cu.id = q.due_confirmed_by ORDER BY q.code`);
  res.json(rows);
}));

r.post('/requirements', requireRole('admin'), ah(async (req, res) => {
  const b = clean(req.body, reqSpec);
  b.sections = cleanSections(req.body?.sections);
  checkRule(b);
  const id = await tx(async c => {
    const n = (await c.query("SELECT COALESCE(MAX(substring(code from 4)::int), 0) + 1 AS n FROM qms_requirements WHERE code ~ '^QR-[0-9]+$'")).rows[0].n;
    const code = `QR-${String(n).padStart(3, '0')}`;
    const { rows } = await c.query(
      `INSERT INTO qms_requirements (code, manual, clause, title, record_form, responsible, owner_user_id, per_section, sections, frequency, due_rule, due_wd, due_month, due_day, notes, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
      [code, b.manual.toUpperCase(), b.clause ?? '', b.title, b.record_form ?? '', b.responsible ?? '', b.owner_user_id ?? null, b.per_section ?? false,
       b.sections, b.frequency, b.due_rule, b.due_wd ?? 0, b.due_rule === 'fixed' ? b.due_month : null, b.due_rule === 'fixed' ? b.due_day ?? null : null,
       b.notes ?? '', b.active ?? true]);
    await writeAudit(c, req.user, { action: 'QMS_REQUIREMENT_CREATED', entity: 'qms_requirement', entityId: rows[0].id, target: `${code} · ${b.title}`, next: b, ip: clientIp(req) });
    await buildSchedule(c, req.user, Number(todayISO().slice(0, 4)), rows[0].id);
    return rows[0].id;
  });
  res.status(201).json({ id });
}));

r.patch('/requirements/:id', requireRole('admin'), ah(async (req, res) => {
  const b = clean(req.body, reqSpec, { partial: true });
  if ('sections' in (req.body ?? {})) b.sections = cleanSections(req.body.sections);
  await tx(async c => {
    const before = (await c.query('SELECT * FROM qms_requirements WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
    if (!before) throw notFound('Requirement not found.');
    const after = { ...before, ...b };
    if (b.manual) after.manual = b.manual.toUpperCase();
    if (after.due_rule === 'end') { after.due_month = null; after.due_day = null; }
    checkRule(after);
    // A confirmed due date that is changed must be confirmed again by the Document Controller.
    const ruleChanged = ['frequency', 'due_rule', 'due_wd', 'due_month', 'due_day'].some(k => (before[k] ?? null) !== (after[k] ?? null));
    if (before.due_confirmed && ruleChanged) { after.due_confirmed = false; after.due_confirmed_by = null; after.due_confirmed_at = null; }
    await c.query(
      `UPDATE qms_requirements SET manual=$1, clause=$2, title=$3, record_form=$4, responsible=$5, owner_user_id=$6, per_section=$7, sections=$8,
         frequency=$9, due_rule=$10, due_wd=$11, due_month=$12, due_day=$13, notes=$14, active=$15,
         due_confirmed=$17, due_confirmed_by=$18, due_confirmed_at=$19 WHERE id=$16`,
      [after.manual, after.clause, after.title, after.record_form, after.responsible, after.owner_user_id, after.per_section, after.sections,
       after.frequency, after.due_rule, after.due_wd, after.due_month, after.due_day, after.notes, after.active, before.id,
       after.due_confirmed, after.due_confirmed_by, after.due_confirmed_at]);
    const d = diff(before, after, [...REQ_KEYS, 'due_confirmed']);
    if (!d) return;
    await writeAudit(c, req.user, { action: 'QMS_REQUIREMENT_UPDATED', entity: 'qms_requirement', entityId: before.id, target: `${before.code} · ${after.title}`, ...d, ip: clientIp(req) });
    const today = todayISO();
    if (before.frequency !== after.frequency) {
      // Old-frequency lines that are still open no longer apply.
      await c.query(`UPDATE qms_schedule SET not_applicable = true, na_reason = 'Frequency of the requirement changed'
                      WHERE requirement_id = $1 AND done_on IS NULL AND NOT not_applicable AND due_date >= $2`, [before.id, today]);
    }
    if (before.active && !after.active) {
      await c.query(`UPDATE qms_schedule SET not_applicable = true, na_reason = 'Requirement deactivated'
                      WHERE requirement_id = $1 AND done_on IS NULL AND NOT not_applicable AND due_date >= $2`, [before.id, today]);
    }
    if (after.active) {
      await recomputeDues(c, after);
      await buildSchedule(c, req.user, Number(today.slice(0, 4)), before.id);
    }
  });
  res.json({ ok: true });
}));

/** Document Controller (Administrator) confirms that a requirement's due rule matches the approved manual. */
r.post('/requirements/:id/confirm-due', requireRole('admin'), ah(async (req, res) => {
  await tx(async c => {
    const q = (await c.query('SELECT * FROM qms_requirements WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
    if (!q) throw notFound('Requirement not found.');
    if (q.due_confirmed) throw bad('This due date is already confirmed.');
    await c.query('UPDATE qms_requirements SET due_confirmed = true, due_confirmed_by = $1, due_confirmed_at = now() WHERE id = $2', [req.user.id, q.id]);
    await writeAudit(c, req.user, { action: 'QMS_REQUIREMENT_DUE_CONFIRMED', entity: 'qms_requirement', entityId: q.id, target: `${q.code} · ${q.title}`,
      next: { frequency: q.frequency, due_rule: q.due_rule, due_wd: q.due_wd, due_month: q.due_month, due_day: q.due_day }, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/** New due dates for a requirement's open lines (lines moved by hand keep their date). */
async function recomputeDues(c, q) {
  const cfg = await config(c);
  const { rows } = await c.query(
    `SELECT id, year, period, due_date FROM qms_schedule
      WHERE requirement_id = $1 AND done_on IS NULL AND NOT not_applicable AND NOT due_moved`, [q.id]);
  for (const l of rows) {
    const p = periodsOf(l.year, q.frequency).find(x => x.period === l.period);
    if (!p) continue;
    const due = dueDateOf(q, p, cfg.holidays);
    if (due !== l.due_date) await c.query('UPDATE qms_schedule SET due_date = $1 WHERE id = $2', [due, l.id]);
  }
}

/* =====================================================================
   Schedule
   ===================================================================== */
/** Sections that get their own line for a per-section requirement. */
async function sectionsFor(c, q) {
  if (q.sections?.length) return q.sections;
  const { rows } = await c.query(
    `SELECT DISTINCT u.section_code FROM users u JOIN sections s ON s.code = u.section_code
      WHERE u.active AND u.role = 'owner' AND s.active ORDER BY 1`);
  return rows.map(x => x.section_code);
}

/** Create the missing lines of a year (all active requirements, or one). Existing lines are never changed. */
export async function buildSchedule(c, actor, year, requirementId = null) {
  const cfg = await config(c);
  const { rows: reqs } = await c.query(
    `SELECT * FROM qms_requirements WHERE active ${requirementId ? 'AND id = $1' : ''}`, requirementId ? [requirementId] : []);
  let created = 0;
  for (const q of reqs) {
    const secs = q.per_section ? await sectionsFor(c, q) : [null];
    for (const p of periodsOf(year, q.frequency)) {
      const due = dueDateOf(q, p, cfg.holidays);
      for (const s of secs) {
        const ins = await c.query(
          `INSERT INTO qms_schedule (requirement_id, year, period, section_code, due_date) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
          [q.id, year, p.period, s, due]);
        created += ins.rowCount;
      }
    }
  }
  if (created && !requirementId) {
    await writeAudit(c, actor, { action: 'QMS_SCHEDULE_BUILT', entity: 'qms_schedule', entityId: String(year), target: `QMS schedule ${year}`, next: { lines_created: created } });
  }
  return created;
}

r.post('/schedule/generate', requireRole(...MANAGERS), ah(async (req, res) => {
  const year = yearOf(req.body?.year ?? todayISO().slice(0, 4));
  const created = await tx(c => buildSchedule(c, req.user, year));
  res.json({ created });
}));

const LINE_SQL = `
  SELECT l.*, q.code, q.manual, q.clause, q.title, q.record_form, q.responsible, q.frequency, q.per_section, q.owner_user_id,
         ou.full_name AS owner_name, ou.section_code AS owner_section,
         ru.full_name AS recorded_by_name, vu.full_name AS verified_by_name, s.name AS section_name,
         CASE WHEN q.per_section THEN (SELECT string_agg(h.full_name, ', ' ORDER BY h.full_name) FROM users h
                                        WHERE h.role = 'owner' AND h.active AND h.section_code = l.section_code) END AS section_head_names
    FROM qms_schedule l
    JOIN qms_requirements q ON q.id = l.requirement_id
    LEFT JOIN users ou ON ou.id = q.owner_user_id
    LEFT JOIN users ru ON ru.id = l.recorded_by
    LEFT JOIN users vu ON vu.id = l.verified_by
    LEFT JOIN sections s ON s.code = l.section_code`;

/** Owner accounts see only their lines: their section's per-section lines, or requirements assigned to them. */
const ownerFilter = (user, alias = 'l', qAlias = 'q') =>
  user.role === 'owner' ? { sql: `(${alias}.section_code = $OWNSEC OR ${qAlias}.owner_user_id = $OWNID)`, sec: user.section_code ?? '', id: user.id } : null;

function canRecordLine(user, l) {
  if (RECORDERS.includes(user.role)) return true;
  return user.role === 'owner' && ((l.section_code && l.section_code === user.section_code) || l.owner_user_id === user.id);
}

function decorateLine(l, today, cfg) {
  const status = lineStatus(l, today, soonDays(cfg));
  return { ...l, status, open: LINE_OPEN.has(status), late: lineLate(l), period_label: PERIOD_LABEL(l.period),
    accountable: l.per_section ? (l.section_name ?? l.section_code) : (l.owner_name ?? l.responsible),
    accountable_section: l.per_section ? l.section_code : l.owner_section, keys: accountKeys(l) };
}

async function loadLines(user, where = [], params = []) {
  const f = ownerFilter(user);
  const all = [...where];
  const ps = [...params];
  if (f) { ps.push(f.sec, f.id); all.push(f.sql.replace('$OWNSEC', `$${ps.length - 1}`).replace('$OWNID', `$${ps.length}`)); }
  const { rows } = await query(`${LINE_SQL} ${all.length ? 'WHERE ' + all.join(' AND ') : ''} ORDER BY l.due_date, q.code, l.section_code`, ps);
  const cfg = await config(); const today = todayISO();
  return rows.map(l => decorateLine(l, today, cfg));
}

r.get('/schedule', ah(async (req, res) => {
  const year = yearOf(req.query.year ?? todayISO().slice(0, 4));
  const lines = await loadLines(req.user, ['l.year = $1'], [year]);
  const exists = (await query('SELECT 1 FROM qms_schedule WHERE year = $1 LIMIT 1', [year])).rowCount > 0;
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment(`QMS-schedule-${year}.csv`);
    return res.send('\uFEFF' + toCSV([
      ['Code', 'Manual', 'What must be done', 'Record', 'Period', 'Section/ person responsible', 'Due date', 'Status', 'Date done', 'Record reference', 'Late', 'Verified by', 'Remarks'],
      ...lines.map(l => [l.code, l.manual, l.title, l.record_form, l.period_label, l.accountable, l.due_date, l.status, l.done_on ?? '', l.record_ref,
        l.late ? 'Yes' : '', l.verified_by_name ?? '', [l.remarks, l.verify_remark, l.na_reason].filter(Boolean).join(' / ')])
    ]));
  }
  res.json({ year, exists, lines });
}));

async function lineFor(c, user, id) {
  const l = (await c.query(`${LINE_SQL} WHERE l.id = $1 FOR UPDATE OF l`, [id])).rows[0];
  if (!l) throw notFound('Line not found.');
  if (user.role === 'owner' && !canRecordLine(user, l)) throw forbidden('This line belongs to another section.');
  return l;
}
const lineTarget = l => `${l.code} · ${PERIOD_LABEL(l.period)}${l.section_code ? ` · ${l.section_code}` : ''}`;

r.get('/schedule/:id', ah(async (req, res) => {
  const l = await lineFor({ query }, req.user, req.params.id);
  const cfg = await config();
  const { rows: history } = await query(
    `SELECT ts, username, role, action, prev, next, details FROM audit_log WHERE entity = 'qms_line' AND entity_id = $1 ORDER BY id DESC`, [l.id]);
  res.json({ ...decorateLine(l, todayISO(), cfg), history });
}));

/** Record that the activity was done (or correct the entry before it is verified). */
r.patch('/schedule/:id/record', ah(async (req, res) => {
  const b = clean(req.body, {
    done_on: { type: 'date', required: true, label: 'Date done' },
    record_ref: { type: 'text', required: true, max: 300, label: 'Record reference' },
    remarks: { type: 'text', max: 1000 }
  });
  if (b.done_on > todayISO()) throw bad('Date done cannot be in the future.');
  await tx(async c => {
    const l = await lineFor(c, req.user, req.params.id);
    if (!canRecordLine(req.user, l)) throw forbidden();
    if (l.not_applicable) throw bad('This line is marked not applicable.');
    if (l.verify_result === 'Verified') throw bad('This line is already verified and can no longer be changed.');
    await c.query(`UPDATE qms_schedule SET done_on=$1, record_ref=$2, remarks=$3, recorded_by=$4, recorded_at=now(),
                     verify_result=NULL, verify_remark='', verified_by=NULL, verified_at=NULL WHERE id=$5`,
      [b.done_on, b.record_ref, b.remarks ?? '', req.user.id, l.id]);
    await writeAudit(c, req.user, { action: l.done_on ? 'QMS_LINE_CORRECTED' : 'QMS_LINE_RECORDED', entity: 'qms_line', entityId: l.id, target: lineTarget(l),
      prev: l.done_on ? { done_on: l.done_on, record_ref: l.record_ref } : null, next: { done_on: b.done_on, record_ref: b.record_ref, late: b.done_on > l.due_date }, details: b.remarks ?? '', ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/** QMS Coordinator (or Document Controller) checks the record. Nobody verifies their own entry. */
r.post('/schedule/:id/verify', requireRole(...MANAGERS), ah(async (req, res) => {
  const b = clean(req.body, {
    result: { type: 'enum', values: ['Verified', 'Returned'], required: true, label: 'Result' },
    remark: { type: 'text', max: 1000 }
  });
  if (b.result === 'Returned' && !b.remark) throw bad('Say why the record is returned.');
  await tx(async c => {
    const l = await lineFor(c, req.user, req.params.id);
    if (!l.done_on) throw bad('Nothing has been recorded on this line yet.');
    if (l.verify_result) throw bad(`This line is already ${l.verify_result.toLowerCase()}.`);
    if (l.recorded_by === req.user.id) throw forbidden('You recorded this line, so another person must verify it.');
    await c.query('UPDATE qms_schedule SET verify_result=$1, verify_remark=$2, verified_by=$3, verified_at=now() WHERE id=$4', [b.result, b.remark ?? '', req.user.id, l.id]);
    await writeAudit(c, req.user, { action: b.result === 'Verified' ? 'QMS_LINE_VERIFIED' : 'QMS_LINE_RETURNED', entity: 'qms_line', entityId: l.id, target: lineTarget(l), next: { result: b.result }, details: b.remark ?? '', ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/**
 * Verify selected (Phase 1.1). Verified only: returning stays one line at a time with its own reason.
 * Every line is checked on its own; if any line is not eligible nothing is saved and the lines are named.
 * Each line gets its own audit row. Nothing is ever verified automatically.
 */
r.post('/schedule/verify-batch', requireRole(...MANAGERS), ah(async (req, res) => {
  const idsIn = req.body?.ids;
  if (!Array.isArray(idsIn) || !idsIn.length) throw bad('Select at least one line.');
  if (idsIn.length > 200) throw bad('Verify at most 200 lines at a time.');
  const lineIds = [...new Set(idsIn.map(String))];
  if (lineIds.some(x => !/^[0-9a-f-]{36}$/i.test(x))) throw bad('A selected line is invalid.');
  const n = lineIds.length;
  await tx(async c => {
    const problems = [];
    const lines = [];
    for (const id of lineIds) {
      const l = (await c.query(`${LINE_SQL} WHERE l.id = $1 FOR UPDATE OF l`, [id])).rows[0];
      if (!l) { problems.push({ id, line: id, reason: 'not found' }); continue; }
      const name = lineTarget(l);
      if (l.not_applicable) problems.push({ id, line: name, reason: 'marked not applicable' });
      else if (!l.done_on) problems.push({ id, line: name, reason: 'nothing recorded yet' });
      else if (l.verify_result) problems.push({ id, line: name, reason: `already ${l.verify_result.toLowerCase()}` });
      else if (l.recorded_by === req.user.id) problems.push({ id, line: name, reason: 'you recorded it; another person must verify' });
      else lines.push(l);
    }
    if (problems.length) {
      const e = bad(`Nothing was verified. ${problems.length} selected line${problems.length > 1 ? 's are' : ' is'} not eligible: ` +
        problems.map(p => `${p.line} (${p.reason})`).join('; ') + '.');
      e.problems = problems;
      throw e;
    }
    for (const l of lines) {
      await c.query("UPDATE qms_schedule SET verify_result='Verified', verify_remark='', verified_by=$1, verified_at=now() WHERE id=$2", [req.user.id, l.id]);
      await writeAudit(c, req.user, { action: 'QMS_LINE_VERIFIED', entity: 'qms_line', entityId: l.id, target: lineTarget(l),
        next: { result: 'Verified', done_on: l.done_on, record_ref: l.record_ref }, details: `Verified in a batch of ${n}`, ip: clientIp(req) });
    }
  });
  res.json({ ok: true, verified: n });
}));

r.post('/schedule/:id/not-applicable', requireRole(...MANAGERS), ah(async (req, res) => {
  const b = clean(req.body, { not_applicable: { type: 'bool', required: true }, reason: { type: 'text', max: 500 } });
  if (b.not_applicable && !b.reason) throw bad('Give the reason the line does not apply.');
  await tx(async c => {
    const l = await lineFor(c, req.user, req.params.id);
    if (l.done_on && b.not_applicable) throw bad('This line already has a record; it cannot be marked not applicable.');
    await c.query('UPDATE qms_schedule SET not_applicable=$1, na_reason=$2 WHERE id=$3', [b.not_applicable, b.not_applicable ? b.reason : '', l.id]);
    await writeAudit(c, req.user, { action: b.not_applicable ? 'QMS_LINE_NOT_APPLICABLE' : 'QMS_LINE_REOPENED', entity: 'qms_line', entityId: l.id, target: lineTarget(l), details: b.reason ?? '', ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

r.post('/schedule/:id/due', requireRole(...MANAGERS), ah(async (req, res) => {
  const b = clean(req.body, { due_date: { type: 'date', required: true, label: 'New due date' }, reason: { type: 'text', required: true, max: 500, label: 'Reason' } });
  await tx(async c => {
    const l = await lineFor(c, req.user, req.params.id);
    if (l.done_on) throw bad('This line is already done.');
    await c.query('UPDATE qms_schedule SET due_date=$1, due_moved=true, due_move_reason=$2 WHERE id=$3', [b.due_date, b.reason, l.id]);
    await writeAudit(c, req.user, { action: 'QMS_LINE_DUE_MOVED', entity: 'qms_line', entityId: l.id, target: lineTarget(l), prev: { due_date: l.due_date }, next: { due_date: b.due_date }, details: b.reason, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* =====================================================================
   SIR and Action Tracker
   ===================================================================== */
const ACTION_SQL = `
  SELECT a.*, s.name AS section_name, ru.full_name AS responsible_name, vu.full_name AS verifier_name,
         cu.full_name AS created_by_name, iu.full_name AS impl_verified_by_name, eu.full_name AS eff_verified_by_name,
         ro.ref_no AS reissue_of_ref, (SELECT x.ref_no FROM qms_actions x WHERE x.reissue_of = a.id LIMIT 1) AS reissued_as,
         (SELECT count(*)::int FROM qms_action_escalations e WHERE e.action_id = a.id) AS escalation_count,
         (SELECT count(*)::int FROM qms_action_escalations e WHERE e.action_id = a.id AND e.response IS NULL) AS escalations_awaiting,
         (SELECT e.escalated_to || ' (level ' || e.level || ') on ' || to_char(e.escalated_at AT TIME ZONE 'Asia/Manila', 'Mon DD, YYYY')
            FROM qms_action_escalations e WHERE e.action_id = a.id ORDER BY e.escalated_at DESC, e.created_at DESC LIMIT 1) AS last_escalation
    FROM qms_actions a
    LEFT JOIN sections s ON s.code = a.section_code
    LEFT JOIN users ru ON ru.id = a.responsible_user_id
    LEFT JOIN users vu ON vu.id = a.verifier_user_id
    LEFT JOIN users cu ON cu.id = a.created_by
    LEFT JOIN users iu ON iu.id = a.impl_verified_by
    LEFT JOIN users eu ON eu.id = a.eff_verified_by
    LEFT JOIN qms_actions ro ON ro.id = a.reissue_of`;

const isMine = (user, a) => (a.section_code && a.section_code === user.section_code) || a.responsible_user_id === user.id;
const canSeeAction = (user, a) => user.role !== 'owner' || isMine(user, a) || a.verifier_user_id === user.id;

/** Open-item condition in SQL (mirrors actionState: not cancelled, not closed). */
const ACTION_OPEN_SQL = `(NOT a.cancelled AND a.eff_result IS NULL AND NOT (a.kind <> 'SIR' AND a.impl_result = 'Implemented'))`;

async function loadActions(user, where = [], params = []) {
  const ps = [...params]; const w = [...where];
  if (user.role === 'owner') {
    ps.push(user.section_code ?? '', user.id);
    w.push(`(a.section_code = $${ps.length - 1} OR a.responsible_user_id = $${ps.length} OR a.verifier_user_id = $${ps.length})`);
  }
  const { rows } = await query(`${ACTION_SQL} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY a.created_at DESC`, ps);
  const cfg = await config(); const today = todayISO();
  return rows.map(a => ({ ...a, ...actionState(a, today, cfg.holidays) }));
}

r.get('/actions', ah(async (req, res) => {
  const list = await loadActions(req.user);
  if (req.query.format === 'csv') {
    res.type('text/csv').attachment('QMS-SIR-and-actions.csv');
    return res.send('\uFEFF' + toCSV([
      ['Ref. no.', 'Type', 'SIR no.', 'Source', 'Source ref.', 'Classification', 'Title', 'Issued to', 'Responsible', 'Detected', 'Issued', 'Root cause done', 'Committed date',
        'Completed', 'Implementation', 'Effectiveness', 'Stage', 'Next due', 'Flags'],
      ...list.map(a => [a.ref_no, a.kind, a.sir_no ?? '', a.source, a.source_ref, a.classification ?? '', a.title, a.section_name ?? '', a.responsible_name ?? '',
        a.detected_on ?? '', a.issued_on ?? '', a.rca_done_on ?? '', a.committed_date ?? '', a.completed_on ?? '',
        a.impl_result ? `${a.impl_result} (${a.impl_verified_on})` : '', a.eff_result ? `${a.eff_result} (${a.eff_verified_on})` : '', a.stage, a.next_due ?? '', a.flags.join('; ')])
    ]));
  }
  res.json(list);
}));

async function actionFor(c, user, id, lock = false) {
  const a = (await c.query(`${ACTION_SQL} WHERE a.id = $1 ${lock ? 'FOR UPDATE OF a' : ''}`, [id])).rows[0];
  if (!a) throw notFound('Action not found.');
  if (!canSeeAction(user, a)) throw forbidden('This item belongs to another section.');
  return a;
}

r.get('/actions/:id', ah(async (req, res) => {
  const a = await actionFor({ query }, req.user, req.params.id);
  const cfg = await config();
  const { rows: history } = await query(
    `SELECT ts, username, role, action, prev, next, details FROM audit_log WHERE entity = 'qms_action' AND entity_id = $1 ORDER BY id DESC`, [a.id]);
  res.json({ ...a, ...actionState(a, todayISO(), cfg.holidays), history, escalations: await escalationsOf(query, a.id) });
}));

// Fields set when the item is opened (by HRMU or the QMS Coordinator) …
const headSpec = {
  kind: { type: 'enum', values: KINDS, required: true, label: 'Type' },
  sir_no: { type: 'text', max: 30, label: 'SIR no.' },
  source: { type: 'text', max: 60 },
  source_ref: { type: 'text', max: 120 },
  classification: { type: 'enum', values: ['Minor', 'Major', 'Sentinel'] },
  title: { type: 'text', required: true, max: 300, label: 'Title' },
  description: { type: 'text', max: 4000 },
  section_code: { type: 'text', max: 8, label: 'Issued to (section)' },
  responsible_user_id: { type: 'uuid' },
  verifier_user_id: { type: 'uuid' },
  issued_by: { type: 'text', max: 120 },
  detected_on: { type: 'date' },
  issued_on: { type: 'date' },
  reissue_of: { type: 'uuid' }
};
// … and fields the responsible section keeps current.
const workSpec = {
  correction: { type: 'text', max: 4000 },
  root_cause: { type: 'text', max: 4000 },
  corrective_action: { type: 'text', max: 4000 },
  rca_done_on: { type: 'date', label: 'Root cause analysis done on' },
  committed_date: { type: 'date', label: 'Committed completion date' },
  completed_on: { type: 'date', label: 'Completed on' },
  extension_reason: { type: 'text', max: 1000 }
};
const ACTION_KEYS = [...Object.keys(headSpec), ...Object.keys(workSpec)];

function checkAction(a, today) {
  if (a.kind === 'SIR') {
    if (!a.detected_on) throw bad('Enter the date the nonconformity was detected.');
    if (!a.classification) throw bad('Choose the classification (minor, major or sentinel).');
  } else if (a.classification) a.classification = null;
  if (a.kind === 'Change review' && !a.detected_on) throw bad('Enter the date the change was implemented.');
  if (a.kind !== 'SIR' && a.kind !== 'Change review' && !a.committed_date) throw bad('Enter the target date.');
  for (const k of ['detected_on', 'issued_on', 'rca_done_on', 'completed_on']) if (a[k] && a[k] > today) throw bad('Dates of things already done cannot be in the future.');
  if (a.issued_on && a.detected_on && a.issued_on < a.detected_on) throw bad('The SIR cannot be issued before the nonconformity was detected.');
  if (a.completed_on && a.kind === 'SIR' && !a.rca_done_on) throw bad('Record the root cause analysis before completion.');
  if (!a.section_code && !a.responsible_user_id) throw bad('Choose the section or the person responsible.');
}

async function checkSection(c, code) {
  if (code && !(await c.query('SELECT 1 FROM sections WHERE code = $1', [code])).rowCount) throw bad('Unknown section.');
}

r.post('/actions', ah(async (req, res) => {
  const b = { ...clean(req.body, headSpec), ...clean(req.body, workSpec) };
  // Recorders open any SIR or action. Internal auditors (QMS_AUDITORS) may also issue an SIR for an audit finding (AO-08, AO-09).
  if (!RECORDERS.includes(req.user.role) && !(b.kind === 'SIR' && b.source === 'Internal audit' && isAuditor(req.user, await config())))
    throw forbidden('Your role cannot do this.');
  // An auditor who issues an audit SIR verifies it (AO-09), unless another verifier is named.
  if (!RECORDERS.includes(req.user.role) && !b.verifier_user_id) b.verifier_user_id = req.user.id;
  if ('section_code' in b) b.section_code = b.section_code ? b.section_code.toUpperCase() : null;
  const today = todayISO();
  checkAction(b, today);
  const id = await tx(async c => {
    await checkSection(c, b.section_code);
    const year = Number(today.slice(0, 4));
    const ref = `ACT-${year}-${String(await nextNumber(c, 'ACT', year)).padStart(3, '0')}`;
    const { rows } = await c.query(
      `INSERT INTO qms_actions (ref_no, kind, sir_no, source, source_ref, classification, title, description, section_code, responsible_user_id, verifier_user_id,
         issued_by, detected_on, issued_on, reissue_of, correction, root_cause, corrective_action, rca_done_on, committed_date, completed_on, completed_by, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING id`,
      [ref, b.kind, b.sir_no || null, b.source ?? '', b.source_ref ?? '', b.classification ?? null, b.title, b.description ?? '', b.section_code ?? null,
       b.responsible_user_id ?? null, b.verifier_user_id ?? null, b.issued_by ?? '', b.detected_on ?? null, b.issued_on ?? null, b.reissue_of ?? null,
       b.correction ?? '', b.root_cause ?? '', b.corrective_action ?? '', b.rca_done_on ?? null, b.committed_date ?? null, b.completed_on ?? null,
       b.completed_on ? req.user.id : null, req.user.id]);
    await writeAudit(c, req.user, { action: 'QMS_ACTION_CREATED', entity: 'qms_action', entityId: rows[0].id, target: `${ref} · ${b.title}`,
      next: { kind: b.kind, sir_no: b.sir_no ?? null, section_code: b.section_code ?? null }, ip: clientIp(req) });
    return rows[0].id;
  });
  res.status(201).json({ id });
}));

r.patch('/actions/:id', ah(async (req, res) => {
  const managing = RECORDERS.includes(req.user.role);
  if (!managing && req.user.role !== 'owner') throw forbidden();
  const b = managing ? { ...clean(req.body, headSpec, { partial: true }), ...clean(req.body, workSpec, { partial: true }) } : clean(req.body, workSpec, { partial: true });
  if ('section_code' in b) b.section_code = b.section_code ? b.section_code.toUpperCase() : null;
  await tx(async c => {
    const before = await actionFor(c, req.user, req.params.id, true);
    if (req.user.role === 'owner' && !isMine(req.user, before)) throw forbidden('Only the responsible section updates this item.');
    if (before.cancelled || ACTION_CLOSED.has(actionState(before, todayISO(), (await config(c)).holidays).stage)) throw bad('This item is closed and can no longer be changed.');
    if (before.impl_result === 'Implemented' && ('completed_on' in b || 'committed_date' in b)) throw bad('Implementation is already verified; dates can no longer be changed.');
    const after = { ...before, ...b };
    // Moving an agreed completion date is an extension: only the QMS Coordinator or Document Controller, with a reason.
    if ('committed_date' in b && before.committed_date && b.committed_date !== before.committed_date) {
      if (!MANAGERS.includes(req.user.role)) throw forbidden('Only the QMS Coordinator can extend a committed date.');
      if (!(b.extension_reason ?? '').trim()) throw bad('Give the reason for the extension (the delay must be beyond the control of the responsible section).');
    }
    if ('completed_on' in b) after.completed_by = b.completed_on ? req.user.id : null;
    checkAction(after, todayISO());
    if (managing) await checkSection(c, after.section_code);
    await c.query(
      `UPDATE qms_actions SET kind=$1, sir_no=$2, source=$3, source_ref=$4, classification=$5, title=$6, description=$7, section_code=$8, responsible_user_id=$9,
         verifier_user_id=$10, issued_by=$11, detected_on=$12, issued_on=$13, reissue_of=$14, correction=$15, root_cause=$16, corrective_action=$17,
         rca_done_on=$18, committed_date=$19, completed_on=$20, completed_by=$21, extension_reason=$22, updated_at=now() WHERE id=$23`,
      [after.kind, after.sir_no || null, after.source, after.source_ref, after.classification, after.title, after.description, after.section_code, after.responsible_user_id,
       after.verifier_user_id, after.issued_by, after.detected_on, after.issued_on, after.reissue_of, after.correction, after.root_cause, after.corrective_action,
       after.rca_done_on, after.committed_date, after.completed_on, after.completed_by, after.extension_reason, before.id]);
    const d = diff(before, after, ACTION_KEYS);
    if (d) await writeAudit(c, req.user, { action: d.next.committed_date && before.committed_date ? 'QMS_ACTION_EXTENDED' : 'QMS_ACTION_UPDATED', entity: 'qms_action', entityId: before.id,
      target: `${before.ref_no} · ${after.title}`, ...d, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/** Verify implementation (all types) or effectiveness (SIRs). Not by the person who completed it or is responsible for it. */
r.post('/actions/:id/verify', ah(async (req, res) => {
  const b = clean(req.body, {
    stage: { type: 'enum', values: ['implementation', 'effectiveness'], required: true },
    result: { type: 'enum', values: ['Implemented', 'Not implemented', 'Effective', 'Not effective'], required: true, label: 'Result' },
    verified_on: { type: 'date', required: true, label: 'Date verified' },
    remarks: { type: 'text', max: 2000 }
  });
  const today = todayISO();
  if (b.verified_on > today) throw bad('Date verified cannot be in the future.');
  await tx(async c => {
    const a = await actionFor(c, req.user, req.params.id, true);
    if (!MANAGERS.includes(req.user.role) && a.verifier_user_id !== req.user.id) throw forbidden('Only the QMS Coordinator or the assigned verifier can verify.');
    if (a.completed_by === req.user.id || a.responsible_user_id === req.user.id) throw forbidden('You completed or are responsible for this item, so another person must verify it.');
    const st = actionState(a, today, (await config(c)).holidays);
    if (!st.open) throw bad('This item is already closed.');
    if (b.stage === 'implementation') {
      if (!['Implemented', 'Not implemented'].includes(b.result)) throw bad('Choose Implemented or Not implemented.');
      if (!a.completed_on) throw bad('The responsible section has not recorded completion yet.');
      if (b.result === 'Implemented') {
        await c.query('UPDATE qms_actions SET impl_result=$1, impl_verified_on=$2, impl_verified_by=$3, verify_remarks=$4, updated_at=now() WHERE id=$5',
          [b.result, b.verified_on, req.user.id, b.remarks ?? '', a.id]);
      } else {
        if (!b.remarks) throw bad('Say what was not implemented.');
        // Back to the section: completion is cleared, the committed date stands.
        await c.query('UPDATE qms_actions SET completed_on=NULL, completed_by=NULL, verify_remarks=$1, updated_at=now() WHERE id=$2', [b.remarks, a.id]);
      }
    } else {
      if (a.kind !== 'SIR') throw bad('Effectiveness is checked for SIRs only.');
      if (a.impl_result !== 'Implemented') throw bad('Verify implementation first.');
      if (!['Effective', 'Not effective'].includes(b.result)) throw bad('Choose Effective or Not effective.');
      if (b.verified_on < st.eff_from) throw bad(`Effectiveness is checked 3 to 6 months after completion (from ${st.eff_from}).`);
      if (b.result === 'Not effective' && !b.remarks) throw bad('Say why the action was not effective; then re-issue the SIR with a new number.');
      await c.query('UPDATE qms_actions SET eff_result=$1, eff_verified_on=$2, eff_verified_by=$3, verify_remarks=$4, updated_at=now() WHERE id=$5',
        [b.result, b.verified_on, req.user.id, b.remarks ?? '', a.id]);
    }
    await writeAudit(c, req.user, { action: `QMS_ACTION_${b.stage === 'implementation' ? 'IMPLEMENTATION' : 'EFFECTIVENESS'}_CHECKED`, entity: 'qms_action', entityId: a.id,
      target: `${a.ref_no} · ${a.title}`, next: { result: b.result, verified_on: b.verified_on }, details: b.remarks ?? '', ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* ---------- Escalation history (Phase 1.1): evidence of escalations the SIR procedure already requires ---------- */
async function escalationsOf(q, actionId) {
  const { rows } = await q(
    `SELECT e.id, e.level, e.escalated_to, e.escalated_at, e.remarks, e.response, e.response_on, e.response_recorded_at, e.created_at,
            iu.full_name AS initiated_by_name, ru.full_name AS response_recorded_by_name
       FROM qms_action_escalations e JOIN users iu ON iu.id = e.initiated_by LEFT JOIN users ru ON ru.id = e.response_recorded_by
      WHERE e.action_id = $1 ORDER BY e.escalated_at, e.created_at`, [actionId]);
  return rows;
}

r.post('/actions/:id/escalations', requireRole(...MANAGERS), ah(async (req, res) => {
  const b = clean(req.body, {
    level: { type: 'int', min: 1, max: 9, label: 'Escalation level' },
    escalated_to: { type: 'text', required: true, max: 120, label: 'Escalated to' },
    escalated_on: { type: 'date', required: true, label: 'Date escalated' },
    escalated_time: { type: 'text', max: 5, label: 'Time escalated' },
    remarks: { type: 'text', required: true, max: 2000, label: 'Remarks' }
  });
  if (b.escalated_on > todayISO()) throw bad('Date escalated cannot be in the future.');
  if (b.escalated_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(b.escalated_time)) throw bad('Time escalated must be HH:MM.');
  const id = await tx(async c => {
    const a = await actionFor(c, req.user, req.params.id, true);
    if (a.cancelled) throw bad('This item is cancelled.');
    const last = (await c.query('SELECT COALESCE(MAX(level), 0)::int AS n FROM qms_action_escalations WHERE action_id = $1', [a.id])).rows[0].n;
    const level = b.level ?? last + 1;
    const at = `${b.escalated_on} ${b.escalated_time || '00:00'}:00+08`;   // Manila time
    const { rows } = await c.query(
      `INSERT INTO qms_action_escalations (action_id, level, escalated_to, escalated_at, initiated_by, remarks) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [a.id, level, b.escalated_to, at, req.user.id, b.remarks]);
    await writeAudit(c, req.user, { action: 'QMS_ACTION_ESCALATED', entity: 'qms_action', entityId: a.id, target: `${a.ref_no} · ${a.title}`,
      next: { level, escalated_to: b.escalated_to, escalated_at: at, escalation_id: rows[0].id }, details: b.remarks, ip: clientIp(req) });
    return rows[0].id;
  });
  res.status(201).json({ id });
}));

r.post('/actions/:id/escalations/:eid/response', requireRole(...MANAGERS), ah(async (req, res) => {
  const b = clean(req.body, {
    response: { type: 'text', required: true, max: 2000, label: 'Management response' },
    response_on: { type: 'date', required: true, label: 'Date of the response' }
  });
  if (b.response_on > todayISO()) throw bad('Date of the response cannot be in the future.');
  await tx(async c => {
    const a = await actionFor(c, req.user, req.params.id, true);
    const e = (await c.query('SELECT * FROM qms_action_escalations WHERE id = $1 AND action_id = $2 FOR UPDATE', [req.params.eid, a.id])).rows[0];
    if (!e) throw notFound('Escalation not found.');
    if (e.response != null) throw bad('The management response is already recorded.');
    await c.query('UPDATE qms_action_escalations SET response=$1, response_on=$2, response_recorded_by=$3, response_recorded_at=now() WHERE id=$4',
      [b.response, b.response_on, req.user.id, e.id]);
    await writeAudit(c, req.user, { action: 'QMS_ESCALATION_RESPONSE', entity: 'qms_action', entityId: a.id, target: `${a.ref_no} · ${a.title}`,
      next: { level: e.level, escalated_to: e.escalated_to, response_on: b.response_on, escalation_id: e.id }, details: b.response, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

r.post('/actions/:id/cancel', requireRole(...MANAGERS), ah(async (req, res) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (!reason) throw bad('Give the reason for cancelling (e.g. entered twice, complaint found not valid).');
  await tx(async c => {
    const a = await actionFor(c, req.user, req.params.id, true);
    if (a.cancelled) throw bad('Already cancelled.');
    await c.query('UPDATE qms_actions SET cancelled=true, cancel_reason=$1, updated_at=now() WHERE id=$2', [reason, a.id]);
    await writeAudit(c, req.user, { action: 'QMS_ACTION_CANCELLED', entity: 'qms_action', entityId: a.id, target: `${a.ref_no} · ${a.title}`, details: reason, ip: clientIp(req) });
  });
  res.json({ ok: true });
}));

/* =====================================================================
   Dashboard, My items, quarterly report
   ===================================================================== */
export async function qmsSummary(user, year, quarter) {
  const today = todayISO();
  const [from, to] = quarter ? quarterRange(year, quarter) : [`${year}-01-01`, `${year}-12-31`];
  const lines = await loadLines(user, ['l.year = $1'], [year]);
  // G7: only actions still open, or created or changed in or after the reporting year.
  const actions = await loadActions(user, [`(${ACTION_OPEN_SQL} OR a.created_at >= $1::date OR a.updated_at >= $1::date)`], [`${year}-01-01`]);
  // Area 2 (as of today) looks at every year; Area 3 needs the last 12 months.
  const months = lastMonths(today);
  const attention = await loadLines(user,
    ["NOT l.not_applicable AND (l.done_on IS NULL OR l.verify_result IS NULL OR l.verify_result = 'Returned')", 'l.due_date <= $1'],
    [addCalendarDays(today, 366)]);
  const trendLines = await loadLines(user, ['l.due_date >= $1', 'l.due_date <= $2'], [`${months[0]}-01`, today]);
  const inRange = lines.filter(l => l.due_date >= from && l.due_date <= to);
  const group = key => {
    const m = new Map();
    for (const l of inRange) { const k = key(l) || '—'; if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
    return [...m.entries()].map(([k, ls]) => ({ key: k, ...onTime(ls, from, to, today), open: ls.filter(l => l.open && l.due_date >= today).length }))
      .sort((a, b) => a.key.localeCompare(b.key));
  };
  const open = actions.filter(a => a.open);
  const openIds = open.map(a => a.id);
  const escAwaiting = openIds.length ? (await query(
    'SELECT count(*)::int AS n FROM qms_action_escalations WHERE response IS NULL AND action_id = ANY($1::uuid[])', [openIds])).rows[0].n : 0;
  const reg = await registersAttention(user);
  const p3 = await p3Attention(user);
  const p4 = await p4Attention(user);
  const p5 = await p5Attention(user);
  const attentionNow = {
    escalationsAwaitingResponse: escAwaiting,
    // Phase 2 registers (definitions 1.2): ROA entries with a flag, obligations rated NC this quarter, licenses due/overdue/expired
    roaFlagged: reg.roaFlagged, obligationsNC: reg.obligationsNC, licensesAttention: reg.licensesAttention,
    // Phase 3 (definitions 1.3): KPIs below target (current year) and incident counts only (decision I2: no details)
    kpiBelow: p3.kpiBelow, kpiReview: p3.kpiReview, incidentsOpen: p3.incidentsOpen, incidentReviewsOverdue: p3.incidentReviewsOverdue,
    // Phase 4 (definitions 1.4): equipment due/overdue/do not use; providers rated below Acceptable (latest evaluation)
    calAttention: p4.calAttention, providersBelow: p4.providersBelow,
    // Phase 5 (definitions 1.5): audit findings open/ overdue; competence: expired licenses + open gaps (counts only)
    findingsOpen: p5.findingsOpen, findingsOverdue: p5.findingsOverdue, competenceAttention: p5.competenceAttention,
    overdue: attention.filter(l => l.status === 'Overdue').length,
    dueSoon: attention.filter(l => l.status === 'Due soon').length,
    awaitingVerification: attention.filter(l => l.status === 'Submitted').length,
    returned: attention.filter(l => l.status === 'Returned').length,
    actionsOpen: open.length,
    actionsOverdue: open.filter(a => a.overdue).length,
    overdueList: attention.filter(l => l.status === 'Overdue' || (l.status === 'Returned' && l.due_date < today))
      .map(l => ({ id: l.id, code: l.code, manual: l.manual, title: l.title, period_label: l.period_label, due_date: l.due_date, accountable: l.accountable, status: l.status, keys: l.keys })),
    overdueActions: open.filter(a => a.overdue).map(a => ({ id: a.id, ref_no: a.ref_no, kind: a.kind, sir_no: a.sir_no, title: a.title, section_name: a.section_name,
      responsible_name: a.responsible_name, stage: a.stage, next_due: a.next_due, flags: a.flags }))
  };
  return {
    today, year, quarter: quarter ?? null, from, to, definitionsVersion: DEFINITIONS_VERSION,
    // Phase 1.1 areas. Area 1: chosen period. Area 2: as of today, all years. Area 3: last 12 months. Area 4: open as of today, closures in the period.
    period: { ...onTime(inRange, from, to, today),
      breakdowns: { manual: rateGroups(lines, 'manual', from, to, today), section: rateGroups(lines, 'section', from, to, today),
        role: rateGroups(lines, 'role', from, to, today), person: rateGroups(lines, 'person', from, to, today) } },
    current: attentionNow,
    trend: monthlyTrend(trendLines, today),
    registers: { ...reg.summary, kpi: p3.summary.kpi, incidents: p3.summary.incidents, calibration: p4.summary.calibration, providers: p4.summary.providers,
      findings: p5.summary.findings, competence: p5.summary.competence },
    actionAnalytics: actionAnalytics(actions, today, from, to),
    scheduleExists: lines.length > 0,
    schedule: {
      ...onTime(inRange, from, to, today),
      dueSoon: lines.filter(l => l.status === 'Due soon').length,
      overdueAll: lines.filter(l => l.status === 'Overdue' || (l.status === 'Returned' && l.due_date < today)).length,
      awaitingVerification: lines.filter(l => l.status === 'Submitted').length,
      byManual: group(l => l.manual),
      bySection: group(l => l.accountable_section ?? (l.per_section ? l.section_code : null)),
      overdueList: lines.filter(l => !lineDone(l) && !l.not_applicable && l.due_date < today)
        .map(l => ({ id: l.id, code: l.code, manual: l.manual, title: l.title, period_label: l.period_label, due_date: l.due_date, accountable: l.accountable, status: l.status }))
    },
    actions: {
      open: open.length,
      overdue: open.filter(a => a.overdue).length,
      sirOpen: open.filter(a => a.kind === 'SIR').length,
      byStage: Object.entries(open.reduce((m, a) => ({ ...m, [a.stage]: (m[a.stage] ?? 0) + 1 }), {})).map(([stage, count]) => ({ stage, count })),
      closedInRange: actions.filter(a => !a.open && (a.eff_verified_on ?? a.impl_verified_on ?? '') >= from && (a.eff_verified_on ?? a.impl_verified_on ?? '') <= to).length,
      openList: open.map(a => ({ id: a.id, ref_no: a.ref_no, kind: a.kind, sir_no: a.sir_no, title: a.title, section_name: a.section_name, responsible_name: a.responsible_name,
        stage: a.stage, next_due: a.next_due, flags: a.flags, overdue: a.overdue }))
        .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.next_due ?? '9').localeCompare(b.next_due ?? '9'))
    }
  };
}

r.get('/dashboard', ah(async (req, res) => {
  const year = yearOf(req.query.year ?? todayISO().slice(0, 4));
  const quarter = req.query.quarter ? Number(req.query.quarter) : null;
  if (quarter != null && ![1, 2, 3, 4].includes(quarter)) throw bad('Quarter must be 1 to 4.');
  res.json(await qmsSummary(req.user, year, quarter));
}));

/** Number on the QMS menu: section heads, their own overdue, due-soon and returned lines; Coordinator and
 *  Document Controller, lines waiting for their verification (not recorded by them). Others: none. */
r.get('/badge', ah(async (req, res) => {
  const u = req.user;
  const parts = [];
  let n = 0;
  if (u.role === 'owner') {
    const lines = await loadLines(u, ['NOT l.not_applicable', "(l.done_on IS NULL OR l.verify_result = 'Returned')", 'l.due_date <= $1'], [addCalendarDays(todayISO(), 31)]);
    const k = lines.filter(l => ['Overdue', 'Due soon', 'Returned'].includes(l.status)).length;
    if (k) { n += k; parts.push(`${k} of your QMS items are overdue, due soon or returned`); }
  }
  if (MANAGERS.includes(u.role)) {
    const { rows } = await query('SELECT count(*)::int AS n FROM qms_schedule WHERE done_on IS NOT NULL AND verify_result IS NULL AND recorded_by IS DISTINCT FROM $1', [u.id]);
    const k = rows[0].n;
    if (k) { n += k; parts.push(`${k} records waiting for your verification`); }
  }
  // Phase 2: register items this person is expected to act on (risk owner overdue actions; ROA editor: report to COH / RTAP overdue;
  // Document Controller and Compliance Focal Person: licenses needing attention, catch-up plan or SIR needed).
  const reg = await registersAttention(u);
  const p3 = await p3Attention(u);
  const p4 = await p4Attention(u);
  const p5 = await p5Attention(u);
  const regMine = reg.mine + p3.mine + p4.mine + p5.mine;
  if (regMine) { n += regMine; parts.push(`${regMine} register items need action`); }
  res.json({ count: n, label: parts.join('; ') });
}));

/* ---------- Finalized quarterly reports (Phase 1.1): immutable, versioned snapshots ---------- */
const REPORT_ROLES = ['admin', 'qms', 'hrmo', 'viewer'];   // hospital-wide figures: not for section-head accounts
const SNAP_META = `s.id, s.year, s.quarter, s.period_from, s.period_to, s.version, s.data_cutoff_at, s.definitions_version, s.finalized_at, s.note,
  u.full_name AS finalized_by_name`;

r.get('/reports', requireRole(...REPORT_ROLES), ah(async (req, res) => {
  const year = yearOf(req.query.year ?? todayISO().slice(0, 4));
  const quarter = req.query.quarter ? Number(req.query.quarter) : null;
  const { rows } = await query(
    `SELECT ${SNAP_META} FROM qms_report_snapshots s JOIN users u ON u.id = s.finalized_by
      WHERE s.year = $1 AND COALESCE(s.quarter, 0) = $2 ORDER BY s.version DESC`, [year, quarter ?? 0]);
  res.json(rows);
}));

r.get('/reports/:id', requireRole(...REPORT_ROLES), ah(async (req, res) => {
  const s = (await query(`SELECT ${SNAP_META}, s.figures FROM qms_report_snapshots s JOIN users u ON u.id = s.finalized_by WHERE s.id = $1`, [req.params.id])).rows[0];
  if (!s) throw notFound('Report not found.');
  const latest = (await query('SELECT MAX(version)::int AS v FROM qms_report_snapshots WHERE year = $1 AND COALESCE(quarter, 0) = COALESCE($2::int, 0)', [s.year, s.quarter])).rows[0].v;
  res.json({ ...s, latest_version: latest });
}));

r.post('/reports/finalize', requireRole(...MANAGERS), ah(async (req, res) => {
  const year = yearOf(req.body?.year);
  const quarter = req.body?.quarter == null || req.body.quarter === '' ? null : Number(req.body.quarter);
  if (quarter != null && ![1, 2, 3, 4].includes(quarter)) throw bad('Quarter must be 1 to 4.');
  const note = String(req.body?.note ?? '').trim().slice(0, 1000);
  const cutoff = new Date();
  const figures = await qmsSummary(req.user, year, quarter);   // Coordinator and Document Controller see every section
  if (!figures.scheduleExists) throw bad(`There is no ${year} schedule to report on.`);
  const id = await tx(async c => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`qms-report-${year}-${quarter ?? 0}`]);
    const v = (await c.query('SELECT COALESCE(MAX(version), 0)::int + 1 AS v FROM qms_report_snapshots WHERE year = $1 AND COALESCE(quarter, 0) = $2', [year, quarter ?? 0])).rows[0].v;
    if (v > 1 && !note) throw bad(`Version ${v - 1} is already final. Give the reason for a new version (e.g. late records received).`);
    const { rows } = await c.query(
      `INSERT INTO qms_report_snapshots (year, quarter, period_from, period_to, version, data_cutoff_at, figures, definitions_version, finalized_by, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [year, quarter, figures.from, figures.to, v, cutoff, JSON.stringify(figures), DEFINITIONS_VERSION, req.user.id, note]);
    await writeAudit(c, req.user, { action: 'QMS_REPORT_FINALIZED', entity: 'qms_report', entityId: rows[0].id,
      target: `QMS report ${quarter ? `Q${quarter} ` : ''}${year} · version ${v}`,
      next: { version: v, data_cutoff_at: cutoff.toISOString(), on_time_pct: figures.period.pct, definitions_version: DEFINITIONS_VERSION }, details: note, ip: clientIp(req) });
    return rows[0].id;
  });
  res.status(201).json({ id });
}));

/** What is due from me (and, for the QMS Coordinator, what waits for my verification). */
r.get('/my', ah(async (req, res) => {
  const today = todayISO();
  const horizon = new Date(); horizon.setDate(horizon.getDate() + 31);
  const h = `${horizon.getFullYear()}-${String(horizon.getMonth() + 1).padStart(2, '0')}-${String(horizon.getDate()).padStart(2, '0')}`;
  const u = req.user;
  let lines = [];
  if (u.role === 'owner') lines = (await loadLines(u, ['l.due_date <= $1'], [h])).filter(l => l.open);
  else lines = (await loadLines(u, ['l.due_date <= $1', 'q.owner_user_id = $2'], [h, u.id])).filter(l => l.open);
  const toVerify = MANAGERS.includes(u.role)
    ? (await loadLines(u, ["l.done_on IS NOT NULL", 'l.verify_result IS NULL'])).filter(l => l.recorded_by !== u.id) : [];
  // A returned record goes back to whoever recorded it, even when the requirement has no owner or section.
  const ids = new Set(lines.map(l => l.id));
  for (const l of await loadLines({ ...u, role: 'returned' }, ['l.recorded_by = $1', "l.verify_result = 'Returned'"], [u.id])) if (!ids.has(l.id)) lines.push(l);
  const actions = (await loadActions(u)).filter(a => a.open && (
    isMine(u, a) || (a.verifier_user_id === u.id && ['For implementation check', 'For effectiveness check', 'For verification'].includes(a.stage)) ||
    (MANAGERS.includes(u.role) && ['For implementation check', 'For verification'].includes(a.stage) && !a.verifier_user_id && a.completed_by !== u.id)));
  res.json({ today, lines, toVerify, actions });
}));

export default r;
