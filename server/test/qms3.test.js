// QMS Phase 3 tests: migration 008, KPI Monitoring (AO-12F01), confidential Incident Log (AO-10F02), access rules,
// counts, audit chain. Needs the ordo_test database (wiped). Made-up data only: no real incidents, no names.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://ordo:devpass@localhost:5432/ordo_test';
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { createApp } = await import('../src/index.js');
const { hashPassword } = await import('../src/auth.js');
const { verifyChain } = await import('../src/audit.js');
const { config, invalidateConfig, todayISO, addWorkdays } = await import('../src/workdays.js');
const { addCalendarDays } = await import('../src/qms.js');
const { p3Attention } = await import('../src/routes/qmsP3.js');

let server, base;
const jars = {}, ids = {};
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
  assert.equal((await api(username, 'POST', '/auth/login', { username, password: 'Passw0rd!' })).status, 200);
}
const today = todayISO();
const year = Number(today.slice(0, 4));
const TABLES = ['users', 'qms_schedule', 'qms_actions', 'qms_roa', 'qms_obligations', 'qms_licenses', 'audit_log', 'sections'];
async function tableState() {
  const out = {};
  for (const t of TABLES) out[t] = (await pool.query(`SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) AS h, count(*)::int AS n FROM ${t} x`)).rows[0];
  out.settings = (await pool.query('SELECT count(*)::int AS n FROM settings')).rows[0].n;
  return out;
}
let before008, after008;
const SECRET = 'Sample description XYZ-CONFIDENTIAL';

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ quiet: true, until: '007_qms_registers.sql' });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role, sec] of [['dc', 'admin'], ['coord', 'qms'], ['enc', 'hrmo'], ['ao', 'viewer'], ['coh', 'viewer'],
    ['labhead', 'owner', 'LAB'], ['radhead', 'owner', 'RAD'], ['pso', 'owner', 'CQI'], ['psc1', 'owner', 'NUR']]) await makeUser(u, role, sec);
  assert.equal((await api('enc', 'POST', '/qms/registers/roa', { issue: 'Sample issue', unit: 'Laboratory' })).status, 201);
  before008 = await tableState();
  await migrate({ quiet: true, until: '008_qms_kpi_incidents.sql' });
  after008 = await tableState();
  await migrate({ quiet: true });
  await pool.query("UPDATE settings SET value = 'pso' WHERE key = 'QMS_INCIDENT_PSO'");
  await pool.query("UPDATE settings SET value = 'psc1|coh' WHERE key = 'QMS_INCIDENT_READERS'");
  invalidateConfig();
});
after(async () => { server.close(); await pool.end(); });

describe('Migration 008', () => {
  test('M1 additive: existing rows unchanged; 2 new settings; new tables empty', async () => {
    for (const t of TABLES) assert.deepEqual(after008[t], before008[t], t);
    assert.equal(after008.settings, before008.settings + 2);
    for (const t of ['qms_kpi_years', 'qms_kpis', 'qms_incidents']) assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n, 0, t);
  });
});

const KPI = { direction: 'Excellence in Healthcare Service Delivery', kpi: 'Sample turnaround within target', definition: 'Results within 2 h ÷ all × 100',
  data_source: 'Sample log', unit: '%', section_code: 'LAB', owner_position: 'Laboratory head', better: 'Higher', target: 90, frequency: 'Quarterly' };

describe('KPI Monitoring', () => {
  test('K1 Coordinator adds KPIs (numbered per year); HRMU encoder and section heads cannot', async () => {
    assert.equal((await api('enc', 'POST', '/qms/registers/kpis', { ...KPI, year })).status, 403);
    assert.equal((await api('labhead', 'POST', '/qms/registers/kpis', { ...KPI, year })).status, 403);
    const a = await api('coord', 'POST', '/qms/registers/kpis', { ...KPI, year });
    assert.equal(a.status, 201); assert.equal(a.body.seq, 1); ids.k1 = a.body.id;
    const b = await api('dc', 'POST', '/qms/registers/kpis', { ...KPI, year, kpi: 'Sample imaging repeat rate', section_code: 'RAD', better: 'Lower', target: 5 });
    assert.equal(b.body.seq, 2); ids.k2 = b.body.id;
    assert.equal((await api('coord', 'POST', '/qms/registers/kpis', { ...KPI, year, better: 'Sideways' })).status, 400);
    assert.equal((await api('coord', 'POST', '/qms/registers/kpis', { ...KPI, year, target: 'ninety' })).status, 400);
  });
  test('K2 section head enters only own results; below target needs the explanation (AO-12 Step 5)', async () => {
    assert.equal((await api('radhead', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { q1: 95 })).status, 404, 'other section: not visible');
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { target: 50 })).status, 403, 'owner cannot change the target');
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { q1: 85 })).status, 400);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { q1: 85, explanation: 'Analyzer down 2 weeks; backup arranged' })).status, 200);
    const k = (await api('labhead', 'GET', `/qms/registers/kpis/${ids.k1}`)).body;
    assert.equal(k.calc.status, 'Below target'); assert.equal(k.q1, 85);
    assert.deepEqual(k.editable.sort(), ['explanation', 'q1', 'q2', 'q3', 'q4', 'system_cause']);
    const l = (await api('labhead', 'GET', `/qms/registers/kpis?year=${year}`)).body;
    assert.deepEqual(l.rows.map(r => r.section_code), ['LAB'], 'section head sees own KPIs only');
    assert.equal((await api('coord', 'PATCH', `/qms/registers/kpis/${ids.k2}`, { q1: 4 })).status, 200, 'Coordinator enters on behalf of an owner');
    const h = (await pool.query("SELECT action FROM audit_log WHERE entity = 'qms_kpi' AND entity_id = $1 ORDER BY id", [ids.k1])).rows.map(r => r.action);
    assert.deepEqual(h, ['QMS_KPI_CREATED', 'QMS_KPI_RESULT']);
  });
  test('K3 approval of the list; a later change of target needs reason and COH approval date', async () => {
    assert.equal((await api('labhead', 'POST', `/qms/registers/kpis/years/${year}/approve`, { approved_on: today })).status, 403);
    assert.equal((await api('coord', 'POST', `/qms/registers/kpis/years/${year}/approve`, { approved_on: today })).status, 200);
    assert.equal((await api('coord', 'POST', `/qms/registers/kpis/years/${year}/approve`, { approved_on: today })).status, 400, 'second time needs a reason');
    assert.equal((await api('coord', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { target: 85 })).status, 400);
    assert.equal((await api('coord', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { target: 85, change_reason: 'Sample: new DOH standard', change_approved_on: today })).status, 200);
    const a = (await pool.query("SELECT details FROM audit_log WHERE entity = 'qms_kpi' AND entity_id = $1 ORDER BY id DESC LIMIT 1", [ids.k1])).rows[0];
    assert.match(a.details, /Approved by the COH on .* Reason: Sample: new DOH standard/);
    assert.equal((await api('coord', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { remarks: 'note' })).status, 200, 'other fields need no approval');
  });
  test('K4 copy to next year: definitions copied, results not; Q1 next year sees last year (review needed)', async () => {
    await api('labhead', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { q4: 80 });
    assert.equal((await api('coord', 'POST', '/qms/registers/kpis/copy', { from: year, to: year + 2 })).status, 400);
    const c = await api('coord', 'POST', '/qms/registers/kpis/copy', { from: year, to: year + 1 });
    assert.equal(c.status, 201); assert.equal(c.body.copied, 2);
    assert.equal((await api('coord', 'POST', '/qms/registers/kpis/copy', { from: year, to: year + 1 })).status, 400, 'only once');
    const n = (await api('coord', 'GET', `/qms/registers/kpis?year=${year + 1}`)).body;
    const k = n.rows.find(r => r.kpi === KPI.kpi);
    assert.equal(k.target, 85); assert.equal(k.q1, null); assert.equal(k.explanation, '');
    assert.equal(n.approved_on, null, 'new list not yet approved');
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/kpis/${k.id}`, { q1: 70, explanation: 'Sample explanation' })).status, 200);
    const k2 = (await api('labhead', 'GET', `/qms/registers/kpis/${k.id}`)).body;
    assert.deepEqual(k2.calc.reviewReasons, ['Two consecutive periods below target']);
  });
  test('K5 SIR link (SIR only), SIR needed flag, CSV', async () => {
    await api('labhead', 'PATCH', `/qms/registers/kpis/${ids.k1}`, { system_cause: true });
    let k = (await api('coord', 'GET', `/qms/registers/kpis/${ids.k1}`)).body;
    assert.ok(k.calc.flags.includes('SIR needed'));
    const s = await api('coord', 'POST', '/qms/actions', { kind: 'SIR', classification: 'Minor', title: 'Sample KPI below target', section_code: 'LAB', detected_on: today });
    assert.equal((await api('labhead', 'POST', `/qms/registers/kpis/${ids.k1}/link-sir`, { action_id: s.body.id })).status, 403);
    assert.equal((await api('coord', 'POST', `/qms/registers/kpis/${ids.k1}/link-sir`, { action_id: s.body.id })).status, 200);
    k = (await api('coord', 'GET', `/qms/registers/kpis/${ids.k1}`)).body;
    assert.ok(!k.calc.flags.includes('SIR needed'));
    const csv = await api('ao', 'GET', `/qms/registers/kpis.csv?year=${year}`);
    assert.equal(csv.status, 200); assert.match(csv.body, /Quality objective\/ KPI/);
    assert.equal((await api('labhead', 'GET', `/qms/registers/kpis.csv?year=${year}`)).status, 403);
  });
  test('K6 KPIs are never deleted', async () => {
    await assert.rejects(pool.query('DELETE FROM qms_kpis WHERE id = $1', [ids.k1]), /cannot be deleted/);
  });
});

const INC = { received_on: today, occurred_on: today, unit: 'Ward', person: 'Patient', category: 'Patient fall', description: SECRET,
  harm: 'Severe', severity: 4, sentinel: false, external: 'None', disclosed: 'Yes' };

describe('Incident Log (confidential)', () => {
  test('I1 only the PSO encodes; IR numbers IR-YYYY-NNN', async () => {
    for (const who of ['dc', 'coord', 'enc', 'coh', 'psc1', 'labhead']) assert.equal((await api(who, 'POST', '/qms/registers/incidents', INC)).status, 403, who);
    const a = await api('pso', 'POST', '/qms/registers/incidents', INC);
    assert.equal(a.status, 201); assert.equal(a.body.ir_no, `IR-${year}-001`); ids.i1 = a.body.id;
    const b = await api('pso', 'POST', '/qms/registers/incidents', { ...INC, harm: 'Mild', severity: 2, category: 'Medication/ IV fluid' });
    assert.equal(b.body.ir_no, `IR-${year}-002`); ids.i2 = b.body.id;
    assert.equal((await api('pso', 'POST', '/qms/registers/incidents', { ...INC, occurred_on: addCalendarDays(today, 1) })).status, 400, 'incident after receipt');
    assert.equal((await api('pso', 'POST', '/qms/registers/incidents', { ...INC, harm: 'Unknown' })).status, 400);
  });
  test('I2 details only for the PSO, PSC members and COH; everyone else is refused', async () => {
    for (const who of ['dc', 'coord', 'enc', 'ao', 'labhead']) {
      assert.equal((await api(who, 'GET', '/qms/registers/incidents')).status, 403, who);
      assert.equal((await api(who, 'GET', `/qms/registers/incidents/${ids.i1}`)).status, 403, who);
    }
    for (const who of ['pso', 'psc1', 'coh']) {
      const l = await api(who, 'GET', '/qms/registers/incidents');
      assert.equal(l.status, 200, who); assert.equal(l.body.rows.length, 2);
    }
    assert.equal((await api('coh', 'GET', '/qms/registers/incidents')).body.canEdit, false);
    assert.equal((await api('psc1', 'PATCH', `/qms/registers/incidents/${ids.i1}`, { remarks: 'x' })).status, 403);
  });
  test('I3 review level, due date and flags as in the Excel', async () => {
    const i = (await api('pso', 'GET', `/qms/registers/incidents/${ids.i1}`)).body;
    assert.equal(i.calc.reviewLevel, 'RCA (PSC)'); assert.equal(i.calc.reviewDue, addCalendarDays(today, 30));
    assert.deepEqual(i.calc.flags, ['SIR needed']); assert.equal(i.calc.suggestedSeverity, 4);
    const j = (await api('pso', 'GET', `/qms/registers/incidents/${ids.i2}`)).body;
    assert.equal(j.calc.reviewLevel, 'Trend/ unit action'); assert.deepEqual(j.calc.flags, []);
    await api('pso', 'PATCH', `/qms/registers/incidents/${ids.i2}`, { severity: 3 });
    const k = (await api('pso', 'GET', `/qms/registers/incidents/${ids.i2}`)).body;
    assert.equal(k.calc.reviewLevel, 'Unit review'); assert.equal(k.calc.reviewDue, addWorkdays(today, 7, (await config()).holidays));
  });
  test('I4 closing needs the date closed (decision I3); IR year cannot change', async () => {
    assert.equal((await api('pso', 'PATCH', `/qms/registers/incidents/${ids.i2}`, { status: 'Closed' })).status, 400);
    assert.equal((await api('pso', 'PATCH', `/qms/registers/incidents/${ids.i2}`, { closed_on: today })).status, 400, 'date without Closed');
    assert.equal((await api('pso', 'PATCH', `/qms/registers/incidents/${ids.i2}`, { status: 'Closed', closed_on: today })).status, 200);
    assert.equal((await api('pso', 'PATCH', `/qms/registers/incidents/${ids.i2}`, { received_on: `${year - 1}-12-01`, occurred_on: `${year - 1}-12-01` })).status, 400);
    await assert.rejects(pool.query('DELETE FROM qms_incidents WHERE id = $1', [ids.i1]), /cannot be deleted/);
    await assert.rejects(pool.query("UPDATE qms_incidents SET closed_on = NULL WHERE id = $1", [ids.i2]), /check/);
  });
  test('I5 the PSO links the SIR by its ACT number; SIR needed clears', async () => {
    const s = await api('coord', 'POST', '/qms/actions', { kind: 'SIR', classification: 'Major', title: `Follow-up of IR-${year}-001`, section_code: 'NUR', detected_on: today });
    const ref = (await pool.query('SELECT ref_no FROM qms_actions WHERE id = $1', [s.body.id])).rows[0].ref_no;
    assert.equal((await api('pso', 'POST', `/qms/registers/incidents/${ids.i1}/link-sir`, { ref_no: 'ACT-1900-999' })).status, 400);
    assert.equal((await api('pso', 'POST', `/qms/registers/incidents/${ids.i1}/link-sir`, { ref_no: ref.toLowerCase() })).status, 200);
    const i = (await api('pso', 'GET', `/qms/registers/incidents/${ids.i1}`)).body;
    assert.deepEqual(i.calc.flags, []); assert.equal(i.sir_ref, ref);
  });
  test('I6 the audit trail never holds incident details', async () => {
    const { rows } = await pool.query("SELECT target, prev::text, next::text, details FROM audit_log WHERE entity = 'qms_incident'");
    assert.ok(rows.length >= 4);
    for (const r of rows) assert.ok(![r.target, r.prev, r.next, r.details].some(x => String(x ?? '').includes('XYZ-CONFIDENTIAL') || String(x ?? '').includes('Ward')), JSON.stringify(r));
    const trail = await api('dc', 'GET', '/audit?entity=qms_incident');
    assert.ok(!JSON.stringify(trail.body).includes('XYZ-CONFIDENTIAL'));
  });
  test('I7 summary by month (by date of incident)', async () => {
    const s = (await api('psc1', 'GET', `/qms/registers/incidents?year=${year}`)).body.summary;
    const m = Number(today.slice(5, 7)) - 1;
    assert.equal(s.byCategory.find(x => x.key === 'Patient fall').months[m], 1);
    assert.equal(s.status.open, 1); assert.equal(s.status.rca, 1);
  });
});

describe('Counts, badge, dashboard (I2: counts only)', () => {
  test('B1 counts for everyone, details for no one', async () => {
    const c = await p3Attention({ id: ids.coord, username: 'coord', role: 'qms' });
    assert.equal(c.incidentsOpen, 1); assert.equal(c.kpiBelow, 1);
    const d = (await api('ao', 'GET', '/qms/dashboard')).body;
    assert.equal(d.current.incidentsOpen, 1);
    assert.equal(d.current.kpiBelow, 1);
    assert.ok(!JSON.stringify(d).includes('XYZ-CONFIDENTIAL'));
    assert.equal(d.registers.incidents.open, 1);
  });
  test('B2 badge: PSO for flagged incidents; section head for KPI results to enter', async () => {
    await api('pso', 'POST', '/qms/registers/incidents', { ...INC, received_on: addCalendarDays(today, -40), occurred_on: addCalendarDays(today, -40) });
    const b = (await api('pso', 'GET', '/qms/badge')).body;
    assert.ok(b.count >= 1); assert.match(b.label, /register items need action/);
  });
  test('AU1 audit chain still valid', async () => {
    const v = await verifyChain(pool);
    assert.equal(v.ok, true, JSON.stringify(v));
  });
});
