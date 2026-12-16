// Demo data for TRAINING / TESTING databases only.
// Refuses to run if the database already has documents or projects.
// Usage: npm run seed-demo
import { hashPassword } from '../src/auth.js';
import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';

await migrate({ quiet: true });
const has = await pool.query('SELECT (SELECT count(*) FROM documents) + (SELECT count(*) FROM projects) AS n');
if (Number(has.rows[0].n) > 0) { console.error('This database already has records. Demo data is only for an empty training/test database.'); process.exit(1); }

const API = `http://localhost:${process.env.PORT || 8090}/api`;
const pw = 'Demo1234';
const users = [
  ['demo.admin', 'Admin Demo', 'HRMU Head', 'admin'], ['demo.hr', 'Rosa Encoder', 'HR Assistant', 'hrmo'], ['demo.pacd', 'Pia Assist', 'PACD Staff', 'pacd'],
  ['demo.ao', 'Ana Officer', 'Administrative Officer V', 'viewer'], ['demo.coh', 'Dr. Carlo Head', 'Chief of Hospital', 'viewer'],
  ['demo.lead', 'Leo Lead', 'Nurse III (CQI)', 'lead'], ['demo.lead2', 'Lara Lead', 'Med Tech II', 'lead']
];
for (const [u, n, p, r] of users) {
  await pool.query('INSERT INTO users (username, full_name, position, role, password_hash, must_change_password) VALUES ($1,$2,$3,$4,$5,false) ON CONFLICT DO NOTHING',
    [u, n, p, r, await hashPassword(pw)]);
}

async function session(username) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ordo' }, body: JSON.stringify({ username, password: pw }) });
  if (!r.ok) throw new Error(`login ${username}: ${r.status} — is the server running?`);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return async (method, path, body) => {
    const res = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ordo', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json(); if (!res.ok) throw new Error(`${path}: ${j.error}`); return j;
  };
}

const hr = await session('demo.hr');
const pacd = await session('demo.pacd');
const lead = await session('demo.lead');
const docs = [
  [hr, { direction: 'IN', doc_type: 'Request', subject: 'Request for certified true copy of service record', sender: 'Former employee (demo)', office_code: 'HRM', transaction_type: 'Request', classification: 'Simple' }],
  [hr, { direction: 'IN', doc_type: 'Letter', subject: 'Submission of CY 2027 licensing requirements', sender: 'DOH-MIMAROPA CHD (demo)', office_code: 'ADM', transaction_type: 'Communication', classification: 'Complex' }],
  [pacd, { direction: 'IN', doc_type: 'Complaint', subject: 'Complaint on waiting time at OPD', sender: 'Walk-in client (demo)', office_code: 'PAU', transaction_type: 'Complaint' }],
  [pacd, { direction: 'IN', doc_type: 'Letter', subject: 'Invitation to provincial HR summit', sender: 'Provincial HRMO (demo)', office_code: 'HRM' }],
  [hr, { direction: 'IN', doc_type: 'Personnel Document', subject: 'Medical certificate — sick leave (demo)', sender: 'Employee (demo)', office_code: 'HRM', confidential: true }],
  [hr, { direction: 'OUT', doc_type: 'Letter', subject: 'Transmittal of licensing documents', addressee: 'DOH-MIMAROPA CHD (demo)', office_code: 'ADM' }],
  [hr, { direction: 'INT', doc_type: 'Memorandum', subject: 'Year-end inventory count schedule', addressee: 'All sections', office_code: 'ADM' }]
];
const made = [];
for (const [who, body] of docs) made.push(await who('POST', '/documents', body));
await hr('PATCH', `/documents/${made[0].id}`, { acknowledged_on: made[0].received_on, status: 'In Progress' });
await hr('PATCH', `/documents/${made[1].id}`, { referred: true, referred_to: 'Provincial Health Office (demo)', referral_date: made[1].received_on });
await hr('PATCH', `/documents/${made[5].id}`, { status: 'Released' });

const directory = await hr('GET', '/users/directory');
const leadId = directory.find(u => u.full_name === 'Leo Lead').id;
const lead2Id = directory.find(u => u.full_name === 'Lara Lead').id;
const pad = n => String(n).padStart(2, '0');
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const p1 = await hr('POST', '/projects', { title: 'OPD queue display system', category: 'CQI', lead_user_id: leadId, approval_ref: 'CQI Resolution (demo)', owner_section: 'NUR', start_date: day(0), target_date: day(180), objectives: 'Reduce OPD waiting confusion', sponsor: 'Chief of Hospital' });
await hr('POST', '/projects', { title: 'HAI surveillance indicators', category: 'CQI', lead_user_id: lead2Id, approval_ref: 'ManCom minutes (demo)', owner_section: 'LAB', start_date: day(0), target_date: day(270) });
await lead('POST', `/projects/${p1.id}/milestones`, { name: 'Canvass and purchase request', target_date: day(45), weight: 1 });
await lead('POST', `/projects/${p1.id}/milestones`, { name: 'Displays installed', target_date: day(120), weight: 3 });
await lead('POST', `/projects/${p1.id}/milestones`, { name: 'Staff orientation done', target_date: day(170), weight: 1 });
await lead('POST', `/projects/${p1.id}/updates`, { rag: 'On Track', summary: 'Canvass from three suppliers received.', next_steps: 'Prepare purchase request.' });
console.log(`Demo data loaded. Users (password ${pw}): ${users.map(u => u[0]).join(', ')}`);
await pool.end();
