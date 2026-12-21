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
  await migrate({ quiet: true });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role, sec] of [['dc', 'admin'], ['coord', 'qms'], ['enc', 'hrmo'], ['coh', 'viewer'], ['pacd1', 'pacd'],
    ['labhead', 'owner', 'LAB'], ['radhead', 'owner', 'RAD']]) await makeUser(u, role, sec);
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
  before(async () => {
    assert.equal((await api('coord', 'POST', '/qms/schedule/generate', { year })).status, 200);
    await api('enc', 'POST', '/qms/actions', { kind: 'SIR', sir_no: 'T-1', classification: 'Minor', title: 'Test SIR', section_code: 'LAB', detected_on: today });
  });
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
