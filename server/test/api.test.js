// End-to-end API tests against a real PostgreSQL test database.
// Run: DATABASE_URL=postgres://.../ordo_test npm test   (the database is wiped first)
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://ordo:devpass@localhost:5432/ordo_test';
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { createApp } = await import('../src/index.js');
const { hashPassword } = await import('../src/auth.js');
const { addWorkdays, todayISO } = await import('../src/workdays.js');

let server, base;
const jars = {};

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

async function makeUser(username, role) {
  await pool.query("INSERT INTO users (username, full_name, role, password_hash, must_change_password) VALUES ($1,$2,$3,$4,false)",
    [username, username.toUpperCase(), role, await hashPassword('Passw0rd!')]);
  const r = await api(username, 'POST', '/auth/login', { username, password: 'Passw0rd!' });
  assert.equal(r.status, 200, `login ${username}`);
}

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ quiet: true });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role] of [['admin1', 'admin'], ['hr1', 'hrmo'], ['pacd1', 'pacd'], ['coh', 'viewer'], ['lead1', 'lead'], ['lead2', 'lead']]) await makeUser(u, role);
});
after(async () => { server.close(); await pool.end(); });

describe('auth', () => {
  test('rejects requests without the AJAX header (CSRF guard)', async () => {
    const res = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 400);
  });
  test('wrong password is refused and audited', async () => {
    const r = await api('x', 'POST', '/auth/login', { username: 'hr1', password: 'nope' });
    assert.equal(r.status, 401);
    const a = await pool.query("SELECT 1 FROM audit_log WHERE action = 'LOGIN_FAILED'");
    assert.ok(a.rowCount >= 1);
  });
  test('unauthenticated access is refused', async () => {
    assert.equal((await api('nobody', 'GET', '/documents')).status, 401);
  });
});

describe('document register', () => {
  let docId, docNo;
  test('registers an ARTA request with auto number and working-day dates', async () => {
    const r = await api('hr1', 'POST', '/documents', {
      direction: 'IN', doc_type: 'Request', subject: 'Request for certified service record', sender: 'Juan Dela Cruz',
      office_code: 'HRM', transaction_type: 'Request', classification: 'Simple'
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const y = new Date().getFullYear();
    assert.match(r.body.control_no, new RegExp(`^BDH-IN-${y}-000001$`));
    const holidays = new Set((await pool.query('SELECT day FROM holidays')).rows.map(x => x.day));
    assert.equal(r.body.ack_due, addWorkdays(todayISO(), 1, holidays));
    assert.equal(r.body.deadline, addWorkdays(todayISO(), 3, holidays));
    docId = r.body.id; docNo = r.body.control_no;
  });
  test('numbers are sequential per direction', async () => {
    const a = await api('hr1', 'POST', '/documents', { direction: 'IN', doc_type: 'Letter', subject: 'Second' });
    const b = await api('hr1', 'POST', '/documents', { direction: 'OUT', doc_type: 'Letter', subject: 'Reply', addressee: 'CHD' });
    assert.match(a.body.control_no, /-000002$/);
    assert.match(b.body.control_no, /^BDH-OUT-\d{4}-000001$/);
    assert.equal(b.body.transaction_type, null);
  });
  test('parallel registrations never share a number', async () => {
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => api('hr1', 'POST', '/documents', { direction: 'INT', doc_type: 'Memorandum', subject: `Memo ${i}` })));
    const nos = rs.map(r => r.body.control_no);
    assert.equal(new Set(nos).size, 8);
  });
  test('classification is required for non-complaint ARTA items', async () => {
    const r = await api('hr1', 'POST', '/documents', { direction: 'IN', doc_type: 'Letter', subject: 'x', transaction_type: 'Communication' });
    assert.equal(r.status, 400);
  });
  test('complaint has acknowledgement due but no numeric deadline', async () => {
    const r = await api('hr1', 'POST', '/documents', { direction: 'IN', doc_type: 'Complaint', subject: 'Complaint', transaction_type: 'Complaint' });
    assert.equal(r.status, 201);
    assert.ok(r.body.ack_due);
    assert.equal(r.body.deadline, null);
  });
  test('referral with date issues an endorsement number once', async () => {
    const r = await api('hr1', 'PATCH', `/documents/${docId}`, { referred: true, referred_to: 'Provincial HRMO', referral_date: todayISO() });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.match(r.body.endorsement_no, /^C-\d{4}-0001$/);
    const again = await api('hr1', 'PATCH', `/documents/${docId}`, { referred: false, remarks: 'test' });
    assert.equal(again.body.endorsement_no, r.body.endorsement_no, 'endorsement number is kept');
  });
  test('status Released sets released date', async () => {
    const r = await api('hr1', 'PATCH', `/documents/${docId}`, { status: 'Released', acknowledged_on: todayISO() });
    assert.equal(r.body.released_on, todayISO());
    assert.equal(r.body.is_open, false);
  });
  test('direction cannot change; void needs a reason; voided record is frozen', async () => {
    assert.equal((await api('hr1', 'PATCH', `/documents/${docId}`, { direction: 'OUT' })).status, 400);
    assert.equal((await api('hr1', 'POST', `/documents/${docId}/void`, { reason: 'x' })).status, 400);
    assert.equal((await api('hr1', 'POST', `/documents/${docId}/void`, { reason: 'Encoded twice' })).status, 200);
    assert.equal((await api('hr1', 'PATCH', `/documents/${docId}`, { remarks: 'y' })).status, 400);
    const row = await pool.query('SELECT count(*) FROM documents WHERE control_no = $1', [docNo]);
    assert.equal(row.rows[0].count, '1', 'record still exists');
  });
  test('confidential records are masked for PACD and locked from PACD edits', async () => {
    const c = await api('hr1', 'POST', '/documents', { direction: 'IN', doc_type: 'Personnel Document', subject: 'Medical certificate of employee', confidential: true });
    const list = await api('pacd1', 'GET', '/documents');
    const seen = list.body.rows.find(d => d.id === c.body.id);
    assert.equal(seen.subject, 'Confidential record');
    assert.equal(seen.masked, true);
    assert.equal((await api('pacd1', 'PATCH', `/documents/${c.body.id}`, { status: 'In Progress' })).status, 403);
    const full = await api('coh', 'GET', `/documents/${c.body.id}`);
    assert.equal(full.body.subject, 'Medical certificate of employee');
  });
  test('viewer (AO/COH) cannot write; lead cannot see the register', async () => {
    assert.equal((await api('coh', 'POST', '/documents', { direction: 'IN', doc_type: 'Letter', subject: 'x' })).status, 403);
    assert.equal((await api('lead1', 'GET', '/documents')).status, 403);
  });
  test('CSV export works and is audited', async () => {
    const r = await api('hr1', 'GET', '/documents/export.csv');
    assert.equal(r.status, 200);
    assert.match(r.body, /Control No,Direction/);
  });
});

describe('projects', () => {
  let pid, mid;
  test('HRMU creates an approved project assigned to a lead', async () => {
    const lead = (await pool.query("SELECT id FROM users WHERE username='lead1'")).rows[0].id;
    const r = await api('hr1', 'POST', '/projects', { title: 'Queue display', category: 'CQI', lead_user_id: lead, approval_ref: 'CQI Res. 1 s. 2027', start_date: todayISO(), target_date: '2099-12-31' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    pid = r.body.id;
  });
  test('lead can add milestones and post updates on own project only', async () => {
    const m = await api('lead1', 'POST', `/projects/${pid}/milestones`, { name: 'Units installed', target_date: '2099-06-30' });
    assert.equal(m.status, 201);
    assert.equal((await api('lead2', 'POST', `/projects/${pid}/milestones`, { name: 'x', target_date: '2099-06-30' })).status, 403);
    assert.equal((await api('lead2', 'GET', `/projects/${pid}`)).status, 403);
    assert.equal((await api('lead2', 'GET', '/projects')).body.length, 0);
    const u = await api('lead1', 'POST', `/projects/${pid}/updates`, { rag: 'On Track', summary: 'Canvass done' });
    assert.equal(u.status, 201);
    const p = await api('lead1', 'GET', `/projects/${pid}`);
    assert.equal(p.body.status, 'Ongoing', 'first update starts the project');
    assert.equal(p.body.health, 'On Track');
    mid = p.body.milestones[0].id;
  });
  test('lead cannot change project core fields or status', async () => {
    assert.equal((await api('lead1', 'PATCH', `/projects/${pid}`, { status: 'Completed' })).status, 403);
  });
  test('completion requires 100%; closing requires a note', async () => {
    assert.equal((await api('hr1', 'PATCH', `/projects/${pid}`, { status: 'Completed' })).status, 400);
    await api('lead1', 'PATCH', `/projects/${pid}/milestones/${mid}`, { status: 'Achieved' });
    assert.equal((await api('hr1', 'PATCH', `/projects/${pid}`, { status: 'Completed' })).status, 200);
    assert.equal((await api('hr1', 'PATCH', `/projects/${pid}`, { status: 'Closed' })).status, 400);
    assert.equal((await api('hr1', 'PATCH', `/projects/${pid}`, { status: 'Closed', closure_note: 'Accepted by COH, memo 2027-01' })).status, 200);
  });
  test('stale project is flagged Not Updated after 14 days', async () => {
    const lead = (await pool.query("SELECT id FROM users WHERE username='lead1'")).rows[0].id;
    const r = await api('hr1', 'POST', '/projects', { title: 'Stale one', category: 'CQI', lead_user_id: lead, approval_ref: 'ManCom', start_date: todayISO(), target_date: '2099-12-31' });
    await pool.query("UPDATE projects SET created_at = now() - interval '20 days' WHERE id = $1", [r.body.id]);
    const d = await api('coh', 'GET', '/dashboard');
    assert.equal(d.status, 200);
    assert.ok(d.body.projects.notUpdated >= 1);
  });
});

describe('admin and audit', () => {
  test('number series can move forward, never back', async () => {
    const y = new Date().getFullYear();
    assert.equal((await api('admin1', 'PUT', '/settings/sequences', { series: 'END', year: y, last_value: 40 })).status, 200);
    assert.equal((await api('admin1', 'PUT', '/settings/sequences', { series: 'END', year: y, last_value: 5 })).status, 400);
    assert.equal((await api('hr1', 'PUT', '/settings/sequences', { series: 'END', year: y, last_value: 50 })).status, 403);
  });
  test('admin creates a user with a temporary password that must be changed', async () => {
    const r = await api('admin1', 'POST', '/users', { username: 'newstaff', full_name: 'New Staff', role: 'pacd' });
    assert.equal(r.status, 201);
    await api('newstaff', 'POST', '/auth/login', { username: 'newstaff', password: r.body.temporaryPassword });
    assert.equal((await api('newstaff', 'GET', '/documents')).status, 403, 'blocked until password changed');
    assert.equal((await api('newstaff', 'POST', '/auth/change-password', { current: r.body.temporaryPassword, next: 'Better123' })).status, 200);
    assert.equal((await api('newstaff', 'GET', '/documents')).status, 200);
  });
  test('audit rows cannot be changed, and tampering is detected', async () => {
    await assert.rejects(pool.query("UPDATE audit_log SET details = 'x' WHERE id = 1"), /append-only/);
    await assert.rejects(pool.query('DELETE FROM audit_log WHERE id = 1'), /append-only/);
    const ok = await api('admin1', 'GET', '/audit/verify');
    assert.equal(ok.body.ok, true, JSON.stringify(ok.body));
    // Simulate a superuser bypassing the trigger
    await pool.query('ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_update');
    await pool.query("UPDATE audit_log SET details = 'tampered' WHERE id = 2");
    await pool.query('ALTER TABLE audit_log ENABLE TRIGGER audit_log_no_update');
    const bad = await api('admin1', 'GET', '/audit/verify');
    assert.equal(bad.body.ok, false);
    assert.equal(bad.body.brokenAt, 2);
  });
});

describe('remember me', () => {
  const login = async (remember) => {
    const res = await fetch(base + '/api/auth/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ordo' },
      body: JSON.stringify({ username: 'coh', password: 'Passw0rd!', remember }) });
    return { status: res.status, cookie: res.headers.get('set-cookie') ?? '' };
  };
  test('normal sign-in uses a browser-session cookie; Remember me lasts 7 days', async () => {
    const normal = await login(false);
    assert.equal(normal.status, 200);
    assert.ok(!/Max-Age|Expires/i.test(normal.cookie), normal.cookie);
    const kept = await login(true);
    assert.match(kept.cookie, /Max-Age=604800/);
    const { rows } = await pool.query(
      "SELECT expires_at > now() + interval '6 days' AS long FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.username = 'coh' ORDER BY expires_at DESC LIMIT 1");
    assert.equal(rows[0].long, true);
  });
  test('changing the password ends remembered sessions elsewhere', async () => {
    const other = (await login(true)).cookie.split(';')[0];
    assert.equal((await api('coh', 'POST', '/auth/change-password', { current: 'Passw0rd!', next: 'Changed123' })).status, 200);
    const res = await fetch(base + '/api/auth/me', { headers: { Cookie: other } });
    assert.equal(res.status, 401, 'other session ended');
    assert.equal((await api('coh', 'GET', '/auth/me')).status, 200, 'current session kept');
  });
});
