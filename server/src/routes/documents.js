// Document register: register, update, acknowledge, release, refer, void, list, export.
// No deletes. ARTA dates and reference numbers are computed by the server.
import { Router } from 'express';
import { diff, writeAudit } from '../audit.js';
import { clientIp, requireRole } from '../auth.js';
import { HttpError, ah, bad, clean, forbidden, notFound, toCSV } from '../common.js';
import { query, tx } from '../db.js';
import { documentNo, endorsementNo, nextNumber } from '../numbering.js';
import { artaDates, config, todayISO, workdaysBetween } from '../workdays.js';

const r = Router();
const READ = ['admin', 'hrmo', 'pacd', 'viewer'];
const WRITE = ['admin', 'hrmo', 'pacd'];
const STATUSES = ['Received', 'In Progress', 'For Signature', 'For Release', 'Released', 'Returned', 'Closed'];
const CLOSED = new Set(['Released', 'Closed', 'Void']);
const TRANSACTION = ['Communication', 'Request', 'Complaint', 'General'];
const CLASSES = ['Simple', 'Complex', 'Highly Technical'];
const AUDITED = ['direction', 'doc_type', 'date_of_document', 'subject', 'sender', 'addressee', 'office_code', 'transaction_type', 'classification',
  'clock_start', 'ack_due', 'acknowledged_on', 'deadline', 'status', 'action_taken', 'released_on', 'referred', 'referred_to', 'referral_date',
  'endorsement_no', 'confidential', 'remarks'];

const spec = {
  direction: { type: 'enum', values: ['IN', 'OUT', 'INT'], required: true, label: 'Direction' },
  doc_type: { type: 'text', required: true, max: 60, label: 'Document type' },
  date_of_document: { type: 'date', label: 'Date of document' },
  subject: { type: 'text', required: true, max: 500, label: 'Subject' },
  sender: { type: 'text', max: 200, label: 'From' },
  addressee: { type: 'text', max: 200, label: 'To' },
  office_code: { type: 'text', max: 8, label: 'Responsible office' },
  transaction_type: { type: 'enum', values: TRANSACTION, label: 'Transaction type' },
  classification: { type: 'enum', values: CLASSES, label: 'Classification' },
  clock_start: { type: 'date', label: 'Clock start' },
  acknowledged_on: { type: 'date', label: 'Acknowledged on' },
  status: { type: 'enum', values: STATUSES, label: 'Status' },
  action_taken: { type: 'text', max: 2000 },
  released_on: { type: 'date', label: 'Released on' },
  referred: { type: 'bool' },
  referred_to: { type: 'text', max: 200 },
  referral_date: { type: 'date', label: 'Referral date' },
  confidential: { type: 'bool' },
  remarks: { type: 'text', max: 2000 }
};

/* ---------- Derived flags (computed, never stored) ---------- */
function decorate(d, cfg, today) {
  const open = !CLOSED.has(d.status);
  const dueSoonWd = Number(cfg.settings.DUE_SOON_WD ?? 3);
  const wdLeft = open && d.deadline ? workdaysBetween(today, d.deadline, cfg.holidays) : null;
  return {
    ...d,
    is_open: open,
    overdue: open && !!d.deadline && d.deadline < today,
    due_soon: open && wdLeft != null && wdLeft >= 0 && wdLeft <= dueSoonWd,
    wd_left: wdLeft,
    ack_overdue: !!d.transaction_type && !d.acknowledged_on && !!d.ack_due && d.ack_due < today && d.status !== 'Void',
    // Met deadline = released/closed on or before the deadline (by release date, else last update date)
    met_deadline: !open && d.status !== 'Void' && d.deadline ? (d.released_on ?? d.updated_on ?? d.received_on) <= d.deadline : null
  };
}

/** PACD sees confidential items as number, date and status only. */
const mask = (d, user) => user.role === 'pacd' && d.confidential ? {
  id: d.id, control_no: d.control_no, direction: d.direction, date_received: d.date_received, received_on: d.received_on,
  status: d.status, confidential: true, masked: true, subject: 'Confidential record', doc_type: '—', sender: '', addressee: '',
  office_code: null, deadline: d.deadline, is_open: d.is_open, overdue: d.overdue, due_soon: d.due_soon, wd_left: d.wd_left,
  ack_overdue: d.ack_overdue, transaction_type: d.transaction_type
} : d;

const SELECT = `SELECT d.*, to_char(d.date_received,'YYYY-MM-DD') AS received_on, to_char(d.updated_at,'YYYY-MM-DD') AS updated_on,
  cu.full_name AS created_by_name, uu.full_name AS updated_by_name
  FROM documents d JOIN users cu ON cu.id = d.created_by LEFT JOIN users uu ON uu.id = d.updated_by`;

async function loadOne(client, id) {
  return (await client.query(`${SELECT} WHERE d.id = $1`, [id])).rows[0];
}

/** Apply business rules shared by create and update. */
async function applyRules(client, row, cfg, recompute = true) {
  if (row.direction !== 'IN') { row.transaction_type = row.transaction_type ?? null; }
  if (!row.transaction_type) row.classification = null;
  if (row.transaction_type === 'Complaint') row.classification = null;
  if (row.transaction_type && row.transaction_type !== 'Complaint' && !row.classification) throw bad('Choose a classification for this transaction type.');
  if (!row.clock_start) row.clock_start = row.received_on;
  // Deadlines are fixed when set; they are recomputed only if the inputs change.
  if (recompute) Object.assign(row, artaDates(row, cfg));
  if (row.status === 'Released' && !row.released_on) row.released_on = todayISO();
  if (row.released_on && row.released_on < row.received_on) throw bad('Released date cannot be before the date received.');
  if (row.acknowledged_on && row.acknowledged_on < row.received_on) throw bad('Acknowledgement date cannot be before the date received.');
  if (row.referred && !row.referred_to) throw bad('Enter the office or agency it was referred to.');
  if (!row.referred) { row.referred_to = row.referred_to ?? ''; }
  row.office_code = row.office_code || null; // the office is optional
  if (row.office_code) {
    const ok = await client.query('SELECT 1 FROM sections WHERE code = $1', [row.office_code]);
    if (!ok.rowCount) throw bad('Unknown office.');
  }
}

/** Issue the endorsement number once: in ARTA scope, referred, and referral date entered. */
async function maybeEndorse(client, row) {
  if (row.endorsement_no || !row.referred || !row.referral_date || !row.transaction_type) return null;
  const year = Number(row.received_on.slice(0, 4));
  row.endorsement_no = endorsementNo(year, await nextNumber(client, 'END', year));
  return row.endorsement_no;
}

/* ---------- List (one year at a time) ---------- */
r.get('/', requireRole(...READ), ah(async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const cfg = await config(); const today = todayISO();
  const { rows } = await query(`${SELECT} WHERE date_part('year', d.date_received) = $1 ORDER BY d.date_received DESC, d.control_no DESC`, [year]);
  res.json({ year, today, rows: rows.map(d => mask(decorate(d, cfg, today), req.user)) });
}));

r.get('/export.csv', requireRole('admin', 'hrmo', 'viewer'), ah(async (req, res) => {
  const year = Number(req.query.year) || new Date().getFullYear();
  const cfg = await config(); const today = todayISO();
  const { rows } = await query(`${SELECT} WHERE date_part('year', d.date_received) = $1 ORDER BY d.control_no`, [year]);
  const head = ['Control No', 'Direction', 'Date Received', 'Document Type', 'Subject', 'From', 'To', 'Office', 'Transaction Type', 'Classification',
    'Clock Start', 'Acknowledgement Due', 'Acknowledged On', 'Deadline', 'Status', 'Released On', 'Overdue', 'Met Deadline', 'Referred To',
    'Referral Date', 'Endorsement No', 'Confidential', 'Action Taken', 'Remarks', 'Encoded By'];
  const body = rows.map(x => decorate(x, cfg, today)).map(d => [d.control_no, d.direction, d.received_on, d.doc_type, d.subject, d.sender, d.addressee,
    d.office_code, d.transaction_type, d.classification, d.clock_start, d.ack_due, d.acknowledged_on, d.deadline, d.status, d.released_on,
    d.overdue ? 'Yes' : '', d.met_deadline == null ? '' : d.met_deadline ? 'Yes' : 'No', d.referred_to, d.referral_date, d.endorsement_no,
    d.confidential ? 'Yes' : '', d.action_taken, d.remarks, d.created_by_name]);
  await tx(c => writeAudit(c, req.user, { action: 'EXPORTED', entity: 'document', target: `Register ${year} (CSV)`, details: `${rows.length} rows`, ip: clientIp(req) }));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="document-register-${year}.csv"`);
  res.send('﻿' + toCSV([head, ...body]));
}));

/* ---------- One record + its history ---------- */
r.get('/:id', requireRole(...READ), ah(async (req, res) => {
  const d = await loadOne({ query }, req.params.id);
  if (!d) throw notFound('Document not found.');
  const cfg = await config();
  const out = mask(decorate(d, cfg, todayISO()), req.user);
  const history = out.masked ? [] : (await query(
    `SELECT ts, username, role, action, prev, next, details FROM audit_log WHERE entity = 'document' AND entity_id = $1 ORDER BY id DESC`, [d.id])).rows;
  res.json({ ...out, history });
}));

/* ---------- Register ---------- */
r.post('/', requireRole(...WRITE), ah(async (req, res) => {
  const b = clean(req.body, spec);
  const cfg = await config();
  const created = await tx(async c => {
    const now = (await c.query("SELECT now() AS ts, to_char(now(),'YYYY-MM-DD') AS d")).rows[0];
    const year = Number(now.d.slice(0, 4));
    const row = {
      status: 'Received', referred: false, confidential: false, sender: '', addressee: '', action_taken: '', referred_to: '', remarks: '',
      ...b, received_on: now.d, endorsement_no: null
    };
    if (row.status === 'Void') throw bad('Invalid status.');
    if (row.direction !== 'IN') { row.transaction_type = null; row.classification = null; }
    await applyRules(c, row, cfg);
    if (req.user.role === 'pacd' && row.status !== 'Received') row.status = 'Received';
    const control_no = documentNo(row.direction, year, await nextNumber(c, row.direction, year));
    await maybeEndorse(c, row);
    const { rows } = await c.query(
      `INSERT INTO documents (control_no, direction, doc_type, date_received, date_of_document, subject, sender, addressee, office_code,
         transaction_type, classification, clock_start, ack_due, acknowledged_on, deadline, status, action_taken, released_on,
         referred, referred_to, referral_date, endorsement_no, confidential, remarks, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25) RETURNING id`,
      [control_no, row.direction, row.doc_type, now.ts, row.date_of_document ?? null, row.subject, row.sender ?? '', row.addressee ?? '', row.office_code ?? null,
       row.transaction_type ?? null, row.classification ?? null, row.clock_start, row.ack_due, row.acknowledged_on ?? null, row.deadline, row.status,
       row.action_taken ?? '', row.released_on ?? null, !!row.referred, row.referred_to ?? '', row.referral_date ?? null, row.endorsement_no,
       !!row.confidential, row.remarks ?? '', req.user.id]);
    await writeAudit(c, req.user, {
      action: 'DOC_REGISTERED', entity: 'document', entityId: rows[0].id, target: control_no,
      next: { direction: row.direction, subject: row.confidential ? '(confidential)' : row.subject, transaction_type: row.transaction_type, deadline: row.deadline },
      details: row.endorsement_no ? `Endorsement ${row.endorsement_no} issued` : '', ip: clientIp(req)
    });
    return loadOne(c, rows[0].id);
  });
  res.status(201).json(mask(decorate(created, cfg, todayISO()), req.user));
}));

/* ---------- Update ---------- */
r.patch('/:id', requireRole(...WRITE), ah(async (req, res) => {
  const b = clean(req.body, spec, { partial: true });
  const cfg = await config();
  const updated = await tx(async c => {
    const before = (await c.query(`${SELECT} WHERE d.id = $1 FOR UPDATE OF d`, [req.params.id])).rows[0];
    if (!before) throw notFound('Document not found.');
    if (before.status === 'Void') throw bad('A voided record cannot be changed.');
    // The Edit form sends every field. If someone else saved in the meantime, saving would undo their work.
    if ('seen_updated_at' in (req.body ?? {}) && (req.body.seen_updated_at ?? null) !== (before.updated_at?.toISOString() ?? null))
      throw new HttpError(409, `${before.updated_by_name ?? 'Someone else'} changed this record after you opened it. Nothing was saved. Close this form, open the record again, and re-enter your change.`);
    if (req.user.role === 'pacd') {
      if (before.confidential) throw forbidden('Confidential records can only be updated by HRMU.');
      if ('confidential' in b && b.confidential !== before.confidential && b.confidential === false) throw forbidden('Only HRMU can remove the confidential flag.');
    }
    if ('direction' in b && b.direction !== before.direction) throw bad('Direction cannot change after registration (it is part of the control number).');
    const row = { ...before, ...b };
    if (row.endorsement_no && 'referred' in b && !b.referred) row.referred = true; // endorsement already issued stays on record
    const recompute = ['transaction_type', 'classification', 'clock_start'].some(k => k in b && b[k] !== before[k]);
    await applyRules(c, row, cfg, recompute);
    const issued = await maybeEndorse(c, row);
    const d = diff(before, row, AUDITED);
    if (!d) return before;
    await c.query(
      `UPDATE documents SET doc_type=$1, date_of_document=$2, subject=$3, sender=$4, addressee=$5, office_code=$6, transaction_type=$7,
         classification=$8, clock_start=$9, ack_due=$10, acknowledged_on=$11, deadline=$12, status=$13, action_taken=$14, released_on=$15,
         referred=$16, referred_to=$17, referral_date=$18, endorsement_no=$19, confidential=$20, remarks=$21, updated_by=$22, updated_at=now()
       WHERE id=$23`,
      [row.doc_type, row.date_of_document, row.subject, row.sender, row.addressee, row.office_code, row.transaction_type, row.classification,
       row.clock_start, row.ack_due, row.acknowledged_on, row.deadline, row.status, row.action_taken, row.released_on, row.referred,
       row.referred_to, row.referral_date, row.endorsement_no, row.confidential, row.remarks, req.user.id, before.id]);
    const action = issued ? 'ENDORSEMENT_ISSUED' : d.next.status ? 'STATUS_CHANGED' : d.next.acknowledged_on ? 'ACKNOWLEDGED' : 'DOC_UPDATED';
    await writeAudit(c, req.user, { action, entity: 'document', entityId: before.id, target: before.control_no, ...d,
      details: issued ? `Endorsement ${issued} issued` : '', ip: clientIp(req) });
    return loadOne(c, before.id);
  });
  res.json(mask(decorate(updated, cfg, todayISO()), req.user));
}));

/* ---------- Void (instead of delete) ---------- */
r.post('/:id/void', requireRole('admin', 'hrmo'), ah(async (req, res) => {
  const reason = String(req.body?.reason ?? '').trim();
  if (reason.length < 5) throw bad('State the reason for voiding (at least 5 characters).');
  const cfg = await config();
  const updated = await tx(async c => {
    const before = (await c.query('SELECT id, control_no, status FROM documents WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
    if (!before) throw notFound('Document not found.');
    if (before.status === 'Void') throw bad('Already void.');
    await c.query("UPDATE documents SET status='Void', void_reason=$1, updated_by=$2, updated_at=now() WHERE id=$3", [reason, req.user.id, before.id]);
    await writeAudit(c, req.user, { action: 'DOC_VOIDED', entity: 'document', entityId: before.id, target: before.control_no,
      prev: { status: before.status }, next: { status: 'Void' }, details: reason, ip: clientIp(req) });
    return loadOne(c, before.id);
  });
  res.json(mask(decorate(updated, cfg, todayISO()), req.user));
}));

export default r;
