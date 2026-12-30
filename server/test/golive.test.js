// Go-live tests: many people at the same moment, forms left open, and a database restart.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://ordo:devpass@localhost:5432/ordo_test';
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { createApp } = await import('../src/index.js');
const { hashPassword } = await import('../src/auth.js');

let server, base;
const jars = {}, ids = {};
async function api(who, method, path, body) {
  const res = await fetch(base + '/api' + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ordo', ...(jars[who] ? { Cookie: jars[who] } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const cookie = res.headers.get('set-cookie');
  if (cookie) jars[who] = cookie.split(';')[0];
  return { status: res.status, body: await res.json().catch(() => null) };
}
const doc = (o = {}) => ({ direction: 'IN', doc_type: 'Letter', subject: 'Test', sender: 'Sender', office_code: 'HRM', ...o });
const newProject = async () => (await api('admin1', 'POST', '/projects', { title: 'P', category: 'CQI', lead_user_id: ids.lead1, approval_ref: 'x', start_date: '2027-01-01', target_date: '2027-12-01' })).body.id;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ quiet: true });
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
  for (const [u, role] of [['admin1', 'admin'], ['admin2', 'admin'], ['hr1', 'hrmo'], ['hr2', 'hrmo'], ['lead1', 'lead']]) {
    ids[u] = (await pool.query('INSERT INTO users (username, full_name, role, password_hash, must_change_password) VALUES ($1,$2,$3,$4,false) RETURNING id',
      [u, u.toUpperCase(), role, await hashPassword('Passw0rd!')])).rows[0].id;
    assert.equal((await api(u, 'POST', '/auth/login', { username: u, password: 'Passw0rd!' })).status, 200);
  }
});
after(async () => { server.close(); await pool.end(); });

describe('many people at the same moment', () => {
  test('40 registrations at once are all saved, each with its own number (was: system froze)', { timeout: 20_000 }, async () => {
    const r = await Promise.all(Array.from({ length: 40 }, (_, i) => api(i % 2 ? 'hr1' : 'hr2', 'POST', '/documents', doc())));
    assert.deepEqual([...new Set(r.map(x => x.status))], [201]);
    assert.equal(new Set(r.map(x => x.body.control_no)).size, 40);
  });
  test('nothing is added to a project once it is cancelled', async () => {
    for (let i = 0; i < 5; i++) {
      const id = await newProject();
      const [cancel, add] = await Promise.all([api('admin1', 'PATCH', `/projects/${id}`, { status: 'Cancelled' }),
        api('lead1', 'POST', `/projects/${id}/tasks`, { title: 'late', due_date: '2027-05-01' })]);
      assert.equal(cancel.status, 200);
      const last = (await pool.query("SELECT action FROM audit_log WHERE entity = 'project' AND entity_id = $1 ORDER BY id DESC LIMIT 1", [id])).rows[0].action;
      assert.ok(add.status === 400 || last === 'PROJECT_STATUS_CHANGED', `${add.status} ${last}`);
    }
  });
  test('two people edit the same milestone at once: both changes stay', async () => {
    const id = await newProject();
    await api('lead1', 'POST', `/projects/${id}/milestones`, { name: 'm', target_date: '2027-05-01' });
    const m = (await api('lead1', 'GET', `/projects/${id}`)).body.milestones[0];
    await Promise.all([api('admin1', 'PATCH', `/projects/${id}/milestones/${m.id}`, { name: 'NEW' }), api('lead1', 'PATCH', `/projects/${id}/milestones/${m.id}`, { status: 'Achieved' })]);
    const x = (await api('lead1', 'GET', `/projects/${id}`)).body.milestones[0];
    assert.deepEqual([x.name, x.status], ['NEW', 'Achieved']);
  });
  test('an account is renamed and deactivated at once: it stays deactivated', async () => {
    for (let i = 0; i < 4; i++) {
      const u = (await api('admin1', 'POST', '/users', { username: `temp${i}`, full_name: 'Old', role: 'pacd' })).body.user;
      await Promise.all([api('admin2', 'PATCH', `/users/${u.id}`, { active: false }), api('admin1', 'PATCH', `/users/${u.id}`, { full_name: 'New' })]);
      const x = (await pool.query('SELECT full_name, active FROM users WHERE id = $1', [u.id])).rows[0];
      assert.deepEqual(x, { full_name: 'New', active: false });
    }
  });
});

describe('forms', () => {
  test('an Edit form opened before someone else saved is refused; nothing is undone', async () => {
    const d = (await api('hr1', 'POST', '/documents', doc())).body;
    const rel = await api('hr2', 'PATCH', `/documents/${d.id}`, { status: 'Released' });
    assert.equal(rel.status, 200);
    const old = await api('hr1', 'PATCH', `/documents/${d.id}`, { seen_updated_at: d.updated_at, status: 'Received', released_on: null, remarks: 'late' });
    assert.equal(old.status, 409);
    assert.match(old.body.error, /HR2 changed this record/);
    assert.equal((await api('hr1', 'GET', `/documents/${d.id}`)).body.status, 'Released');
    assert.equal((await api('hr1', 'PATCH', `/documents/${d.id}`, { seen_updated_at: rel.body.updated_at, remarks: 'fresh' })).status, 200);
  });
  test('the office may be left blank on a record and on a project', async () => {
    const r = await api('hr1', 'POST', '/documents', doc({ office_code: null }));
    assert.equal(r.status, 201);
    assert.equal((await api('hr1', 'PATCH', `/documents/${r.body.id}`, { office_code: '', remarks: 'x' })).status, 200);
    const p = await api('admin1', 'POST', '/projects', { title: 'P', category: 'CQI', lead_user_id: ids.lead1, approval_ref: 'x', start_date: '2027-01-01', target_date: '2027-12-01', owner_section: null });
    assert.equal(p.status, 201);
    assert.equal((await api('admin1', 'PATCH', `/projects/${p.body.id}`, { title: 'P2', owner_section: null })).status, 200);
  });
});

describe('database restart', () => {
  test('lost connections do not stop the program', async () => {
    const pg = (await import('pg')).default;
    const other = new pg.Client({ connectionString: process.env.DATABASE_URL }); await other.connect();
    other.on('error', () => {});
    for (let i = 0; i < 3; i++) {
      const busy = Promise.all(Array.from({ length: 15 }, () => api('hr1', 'POST', '/documents', doc())));
      await other.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()');
      assert.ok((await busy).every(r => [201, 503].includes(r.status)));
    }
    await other.end();
    assert.equal((await api('hr1', 'GET', '/health')).status, 200);
    assert.equal((await api('hr1', 'POST', '/documents', doc())).status, 201);
  });
});
