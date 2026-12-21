// QMS Monitoring tests: due-date rules (unit) and the /api/qms endpoints (end to end).
// Run with the other tests: npm test (needs the ordo_test database; it is wiped).
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://ordo:devpass@localhost:5432/ordo_test';
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { createApp } = await import('../src/index.js');
const { hashPassword } = await import('../src/auth.js');
const { verifyChain } = await import('../src/audit.js');
const { todayISO, addWorkdays } = await import('../src/workdays.js');
const qms = await import('../src/qms.js');

let server, base;
const jars = {};
const ids = {};

async function api(who, method, path, body) {
  const res = await fetch(base + '/api' + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ordo', ...(jars[who] ? { Cookie: jars[who] } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const cookie = res.headers.get('set-cookie');
  if (cookie) jars[who] = cookie.split(';')[0];
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
}

async function makeUser(username, role, section = null) {
  const { rows } = await pool.query(
    "INSERT INTO users (username, full_name, role, section_code, password_hash, must_change_password) VALUES ($1,$2,$3,$4,$5,false) RETURNING id",
    [username, username.toUpperCase(), role, section, await hashPassword('Passw0rd!')]);
  ids[username] = rows[0].id;
  const r = await api(username, 'POST', '/auth/login', { username, password: 'Passw0rd!' });
  assert.equal(r.status, 200, `login ${username}`);
}

const NO_HOLIDAYS = new Set();
const HOLIDAYS_2027 = new Set(['2027-01-01', '2027-04-09', '2027-05-01', '2027-06-12', '2027-11-30', '2027-12-25', '2027-12-30']);
const today = todayISO();
const year = Number(today.slice(0, 4));

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ quiet: true });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role, sec] of [['dc', 'admin'], ['coord', 'qms'], ['enc', 'hrmo'], ['coh', 'viewer'], ['pacd1', 'pacd'], ['lead1', 'lead'],
    ['labhead', 'owner', 'LAB'], ['radhead', 'owner', 'RAD'], ['auditor', 'owner', 'HRM']]) await makeUser(u, role, sec);
});
after(async () => { server.close(); await pool.end(); });

describe('Due-date rules', () => {
  test('periods of each frequency', () => {
    assert.equal(qms.periodsOf(2027, 'Monthly').length, 12);
    assert.deepEqual(qms.periodsOf(2027, 'Quarterly')[1], { period: '2027-Q2', start: '2027-04-01', end: '2027-06-30' });
    assert.deepEqual(qms.periodsOf(2027, 'Semestral').map(p => p.period), ['2027-H1', '2027-H2']);
    assert.deepEqual(qms.periodsOf(2027, 'Yearly'), [{ period: '2027', start: '2027-01-01', end: '2027-12-31' }]);
  });
  test('end of period falls back to the last working day', () => {
    const jan = qms.periodsOf(2027, 'Monthly')[0]; // Jan 31, 2027 is a Sunday
    assert.equal(qms.dueDateOf({ due_rule: 'end', due_wd: 0 }, jan, HOLIDAYS_2027), '2027-01-29');
  });
  test('working days after the quarter skip weekends and holidays', () => {
    const q1 = qms.periodsOf(2027, 'Quarterly')[0]; // Mar 31 + 10 working days, Apr 9 is a holiday
    assert.equal(qms.dueDateOf({ due_rule: 'end', due_wd: 10 }, q1, HOLIDAYS_2027), '2027-04-15');
  });
  test('fixed month and day; empty day = last day of the month', () => {
    const y = qms.periodsOf(2027, 'Yearly')[0];
    assert.equal(qms.dueDateOf({ due_rule: 'fixed', due_month: 1, due_day: 21 }, y, HOLIDAYS_2027), '2027-01-21');
    assert.equal(qms.dueDateOf({ due_rule: 'fixed', due_month: 1, due_day: null }, y, HOLIDAYS_2027), '2027-01-29');
    assert.equal(qms.dueDateOf({ due_rule: 'fixed', due_month: 2, due_day: 31 }, y, HOLIDAYS_2027), '2027-02-26'); // Feb 28 is a Sunday
  });
  test('line status and on-time figures', () => {
    const base = { not_applicable: false, verify_result: null };
    assert.equal(qms.lineStatus({ ...base, due_date: '2027-01-10', done_on: null }, '2027-01-11', 7), 'Overdue');
    assert.equal(qms.lineStatus({ ...base, due_date: '2027-01-15', done_on: null }, '2027-01-11', 7), 'Due soon');
    assert.equal(qms.lineStatus({ ...base, due_date: '2027-03-15', done_on: null }, '2027-01-11', 7), 'Pending');
    assert.equal(qms.lineStatus({ ...base, due_date: '2027-01-10', done_on: '2027-01-12' }, '2027-01-13', 7), 'Submitted');
    assert.equal(qms.lineStatus({ ...base, due_date: '2027-01-10', done_on: '2027-01-12', verify_result: 'Returned' }, '2027-01-13', 7), 'Returned');
    const lines = [
      { ...base, due_date: '2027-01-10', done_on: '2027-01-09' },                              // on time
      { ...base, due_date: '2027-01-10', done_on: '2027-01-12' },                              // late
      { ...base, due_date: '2027-01-10', done_on: null },                                      // overdue
      { ...base, due_date: '2027-01-10', done_on: '2027-01-09', verify_result: 'Returned' },   // returned = not done
      { ...base, due_date: '2027-01-10', done_on: null, not_applicable: true },                // left out
      { ...base, due_date: '2027-03-10', done_on: null }                                       // not yet due: left out
    ];
    assert.deepEqual(qms.onTime(lines, '2027-01-01', '2027-03-31', '2027-01-20'), { due: 4, onTime: 1, late: 1, overdue: 2, pct: 25 });
  });
  test('SIR stage deadlines', () => {
    const sir = { kind: 'SIR', classification: 'Minor', detected_on: '2027-02-01', issued_on: '2027-02-02' };
    const d = qms.actionDues(sir, NO_HOLIDAYS);
    assert.equal(d.issue_due, '2027-02-04');                      // 3 working days after detection
    assert.equal(d.rca_due, '2027-02-16');                        // minor: 10 working days after issue
    assert.equal(qms.actionDues({ ...sir, classification: 'Major' }, NO_HOLIDAYS).rca_due, '2027-02-23');
    assert.equal(qms.actionDues({ ...sir, classification: 'Sentinel' }, NO_HOLIDAYS).rca_due, '2027-03-03'); // 30 calendar days
    const done = qms.actionDues({ ...sir, committed_date: '2027-03-31', completed_on: '2027-03-30' }, NO_HOLIDAYS);
    assert.equal(done.impl_check_due, '2027-04-30');
    assert.deepEqual([done.eff_from, done.eff_due], ['2027-06-30', '2027-09-30']);
    assert.equal(qms.actionDues({ kind: 'Change review', detected_on: '2027-01-15' }, NO_HOLIDAYS).action_due, '2027-04-15');
    const st = qms.actionState({ ...sir, rca_done_on: null }, '2027-02-20', NO_HOLIDAYS);
    assert.equal(st.stage, 'For root cause'); assert.ok(st.overdue);
  });
});

describe('Requirements and schedule', () => {
  test('37 requirements are loaded from the manuals', async () => {
    const r = await api('coh', 'GET', '/qms/requirements');
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 37);
    assert.ok(r.body.some(q => q.manual === 'AO-05'));
    assert.ok(!r.body.some(q => q.manual === 'AO-15'));
  });
  test('only the QMS Coordinator or Document Controller builds the schedule', async () => {
    assert.equal((await api('enc', 'POST', '/qms/schedule/generate', { year })).status, 403);
    assert.equal((await api('labhead', 'POST', '/qms/schedule/generate', { year })).status, 403);
  });
  test('schedule: one line per period, and per section for section requirements', async () => {
    const r = await api('coord', 'POST', '/qms/schedule/generate', { year });
    assert.equal(r.status, 200);
    // 133 hospital-wide lines + 2 per-section requirements × 4 quarters × 3 sections with owner accounts (HRM, LAB, RAD)
    assert.equal(r.body.created, 133 + 2 * 4 * 3);
    assert.equal((await api('coord', 'POST', '/qms/schedule/generate', { year })).body.created, 0, 'building again adds nothing');
  });
  test('a section head sees only their section\'s lines', async () => {
    const r = await api('labhead', 'GET', `/qms/schedule?year=${year}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.lines.length, 8);
    assert.ok(r.body.lines.every(l => l.section_code === 'LAB'));
    const all = await api('coh', 'GET', `/qms/schedule?year=${year}`);
    assert.equal(all.body.lines.length, 133 + 24);
  });
  test('assigning a responsible person and editing the due rule', async () => {
    const q = (await api('dc', 'GET', '/qms/requirements')).body.find(x => x.code === 'QR-035');
    assert.equal((await api('coord', 'PATCH', `/qms/requirements/${q.id}`, { owner_user_id: ids.radhead })).status, 403, 'requirements list: Document Controller only');
    assert.equal((await api('dc', 'PATCH', `/qms/requirements/${q.id}`, { owner_user_id: ids.radhead, due_wd: 5 })).status, 200);
    const lines = (await api('radhead', 'GET', `/qms/schedule?year=${year}`)).body.lines.filter(l => l.code === 'QR-035');
    assert.equal(lines.length, 12, 'the assigned person now sees the monthly lines');
    assert.equal(lines[0].due_date, addWorkdays(`${year}-01-31`, 5, HOLIDAYS_2027.has(`${year}-01-01`) ? HOLIDAYS_2027 : NO_HOLIDAYS), 'due dates recomputed');
    assert.equal((await api('dc', 'PATCH', `/qms/requirements/${q.id}`, { due_rule: 'fixed', due_month: 3 })).status, 400, 'fixed date only for yearly');
  });
  test('new requirement gets its lines at once', async () => {
    const r = await api('dc', 'POST', '/qms/requirements', { manual: 'AO-07', title: 'Test: quarterly check', frequency: 'Quarterly', due_rule: 'end', due_wd: 0 });
    assert.equal(r.status, 201);
    const lines = (await api('dc', 'GET', `/qms/schedule?year=${year}`)).body.lines.filter(l => l.title === 'Test: quarterly check');
    assert.equal(lines.length, 4);
    assert.equal(lines[0].code, 'QR-038');
  });
});

describe('Recording and verifying a line', () => {
  let lab, other;
  test('section head records their own line, not another section\'s', async () => {
    const mine = (await api('labhead', 'GET', `/qms/schedule?year=${year}`)).body.lines;
    lab = mine.find(l => l.code === 'QR-010');
    other = (await api('coh', 'GET', `/qms/schedule?year=${year}`)).body.lines.find(l => l.code === 'QR-010' && l.section_code === 'RAD');
    assert.equal((await api('labhead', 'PATCH', `/qms/schedule/${other.id}/record`, { done_on: today, record_ref: 'x' })).status, 403);
    assert.equal((await api('coh', 'PATCH', `/qms/schedule/${lab.id}/record`, { done_on: today, record_ref: 'x' })).status, 403, 'AO/COH view only');
    assert.equal((await api('labhead', 'PATCH', `/qms/schedule/${lab.id}/record`, { done_on: today, record_ref: '' })).status, 400, 'record reference required');
    const r = await api('labhead', 'PATCH', `/qms/schedule/${lab.id}/record`, { done_on: today, record_ref: 'ROA Register, LAB rows, updated' });
    assert.equal(r.status, 200);
    const l = (await api('labhead', 'GET', `/qms/schedule/${lab.id}`)).body;
    assert.equal(l.status, 'Submitted');
    assert.equal(l.history[0].action, 'QMS_LINE_RECORDED');
  });
  test('nobody verifies their own entry; HRMU encoder cannot verify', async () => {
    const enc = (await api('enc', 'GET', `/qms/schedule?year=${year}`)).body.lines.find(l => l.code === 'QR-001' && l.period === `${year}-01`);
    assert.equal((await api('coord', 'PATCH', `/qms/schedule/${enc.id}/record`, { done_on: `${year}-01-29`, record_ref: 'Backup log Jan' })).status, 200);
    assert.equal((await api('coord', 'POST', `/qms/schedule/${enc.id}/verify`, { result: 'Verified' })).status, 403);
    assert.equal((await api('enc', 'POST', `/qms/schedule/${lab.id}/verify`, { result: 'Verified' })).status, 403);
    assert.equal((await api('dc', 'POST', `/qms/schedule/${enc.id}/verify`, { result: 'Verified' })).status, 200);
  });
  test('return needs a reason; returned line can be recorded again', async () => {
    assert.equal((await api('coord', 'POST', `/qms/schedule/${lab.id}/verify`, { result: 'Returned' })).status, 400);
    assert.equal((await api('coord', 'POST', `/qms/schedule/${lab.id}/verify`, { result: 'Returned', remark: 'Two actions have no status' })).status, 200);
    assert.equal((await api('labhead', 'GET', `/qms/schedule/${lab.id}`)).body.status, 'Returned');
    assert.equal((await api('labhead', 'PATCH', `/qms/schedule/${lab.id}/record`, { done_on: today, record_ref: 'ROA Register, all LAB rows' })).status, 200);
    assert.equal((await api('coord', 'POST', `/qms/schedule/${lab.id}/verify`, { result: 'Verified' })).status, 200);
    assert.equal((await api('labhead', 'PATCH', `/qms/schedule/${lab.id}/record`, { done_on: today, record_ref: 'changed' })).status, 400, 'verified lines are locked');
  });
  test('not applicable and moving a due date need a reason', async () => {
    const l = (await api('coord', 'GET', `/qms/schedule?year=${year}`)).body.lines.find(x => x.code === 'QR-017' && !x.done_on);
    assert.equal((await api('coord', 'POST', `/qms/schedule/${l.id}/not-applicable`, { not_applicable: true })).status, 400);
    assert.equal((await api('coord', 'POST', `/qms/schedule/${l.id}/not-applicable`, { not_applicable: true, reason: 'Bulletin under repair' })).status, 200);
    const m = (await api('coord', 'GET', `/qms/schedule?year=${year}`)).body.lines.find(x => x.code === 'QR-018');
    assert.equal((await api('labhead', 'POST', `/qms/schedule/${m.id}/due`, { due_date: `${year}-02-15`, reason: 'x' })).status, 403);
    assert.equal((await api('coord', 'POST', `/qms/schedule/${m.id}/due`, { due_date: `${year}-02-15`, reason: 'New CQIC chair' })).status, 200);
  });
  test('CSV export', async () => {
    const r = await api('coh', 'GET', `/qms/schedule?year=${year}&format=csv`);
    assert.equal(r.status, 200);
    assert.match(r.body, /Code,Manual,What must be done/);
  });
});

describe('SIR and Action Tracker', () => {
  let sir;
  const d = n => { const t = new Date(); t.setDate(t.getDate() - n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  test('only HRMU, the QMS Coordinator or the Document Controller open items', async () => {
    const body = { kind: 'SIR', sir_no: '26-001', source: 'Internal audit', source_ref: 'IQA finding 3', classification: 'Minor', title: 'Expired reagent in use',
      section_code: 'LAB', verifier_user_id: ids.auditor, detected_on: d(40), issued_on: d(39) };
    assert.equal((await api('labhead', 'POST', '/qms/actions', body)).status, 403);
    assert.equal((await api('coord', 'POST', '/qms/actions', { ...body, classification: null })).status, 400, 'SIR needs a classification');
    const r = await api('coord', 'POST', '/qms/actions', body);
    assert.equal(r.status, 201);
    sir = (await api('coord', 'GET', `/qms/actions/${r.body.id}`)).body;
    assert.match(sir.ref_no, /^ACT-\d{4}-001$/);
    assert.equal(sir.stage, 'For root cause');
    assert.ok(sir.flags.includes('Root cause analysis overdue'));
  });
  test('the responsible section updates its own item only', async () => {
    assert.equal((await api('radhead', 'PATCH', `/qms/actions/${sir.id}`, { root_cause: 'x' })).status, 403);
    assert.equal((await api('radhead', 'GET', `/qms/actions/${sir.id}`)).status, 403);
    const r = await api('labhead', 'PATCH', `/qms/actions/${sir.id}`, { root_cause: 'No expiry check at receiving', corrective_action: 'Add expiry check to receiving log', rca_done_on: d(30), committed_date: d(5) });
    assert.equal(r.status, 200);
    assert.equal((await api('labhead', 'PATCH', `/qms/actions/${sir.id}`, { title: 'changed' })).status, 200, 'head fields are ignored for section heads');
    assert.equal((await api('labhead', 'GET', `/qms/actions/${sir.id}`)).body.title, 'Expired reagent in use');
    const s = (await api('labhead', 'GET', `/qms/actions/${sir.id}`)).body;
    assert.equal(s.stage, 'Action ongoing');
    assert.ok(s.flags.some(f => f.startsWith('Action overdue')));
  });
  test('extending a committed date: QMS Coordinator only, with a reason', async () => {
    assert.equal((await api('labhead', 'PATCH', `/qms/actions/${sir.id}`, { committed_date: d(-20) })).status, 403);
    assert.equal((await api('coord', 'PATCH', `/qms/actions/${sir.id}`, { committed_date: d(-20) })).status, 400);
    assert.equal((await api('coord', 'PATCH', `/qms/actions/${sir.id}`, { committed_date: d(-20), extension_reason: 'Supplier delivery delayed' })).status, 200);
    const h = (await api('coord', 'GET', `/qms/actions/${sir.id}`)).body.history;
    assert.equal(h[0].action, 'QMS_ACTION_EXTENDED');
  });
  test('implementation is verified by someone other than the section; effectiveness waits 3 months', async () => {
    assert.equal((await api('labhead', 'PATCH', `/qms/actions/${sir.id}`, { completed_on: d(100) })).status, 200);
    assert.equal((await api('labhead', 'POST', `/qms/actions/${sir.id}/verify`, { stage: 'implementation', result: 'Implemented', verified_on: today })).status, 403);
    assert.equal((await api('radhead', 'POST', `/qms/actions/${sir.id}/verify`, { stage: 'implementation', result: 'Implemented', verified_on: today })).status, 403, 'not the verifier');
    assert.equal((await api('auditor', 'POST', `/qms/actions/${sir.id}/verify`, { stage: 'implementation', result: 'Implemented', verified_on: today })).status, 200, 'assigned auditor');
    let s = (await api('coord', 'GET', `/qms/actions/${sir.id}`)).body;
    assert.equal(s.stage, 'For effectiveness check');
    assert.equal((await api('coord', 'POST', `/qms/actions/${sir.id}/verify`, { stage: 'effectiveness', result: 'Not effective', verified_on: today })).status, 400, 'reason needed');
    assert.equal((await api('coord', 'POST', `/qms/actions/${sir.id}/verify`, { stage: 'effectiveness', result: 'Effective', verified_on: today, remarks: 'No recurrence in 3 months' })).status, 200);
    s = (await api('coord', 'GET', `/qms/actions/${sir.id}`)).body;
    assert.equal(s.stage, 'Closed – effective');
    assert.equal((await api('coord', 'PATCH', `/qms/actions/${sir.id}`, { title: 'x' })).status, 400, 'closed items are locked');
  });
  test('effectiveness cannot be checked before 3 months', async () => {
    const r = await api('enc', 'POST', '/qms/actions', { kind: 'SIR', classification: 'Major', title: 'Late lab results', section_code: 'LAB', detected_on: d(20), issued_on: d(19),
      rca_done_on: d(15), committed_date: d(10), completed_on: d(10), root_cause: 'x' });
    assert.equal(r.status, 201);
    assert.equal((await api('coord', 'POST', `/qms/actions/${r.body.id}/verify`, { stage: 'implementation', result: 'Implemented', verified_on: today })).status, 200);
    const e = await api('coord', 'POST', `/qms/actions/${r.body.id}/verify`, { stage: 'effectiveness', result: 'Effective', verified_on: today });
    assert.equal(e.status, 400);
    assert.match(e.body.error, /3 to 6 months/);
  });
  test('MR action: target date, completion, verification; cancel needs a reason', async () => {
    const r = await api('coord', 'POST', '/qms/actions', { kind: 'MR action', source: 'Management review', source_ref: 'MR January 2027', title: 'Hire a biomed technician',
      section_code: 'ADM', committed_date: d(-30) });
    assert.equal(r.status, 201);
    let s = (await api('coord', 'GET', `/qms/actions/${r.body.id}`)).body;
    assert.equal(s.stage, 'Open');
    assert.equal((await api('coord', 'POST', `/qms/actions/${r.body.id}/cancel`, {})).status, 400);
    assert.equal((await api('coord', 'POST', `/qms/actions/${r.body.id}/cancel`, { reason: 'Entered twice' })).status, 200);
    s = (await api('coord', 'GET', `/qms/actions/${r.body.id}`)).body;
    assert.equal(s.stage, 'Cancelled');
  });
});

describe('Dashboard, My items and audit', () => {
  test('QMS dashboard figures', async () => {
    const r = await api('coh', 'GET', `/qms/dashboard?year=${year}`);
    assert.equal(r.status, 200);
    assert.ok(r.body.schedule.due > 0);
    assert.ok(r.body.schedule.byManual.some(m => m.key === 'AO-02'));
    assert.ok(r.body.schedule.overdueList.length > 0);
    assert.equal(r.body.actions.open, 1);
    const q = await api('coh', 'GET', `/qms/dashboard?year=${year}&quarter=5`);
    assert.equal(q.status, 400);
  });
  test('main dashboard carries a QMS card for QMS roles only', async () => {
    assert.ok((await api('coh', 'GET', '/dashboard')).body.qms);
    assert.ok((await api('labhead', 'GET', '/dashboard')).body.qms);
    assert.equal((await api('pacd1', 'GET', '/dashboard')).body.qms, undefined);
    assert.equal((await api('lead1', 'GET', '/dashboard')).body.qms, undefined);
    assert.equal((await api('pacd1', 'GET', '/qms/schedule')).status, 403);
    assert.equal((await api('lead1', 'GET', '/qms/actions')).status, 403);
  });
  test('My items', async () => {
    const lab = (await api('labhead', 'GET', '/qms/my')).body;
    assert.ok(lab.lines.every(l => l.section_code === 'LAB'));
    assert.equal(lab.actions.length, 1, 'the open Major SIR of the Laboratory');
    const coord = (await api('coord', 'GET', '/qms/my')).body;
    assert.ok(Array.isArray(coord.toVerify));
  });
  test('section head accounts need a section', async () => {
    assert.equal((await api('dc', 'POST', '/users', { username: 'phahead', full_name: 'Pharmacy Head', role: 'owner' })).status, 400);
    assert.equal((await api('dc', 'POST', '/users', { username: 'phahead', full_name: 'Pharmacy Head', role: 'owner', section_code: 'pha' })).status, 201);
    assert.equal((await api('dc', 'POST', '/users', { username: 'xx1', full_name: 'X', role: 'owner', section_code: 'NOPE' })).status, 400);
  });
  test('audit chain is intact after QMS changes', async () => {
    const v = await verifyChain(pool);
    assert.ok(v.ok, `chain broken at ${v.brokenAt}`);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM audit_log WHERE entity LIKE 'qms%'");
    assert.ok(rows[0].n > 10);
  });
});
