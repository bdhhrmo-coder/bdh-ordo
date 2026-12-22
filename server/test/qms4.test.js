// QMS Phase 4 tests: migration 009, Calibration Master List (AO-14F01), Provider Register (AO-13F01), access rules
// (decisions C1, P1), history, flags, counts, audit chain. Needs the ordo_test database (wiped). Made-up data only.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://ordo:devpass@localhost:5432/ordo_test';
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { createApp } = await import('../src/index.js');
const { hashPassword } = await import('../src/auth.js');
const { verifyChain } = await import('../src/audit.js');
const { invalidateConfig, todayISO } = await import('../src/workdays.js');
const { addCalendarDays, addMonths } = await import('../src/qms.js');
const { p4Attention } = await import('../src/routes/qmsP4.js');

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
const d = n => addCalendarDays(today, n);
const TABLES = ['users', 'qms_schedule', 'qms_actions', 'qms_roa', 'qms_kpis', 'qms_incidents', 'audit_log', 'sections'];
async function tableState() {
  const out = {};
  for (const t of TABLES) out[t] = (await pool.query(`SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) AS h, count(*)::int AS n FROM ${t} x`)).rows[0];
  out.settings = (await pool.query('SELECT count(*)::int AS n FROM settings')).rows[0].n;
  return out;
}
let before009, after009;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ quiet: true, until: '008_qms_kpi_incidents.sql' });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role, sec] of [['dc', 'admin'], ['coord', 'qms'], ['enc', 'hrmo'], ['coh', 'viewer'],
    ['eng', 'owner', 'ENG'], ['labhead', 'owner', 'LAB'], ['radhead', 'owner', 'RAD'], ['comp', 'owner', 'CQI'], ['phahead', 'owner', 'PHA']]) await makeUser(u, role, sec);
  assert.equal((await api('enc', 'POST', '/qms/registers/roa', { issue: 'Sample issue', unit: 'Laboratory' })).status, 201);
  before009 = await tableState();
  await migrate({ quiet: true, until: '009_qms_calibration_providers.sql' });
  after009 = await tableState();
  await migrate({ quiet: true });
  await pool.query("UPDATE settings SET value = 'eng' WHERE key = 'QMS_CALIBRATION_FOCAL'");
  await pool.query("UPDATE settings SET value = 'comp' WHERE key = 'QMS_COMPLIANCE_FOCAL'");
  invalidateConfig();
});
after(async () => { server.close(); await pool.end(); });

describe('Migration 009', () => {
  test('M1 additive: existing rows unchanged; 1 new setting; new tables empty; rows cannot be deleted', async () => {
    for (const t of TABLES) assert.deepEqual(after009[t], before009[t], t);
    assert.equal(after009.settings, before009.settings + 1);
    for (const t of ['qms_equipment', 'qms_calibrations', 'qms_providers', 'qms_provider_evaluations'])
      assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n, 0, t);
  });
});

const EQ = { equipment_no: 'LAB-PIP-01', equipment: 'Sample pipette', location: 'Laboratory', section_code: 'LAB', clinical_use: 'Y', check_type: 'Calibration', interval_months: 12 };

describe('Calibration Master List', () => {
  test('C1 Engineering focal person and Document Controller add equipment; others cannot; numbers are unique', async () => {
    for (const who of ['coord', 'enc', 'labhead', 'coh']) assert.equal((await api(who, 'POST', '/qms/registers/equipment', EQ)).status, 403, who);
    const a = await api('eng', 'POST', '/qms/registers/equipment', EQ);
    assert.equal(a.status, 201); ids.e1 = a.body.id;
    assert.equal((await api('dc', 'POST', '/qms/registers/equipment', { ...EQ, equipment_no: 'lab-pip-01' })).status, 400, 'duplicate number');
    ids.e2 = (await api('dc', 'POST', '/qms/registers/equipment', { ...EQ, equipment_no: 'RAD-XR-01', equipment: 'Sample X-ray unit', section_code: 'RAD', interval_months: 6 })).body.id;
    ids.e3 = (await api('eng', 'POST', '/qms/registers/equipment', { ...EQ, equipment_no: 'ER-BP-01', equipment: 'Sample BP apparatus', section_code: 'NUR' })).body.id;
    assert.equal((await api('eng', 'POST', '/qms/registers/equipment', { ...EQ, equipment_no: 'X-1', interval_months: 0 })).status, 400);
    assert.equal((await api('eng', 'POST', '/qms/registers/equipment', { ...EQ, equipment_no: 'X-2', section_code: 'ZZZ' })).status, 400);
  });
  test('C2 section head records results for own section only; history is kept and the latest counts', async () => {
    assert.equal((await api('radhead', 'POST', `/qms/registers/equipment/${ids.e1}/calibrations`, { done_on: d(-5), result: 'Within limits' })).status, 404, 'other section: not visible');
    assert.equal((await api('coord', 'POST', `/qms/registers/equipment/${ids.e1}/calibrations`, { done_on: d(-5), result: 'Within limits' })).status, 403);
    assert.equal((await api('labhead', 'POST', `/qms/registers/equipment/${ids.e1}/calibrations`, { done_on: d(1), result: 'Within limits' })).status, 400, 'future date');
    assert.equal((await api('labhead', 'POST', `/qms/registers/equipment/${ids.e1}/calibrations`, { done_on: addMonths(today, -13), result: 'Within limits', certificate_no: 'C-1' })).status, 201);
    let e = (await api('labhead', 'GET', `/qms/registers/equipment/${ids.e1}`)).body;
    assert.equal(e.calc.status, 'Overdue'); assert.equal(e.canRecord, true); assert.equal(e.canEdit, false);
    assert.equal((await api('labhead', 'POST', `/qms/registers/equipment/${ids.e1}/calibrations`, { done_on: d(-2), result: 'Adjusted, within limits', provider: 'Sample lab', certificate_no: 'C-2' })).status, 201);
    e = (await api('labhead', 'GET', `/qms/registers/equipment/${ids.e1}`)).body;
    assert.equal(e.calc.status, 'Calibrated'); assert.equal(e.calc.nextDue, addMonths(d(-2), 12));
    assert.deepEqual(e.records.map(r => r.certificate_no), ['C-2', 'C-1'], 'history, newest first');
    const l = (await api('labhead', 'GET', '/qms/registers/equipment')).body;
    assert.deepEqual(l.rows.map(r => r.equipment_no), ['LAB-PIP-01'], 'section head sees own equipment only');
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/equipment/${ids.e1}`, { interval_months: 24 })).status, 403, 'section head cannot edit the item');
    assert.equal((await api('labhead', 'GET', '/qms/registers/equipment.csv')).status, 403);
    assert.equal((await api('coh', 'GET', '/qms/registers/equipment')).body.rows.length, 3);
  });
  test('C3 out of calibration: Do not use, check effect, SIR; stays Do not use until a later result is within limits', async () => {
    const k = await api('eng', 'POST', `/qms/registers/equipment/${ids.e3}/calibrations`, { done_on: d(-1), result: 'Out of calibration' });
    assert.equal(k.status, 201); ids.k3 = k.body.id;
    let e = (await api('coh', 'GET', `/qms/registers/equipment/${ids.e3}`)).body;
    assert.equal(e.calc.status, 'Do not use'); assert.deepEqual(e.calc.flags, ['Check effect on earlier results']);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/calibrations/${ids.k3}`, { action: 'x' })).status, 404, 'other section');
    assert.equal((await api('eng', 'PATCH', `/qms/registers/calibrations/${ids.k3}`, { action: 'Tagged Do Not Use; readings of 3 days rechecked', patients_may_be_affected: true })).status, 200);
    e = (await api('coh', 'GET', `/qms/registers/equipment/${ids.e3}`)).body;
    assert.deepEqual(e.calc.flags, ['SIR needed']);
    const sir = await api('coord', 'POST', '/qms/actions', { kind: 'SIR', source: 'Other', source_ref: 'AO-14F01 ER-BP-01', title: 'Out-of-calibration BP apparatus', classification: 'Minor', section_code: 'NUR', detected_on: d(-1) });
    assert.equal(sir.status, 201);
    assert.equal((await api('eng', 'POST', `/qms/registers/calibrations/${ids.k3}/link-sir`, { action_id: sir.body.id })).status, 403, 'focal person does not link');
    assert.equal((await api('coord', 'POST', `/qms/registers/calibrations/${ids.k3}/link-sir`, { action_id: sir.body.id })).status, 200);
    e = (await api('coh', 'GET', `/qms/registers/equipment/${ids.e3}`)).body;
    assert.deepEqual(e.calc.flags, []); assert.equal(e.calc.status, 'Do not use'); assert.ok(e.records[0].sir_ref.startsWith('ACT-'));
    assert.equal((await api('eng', 'POST', `/qms/registers/equipment/${ids.e3}/calibrations`, { done_on: today, result: 'Within limits', action: 'x' })).status, 400, 'action only for out of calibration');
    assert.equal((await api('eng', 'POST', `/qms/registers/equipment/${ids.e3}/calibrations`, { done_on: today, result: 'Within limits' })).status, 201);
    assert.equal((await api('coh', 'GET', `/qms/registers/equipment/${ids.e3}`)).body.calc.status, 'Calibrated');
  });
  test('C4 correcting a recorded result needs a manager and a reason', async () => {
    const id = (await api('labhead', 'GET', `/qms/registers/equipment/${ids.e1}`)).body.records[0].id;
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/calibrations/${id}`, { certificate_no: 'C-2B' })).status, 403);
    assert.equal((await api('eng', 'PATCH', `/qms/registers/calibrations/${id}`, { certificate_no: 'C-2B' })).status, 400);
    assert.equal((await api('eng', 'PATCH', `/qms/registers/calibrations/${id}`, { certificate_no: 'C-2B', change_reason: 'Typing error' })).status, 200);
    const a = (await pool.query("SELECT action, details FROM audit_log WHERE entity = 'qms_equipment' AND entity_id = $1 ORDER BY id DESC LIMIT 1", [ids.e1])).rows[0];
    assert.deepEqual(a, { action: 'QMS_CALIBRATION_CORRECTED', details: 'Typing error' });
  });
  test('C5 retire: kept on record, not counted, no more results; no delete', async () => {
    assert.equal((await api('eng', 'POST', `/qms/registers/equipment/${ids.e2}/retire`, { retired_on: today })).status, 400, 'reason required');
    assert.equal((await api('eng', 'POST', `/qms/registers/equipment/${ids.e2}/retire`, { retired_on: today, retired_reason: 'Condemned' })).status, 200);
    const l = (await api('coh', 'GET', '/qms/registers/equipment')).body;
    assert.equal(l.rows.find(r => r.id === ids.e2).calc.status, 'Retired'); assert.equal(l.summary.items, 2);
    assert.equal((await api('dc', 'POST', `/qms/registers/equipment/${ids.e2}/calibrations`, { done_on: today, result: 'Within limits' })).status, 403);
    await assert.rejects(pool.query('DELETE FROM qms_equipment WHERE id = $1', [ids.e2]));
    await assert.rejects(pool.query('DELETE FROM qms_calibrations'));
  });
});

const PV = { name: 'Sample Medical Supply', product_service: 'Sample syringes', section_code: 'PHA', end_user_unit: 'Pharmacy', critical: true, contract_no: 'PO-S-1', contract_end: d(20), reg_docs_valid: 'Y' };
const S = (q, t, dd, r, s) => ({ quality: q, timeliness: t, documents: dd, responsiveness: r, safety: s });

describe('Provider Register', () => {
  test('P1 Compliance Focal Person and Document Controller register providers; HRMU and section heads cannot', async () => {
    for (const who of ['enc', 'phahead', 'coord']) assert.equal((await api(who, 'POST', '/qms/registers/providers', PV)).status, 403, who);
    const a = await api('comp', 'POST', '/qms/registers/providers', PV);
    assert.equal(a.status, 201); ids.p1 = a.body.id;
    ids.p2 = (await api('dc', 'POST', '/qms/registers/providers', { ...PV, name: 'Sample Waste Hauler', product_service: 'Waste transport', section_code: 'ENG', critical: false, contract_end: null, registered_on: addMonths(today, -14) })).body.id;
    assert.equal((await api('comp', 'POST', '/qms/registers/providers', { ...PV, reg_docs_valid: 'Maybe' })).status, 400);
    const p = (await api('comp', 'GET', `/qms/registers/providers/${ids.p1}`)).body;
    assert.deepEqual(p.calc.flags, ['Contract ends in 30 days']); assert.equal(p.calc.nextText, 'After each delivery/ period'); assert.equal(p.calc.notYetEvaluated, true);
    assert.deepEqual((await api('comp', 'GET', `/qms/registers/providers/${ids.p2}`)).body.calc.flags, ['Evaluation due'], 'never evaluated, registered 14 months ago');
  });
  test('P2 end-user unit head evaluates own providers; rating as in Attachment 1; SIR needed below Acceptable', async () => {
    assert.equal((await api('labhead', 'POST', `/qms/registers/providers/${ids.p1}/evaluations`, { period: 'Q4', evaluated_on: today, ...S(3, 3, 3, 3, 3) })).status, 404);
    assert.equal((await api('phahead', 'POST', `/qms/registers/providers/${ids.p1}/evaluations`, { period: 'Q4', evaluated_on: today, ...S(3, 3, 3, 3, 4) })).status, 400, 'score out of range');
    assert.equal((await api('phahead', 'POST', `/qms/registers/providers/${ids.p1}/evaluations`, { period: 'Q4', evaluated_on: today, ...S(3, 3, 3, 3) })).status, 400, 'all 5 scores');
    const v = await api('phahead', 'POST', `/qms/registers/providers/${ids.p1}/evaluations`, { period: 'Delivery of PO-S-1', evaluated_on: today, ...S(1, 3, 3, 3, 3), problems: 'Sample: 2 boxes rejected' });
    assert.equal(v.status, 201); assert.deepEqual([v.body.total, v.body.rating], [13, 'Improvement required']); ids.v1 = v.body.id;
    let p = (await api('phahead', 'GET', `/qms/registers/providers/${ids.p1}`)).body;
    assert.deepEqual(p.calc.flags, ['Contract ends in 30 days', 'SIR needed']); assert.equal(p.canEdit, false); assert.equal(p.canEvaluate, true);
    assert.deepEqual((await api('phahead', 'GET', '/qms/registers/providers')).body.rows.map(r => r.name), ['Sample Medical Supply'], 'own section only');
    const sir = await api('enc', 'POST', '/qms/actions', { kind: 'SIR', source: 'Provider performance', source_ref: 'AO-13F01', title: 'Rejected syringes (sample)', classification: 'Minor', section_code: 'PHA', detected_on: today });
    assert.equal((await api('phahead', 'POST', `/qms/registers/evaluations/${ids.v1}/link-sir`, { action_id: sir.body.id })).status, 403);
    assert.equal((await api('enc', 'POST', `/qms/registers/evaluations/${ids.v1}/link-sir`, { action_id: sir.body.id })).status, 200);
    p = (await api('comp', 'GET', `/qms/registers/providers/${ids.p1}`)).body;
    assert.deepEqual(p.calc.flags, ['Contract ends in 30 days']);
    const v2 = await api('comp', 'POST', `/qms/registers/providers/${ids.p1}/evaluations`, { period: 'Next delivery', evaluated_on: today, ...S(3, 3, 3, 3, 3) });
    assert.equal(v2.body.rating, 'Acceptable');
    p = (await api('comp', 'GET', `/qms/registers/providers/${ids.p1}`)).body;
    assert.equal(p.evaluations.length, 2); assert.equal(p.calc.rating, 'Acceptable');
  });
  test('P3 documents not valid; inactive providers are kept, not flagged and cannot be evaluated; no delete', async () => {
    assert.equal((await api('comp', 'PATCH', `/qms/registers/providers/${ids.p2}`, { reg_docs_valid: 'N' })).status, 200);
    assert.deepEqual((await api('comp', 'GET', `/qms/registers/providers/${ids.p2}`)).body.calc.flags, ['Evaluation due', 'Regulatory documents not valid']);
    assert.equal((await api('enc', 'PATCH', `/qms/registers/providers/${ids.p2}`, { active: false })).status, 403);
    assert.equal((await api('comp', 'PATCH', `/qms/registers/providers/${ids.p2}`, { active: false })).status, 200);
    assert.deepEqual((await api('comp', 'GET', `/qms/registers/providers/${ids.p2}`)).body.calc.flags, []);
    assert.equal((await api('dc', 'POST', `/qms/registers/providers/${ids.p2}/evaluations`, { period: 'Q4', evaluated_on: today, ...S(3, 3, 3, 3, 3) })).status, 403);
    const s = (await api('coh', 'GET', '/qms/registers/providers')).body.summary;
    assert.equal(s.providers, 1); assert.equal(s.acceptable, 1);
    await assert.rejects(pool.query('DELETE FROM qms_providers'));
    await assert.rejects(pool.query('DELETE FROM qms_provider_evaluations'));
  });
});

describe('Counts, badge, audit', () => {
  test('B1 dashboard and report summary (definitions 1.4)', async () => {
    const dsh = (await api('coord', 'GET', `/qms/dashboard?year=${today.slice(0, 4)}`)).body;
    assert.equal(dsh.definitionsVersion, '1.5');
    assert.equal(typeof dsh.current.calAttention, 'number'); assert.equal(dsh.current.providersBelow, 0);
    assert.equal(dsh.registers.calibration.items, 2); assert.equal(dsh.registers.providers.providers, 1);
  });
  test('B2 badge: focal persons and section heads count their own items', async () => {
    await api('eng', 'POST', '/qms/registers/equipment', { ...EQ, equipment_no: 'LAB-CEN-01', equipment: 'Sample centrifuge' });
    const lab = await p4Attention({ id: ids.labhead, username: 'labhead', role: 'owner', section_code: 'LAB' });
    assert.equal(lab.mine, 0, 'a new item with no record is not yet overdue');
    await api('labhead', 'POST', `/qms/registers/equipment/${ids.e1}/calibrations`, { done_on: today, result: 'Out of calibration' });
    assert.equal((await p4Attention({ id: ids.labhead, username: 'labhead', role: 'owner', section_code: 'LAB' })).mine, 1);
    assert.ok((await p4Attention({ id: ids.eng, username: 'eng', role: 'owner', section_code: 'ENG' })).mine >= 2);
  });
  test('AU1 audit chain intact', async () => { assert.equal((await verifyChain(pool)).ok, true); });
});
