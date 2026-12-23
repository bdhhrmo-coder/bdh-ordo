// Demo data for TRAINING / TESTING databases only.
// Refuses to run if the database already has documents or projects.
// Usage: npm run seed-demo
import { hashPassword } from '../src/auth.js';
import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { seedPhase3, seedPhase4, seedPhase5, seedRegisters } from './seed-demo-registers.js';

await migrate({ quiet: true });
const has = await pool.query('SELECT (SELECT count(*) FROM documents) + (SELECT count(*) FROM projects) AS n');
if (Number(has.rows[0].n) > 0) { console.error('This database already has records. Demo data is only for an empty training/test database.'); process.exit(1); }

const API = `http://localhost:${process.env.PORT || 8090}/api`;
const pw = 'Demo1234';
const users = [
  ['demo.admin', 'Admin Demo', 'HRMU Head', 'admin'], ['demo.hr', 'Rosa Encoder', 'HR Assistant', 'hrmo'], ['demo.pacd', 'Pia Assist', 'PACD Staff', 'pacd'],
  ['demo.ao', 'Ana Officer', 'Administrative Officer V', 'viewer'], ['demo.coh', 'Dr. Carlo Head', 'Chief of Hospital', 'viewer'],
  ['demo.lead', 'Leo Lead', 'Nurse III (CQI)', 'lead'], ['demo.lead2', 'Lara Lead', 'Med Tech II', 'lead'],
  ['demo.qms', 'Quinn Coordinator', 'QMS Coordinator', 'qms'], ['demo.lab', 'Lina Labhead', 'Chief Med Tech', 'owner', 'LAB'],
  ['demo.nur', 'Nora Nurse', 'Chief Nurse', 'owner', 'NUR'], ['demo.eng', 'Ely Engineer', 'Engineering focal person', 'owner', 'ENG'],
  ['demo.comp', 'Cora Compliance', 'Compliance Focal Person', 'owner', 'CQI'],
  ['demo.pso', 'Paz Safety', 'Patient Safety Officer', 'owner', 'CQI'],
  ['demo.audit', 'Ivy Auditor', 'Lead, Internal Audit', 'owner', 'CQI']
];
for (const [u, n, p, r, sec] of users) {
  await pool.query('INSERT INTO users (username, full_name, position, role, section_code, password_hash, must_change_password) VALUES ($1,$2,$3,$4,$5,$6,false) ON CONFLICT DO NOTHING',
    [u, n, p, r, sec ?? null, await hashPassword(pw)]);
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
// ---- QMS Monitoring: this year's schedule, most past lines done, a few SIRs and actions ----
const qms = await session('demo.qms');
const year = new Date().getFullYear();
const today = day(0);
const reqs = await qms('GET', '/qms/requirements');
const eng = (await hr('GET', '/users/directory')).find(u => u.full_name === 'Ely Engineer');
// The Engineering focal person owns every requirement assigned to that role (calibration plan, 30-day check, etc.).
const admin = await session('demo.admin');
if (eng) for (const r of reqs.filter(x => /^Engineering focal person/i.test(x.responsible))) await admin('PATCH', `/qms/requirements/${r.id}`, { owner_user_id: eng.id });
await qms('POST', '/qms/schedule/generate', { year });
const { lines } = await qms('GET', `/qms/schedule?year=${year}`);
let i = 0;
for (const l of lines.filter(x => x.due_date < today)) {
  i++;
  if (i % 9 === 0) continue;                                         // left overdue
  const late = i % 7 === 0;
  const done = late ? (l.due_date < day(-10) ? day(-10) : today) : l.due_date;
  await hr('PATCH', `/qms/schedule/${l.id}/record`, { done_on: done, record_ref: `${l.record_form || 'Record'} (demo)` });
  if (i % 5 !== 0) await qms('POST', `/qms/schedule/${l.id}/verify`, { result: 'Verified' });
}
const sir1 = await hr('POST', '/qms/actions', { kind: 'SIR', sir_no: `${year}-001`, source: 'Internal audit', source_ref: 'IQA cycle 1 (demo)', classification: 'Minor',
  title: 'Temperature log of reagent refrigerator not filled in on weekends', section_code: 'LAB', detected_on: day(-40), issued_on: day(-39), committed_date: day(-5) });
await hr('PATCH', `/qms/actions/${sir1.id}`, { correction: 'Log completed from the data logger', root_cause: 'No weekend assignment', corrective_action: 'Weekend duty includes the log', rca_done_on: day(-30) });
await hr('POST', '/qms/actions', { kind: 'SIR', sir_no: `${year}-002`, source: 'Complaint', source_ref: 'Complaint (demo)', classification: 'Major',
  title: 'Discharge instructions not given in writing', section_code: 'NUR', detected_on: day(-12), issued_on: day(-11) });
await hr('POST', '/qms/actions', { kind: 'MR action', source: 'Management review', source_ref: 'MR minutes (demo)', title: 'Update the quality objectives targets for next year', section_code: 'CQI', committed_date: day(20) });
await hr('POST', '/qms/actions', { kind: 'Change review', source: 'Other', source_ref: 'MOC (demo)', title: 'Review the new OPD queue process after 3 months', section_code: 'NUR', detected_on: day(-30) });

// Phase 1.1 demo: an escalation on the overdue SIR, and two confirmed due dates.
await qms('POST', `/qms/actions/${sir1.id}/escalations`, { escalated_to: 'Department head', escalated_on: day(-3), escalated_time: '10:00', remarks: 'Corrective action past the committed date (demo)' });
const adm = await session('demo.admin');
for (const r of reqs.slice(0, 2)) await adm('POST', `/qms/requirements/${r.id}/confirm-due`);

// Phase 2 demo: registers (ROA, compliance obligations, licenses)
await seedRegisters(session, day);
// Phase 3 demo: KPIs and incidents
await seedPhase3(session, day);
// Phase 4 demo: calibration list and provider register
await seedPhase4(session, day);
// Phase 5 demo: audit findings and competence matrix
await seedPhase5(session, day);

console.log(`Demo data loaded. Users (password ${pw}): ${users.map(u => u[0]).join(', ')}`);
await pool.end();
