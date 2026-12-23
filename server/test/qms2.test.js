// QMS Phase 2 tests: migration 007, Excel import, ROA Register, Compliance Obligations, Licenses, access rules, audit chain.
// Needs the ordo_test database (wiped). Made-up data only.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { after, before, describe, test } from 'node:test';
import { promisify } from 'node:util';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://ordo:devpass@localhost:5432/ordo_test';
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { createApp } = await import('../src/index.js');
const { hashPassword } = await import('../src/auth.js');
const { verifyChain } = await import('../src/audit.js');
const { invalidateConfig, todayISO } = await import('../src/workdays.js');
const { roaCalc, quarterOf } = await import('../src/registers.js');
const { registersAttention } = await import('../src/routes/qmsRegisters.js');

const run = promisify(execFile);
const SAMPLE = new URL('./fixtures/registers_sample.json', import.meta.url).pathname;
const importer = (...a) => run('node', ['scripts/import-registers.js', SAMPLE, ...a], { cwd: new URL('..', import.meta.url).pathname, env: process.env })
  .then(r => ({ code: 0, out: r.stdout + r.stderr }), e => ({ code: e.code, out: e.stdout + e.stderr }));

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
const auditCount = async (entity, id) => (await pool.query('SELECT count(*)::int AS n FROM audit_log WHERE entity = $1 AND entity_id = $2', [entity, id])).rows[0].n;
const TABLES = ['users', 'qms_requirements', 'qms_schedule', 'qms_actions', 'qms_action_escalations', 'qms_report_snapshots', 'audit_log', 'sections'];
async function tableState() {
  const out = {};
  for (const t of TABLES) out[t] = (await pool.query(`SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) AS h, count(*)::int AS n FROM ${t} x`)).rows[0];
  out.settings = (await pool.query('SELECT count(*)::int AS n FROM settings')).rows[0].n;
  return out;
}
let before007, after007;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ quiet: true, until: '006_qms_phase11.sql' });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role, sec] of [['dc', 'admin'], ['coord', 'qms'], ['enc', 'hrmo'], ['coh', 'viewer'], ['pacd1', 'pacd'],
    ['labhead', 'owner', 'LAB'], ['radhead', 'owner', 'RAD'], ['focal', 'owner', 'ENG']]) await makeUser(u, role, sec);
  assert.equal((await api('enc', 'POST', '/qms/actions', { kind: 'SIR', sir_no: 'T-1', classification: 'Minor', title: 'Phase 1 SIR', section_code: 'LAB', detected_on: today })).status, 201);
  before007 = await tableState();
  await migrate({ quiet: true, until: '007_qms_registers.sql' });
  after007 = await tableState();
  await migrate({ quiet: true }); // later migrations (008) are tested in their own files
});
after(async () => { server.close(); await pool.end(); });

describe('Migration 007', () => {
  test('M1 applies on a Phase 1.1 database with records; existing rows unchanged; 3 new settings', async () => {
    const now = after007;
    for (const t of TABLES) assert.deepEqual(now[t], before007[t], t);
    assert.equal(now.settings, before007.settings + 3);
    for (const t of ['qms_roa', 'qms_obligations', 'qms_obligation_evaluations', 'qms_licenses', 'qms_register_snapshots']) {
      assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n, 0, t);
    }
  });
});

describe('Excel import (one time)', () => {
  test('I1 preview writes nothing; a non-admin account is refused', async () => {
    const p = await importer('--as', 'dc');
    assert.equal(p.code, 0, p.out); assert.match(p.out, /ROA entries: 3 of 3; compliance obligations: 2 of 2/); assert.match(p.out, /Preview only/);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM qms_roa')).rows[0].n, 0);
    const n = await importer('--as', 'enc', '--apply');
    assert.notEqual(n.code, 0); assert.match(n.out, /not an active Administrator/);
  });
  test('I2 --apply imports every row with its own audit entry; status found in F01 becomes a first evaluation', async () => {
    const a = await importer('--as', 'dc', '--apply');
    assert.equal(a.code, 0, a.out);
    const { rows } = await pool.query('SELECT id, ref_no, occ, sev, ctl, owner_section, opp_scores FROM qms_roa ORDER BY ref_no');
    assert.deepEqual(rows.map(r => r.ref_no), ['RO-001', 'RO-002', 'RO-003']);
    assert.deepEqual(rows[2].opp_scores, [4, 4, 4, 4, 4, 4, 4, 4, 4, null]);
    for (const r of rows) assert.equal(await auditCount('qms_roa', r.id), 1);
    const ev = await pool.query('SELECT status, details FROM qms_obligation_evaluations');
    assert.deepEqual(ev.rows, [{ status: 'P', details: 'Sample details' }]);
    Object.assign(ids, Object.fromEntries(rows.map(r => [r.ref_no, r.id])));
  });
  test('I3 a second import is refused', async () => {
    const b = await importer('--as', 'dc', '--apply');
    assert.notEqual(b.code, 0); assert.match(b.out, /already has 3 rows: import refused/);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM qms_roa')).rows[0].n, 3);
  });
});

describe('Risks and Opportunities Register', () => {
  test('R1 list shows the Excel calculations; HRMU encoder adds RO-004 "For validation"', async () => {
    const l = await api('coord', 'GET', '/qms/registers/roa');
    assert.equal(l.status, 200);
    const ro2 = l.body.rows.find(x => x.ref_no === 'RO-002');
    assert.deepEqual({ rs: ro2.calc.rs, rating: ro2.calc.rating }, { rs: 64, rating: 'Moderate' });
    assert.ok(ro2.calc.flags.includes('RTAP overdue'));
    const ro3 = l.body.rows.find(x => x.ref_no === 'RO-003');
    assert.deepEqual(ro3.calc.flags, ['RTAP needed', 'Report to COH', 'Rate residual', 'Contingency plan needed']); // ratings without an opportunity text: no flag (as in F03)
    assert.equal(l.body.dashboard.summary.entries, 3);
    const c = await api('enc', 'POST', '/qms/registers/roa', { issue: 'New issue', risk_desc: 'New risk', unit: 'Pharmacy', validation: 'Validated', owner_section: 'lab' });
    assert.equal(c.status, 201, JSON.stringify(c.body)); assert.equal(c.body.ref_no, 'RO-004');
    const g = await api('dc', 'GET', `/qms/registers/roa/${c.body.id}`);
    assert.equal(g.body.validation, 'For validation'); assert.equal(g.body.owner_section, 'LAB');
    ids['RO-004'] = c.body.id;
  });
  test('R2 unit must be in the Units list; ratings 1 to 5; opportunity ratings 1 to 4', async () => {
    assert.equal((await api('dc', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { unit: 'Moon base' })).status, 400);
    assert.equal((await api('dc', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { occ: 6 })).status, 400);
    assert.equal((await api('dc', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { opp_scores: [5, 1, 1, 1, 1, 1, 1, 1, 1, 1] })).status, 400);
    assert.equal((await api('dc', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { opp_scores: [1, 1, 1] })).status, 400);
  });
  test('R3 Document Controller validates and rates: one audit entry per change; result equals roaCalc', async () => {
    const n0 = await auditCount('qms_roa', ids['RO-001']);
    assert.equal((await api('dc', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { validation: 'Validated' })).status, 200);
    assert.equal((await api('dc', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { occ: 5, sev: 3, ctl: 5, comp_status: 'NC', basis: 'Internal records' })).status, 200);
    assert.equal((await api('dc', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { occ: 5 })).status, 200); // no change: no audit entry
    assert.equal(await auditCount('qms_roa', ids['RO-001']), n0 + 2);
    const g = (await api('dc', 'GET', `/qms/registers/roa/${ids['RO-001']}`)).body;
    assert.deepEqual(g.calc, roaCalc(g, today));
    assert.equal(g.calc.rs, 75); assert.equal(g.calc.rating, 'High');
    assert.equal(g.history[0].action, 'QMS_ROA_UPDATED'); assert.equal(g.history[1].action, 'QMS_ROA_VALIDATION');
  });
  test('R4 Dropped entries stay in the register; rows cannot be deleted', async () => {
    assert.equal((await api('dc', 'PATCH', `/qms/registers/roa/${ids['RO-004']}`, { validation: 'Dropped' })).status, 200);
    const l = (await api('dc', 'GET', '/qms/registers/roa')).body;
    const x = l.rows.find(r => r.ref_no === 'RO-004');
    assert.equal(x.validation, 'Dropped'); assert.deepEqual(x.calc.flags, []);
    await assert.rejects(pool.query('DELETE FROM qms_roa WHERE id = $1', [ids['RO-004']]), /cannot be deleted/);
    await assert.rejects(pool.query('TRUNCATE qms_roa CASCADE'), /cannot be deleted/);
  });
  test('R5 Risk Owner sees only their section and updates only action status and completion dates', async () => {
    const l = (await api('labhead', 'GET', '/qms/registers/roa')).body;
    assert.deepEqual(l.rows.map(r => r.ref_no).sort(), ['RO-002', 'RO-004']);
    assert.equal((await api('labhead', 'GET', `/qms/registers/roa/${ids['RO-003']}`)).status, 404);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/roa/${ids['RO-003']}`, { rtap_status: 'Completed' })).status, 404);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/roa/${ids['RO-002']}`, { occ: 1 })).status, 403);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/roa/${ids['RO-002']}`, { rtap_status: 'Completed', rtap_done_on: today })).status, 200);
    const g = (await api('labhead', 'GET', `/qms/registers/roa/${ids['RO-002']}`)).body;
    assert.deepEqual(g.editable, ['rtap_status', 'rtap_done_on', 'opp_status', 'opp_done_on', 'remarks']);
    assert.ok(!g.calc.flags.includes('RTAP overdue'));
  });
  test('R6 QMS Coordinator, AO/COH and PACD cannot edit; PACD cannot read', async () => {
    assert.equal((await api('coord', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { remarks: 'x' })).status, 403);
    assert.equal((await api('coh', 'PATCH', `/qms/registers/roa/${ids['RO-001']}`, { remarks: 'x' })).status, 403);
    assert.equal((await api('coh', 'POST', '/qms/registers/roa', { issue: 'x' })).status, 403);
    assert.equal((await api('pacd1', 'GET', '/qms/registers/roa')).status, 403);
  });
  test('R7 an SIR can be linked (RTAP not effective); only an SIR', async () => {
    const s = await api('coord', 'POST', '/qms/actions', { kind: 'SIR', sir_no: 'T-2', classification: 'Minor', title: 'RTAP not effective', source: 'Risk action not effective',
      source_ref: 'RO-002', section_code: 'LAB', detected_on: today });
    assert.equal(s.status, 201);
    const mr = await api('coord', 'POST', '/qms/actions', { kind: 'MR action', title: 'MR item', section_code: 'LAB' });
    assert.equal((await api('coord', 'POST', `/qms/registers/roa/${ids['RO-002']}/link-sir`, { action_id: mr.body.id })).status, 400);
    assert.equal((await api('labhead', 'POST', `/qms/registers/roa/${ids['RO-002']}/link-sir`, { action_id: s.body.id })).status, 403);
    assert.equal((await api('coord', 'POST', `/qms/registers/roa/${ids['RO-002']}/link-sir`, { action_id: s.body.id })).status, 200);
    const g = (await api('dc', 'GET', `/qms/registers/roa/${ids['RO-002']}`)).body;
    assert.match(g.sir_ref, /^ACT-/);
    ids.sir = s.body.id;
  });
  test('R8 approved versions: admin only, fixed, a later version needs a reason', async () => {
    assert.equal((await api('enc', 'POST', '/qms/registers/roa/versions', { as_of: today, approved_on: today })).status, 403);
    const v1 = await api('dc', 'POST', '/qms/registers/roa/versions', { as_of: today, approved_on: today });
    assert.equal(v1.status, 201); assert.equal(v1.body.version, 1);
    assert.equal((await api('dc', 'POST', '/qms/registers/roa/versions', { as_of: today, approved_on: today })).status, 400);
    const v2 = await api('dc', 'POST', '/qms/registers/roa/versions', { as_of: today, approved_on: today, note: 'Re-approved after validation' });
    assert.equal(v2.body.version, 2);
    const g = (await api('coh', 'GET', `/qms/registers/roa/versions/${v1.body.id}`)).body;
    assert.equal(g.rows.length, 4); assert.equal(g.latest_version, 2);
    assert.equal((await api('labhead', 'GET', `/qms/registers/roa/versions/${v1.body.id}`)).status, 403);
    await assert.rejects(pool.query("UPDATE qms_register_snapshots SET note = 'x' WHERE id = $1", [v1.body.id]), /cannot be changed/);
    await assert.rejects(pool.query('DELETE FROM qms_register_snapshots WHERE id = $1', [v1.body.id]), /cannot be changed/);
  });
  test('R9 CSV export has the F03 columns', async () => {
    const c = await api('coord', 'GET', '/qms/registers/roa.csv');
    assert.equal(c.status, 200);
    assert.match(c.body, /Ref\. No\.,Validation Status,Source/);
    assert.equal(c.body.trim().split('\r\n').length, 5);
  });
});

describe('Compliance obligations', () => {
  const obl = async who => (await api(who, 'GET', '/qms/registers/obligations')).body;
  test('C1 only the Document Controller and the named Compliance Focal Person maintain; HRMU encoder reads only', async () => {
    assert.equal((await api('enc', 'POST', '/qms/registers/obligations', { law: 'Sample law C' })).status, 403);
    assert.equal((await api('focal', 'POST', '/qms/registers/obligations', { law: 'Sample law C' })).status, 403);
    assert.equal((await obl('focal')).rows.length, 0, 'an owner sees only their section before being named focal');
    await pool.query("UPDATE settings SET value = 'focal' WHERE key = 'QMS_COMPLIANCE_FOCAL'"); invalidateConfig();
    const c = await api('focal', 'POST', '/qms/registers/obligations', { law: 'Sample law C', section_code: 'LAB', roa_id: ids['RO-001'] });
    assert.equal(c.status, 201);
    ids.oblC = c.body.id;
    const l = await obl('focal');
    assert.equal(l.rows.length, 3); assert.equal(l.canEdit, true);
    assert.equal((await obl('enc')).canEdit, false);
    assert.equal((await api('dc', 'PATCH', `/qms/registers/obligations/${ids.oblC}`, { accountability: 'Laboratory head' })).status, 200);
    assert.deepEqual((await obl('labhead')).rows.map(o => o.law), ['Sample law C']);
    assert.equal((await obl('radhead')).rows.length, 0);
  });
  test('C2 quarterly evaluation: kept per quarter; NC flags catch-up plan, SIR and the ROA mismatch', async () => {
    const q = quarterOf(today);
    assert.ok((await obl('dc')).rows.find(o => o.id === ids.oblC).flags[0].startsWith('Not yet evaluated'));
    assert.equal((await api('enc', 'POST', `/qms/registers/obligations/${ids.oblC}/evaluations`, { status: 'F', evaluated_on: today })).status, 403);
    assert.equal((await api('focal', 'POST', `/qms/registers/obligations/${ids.oblC}/evaluations`, { status: 'F', evaluated_on: '2026-02-10' })).status, 201);
    assert.equal((await api('focal', 'POST', `/qms/registers/obligations/${ids.oblC}/evaluations`, { status: 'NC', details: 'Permit lapsed', evaluated_on: today })).status, 201);
    await pool.query("UPDATE qms_roa SET comp_status = 'P' WHERE id = $1", [ids['RO-001']]);
    const o = (await api('dc', 'GET', `/qms/registers/obligations/${ids.oblC}`)).body;
    assert.equal(o.evaluations.length, 2);
    assert.deepEqual({ y: o.latest.year, q: o.latest.quarter, s: o.latest.status }, { y: q.year, q: q.quarter, s: 'NC' });
    assert.deepEqual(o.flags, ['Catch-up plan needed', 'SIR needed', 'Linked ROA entry not marked NC']);
    await assert.rejects(pool.query("UPDATE qms_obligation_evaluations SET status = 'F'"), /cannot be changed/);
    await assert.rejects(pool.query('DELETE FROM qms_obligation_evaluations'), /cannot be changed/);
    assert.equal((await api('focal', 'POST', `/qms/registers/obligations/${ids.oblC}/evaluations`, { status: 'F', evaluated_on: '2099-01-01' })).status, 400);
  });
  test('C3 catch-up plan and SIR clear the flags; obligations are never deleted', async () => {
    assert.equal((await api('focal', 'PATCH', `/qms/registers/obligations/${ids.oblC}`, { catchup_function: 'Laboratory head', catchup_commit: '2099-01-31', catchup_status: 'Ongoing' })).status, 200);
    assert.equal((await api('focal', 'POST', `/qms/registers/obligations/${ids.oblC}/link-sir`, { action_id: ids.sir })).status, 200);
    await pool.query("UPDATE qms_roa SET comp_status = 'NC' WHERE id = $1", [ids['RO-001']]);
    const o = (await api('dc', 'GET', `/qms/registers/obligations/${ids.oblC}`)).body;
    assert.deepEqual(o.flags, []);
    await assert.rejects(pool.query('DELETE FROM qms_obligations WHERE id = $1', [ids.oblC]), /cannot be deleted/);
    assert.equal((await api('dc', 'PATCH', `/qms/registers/obligations/${ids.oblC}`, { active: false })).status, 200);
    assert.equal((await obl('dc')).summary.active, 2);
  });
});

describe('Licenses and permits', () => {
  test('L1 renewal date is 1 month before expiry; status shown; only maintainers add', async () => {
    assert.equal((await api('enc', 'POST', '/qms/registers/licenses', { title: 'Sample permit' })).status, 403);
    const exp = new Date(Date.now() + 40 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    const c = await api('focal', 'POST', '/qms/registers/licenses', { title: 'Sample permit', license_no: 'SP-1', agency: 'Sample agency', section_code: 'ENG', date_issued: '2026-01-01', expiry_date: exp });
    assert.equal(c.status, 201);
    ids.lic = c.body.id;
    const g = (await api('dc', 'GET', `/qms/registers/licenses/${ids.lic}`)).body;
    assert.equal(g.status, 'Renewal due');
    assert.equal((await api('focal', 'POST', '/qms/registers/licenses', { title: 'Bad', date_issued: '2026-05-01', expiry_date: '2026-04-01' })).status, 400);
  });
  test('L2 renewal: new license row, old one superseded and locked; history kept', async () => {
    const n = await api('focal', 'POST', `/qms/registers/licenses/${ids.lic}/renew`, { license_no: 'SP-2', date_issued: today, expiry_date: '2099-12-31' });
    assert.equal(n.status, 201);
    const old = (await api('dc', 'GET', `/qms/registers/licenses/${ids.lic}`)).body;
    assert.equal(old.status, 'Superseded'); assert.equal(old.superseded_by_no, 'SP-2'); assert.equal(old.editable, false);
    const nw = (await api('dc', 'GET', `/qms/registers/licenses/${n.body.id}`)).body;
    assert.equal(nw.previous_no, 'SP-1'); assert.equal(nw.title, 'Sample permit'); assert.equal(nw.status, 'Valid');
    assert.equal((await api('focal', 'POST', `/qms/registers/licenses/${ids.lic}/renew`, { expiry_date: '2099-12-31' })).status, 400);
    assert.equal((await api('focal', 'PATCH', `/qms/registers/licenses/${ids.lic}`, { remarks: 'x' })).status, 400);
    await assert.rejects(pool.query('DELETE FROM qms_licenses WHERE id = $1', [ids.lic]), /cannot be deleted/);
    const l = (await api('labhead', 'GET', '/qms/registers/licenses')).body;
    assert.equal(l.rows.length, 0, 'ENG licenses are not shown to the LAB head');
  });
});

describe('Attention counts and audit', () => {
  test('B1 attention counts per person', async () => {
    const dc = await registersAttention({ id: ids.dc, username: 'dc', role: 'admin' });
    assert.ok(dc.roaFlagged >= 1);
    const lab = await registersAttention({ id: ids.labhead, username: 'labhead', role: 'owner', section_code: 'LAB' });
    assert.equal(lab.roaOverdueActions, 0);
  });
  test('B2 QMS dashboard shows the register counts (definitions 1.2); existing fields kept', async () => {
    const d = (await api('dc', 'GET', '/qms/dashboard')).body;
    assert.equal(d.definitionsVersion, '1.5');
    for (const k of ['overdue', 'dueSoon', 'awaitingVerification', 'actionsOpen', 'roaFlagged', 'obligationsNC', 'licensesAttention']) assert.equal(typeof d.current[k], 'number', k);
    assert.ok(d.registers.roa.entries >= 3, 'dropped entries not counted');
    assert.ok(d.registers.compliance.active >= 1);
    assert.equal(typeof d.registers.licenses.current, 'number');
    const lab = (await api('labhead', 'GET', '/qms/dashboard')).body;
    assert.ok(lab.registers.roa.entries < d.registers.roa.entries, 'section head sees own section only');
  });
  test('B3 menu badge adds register items the person must act on', async () => {
    const before = (await api('focal', 'GET', '/qms/badge')).body.count;
    const exp = new Date(Date.now() + 10 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    assert.equal((await api('focal', 'POST', '/qms/registers/licenses', { title: 'Sample badge permit', section_code: 'ENG', expiry_date: exp })).status, 201);
    const after = (await api('focal', 'GET', '/qms/badge')).body;
    assert.equal(after.count, before + 1);
    assert.match(after.label, /register items need action/);
    assert.equal((await api('coh', 'GET', '/qms/badge')).body.count, 0, 'AO/COH view only: no badge');
  });
  test('AU1 audit chain still valid after every change', async () => {
    const v = await verifyChain(pool);
    assert.equal(v.ok, true, JSON.stringify(v));
  });
});
