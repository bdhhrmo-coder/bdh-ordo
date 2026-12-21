// Applies sql/*.sql files in name order, each exactly once.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { pool as appPool } from './db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sql');

// In the hardened setup the app account cannot change tables; migrations then run
// with the owner account given in MIGRATE_DATABASE_URL.
// `until` (tests only): stop after this file name.
export async function migrate({ quiet = false, until = null } = {}) {
  const owner = process.env.MIGRATE_DATABASE_URL;
  const pool = owner ? new pg.Pool({ connectionString: owner, max: 1 }) : appPool;
  try { await run(pool, quiet, until); } finally { if (owner) await pool.end(); }
}

async function run(pool, quiet, until) {
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (file text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await pool.query('SELECT file FROM schema_migrations')).rows.map(r => r.file));
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.sql') && (!until || f <= until)).sort()) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(file) VALUES ($1)', [file]);
      await client.query('COMMIT');
      if (!quiet) console.log('applied', file);
    } catch (e) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${e.message}`);
    } finally { client.release(); }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate().then(() => { console.log('Database is up to date.'); return appPool.end(); })
    .catch(e => { console.error(e.message); process.exit(1); });
}
