// QMS Phase 5 tests: migration 010, Monitoring of Audit Findings (AO-08F06), Competence Matrix (AO-15F01), access rules
// (decisions A1, C1), staff list paste (C2), personal data kept out of the audit trail, counts, audit chain.
// Needs the ordo_test database (wiped). Made-up data only.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://ordo:devpass@localhost:5432/ordo_test';
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { createApp } = await import('../src/index.js');
const { hashPassword } = await import('../src/auth.js');
const { verifyChain } = await import('../src/audit.js');
const { invalidateConfig, todayISO } = await import('../src/workdays.js');
const { addCalendarDays } = await import('../src/qms.js');
const { p5Attention } = await import('../src/routes/qmsP5.js');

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
const year = today.slice(0, 4);
const d = n => addCalendarDays(today, n);
const TABLES = ['users', 'qms_schedule', 'qms_actions', 'qms_equipment', 'qms_providers', 'audit_log', 'sections'];
async function tableState() {
  const out = {};
  for (const t of TABLES) out[t] = (await pool.query(`SELECT md5(string_agg(x::text, '|' ORDER BY x::text)) AS h, count(*)::int AS n FROM ${t} x`)).rows[0];
  out.settings = (await pool.query('SELECT count(*)::int AS n FROM settings')).rows[0].n;
  return out;
}
let before010, after010;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ quiet: true, until: '009_qms_calibration_providers.sql' });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role, sec] of [['dc', 'admin'], ['coord', 'qms'], ['enc', 'hrmo'], ['coh', 'viewer'], ['lead', 'owner', 'CQI'], ['aud2', 'owner', 'PHA'],
    ['labhead', 'owner', 'LAB'], ['radhead', 'owner', 'RAD'], ['nurhead', 'owner', 'NUR']]) await makeUser(u, role, sec);
  await pool.query("UPDATE settings SET value = 'eng' WHERE key = 'QMS_CALIBRATION_FOCAL'");
  invalidateConfig();
  assert.equal((await api('dc', 'POST', '/qms/registers/equipment', { equipment_no: 'X-1', equipment: 'Sample scale', section_code: 'LAB', interval_months: 12 })).status, 201);
  before010 = await tableState();
  await migrate({ quiet: true });
  after010 = await tableState();
  await pool.query("UPDATE settings SET value = 'lead|AUD2' WHERE key = 'QMS_AUDITORS'");
  invalidateConfig();
});
after(async () => { server.close(); await pool.end(); });

describe('Migration 010', () => {
  test('M1 additive: existing rows unchanged; 2 new settings; new tables empty; rows cannot be deleted', async () => {
    for (const t of TABLES) assert.deepEqual(after010[t], before010[t], t);
    assert.equal(after010.settings, before010.settings + 2);
    for (const t of ['qms_audit_findings', 'qms_competence_requirements', 'qms_personnel', 'qms_personnel_history'])
      assert.equal((await pool.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n, 0, t);
    const areas = (await pool.query("SELECT value FROM settings WHERE key = 'QMS_AUDIT_AREAS'")).rows[0].value.split('|');
    assert.equal(areas.length, 20); assert.equal(areas[6], 'Laboratory');
  });
});

const F = { audit_title: `IQA ${year} 1st cycle`, audit_date: today, auditors: 'Sample auditors A and B', statement: 'Two calibration records were not signed (sample).',
  type: 'MiNC', clause: '7.1', area: 'Laboratory', section_code: 'LAB' };

describe('Audit findings (AO-08F06)', () => {
  test('F1 auditors and the Document Controller record; numbering AF-YYYY-NNN; areas from the list; PO needs no action', async () => {
    for (const who of ['coord', 'enc', 'labhead', 'coh']) assert.equal((await api(who, 'POST', '/qms/registers/findings', F)).status, 403, who);
    const a = await api('lead', 'POST', '/qms/registers/findings', F);
    assert.equal(a.status, 201); assert.equal(a.body.finding_no, `AF-${year}-001`); ids.f1 = a.body.id;
    assert.equal((await api('aud2', 'POST', '/qms/registers/findings', { ...F, area: 'Not an area' })).status, 400);
    assert.equal((await api('aud2', 'POST', '/qms/registers/findings', { ...F, clause: '8.3' })).status, 400, 'clause 8.3 not applicable');
    assert.equal((await api('aud2', 'POST', '/qms/registers/findings', { ...F, audit_date: d(1) })).status, 400, 'future date');
    const po = await api('dc', 'POST', '/qms/registers/findings', { ...F, type: 'PO', statement: 'Good practice: daily QC charts (sample).' });
    assert.equal(po.body.finding_no, `AF-${year}-002`); ids.po = po.body.id;
    const p = (await api('lead', 'GET', `/qms/registers/findings/${ids.po}`)).body;
    assert.equal(p.status, 'C'); assert.deepEqual(p.calc.flags, []); assert.equal(p.canVerify, false);
    ids.f3 = (await api('aud2', 'POST', '/qms/registers/findings', { ...F, type: 'OB', clause: '8.5', area: 'Nursing Service', section_code: 'NUR',
      statement: 'Endorsement sheets inconsistent (sample).', target_date: d(-3), action_taken: 'Revise the sheet' })).body.id;
    ids.f4 = (await api('lead', 'POST', '/qms/registers/findings', { ...F, type: 'MaNC', clause: '7.5', area: 'Pharmacy', section_code: 'PHA', statement: 'No stock card control (sample).' })).body.id;
  });
  test('F2 the head of the responsible section enters the action; other heads cannot; heads cannot correct the finding', async () => {
    assert.equal((await api('radhead', 'PATCH', `/qms/registers/findings/${ids.f1}`, { action_taken: 'x' })).status, 404);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/findings/${ids.f1}`, { statement: 'Softer wording' })).status, 403);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/findings/${ids.f1}`, { action_taken: 'Records signed; checklist added', target_date: d(14) })).status, 200);
    const f = (await api('labhead', 'GET', `/qms/registers/findings/${ids.f1}`)).body;
    assert.equal(f.target_date, d(14)); assert.equal(f.canVerify, false); assert.deepEqual(f.calc.flags, ['SIR needed']);
    assert.equal((await api('lead', 'PATCH', `/qms/registers/findings/${ids.f1}`, { audit_date: `${Number(year) - 1}-12-01` })).status, 400, 'year of the number');
  });
  test('F3 verification: auditors only, never their own section; Completed needs an action; completed findings are closed to edits', async () => {
    assert.equal((await api('labhead', 'POST', `/qms/registers/findings/${ids.f1}/verify`, { status: 'C' })).status, 403);
    assert.equal((await api('aud2', 'POST', `/qms/registers/findings/${ids.f4}/verify`, { status: 'C' })).status, 403, 'aud2 is in PHA');
    assert.equal((await api('lead', 'POST', `/qms/registers/findings/${ids.f4}/verify`, { status: 'C' })).status, 400, 'no action yet');
    assert.equal((await api('aud2', 'POST', `/qms/registers/findings/${ids.f1}/verify`, { status: 'C', remarks: 'Checked records (sample)' })).status, 200);
    const f = (await api('lead', 'GET', `/qms/registers/findings/${ids.f1}`)).body;
    assert.equal(f.status, 'C'); assert.equal(f.verified_by_name, 'AUD2'); assert.equal(f.verified_on, today); assert.equal(f.remarks, 'Checked records (sample)');
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/findings/${ids.f1}`, { action_taken: 'changed' })).status, 403);
    assert.equal((await api('lead', 'POST', `/qms/registers/findings/${ids.f1}/verify`, { status: 'OG' })).status, 200, 'reopen');
    assert.equal((await api('lead', 'GET', `/qms/registers/findings/${ids.f1}`)).body.verified_by, null);
    await api('lead', 'POST', `/qms/registers/findings/${ids.f1}/verify`, { status: 'C' });
  });
  test('F4 flags, SIR link, Summary (PO excluded) and area score', async () => {
    let f3 = (await api('lead', 'GET', `/qms/registers/findings/${ids.f3}`)).body;
    assert.deepEqual(f3.calc.flags, ['Overdue, escalate']); assert.equal(f3.calc.daysOverdue, 3);
    assert.equal((await api('lead', 'POST', `/qms/registers/findings/${ids.f3}/verify`, { status: 'E' })).status, 200);
    f3 = (await api('lead', 'GET', `/qms/registers/findings/${ids.f3}`)).body;
    assert.deepEqual(f3.calc.flags, []); assert.equal(f3.status, 'E');
    const sir = await api('coord', 'POST', '/qms/actions', { kind: 'SIR', source: 'Internal audit', source_ref: `AF-${year}-004`, title: 'No stock card control', classification: 'Major', section_code: 'PHA', detected_on: today });
    assert.equal(sir.status, 201);
    assert.equal((await api('labhead', 'POST', `/qms/registers/findings/${ids.f4}/link-sir`, { action_id: sir.body.id })).status, 403);
    assert.equal((await api('lead', 'POST', `/qms/registers/findings/${ids.f3}/link-sir`, { action_id: sir.body.id })).status, 400, 'OB is not an NC');
    assert.equal((await api('lead', 'POST', `/qms/registers/findings/${ids.f4}/link-sir`, { action_id: sir.body.id })).status, 200);
    const l = (await api('coord', 'GET', `/qms/registers/findings?year=${year}`)).body;
    assert.equal(l.rows.length, 4);
    assert.equal(l.matrix.total, 3, 'PO not counted');
    const lab = l.matrix.areas.indexOf('Laboratory'), c71 = l.matrix.clauses.indexOf('7.1');
    assert.equal(l.matrix.cells[c71][lab], 1);
    assert.deepEqual(l.areaScores.find(a => a.area === 'Laboratory'), { area: 'Laboratory', findings: 2, score: 5, frequency: 'Once a year' });
    assert.equal(l.summary.sirNeeded, 0); assert.equal(l.summary.open, 2); assert.equal(l.summary.escalated, 1);
  });
  test('F5 section heads see their own findings only; CSV for hospital-wide readers', async () => {
    const lab = (await api('labhead', 'GET', '/qms/registers/findings')).body;
    assert.deepEqual(lab.rows.map(f => f.section_code).sort(), ['LAB', 'LAB']);
    assert.equal(lab.canRecord, false);
    assert.equal((await api('labhead', 'GET', `/qms/registers/findings/${ids.f4}`)).status, 404);
    assert.equal((await api('labhead', 'GET', '/qms/registers/findings.csv')).status, 403);
    const csv = await api('coh', 'GET', '/qms/registers/findings.csv');
    assert.equal(csv.status, 200); assert.match(csv.body, /AF-\d{4}-004/);
    await assert.rejects(pool.query('DELETE FROM qms_audit_findings'));
  });
});

const P = { employee_no: 'T-0001', name: 'Sample Person One', position: 'Medical Technologist I', section_code: 'LAB', license_expiry: d(30) };

describe('Competence matrix (AO-15F01)', () => {
  test('K1 HRMU adds personnel; section heads see their own staff only; everyone else sees counts only', async () => {
    for (const who of ['dc', 'coord', 'labhead', 'coh']) assert.equal((await api(who, 'POST', '/qms/registers/competence/personnel', P)).status, 403, who);
    const a = await api('enc', 'POST', '/qms/registers/competence/personnel', P);
    assert.equal(a.status, 201); ids.k1 = a.body.id;
    assert.equal((await api('enc', 'POST', '/qms/registers/competence/personnel', { ...P, name: 'Other' })).status, 400, 'duplicate employee no.');
    ids.k2 = (await api('enc', 'POST', '/qms/registers/competence/personnel', { ...P, employee_no: 'T-0002', name: 'Sample Person Two', position: 'Nurse I', section_code: 'NUR', license_expiry: d(-5) })).body.id;
    const lab = (await api('labhead', 'GET', '/qms/registers/competence')).body;
    assert.deepEqual(lab.rows.map(p => p.employee_no), ['T-0001']); assert.equal(lab.summary.personnel, 1);
    assert.equal((await api('radhead', 'GET', `/qms/registers/competence/personnel/${ids.k1}`)).status, 404);
    for (const who of ['dc', 'coord', 'coh']) {
      const b = (await api(who, 'GET', '/qms/registers/competence')).body;
      assert.equal(b.rows, undefined, who); assert.equal(b.summary.personnel, 2); assert.equal(b.summary.licenseExpired, 1);
      assert.ok(!JSON.stringify(b).includes('Sample Person'), `${who} sees no names`);
      assert.equal((await api(who, 'GET', `/qms/registers/competence/personnel/${ids.k1}`)).status, 404, who);
      assert.equal((await api(who, 'GET', '/qms/registers/competence.csv')).status, 403, who);
    }
    assert.equal((await api('enc', 'GET', '/qms/registers/competence.csv')).status, 200);
  });
  test('K2 the section head assesses own staff; only HRMU changes personal details; effectiveness needs a date', async () => {
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/competence/personnel/${ids.k1}`, { license_expiry: d(400) })).status, 403);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/competence/personnel/${ids.k1}`, { meets_education: 'Y', meets_training: 'N', meets_experience: 'Y', critical_current: 'N',
      gap_description: 'BLS certificate expired', action: 'Attend BLS refresher', target_date: d(-100) })).status, 200);
    let p = (await api('labhead', 'GET', `/qms/registers/competence/personnel/${ids.k1}`)).body;
    assert.equal(p.calc.gap, 'Yes'); assert.equal(p.calc.license, 'Expiring');
    assert.deepEqual(p.calc.flags, ['License expiring', 'Work under supervision', 'Effectiveness check overdue']);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/competence/personnel/${ids.k1}`, { effectiveness: 'Competent' })).status, 400);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/competence/personnel/${ids.k1}`, { effectiveness: 'Competent', checked_on: today })).status, 200);
    p = (await api('enc', 'GET', `/qms/registers/competence/personnel/${ids.k1}`)).body;
    assert.equal(p.calc.gap, 'Closed'); assert.equal(p.checked_by_name, 'LABHEAD'); assert.deepEqual(p.calc.flags, ['License expiring']);
    assert.equal((await api('nurhead', 'PATCH', `/qms/registers/competence/personnel/${ids.k1}`, { meets_training: 'Y' })).status, 404);
  });
  test('K3 the audit trail holds no names or values; the history table does (same access)', async () => {
    const log = (await pool.query("SELECT target, prev::text, next::text, details FROM audit_log WHERE entity = 'qms_personnel'")).rows;
    assert.ok(log.length >= 4);
    const all = JSON.stringify(log);
    for (const s of ['Sample Person', 'BLS', 'Medical Technologist', 'Competent']) assert.ok(!all.includes(s), s);
    const h = (await api('labhead', 'GET', `/qms/registers/competence/personnel/${ids.k1}`)).body.history;
    assert.equal(h[0].how, 'Assessed'); assert.equal(h[0].next.effectiveness, 'Competent'); assert.equal(h.at(-1).how, 'Added');
    await assert.rejects(pool.query('DELETE FROM qms_personnel'));
    await assert.rejects(pool.query('DELETE FROM qms_personnel_history'));
  });
  test('K4 monthly staff list: preview, then apply; missing people become inactive; errors block', async () => {
    const text = ['Employee No.\tName\tPosition\tSection\tLicense expiry',
      `T-0001\tSample Person One\tMedical Technologist II\tLAB\t${d(30)}`,
      'T-0003\tSample Person Three\tAdministrative Aide\tRAD\t'].join('\n');
    assert.equal((await api('labhead', 'POST', '/qms/registers/competence/staff-list/preview', { text })).status, 403);
    const pv = (await api('enc', 'POST', '/qms/registers/competence/staff-list/preview', { text })).body;
    assert.deepEqual(pv.errors, []);
    assert.deepEqual(pv.added.map(x => x.employee_no), ['T-0003']);
    assert.deepEqual(pv.changed.map(x => [x.employee_no, x.next.position]), [['T-0001', 'Medical Technologist II']]);
    assert.deepEqual(pv.inactivated.map(x => x.employee_no), ['T-0002']);
    const bad = await api('enc', 'POST', '/qms/registers/competence/staff-list/apply', { text: text + '\nT-0004\tX\tY\tZZZ\t' });
    assert.equal(bad.status, 400); assert.match(bad.body.error, /unknown section/);
    const ok = await api('enc', 'POST', '/qms/registers/competence/staff-list/apply', { text });
    assert.deepEqual(ok.body, { added: 1, changed: 1, reactivated: 0, inactivated: 1, unchanged: 0 });
    const k1 = (await api('enc', 'GET', `/qms/registers/competence/personnel/${ids.k1}`)).body;
    assert.equal(k1.position, 'Medical Technologist II'); assert.equal(k1.effectiveness, 'Competent', 'assessments kept');
    const k2 = (await api('enc', 'GET', `/qms/registers/competence/personnel/${ids.k2}`)).body;
    assert.equal(k2.active, false); assert.deepEqual(k2.calc.flags, []);
    assert.equal((await api('nurhead', 'PATCH', `/qms/registers/competence/personnel/${ids.k2}`, { meets_training: 'Y' })).status, 400, 'inactive');
    const back = await api('enc', 'POST', '/qms/registers/competence/staff-list/apply', { text: text + `\nT-0002\tSample Person Two\tNurse I\tNUR\t${d(-5)}` });
    assert.equal(back.body.reactivated, 1);
    const log = (await pool.query("SELECT details FROM audit_log WHERE action = 'QMS_STAFF_LIST_APPLIED' ORDER BY id")).rows;
    assert.equal(log.length, 2); assert.match(log[0].details, /Added 1, changed 1/);
  });
  test('K5 position requirements: HRMU and the section head; review due after 12 months', async () => {
    const R = { position: 'Medical Technologist II', section_code: 'LAB', education: 'BS Medical Technology', license: 'PRC Medical Technologist', refresh_months: 24, last_reviewed: '2025-01-15' };
    assert.equal((await api('radhead', 'POST', '/qms/registers/competence/requirements', R)).status, 403);
    assert.equal((await api('coord', 'POST', '/qms/registers/competence/requirements', R)).status, 403);
    const a = await api('labhead', 'POST', '/qms/registers/competence/requirements', R);
    assert.equal(a.status, 201);
    assert.equal((await api('enc', 'POST', '/qms/registers/competence/requirements', { ...R, position: 'medical technologist ii' })).status, 400);
    const c = (await api('coh', 'GET', '/qms/registers/competence')).body;
    assert.equal(c.requirements.length, 1); assert.equal(c.requirementsReviewDue, 1);
    assert.equal((await api('enc', 'PATCH', `/qms/registers/competence/requirements/${a.body.id}`, { last_reviewed: today })).status, 200);
    assert.equal((await api('coh', 'GET', '/qms/registers/competence')).body.requirementsReviewDue, 0);
    assert.equal((await api('labhead', 'GET', `/qms/registers/competence/personnel/${ids.k1}`)).body.requirement.position, 'Medical Technologist II');
  });
});

describe('Counts, badge, audit', () => {
  test('B1 dashboard and report summary (definitions 1.5)', async () => {
    const dsh = (await api('coord', 'GET', `/qms/dashboard?year=${year}`)).body;
    assert.equal(dsh.definitionsVersion, '1.5');
    assert.equal(dsh.current.findingsOpen, 2, 'on-going and escalated'); assert.equal(dsh.current.findingsOverdue, 0);
    assert.equal(dsh.registers.findings.findings, 4); assert.equal(dsh.registers.competence.personnel, 3);
    assert.ok(!JSON.stringify(dsh).includes('Sample Person'), 'no names on the dashboard');
  });
  test('B2 badge: auditors, section heads and HRMU count their own items', async () => {
    await api('lead', 'POST', '/qms/registers/findings', { ...F, statement: 'Overdue sample', target_date: d(-1), action_taken: 'x', type: 'OB' });
    assert.equal((await p5Attention({ id: ids.labhead, username: 'labhead', role: 'owner', section_code: 'LAB' })).mine, 1);
    assert.ok((await p5Attention({ id: ids.lead, username: 'lead', role: 'owner', section_code: 'CQI' })).mine >= 1);
    assert.ok((await p5Attention({ id: ids.enc, username: 'enc', role: 'hrmo', section_code: null })).mine >= 2);
  });
  test('AU1 audit chain intact', async () => { assert.equal((await verifyChain(pool)).ok, true); });
});
