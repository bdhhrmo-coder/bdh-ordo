// QMS test-round fixes (Dec 23, 2026, Athan's test on demo data):
// 1. sign-in returns the user's section, so a section head sees "Record as done" right after switching accounts;
// 2. a returned record goes back to whoever recorded it, even when the requirement has no owner or section;
// 5. a section head may add remarks with the RTAP status; 6. an internal auditor may issue an audit SIR (and verifies it).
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

let server, base;
const jars = {}, ids = {}, logins = {};
async function api(who, method, path, body) {
  const res = await fetch(base + '/api' + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ordo', ...(jars[who] ? { Cookie: jars[who] } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const cookie = res.headers.get('set-cookie');
  if (cookie) jars[who] = cookie.split(';')[0];
  return { status: res.status, body: await res.json() };
}
async function makeUser(username, role, section = null) {
  const { rows } = await pool.query(
    "INSERT INTO users (username, full_name, role, section_code, password_hash, must_change_password) VALUES ($1,$2,$3,$4,$5,false) RETURNING id",
    [username, username.toUpperCase(), role, section, await hashPassword('Passw0rd!')]);
  ids[username] = rows[0].id;
  const r = await api(username, 'POST', '/auth/login', { username, password: 'Passw0rd!' });
  assert.equal(r.status, 200); logins[username] = r.body;
}
const today = todayISO();
const year = Number(today.slice(0, 4));

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ quiet: true });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role, sec] of [['dc', 'admin'], ['coord', 'qms'], ['enc', 'hrmo'], ['labhead', 'owner', 'LAB'], ['nurhead', 'owner', 'NUR'], ['aud', 'owner', 'CQI']]) await makeUser(u, role, sec);
  await pool.query("UPDATE settings SET value = 'aud' WHERE key = 'QMS_AUDITORS'");
  invalidateConfig();
  assert.equal((await api('coord', 'POST', '/qms/schedule/generate', { year })).status, 200);
});
after(async () => { server?.close(); await pool.end(); });

describe('QMS test-round fixes', () => {
  test('X1 sign-in returns the section code (same as /auth/me)', async () => {
    assert.equal(logins.labhead.section_code, 'LAB');
    assert.equal((await api('labhead', 'GET', '/auth/me')).body.section_code, 'LAB');
    assert.equal(logins.dc.section_code, null);
  });

  test('X2 a returned record reaches the person who recorded it, even with no owner or section', async () => {
    const { body } = await api('coord', 'GET', `/qms/schedule?year=${year}`);
    const l = body.lines.find(x => !x.section_code && !x.owner_user_id && x.due_date <= today);
    assert.ok(l, 'a hospital-wide line with no owner');
    assert.equal((await api('enc', 'PATCH', `/qms/schedule/${l.id}/record`, { done_on: today, record_ref: 'TEST-1' })).status, 200);
    assert.equal((await api('coord', 'POST', `/qms/schedule/${l.id}/verify`, { result: 'Returned', remark: 'Wrong record' })).status, 200);
    const mine = (await api('enc', 'GET', '/qms/my')).body.lines.filter(x => x.id === l.id);
    assert.equal(mine.length, 1); assert.equal(mine[0].status, 'Returned');
    assert.equal((await api('labhead', 'GET', '/qms/my')).body.lines.some(x => x.id === l.id), false, 'not shown to others');
  });

  test('X3 the section head saves remarks with the RTAP status; other fields stay with the Document Controller', async () => {
    const c = await api('enc', 'POST', '/qms/registers/roa', { issue: 'Test issue', risk_desc: 'Test risk', unit: 'Laboratory', validation: 'Validated', owner_section: 'LAB' });
    assert.equal(c.status, 201);
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/roa/${c.body.id}`, { rtap_status: 'Ongoing', remarks: 'Waiting for the budget' })).status, 200);
    const x = (await api('labhead', 'GET', `/qms/registers/roa/${c.body.id}`)).body;
    assert.equal(x.remarks, 'Waiting for the budget'); assert.equal(x.rtap_status, 'Ongoing');
    assert.ok(x.editable.includes('remarks'));
    assert.equal((await api('labhead', 'PATCH', `/qms/registers/roa/${c.body.id}`, { issue: 'Changed' })).status, 403);
    assert.equal([403, 404].includes((await api('nurhead', 'PATCH', `/qms/registers/roa/${c.body.id}`, { remarks: 'x' })).status), true);
  });

  test('X4 an internal auditor issues an audit SIR, links it to the finding, and is its verifier', async () => {
    const sir = { kind: 'SIR', source: 'Internal audit', source_ref: 'AF-TEST', classification: 'Minor', title: 'Test audit SIR', section_code: 'NUR', detected_on: today };
    const f = await api('aud', 'POST', '/qms/registers/findings', { audit_title: 'IQA test', audit_date: today, section_code: 'NUR', auditors: 'Test auditors', area: 'Emergency Room', type: 'MiNC', clause: '7.2', statement: 'Test statement' });
    assert.equal(f.status, 201, JSON.stringify(f.body));
    const a = await api('aud', 'POST', '/qms/actions', sir);
    assert.equal(a.status, 201, JSON.stringify(a.body));
    const got = await api('aud', 'GET', `/qms/actions/${a.body.id}`);
    assert.equal(got.status, 200); assert.equal(got.body.verifier_user_id, ids.aud);
    assert.equal((await api('aud', 'POST', `/qms/registers/findings/${f.body.id}/link-sir`, { action_id: a.body.id })).status, 200);
    // limits: only an SIR from an internal audit, and only for auditors
    assert.equal((await api('aud', 'POST', '/qms/actions', { ...sir, source: 'Complaint' })).status, 403);
    assert.equal((await api('aud', 'POST', '/qms/actions', { ...sir, kind: 'MR action' })).status, 403);
    assert.equal((await api('labhead', 'POST', '/qms/actions', sir)).status, 403);
    assert.equal((await api('coord', 'POST', '/qms/actions', sir)).status, 201, 'recorders unchanged');
  });

  test('X5 audit chain intact', async () => {
    assert.equal((await verifyChain(pool)).ok, true);
  });
});
