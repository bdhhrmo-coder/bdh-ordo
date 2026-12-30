// QMS Phase 1.1 tests: dashboard calculations, migration 006, snapshots, escalations, verify selected, access.
// IDs (D1, M1, R1 …) follow the acceptance test matrix in the Phase 1.1 plan. Needs the ordo_test database (wiped).
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://ordo:devpass@localhost:5432/ordo_test';
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { createApp } = await import('../src/index.js');
const { hashPassword } = await import('../src/auth.js');
const { verifyChain } = await import('../src/audit.js');
const { todayISO } = await import('../src/workdays.js');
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
async function makeUser(username, role, section = null, full = username.toUpperCase()) {
  const { rows } = await pool.query(
    "INSERT INTO users (username, full_name, role, section_code, password_hash, must_change_password) VALUES ($1,$2,$3,$4,$5,false) RETURNING id",
    [username, full, role, section, await hashPassword('Passw0rd!')]);
  ids[username] = rows[0].id;
  assert.equal((await api(username, 'POST', '/auth/login', { username, password: 'Passw0rd!' })).status, 200);
}
const today = todayISO();
const year = Number(today.slice(0, 4));
const L = (o) => ({ manual: 'AO-02', per_section: false, not_applicable: false, done_on: null, verify_result: null, responsible: 'Document Controller', owner_name: null, owner_section: null, ...o });

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  // M1: start from a Phase 1 database (migrations up to 005) holding records, then apply 006.
  await migrate({ quiet: true, until: '005_qms_requirements.sql' });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role, sec] of [['dc', 'admin'], ['coord', 'qms'], ['enc', 'hrmo'], ['coh', 'viewer'], ['pacd1', 'pacd'],
    ['labhead', 'owner', 'LAB'], ['radhead', 'owner', 'RAD']]) await makeUser(u, role, sec);
  assert.equal((await api('coord', 'POST', '/qms/schedule/generate', { year })).status, 200);
  assert.equal((await api('enc', 'POST', '/qms/actions', { kind: 'SIR', sir_no: 'T-1', classification: 'Minor', title: 'Test SIR', section_code: 'LAB', detected_on: today })).status, 201);
  before006 = await tableState();
  await migrate({ quiet: true, until: '006_qms_phase11.sql' });
  after006 = await tableState();
  await migrate({ quiet: true }); // later migrations (007 registers) are tested in their own files; the QMS screens read them
});
let before006, after006;
const TABLES = ['users', 'qms_requirements', 'qms_schedule', 'qms_actions', 'audit_log', 'settings', 'sections'];
async function tableState() {
  const out = {};
  for (const t of TABLES) out[t] = (await pool.query(`SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) AS h, count(*)::int AS n FROM ${t} x`)).rows[0];
  out.reqs = (await pool.query('SELECT code, manual, title, frequency, due_rule, due_wd, due_month, due_day, owner_user_id, per_section, notes, active FROM qms_requirements ORDER BY code')).rows;
  return out;
}

describe('Migration 006', () => {
  test('M1 applies on a Phase 1 database with records; existing rows unchanged', async () => {
    const now = after006;
    for (const t of ['users', 'qms_schedule', 'qms_actions', 'audit_log', 'sections']) assert.deepEqual(now[t], before006[t], t);
    assert.equal(now.settings.n, before006.settings.n + 1, 'one new setting');
    const { rows } = await pool.query("SELECT file FROM schema_migrations WHERE file = '006_qms_phase11.sql'");
    assert.equal(rows.length, 1);
  });
  test('M2 all 37 requirements present, not confirmed, nothing else changed', async () => {
    const now = await tableState();
    assert.equal(now.reqs.length, 37);
    assert.deepEqual(now.reqs, before006.reqs);
    const c = await pool.query('SELECT count(*)::int AS n FROM qms_requirements WHERE due_confirmed');
    assert.equal(c.rows[0].n, 0);
  });
  test('M3 finalized report rows cannot be changed or deleted', async () => {
    const { rows } = await pool.query(`INSERT INTO qms_report_snapshots (year, quarter, period_from, period_to, version, data_cutoff_at, figures, definitions_version, finalized_by)
      VALUES (2020, 1, '2020-01-01', '2020-03-31', 1, now(), '{}', 'test', $1) RETURNING id`, [ids.coord]);
    await assert.rejects(pool.query("UPDATE qms_report_snapshots SET note = 'x' WHERE id = $1", [rows[0].id]), /cannot be changed/);
    await assert.rejects(pool.query('DELETE FROM qms_report_snapshots WHERE id = $1', [rows[0].id]), /cannot be changed/);
    await assert.rejects(pool.query('TRUNCATE qms_report_snapshots'), /cannot be changed/);
    await assert.rejects(pool.query(`INSERT INTO qms_report_snapshots (year, quarter, period_from, period_to, version, data_cutoff_at, figures, definitions_version, finalized_by)
      VALUES (2020, 1, '2020-01-01', '2020-03-31', 2, now(), '{}', 'test', $1)`, [ids.coord]), /check/i, 'a later version needs a note');
  });
  test('M4 escalation rows: response can be filled once; nothing else changes; no delete', async () => {
    const a = (await pool.query("SELECT id FROM qms_actions LIMIT 1")).rows[0].id;
    const { rows } = await pool.query(`INSERT INTO qms_action_escalations (action_id, level, escalated_to, escalated_at, initiated_by, remarks)
      VALUES ($1, 1, 'Chief of Hospital', now(), $2, 'test') RETURNING id`, [a, ids.coord]);
    const id = rows[0].id;
    await assert.rejects(pool.query("UPDATE qms_action_escalations SET remarks = 'changed' WHERE id = $1", [id]), /only the management response/);
    await pool.query("UPDATE qms_action_escalations SET response = 'noted', response_on = now()::date, response_recorded_by = $2, response_recorded_at = now() WHERE id = $1", [id, ids.coord]);
    await assert.rejects(pool.query("UPDATE qms_action_escalations SET response = 'again' WHERE id = $1", [id]), /already recorded/);
    await assert.rejects(pool.query('DELETE FROM qms_action_escalations WHERE id = $1', [id]), /cannot be deleted/);
    // test rows written straight to the tables above are not removed: they cannot be. Later tests count from here.
  });
});
after(async () => { server.close(); await pool.end(); });

describe('Dashboard calculations (pure)', () => {
  const lines = [
    L({ due_date: '2027-01-29', done_on: '2027-01-20' }),                                                   // on time
    L({ due_date: '2027-02-26', done_on: '2027-03-03' }),                                                   // late, after month end
    L({ due_date: '2027-03-31' }),                                                                          // overdue
    L({ due_date: '2027-03-15', not_applicable: true }),                                                    // left out
    L({ due_date: '2027-03-10', done_on: '2027-03-12', manual: 'AO-12', per_section: true, section_code: 'LAB', section_head_names: 'LINA' }), // late, same month
    L({ due_date: '2027-03-20', done_on: '2027-03-01', verify_result: 'Returned', owner_name: 'ELY', owner_section: 'ENG', responsible: 'Engineering focal person' }) // returned = not done
  ];
  test('D1 on-time rate for a quarter matches a hand count', () => {
    const r = qms.onTime(lines, '2027-01-01', '2027-03-31', '2027-04-10');
    assert.deepEqual(r, { due: 5, onTime: 1, late: 2, overdue: 2, pct: 20 });
  });
  test('D3 every line appears once in each breakdown and totals agree', () => {
    for (const k of ['manual', 'section', 'role', 'person']) {
      const g = qms.rateGroups(lines, k, '2027-01-01', '2027-03-31', '2027-04-10');
      assert.equal(g.reduce((s, x) => s + x.due, 0), 5, k);
      assert.equal(new Set(g.map(x => x.key)).size, g.length);
    }
    const sec = qms.rateGroups(lines, 'section', '2027-01-01', '2027-03-31', '2027-04-10').map(x => x.key);
    assert.deepEqual(sec, ['ENG', 'LAB', qms.NO_SECTION]);
    const role = qms.rateGroups(lines, 'role', '2027-01-01', '2027-03-31', '2027-04-10').map(x => x.key);
    assert.deepEqual(role, ['Document Controller', 'Engineering focal person', 'Section head']);
  });
  test('D4 a line with no assigned account is shown as such', () => {
    const person = qms.rateGroups(lines, 'person', '2027-01-01', '2027-03-31', '2027-04-10');
    assert.deepEqual(person.map(x => x.key), ['ELY', 'LINA', qms.NO_ACCOUNT]);
    assert.equal(person.find(x => x.key === qms.NO_ACCOUNT).due, 3);
  });
  test('D5 12-month trend by month of the due date', () => {
    const t = qms.monthlyTrend(lines, '2027-04-10');
    assert.equal(t.length, 12);
    assert.equal(t[11].month, '2027-04');
    const [jan, feb, mar] = t.slice(8, 11);
    assert.deepEqual(jan, { month: '2027-01', due: 1, onTime: 1, notDoneByMonthEnd: 0, pct: 100 });
    assert.deepEqual(feb, { month: '2027-02', due: 1, onTime: 0, notDoneByMonthEnd: 1, pct: 0 });
    assert.deepEqual(mar, { month: '2027-03', due: 3, onTime: 0, notDoneByMonthEnd: 2, pct: 0 });
    assert.equal(t[11].due, 0);
    assert.equal(t[11].pct, null);
  });
  test('D6 action aging and on-time closure', () => {
    const acts = [
      { open: true, kind: 'SIR', stage: 'For root cause', source: 'Internal audit', classification: 'Minor', detected_on: '2027-03-20' },
      { open: true, kind: 'SIR', stage: 'Action ongoing', source: 'Complaint', classification: 'Major', detected_on: '2027-01-01' },
      { open: true, kind: 'MR action', stage: 'Open', source: '', created_at: new Date(2026, 11, 1) },
      { open: false, kind: 'SIR', eff_verified_on: '2027-02-10', completed_on: '2026-10-01', action_due: '2026-10-15' },
      { open: false, kind: 'MR action', impl_result: 'Implemented', impl_verified_on: '2027-03-01', completed_on: '2027-02-20', action_due: '2027-02-15' },
      { open: false, kind: 'SIR', eff_verified_on: '2026-12-01', completed_on: '2026-06-01', action_due: '2026-07-01' },
      { open: false, cancelled: true, kind: 'Other' }
    ];
    const a = qms.actionAnalytics(acts, '2027-04-10', '2027-01-01', '2027-03-31');
    assert.equal(a.open, 3);
    assert.deepEqual(a.aging.map(x => x.count), [1, 0, 0, 2]);
    assert.deepEqual(a.byClassification, [{ key: 'Major', count: 1 }, { key: 'Minor', count: 1 }]);
    assert.equal(a.bySource.find(x => x.key === 'Not stated').count, 1);
    assert.equal(a.closedInRange, 2);
    assert.equal(a.closedOnTime, 1);
    assert.equal(a.closedOnTimePct, 50);
  });
});

describe('Dashboard endpoint', () => {
  test('D2 and D7: four areas, each with its own time frame; Phase 1 fields kept', async () => {
    const r = (await api('coord', 'GET', `/qms/dashboard?year=${year}&quarter=1`)).body;
    for (const k of ['schedule', 'actions', 'scheduleExists', 'from', 'to']) assert.ok(k in r, `old field ${k}`);
    for (const k of ['due', 'onTime', 'late', 'overdue', 'pct', 'dueSoon', 'overdueAll', 'awaitingVerification', 'byManual', 'bySection', 'overdueList']) assert.ok(k in r.schedule, k);
    for (const k of ['open', 'overdue', 'sirOpen', 'byStage', 'closedInRange', 'openList']) assert.ok(k in r.actions, k);
    assert.equal(r.definitionsVersion, qms.DEFINITIONS_VERSION);
    assert.deepEqual(Object.keys(r.period.breakdowns).sort(), ['manual', 'person', 'role', 'section']);
    // Area 1 counts only Q1; Area 2 counts as of today across the whole year.
    assert.equal(r.period.due, r.schedule.due);
    assert.ok(r.current.overdue >= r.period.overdue);
    assert.equal(r.trend.length, 12);
    assert.equal(r.actionAnalytics.open, 1);
    const totals = k => r.period.breakdowns[k].reduce((s, x) => s + x.due, 0);
    for (const k of ['manual', 'section', 'role', 'person']) assert.equal(totals(k), r.period.due, k);
  });
  test('A1 section head sees only own section and assigned items in every area', async () => {
    const r = (await api('labhead', 'GET', `/qms/dashboard?year=${year}`)).body;
    for (const g of r.period.breakdowns.section) assert.equal(g.key, 'LAB');
    assert.ok(r.current.overdueList.every(l => l.keys.section === 'LAB'));
    const rad = (await api('radhead', 'GET', `/qms/dashboard?year=${year}`)).body;
    assert.equal(rad.actionAnalytics.open, 0, 'the LAB SIR is not visible to Radiology');
  });
});

/* ---------- helpers for workflow tests ---------- */
async function linesOf(who, filter = () => true) { return (await api(who, 'GET', `/qms/schedule?year=${year}`)).body.lines.filter(filter); }
async function recordAs(who, line) {
  const r = await api(who, 'PATCH', `/qms/schedule/${line.id}/record`, { done_on: today < line.due_date ? today : line.due_date, record_ref: 'Ref (test)' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

describe('Verify selected', () => {
  let byEnc, byCoord;
  before(async () => {
    const pool5 = await linesOf('coord', l => !l.per_section && !l.done_on);
    byEnc = pool5.slice(0, 5); byCoord = pool5[5];
    for (const l of byEnc) await recordAs('enc', l);
    await recordAs('coord', byCoord);
  });
  test('V2 a batch with a line the Coordinator recorded is refused as a whole; the line is named', async () => {
    const r = await api('coord', 'POST', '/qms/schedule/verify-batch', { ids: [...byEnc.map(l => l.id), byCoord.id] });
    assert.equal(r.status, 400);
    assert.match(r.body.error, new RegExp(byCoord.code));
    assert.equal(r.body.problems.length, 1);
    assert.ok((await linesOf('coord', l => byEnc.some(x => x.id === l.id))).every(l => l.status === 'Submitted'), 'nothing verified');
  });
  test('V3 a line not submitted is refused and named', async () => {
    const pending = (await linesOf('coord', l => !l.done_on && !l.not_applicable))[0];
    const r = await api('coord', 'POST', '/qms/schedule/verify-batch', { ids: [byEnc[0].id, pending.id] });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /nothing recorded yet/);
  });
  test('V5 section heads, HRMU and AO/COH cannot use it', async () => {
    for (const who of ['labhead', 'enc', 'coh']) assert.equal((await api(who, 'POST', '/qms/schedule/verify-batch', { ids: [byEnc[0].id] })).status, 403, who);
  });
  test('V4 only "Verified" exists in bulk; returning stays one line with a reason', async () => {
    const r = await api('coord', 'POST', '/qms/schedule/verify-batch', { ids: [byEnc[0].id], result: 'Returned' });
    assert.equal(r.status, 200);   // the result field is ignored: the batch can only verify
    assert.equal((await api('coord', 'GET', `/qms/schedule/${byEnc[0].id}`)).body.status, 'Verified');
  });
  test('V1 a batch of 4 lines by another recorder: all verified, one audit row each', async () => {
    const ids4 = byEnc.slice(1).map(l => l.id);
    const r = await api('coord', 'POST', '/qms/schedule/verify-batch', { ids: ids4 });
    assert.equal(r.status, 200); assert.equal(r.body.verified, 4);
    const { rows } = await pool.query("SELECT entity_id FROM audit_log WHERE action = 'QMS_LINE_VERIFIED' AND details = 'Verified in a batch of 4'");
    assert.deepEqual(rows.map(x => x.entity_id).sort(), [...ids4].sort());
    assert.equal((await api('coord', 'POST', '/qms/schedule/verify-batch', { ids: ids4 })).status, 400, 'already verified');
  });
  test('B2 Coordinator badge counts records waiting for verification, not their own', async () => {
    const b = (await api('coord', 'GET', '/qms/badge')).body;
    assert.equal(b.count, 0, 'own record is not counted');
    assert.equal((await api('dc', 'GET', '/qms/badge')).body.count, 1, 'DC can verify the Coordinator’s record');
  });
});

describe('Escalation history', () => {
  let sir;
  before(async () => {
    const r = await api('enc', 'POST', '/qms/actions', { kind: 'SIR', sir_no: 'T-ESC', classification: 'Minor', title: 'Escalation test', section_code: 'LAB', detected_on: today });
    sir = r.body.id;
  });
  test('E1 three escalations on one SIR, levels 1 to 3, in order', async () => {
    for (const to of ['Department head', 'Administrative Officer', 'Chief of Hospital']) {
      const r = await api('coord', 'POST', `/qms/actions/${sir}/escalations`, { escalated_to: to, escalated_on: today, escalated_time: '09:30', remarks: `Overdue; escalated to ${to}` });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    }
    const a = (await api('coh', 'GET', `/qms/actions/${sir}`)).body;
    assert.deepEqual(a.escalations.map(e => [e.level, e.escalated_to]), [[1, 'Department head'], [2, 'Administrative Officer'], [3, 'Chief of Hospital']]);
    assert.equal(a.history.filter(h => h.action === 'QMS_ACTION_ESCALATED').length, 3);
  });
  test('E2 remarks are required; dates cannot be in the future', async () => {
    assert.equal((await api('coord', 'POST', `/qms/actions/${sir}/escalations`, { escalated_to: 'COH', escalated_on: today })).status, 400);
    assert.equal((await api('coord', 'POST', `/qms/actions/${sir}/escalations`, { escalated_to: 'COH', escalated_on: '2099-01-01', remarks: 'x' })).status, 400);
  });
  test('E3 management response recorded once', async () => {
    const e = (await api('coord', 'GET', `/qms/actions/${sir}`)).body.escalations[2];
    const url = `/qms/actions/${sir}/escalations/${e.id}/response`;
    assert.equal((await api('coord', 'POST', url, { response: 'COH directed completion by Friday', response_on: today })).status, 200);
    assert.equal((await api('coord', 'POST', url, { response: 'again', response_on: today })).status, 400);
    const d = (await api('coord', 'GET', `/qms/dashboard?year=${year}`)).body;
    assert.equal(d.current.escalationsAwaitingResponse, 2);
  });
  test('E4 section heads view their own item’s escalations but cannot record one', async () => {
    assert.equal((await api('labhead', 'GET', `/qms/actions/${sir}`)).body.escalations.length, 3);
    assert.equal((await api('labhead', 'POST', `/qms/actions/${sir}/escalations`, { escalated_to: 'COH', escalated_on: today, remarks: 'x' })).status, 403);
    assert.equal((await api('radhead', 'GET', `/qms/actions/${sir}`)).status, 403);
  });
  test('E5 SIR flags and due dates are unchanged by escalations', async () => {
    const a = (await api('coord', 'GET', `/qms/actions/${sir}`)).body;
    const holidays = new Set((await pool.query('SELECT day FROM holidays')).rows.map(h => h.day));
    const s = qms.actionState({ ...a, escalations: undefined }, today, holidays);
    assert.equal(a.stage, 'For issuing');
    assert.equal(a.issue_due, s.issue_due);
  });
});

describe('Due-date confirmation', () => {
  let req;
  before(async () => { req = (await api('dc', 'GET', '/qms/requirements')).body.find(q => q.code === 'QR-002'); });
  test('C3 the QMS Coordinator cannot confirm', async () => {
    assert.equal((await api('coord', 'POST', `/qms/requirements/${req.id}/confirm-due`)).status, 403);
  });
  test('C1 the Document Controller confirms; recorded and audited', async () => {
    assert.equal((await api('dc', 'POST', `/qms/requirements/${req.id}/confirm-due`)).status, 200);
    const q = (await api('dc', 'GET', '/qms/requirements')).body.find(x => x.id === req.id);
    assert.equal(q.due_confirmed, true); assert.equal(q.due_confirmed_by_name, 'DC');
    assert.equal((await api('dc', 'POST', `/qms/requirements/${req.id}/confirm-due`)).status, 400, 'already confirmed');
  });
  test('C2 changing the due rule sets it back to not confirmed (audited); other edits keep it', async () => {
    assert.equal((await api('dc', 'PATCH', `/qms/requirements/${req.id}`, { notes: 'edited note' })).status, 200);
    assert.equal((await api('dc', 'GET', '/qms/requirements')).body.find(x => x.id === req.id).due_confirmed, true);
    assert.equal((await api('dc', 'PATCH', `/qms/requirements/${req.id}`, { due_wd: 12 })).status, 200);
    assert.equal((await api('dc', 'GET', '/qms/requirements')).body.find(x => x.id === req.id).due_confirmed, false);
    const { rows } = await pool.query("SELECT next FROM audit_log WHERE action = 'QMS_REQUIREMENT_UPDATED' AND entity_id = $1 ORDER BY id DESC LIMIT 1", [req.id]);
    assert.equal(rows[0].next.due_confirmed, false);
  });
});

describe('Finalized report snapshots', () => {
  let v1;
  test('R1 finalize Q1: version 1 with period, cut-off, figures, definitions version, user and time', async () => {
    const r = await api('coord', 'POST', '/qms/reports/finalize', { year, quarter: 1 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    v1 = (await api('coh', 'GET', `/qms/reports/${r.body.id}`)).body;
    assert.equal(v1.version, 1); assert.equal(v1.quarter, 1); assert.equal(v1.year, year);
    assert.equal(v1.definitions_version, qms.DEFINITIONS_VERSION);
    assert.equal(v1.finalized_by_name, 'COORD');
    assert.ok(v1.data_cutoff_at && v1.finalized_at);
    assert.equal(v1.figures.period.due, (await api('coord', 'GET', `/qms/dashboard?year=${year}&quarter=1`)).body.period.due);
  });
  test('R3 a second version needs a reason', async () => {
    assert.equal((await api('coord', 'POST', '/qms/reports/finalize', { year, quarter: 1 })).status, 400);
  });
  test('R2 a late record then a new version: version 2 has new figures, version 1 unchanged', async () => {
    const late = (await linesOf('coord', l => !l.done_on && !l.not_applicable && !l.per_section && l.due_date <= `${year}-03-31` && l.due_date >= `${year}-01-01`))[0];
    if (late) await recordAs('enc', late);
    const r = await api('dc', 'POST', '/qms/reports/finalize', { year, quarter: 1, note: 'Late records received' });
    assert.equal(r.status, 201);
    const v2 = (await api('coh', 'GET', `/qms/reports/${r.body.id}`)).body;
    assert.equal(v2.version, 2); assert.equal(v2.latest_version, 2);
    const again = (await api('coh', 'GET', `/qms/reports/${v1.id}`)).body;
    assert.deepEqual(again.figures, v1.figures, 'version 1 figures unchanged');
    assert.equal(again.latest_version, 2);
    const list = (await api('coh', 'GET', `/qms/reports?year=${year}&quarter=1`)).body;
    assert.deepEqual(list.map(x => x.version), [2, 1]);
  });
  test('R4 section heads and HRMU cannot finalize; section heads cannot open hospital-wide snapshots', async () => {
    assert.equal((await api('enc', 'POST', '/qms/reports/finalize', { year, quarter: 2 })).status, 403);
    assert.equal((await api('labhead', 'POST', '/qms/reports/finalize', { year, quarter: 2 })).status, 403);
    assert.equal((await api('labhead', 'GET', `/qms/reports/${v1.id}`)).status, 403);
  });
});

describe('Access, badge and audit', () => {
  test('B1 section head badge counts only own overdue, due soon and returned lines', async () => {
    const b = (await api('labhead', 'GET', '/qms/badge')).body;
    const mine = await linesOf('labhead', l => ['Overdue', 'Due soon', 'Returned'].includes(l.status));
    assert.ok(mine.every(l => l.section_code === 'LAB'));
    assert.equal(b.count, mine.length);   // only this year's schedule exists in the test database
    assert.equal((await api('coh', 'GET', '/qms/badge')).body.count, 0);
  });
  test('A2 AO/COH is read only on every Phase 1.1 write', async () => {
    const a = (await api('coord', 'GET', '/qms/actions')).body[0];
    const q = (await api('coh', 'GET', '/qms/requirements')).body[0];
    for (const [m, p, b] of [['POST', '/qms/schedule/verify-batch', { ids: [] }], ['POST', `/qms/actions/${a.id}/escalations`, {}],
      ['POST', `/qms/requirements/${q.id}/confirm-due`], ['POST', '/qms/reports/finalize', { year }]]) assert.equal((await api('coh', m, p, b)).status, 403, p);
  });
  test('AU1 audit chain intact; every Phase 1.1 write has an audit row', async () => {
    const v = await verifyChain(pool);
    assert.ok(v.ok, `chain broken at ${v.brokenAt}`);
    const { rows } = await pool.query(`SELECT action, count(*)::int AS n FROM audit_log WHERE action IN
      ('QMS_ACTION_ESCALATED','QMS_ESCALATION_RESPONSE','QMS_REQUIREMENT_DUE_CONFIRMED','QMS_REPORT_FINALIZED') GROUP BY action ORDER BY action`);
    assert.deepEqual(rows, [{ action: 'QMS_ACTION_ESCALATED', n: 3 }, { action: 'QMS_ESCALATION_RESPONSE', n: 1 },
      { action: 'QMS_REPORT_FINALIZED', n: 2 }, { action: 'QMS_REQUIREMENT_DUE_CONFIRMED', n: 1 }]);
  });
});
