// One-time import of the approved Excel registers (QMS Phase 2) from the JSON made by scripts/registers_from_excel.py.
// Usage: npm run import-registers -- <registers.json> --as <admin username> [--apply]
// Without --apply it only checks the file and prints what it would import (nothing is written).
// Refuses to import a register that already has rows. Every imported row gets its own audit entry.
import { readFileSync } from 'node:fs';
import { writeAudit } from '../src/audit.js';
import { clean } from '../src/common.js';
import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { cleanScores, quarterOf, ROA_SPEC, OBLIGATION_SPEC } from '../src/registers.js';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--as');
const asUser = args[args.indexOf('--as') + 1];
const apply = args.includes('--apply');
if (!file || !args.includes('--as') || !asUser) {
  console.error('Usage: npm run import-registers -- <registers.json> --as <admin username> [--apply]'); process.exit(2);
}

await migrate({ quiet: true });
const data = JSON.parse(readFileSync(file, 'utf8'));
const { rows: [actor] } = await pool.query("SELECT id, username, role FROM users WHERE username = $1 AND active", [asUser]);
if (!actor || actor.role !== 'admin') { console.error(`${asUser}: not an active Administrator (Document Controller) account.`); process.exit(1); }
const units = new Set(((await pool.query("SELECT value FROM settings WHERE key = 'QMS_ROA_UNITS'")).rows[0]?.value ?? '').split('|'));
const sections = new Set((await pool.query('SELECT code FROM sections')).rows.map(r => r.code));

const problems = [], warnings = [];
const roa = (data.roa ?? []).map(r => {
  const where = `ROA ${r.ref_no ?? '?'} (Excel row ${r.excel_row})`;
  try {
    if (!/^RO-\d{3,}$/.test(r.ref_no ?? '')) throw 'Ref. No. must look like RO-001.';
    const { ref_no, excel_row, opp_scores, ...rest } = r;
    const v = clean(rest, ROA_SPEC);
    for (const k of Object.keys(rest)) if (!(k in ROA_SPEC)) throw `unknown column ${k}`;
    v.opp_scores = cleanScores(opp_scores);
    if (v.unit && !units.has(v.unit)) warnings.push(`${where}: unit "${v.unit}" is not in the Units list.`);
    if (v.owner_section && !sections.has(v.owner_section)) throw `section ${v.owner_section} does not exist.`;
    return { ref_no, excel_row, ...v };
  } catch (e) { problems.push(`${where}: ${e.message ?? e}`); return null; }
});
const dupes = roa.filter(Boolean).map(r => r.ref_no).filter((x, i, a) => a.indexOf(x) !== i);
if (dupes.length) problems.push(`Duplicate Ref. No.: ${[...new Set(dupes)].join(', ')}`);
const obligations = (data.obligations ?? []).map(o => {
  const where = `Obligation ${o.seq} (Excel row ${o.excel_row})`;
  try {
    const { seq, excel_row, status, details, ...rest } = o;
    const v = clean(rest, OBLIGATION_SPEC);
    if (status && !['F', 'P', 'NC', 'N/A'].includes(status)) throw `status "${status}" must be F, P, NC or N/A.`;
    return { seq, excel_row, status: status ?? null, details: details ?? '', ...v };
  } catch (e) { problems.push(`${where}: ${e.message ?? e}`); return null; }
});

const counts = (await pool.query('SELECT (SELECT count(*) FROM qms_roa)::int AS roa, (SELECT count(*) FROM qms_obligations)::int AS obl')).rows[0];
if (roa.length && counts.roa) problems.push(`The ROA Register already has ${counts.roa} rows: import refused.`);
if (obligations.length && counts.obl) problems.push(`The compliance master list already has ${counts.obl} rows: import refused.`);

console.log(`File: ${file} (made from ${(data.made_from ?? []).join(', ')} on ${data.made_on ?? '?'})`);
console.log(`ROA entries: ${roa.filter(Boolean).length} of ${roa.length}; compliance obligations: ${obligations.filter(Boolean).length} of ${obligations.length}`);
console.log(`With a status already (imported as a first evaluation): ${obligations.filter(o => o?.status).length}`);
warnings.forEach(w => console.log('  warning:', w));
problems.forEach(p => console.log('  PROBLEM:', p));
if (problems.length) { console.error(`${problems.length} problem(s): nothing imported.`); await pool.end(); process.exit(1); }
if (!apply) { console.log('Preview only: nothing written. Run again with --apply to import.'); await pool.end(); process.exit(0); }

const client = await pool.connect();
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
try {
  await client.query('BEGIN');
  const src = (data.made_from ?? []).join(' / ');
  for (const r of roa) {
    const { excel_row, ...v } = r;
    const cols = Object.keys(v);
    const { rows: [row] } = await client.query(
      `INSERT INTO qms_roa (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`,
      [...cols.map(c => v[c]), actor.id]);
    await writeAudit(client, actor, { action: 'QMS_ROA_IMPORTED', entity: 'qms_roa', entityId: row.id, target: v.ref_no, next: v, details: `Imported from ${src}, row ${excel_row}` });
  }
  for (const o of obligations) {
    const { excel_row, status, details, ...v } = o;
    const cols = Object.keys(v);
    const { rows: [row] } = await client.query(
      `INSERT INTO qms_obligations (${cols.join(',')}, created_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}, $${cols.length + 1}) RETURNING id`,
      [...cols.map(c => v[c]), actor.id]);
    await writeAudit(client, actor, { action: 'QMS_OBLIGATION_IMPORTED', entity: 'qms_obligation', entityId: row.id, target: v.law.slice(0, 80), next: v, details: `Imported from ${src}, row ${excel_row}` });
    if (status) {
      const q = quarterOf(today);
      await client.query('INSERT INTO qms_obligation_evaluations (obligation_id, year, quarter, status, details, evaluated_on, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [row.id, q.year, q.quarter, status, details, today, actor.id]);
      await writeAudit(client, actor, { action: 'QMS_OBLIGATION_EVALUATED', entity: 'qms_obligation', entityId: row.id, target: v.law.slice(0, 80), next: { status, details }, details: 'Status as found in the imported master list' });
    }
  }
  await client.query('COMMIT');
  console.log(`Imported ${roa.length} ROA entries and ${obligations.length} compliance obligations as ${actor.username}.`);
} catch (e) {
  await client.query('ROLLBACK'); console.error('Import failed, nothing written:', e.message); process.exitCode = 1;
} finally { client.release(); await pool.end(); }
