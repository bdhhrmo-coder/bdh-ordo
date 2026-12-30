// Checks the computer that runs BDH Ordo and writes a report file. For ICTU.
//   npm run server-check              reads only; safe on the live server at any time (daily check)
//   npm run server-check -- --full    also restores the newest backup and runs a load test,
//                                     both in separate databases that are removed afterwards.
//                                     Run it after office hours: it keeps the computer busy for about 2 minutes.
// It never writes to the live database. The report holds counts and settings only: no names, passwords or records.
import 'dotenv/config';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const FULL = process.argv.includes('--full');
const WIN = process.platform === 'win32';
const PORT = Number(process.env.PORT || 8090), TEST_PORT = Number(process.env.CHECK_PORT || 8099);
const RESTORE_DB = 'ordo_check_restore', LOAD_DB = 'ordo_check_load';
const PEOPLE = Number(process.env.CHECK_PEOPLE || 30), SECONDS = Number(process.env.CHECK_SECONDS || 45);

const lines = []; let failed = 0, warned = 0;
const say = s => { lines.push(s); console.log(s); };
const head = s => say(`\n== ${s} ==`);
const info = (k, v) => say(`       ${k}: ${v}`);
const check = (ok, k, v = '') => { if (!ok) failed++; say(`${ok ? '[OK]  ' : '[FAIL]'} ${k}${v === '' ? '' : ': ' + v}`); };
const warn = (ok, k, v = '') => { if (!ok) warned++; say(`${ok ? '[OK]  ' : '[LOOK]'} ${k}${v === '' ? '' : ': ' + v}`); };
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
const tryRun = (cmd, args) => { try { return run(cmd, args); } catch (e) { return `${e.stdout ?? ''}${e.stderr ?? ''}` || e.message; } };
const ps = s => tryRun('powershell', ['-NoProfile', '-Command', s]).trim();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const gb = n => `${(n / 1024 ** 3).toFixed(1)} GB`;
const section = async (name, fn) => { head(name); try { await fn(); } catch (e) { check(false, `${name} could not be finished`, e.message.split('\n')[0]); } };

const url = new URL(process.env.DATABASE_URL);
const live = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10_000 });
live.on('error', () => {});
const COUNTS = ['documents', 'projects', 'users', 'audit_log'];
const countsOf = async c => Object.fromEntries(await Promise.all(COUNTS.map(async t => [t, Number((await c.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n)])));

say(`BDH Ordo server check${FULL ? ' (full)' : ''} - ${new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} (Manila time)`);

await section('Computer', async () => {
  info('System', `${os.version()} ${os.release()}`);
  info('Processor', `${os.cpus()[0]?.model?.trim()} (${os.cpus().length} threads)`);
  warn(os.freemem() > 1.5 * 1024 ** 3, 'Free memory', `${gb(os.freemem())} of ${gb(os.totalmem())}`);
  const d = fs.statfsSync(root); warn(d.bavail * d.bsize > 10 * 1024 ** 3, 'Free disk (program drive)', gb(d.bavail * d.bsize));
  check(Number(process.versions.node.split('.')[0]) >= 20, 'Node.js', process.version);
  if (WIN) {
    info('Disks', ps("(Get-PhysicalDisk | ForEach-Object { $_.FriendlyName + ' ' + $_.MediaType + ' ' + $_.HealthStatus }) -join '; '"));
    info('Network', ps("(Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object { $_.Name + ' ' + $_.LinkSpeed }) -join '; '"));
    info('Time zone', ps('(Get-TimeZone).Id'));
  }
});

await section('Settings', async () => {
  check(url.username === 'ordo_app', 'The program uses the restricted database account', url.username);
  check(process.env.MIGRATE_ON_START === 'false', 'MIGRATE_ON_START=false', process.env.MIGRATE_ON_START ?? 'not set');
  check(!process.env.MIGRATE_DATABASE_URL, 'Owner password is not kept in .env');
  check(fs.existsSync(path.resolve(root, process.env.CLIENT_DIST || '../client/dist', 'index.html')), 'Web pages are in place');
});

await section('Program', async () => {
  const t = [];
  for (let i = 0; i < 20; i++) { const s = performance.now(); const r = await fetch(`http://localhost:${PORT}/api/health`, { signal: AbortSignal.timeout(5000) }); if (!r.ok) throw new Error(`answered ${r.status}`); await r.text(); t.push(performance.now() - s); }
  check(true, `BDH Ordo answers on port ${PORT}`, `slowest of 20 checks ${Math.round(Math.max(...t))} ms`);
  if (WIN) {
    check(/RUNNING/.test(tryRun('sc', ['query', 'BDH-Ordo'])), 'Windows service BDH-Ordo is running');
    check(/AUTO_START/.test(tryRun('sc', ['qc', 'BDH-Ordo'])), 'The service starts by itself after a restart');
    const log = path.join(root, '..', 'logs', 'service-error.log');
    if (fs.existsSync(log)) {
      const since = Date.now() - 864e5;
      const n = fs.readFileSync(log, 'utf8').split('\n').filter(l => /^\d{4}-\d\d-\d\dT/.test(l) && Date.parse(l.slice(0, 24)) > since).length;
      warn(n === 0, 'Errors in the last 24 hours (logs\\service-error.log)', n);
    } else warn(false, 'Error log not found', log);
  }
});

let liveCounts = null;
await section('Database', async () => {
  await live.connect();
  await live.query('SET default_transaction_read_only = on'); // nothing below can change the live records
  info('PostgreSQL', (await live.query('SHOW server_version')).rows[0].server_version);
  info('Connections allowed', (await live.query('SHOW max_connections')).rows[0].max_connections);
  info('Database size', (await live.query('SELECT pg_size_pretty(pg_database_size(current_database())) AS s')).rows[0].s);
  liveCounts = await countsOf(live); info('Records', JSON.stringify(liveCounts));
  const can = (await live.query(`SELECT has_table_privilege('documents','DELETE') AS a, has_table_privilege('audit_log','UPDATE') AS b, has_table_privilege('audit_log','DELETE') AS c`)).rows[0];
  check(!can.a && !can.b && !can.c, 'The program cannot delete records or change the audit trail');
  const { verifyChain } = await import('../src/audit.js');
  const v = await verifyChain(live); check(v.ok, 'Audit trail is intact', `${v.checked} entries${v.ok ? '' : `, broken at ${v.brokenAt}`}`);
  const demo = Number((await live.query("SELECT count(*) AS n FROM users WHERE username LIKE 'demo.%' AND active")).rows[0].n);
  check(demo === 0, 'No active training accounts (demo.*); their password is known', `${demo} found`);
  const admins = Number((await live.query("SELECT count(*) AS n FROM users WHERE role = 'admin' AND active")).rows[0].n);
  warn(admins >= 1 && admins <= 2, 'Active administrators', admins);
  const year = new Date().getFullYear();
  for (const y of new Set([year, new Date().getMonth() === 11 ? year + 1 : year])) {
    const n = Number((await live.query("SELECT count(*) AS n FROM holidays WHERE date_part('year', day) = $1", [y])).rows[0].n);
    warn(n >= 15, `Holidays entered for ${y} (deadlines depend on them; the setup adds only 7 for 2027)`, n);
  }
  const unset = (await live.query("SELECT count(*) AS n FROM settings WHERE key LIKE 'EMAIL_%' AND value = '[CONTACT DETAILS]'")).rows[0].n;
  warn(Number(unset) === 0, 'Contact details for the email responses are filled in', `${unset} blank`);
});

const bat = fs.readFileSync(path.join(here, 'backup.bat'), 'utf8');
const setting = k => bat.match(new RegExp(`set "${k}=([^"]*)"`))?.[1];
const BACKUP_DIR = process.env.CHECK_BACKUP_DIR || setting('BACKUP_DIR');
const PGBIN = process.env.CHECK_PGBIN ?? (WIN ? setting('PGBIN') : '');
const tool = n => PGBIN ? path.join(PGBIN, WIN ? `${n}.exe` : n) : n;
let newest = null;
await section('Backup', async () => {
  const f = fs.readdirSync(BACKUP_DIR);
  newest = f.filter(x => /^ordo-.*\.dump$/.test(x)).map(x => ({ x, s: fs.statSync(path.join(BACKUP_DIR, x)) })).sort((a, b) => b.s.mtimeMs - a.s.mtimeMs)[0];
  check(!!newest && Date.now() - newest.s.mtimeMs < 26 * 3600e3, 'A backup was made in the last 26 hours', newest ? `${newest.x}, ${(newest.s.size / 1024).toFixed(0)} KB` : 'none');
  warn(!f.some(x => /^INCOMPLETE/.test(x)), 'No unfinished backup files');
  const log = path.join(BACKUP_DIR, 'backup-log.txt');
  const last = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').at(-1).trim() : 'no log file';
  check(/ OK /.test(last), 'Last line of backup-log.txt', last);
  if (WIN) {
    const t = ps("Get-ScheduledTask | Where-Object { $_.Actions.Execute -match 'backup\\.bat' -or $_.Actions.Arguments -match 'backup\\.bat' } | ForEach-Object { $i = $_ | Get-ScheduledTaskInfo; $_.TaskName + ' (' + $_.State + '), last result ' + $i.LastTaskResult + ', next ' + $i.NextRunTime }");
    check(/last result 0/.test(t), 'Nightly backup task in Task Scheduler', t || 'not found (run this window as Administrator)');
  }
});

if (FULL) {
  const ask = q => new Promise(r => { const i = readline.createInterface({ input: process.stdin, output: process.stdout }); i.question(q, a => { i.close(); r(a); }); });
  const password = process.env.CHECK_PG_PASSWORD ?? await ask('\nPassword of the PostgreSQL account "postgres" (it is not saved): ');
  const as = db => ({ host: url.hostname, port: Number(url.port || 5432), user: 'postgres', password, database: db, connectionTimeoutMillis: 10_000 });
  const adminDo = async sql => { const c = new pg.Client(as('postgres')); await c.connect(); try { await c.query(sql); } finally { await c.end(); } };
  const drop = db => adminDo(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);

  await section('Restore test (separate database)', async () => {
    if (!newest) throw new Error('there is no backup to restore');
    await drop(RESTORE_DB); await adminDo(`CREATE DATABASE ${RESTORE_DB}`);
    try {
      const t = Date.now();
      run(tool('pg_restore'), ['--no-owner', '--no-privileges', '--exit-on-error', '-h', url.hostname, '-p', url.port || '5432', '-U', 'postgres', '-d', RESTORE_DB, path.join(BACKUP_DIR, newest.x)], { PGPASSWORD: password });
      const c = new pg.Client(as(RESTORE_DB)); await c.connect();
      const got = await countsOf(c); const { verifyChain } = await import('../src/audit.js'); const v = await verifyChain(c); await c.end();
      check(true, 'The newest backup can be restored', `${newest.x} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
      info('Records in the backup', JSON.stringify(got)); info('Records now', JSON.stringify(liveCounts));
      check(v.ok, 'Audit trail in the backup is intact', `${v.checked} entries`);
      check(COUNTS.every(k => got[k] <= (liveCounts?.[k] ?? Infinity)) && got.users > 0, 'Counts fit the live system (the same, or a little lower if people worked after the backup)');
    } finally { await drop(RESTORE_DB); }
  });

  await section(`Load test: ${PEOPLE} people, ${SECONDS} seconds, made-up data (separate database)`, async () => {
    await drop(LOAD_DB); await adminDo(`CREATE DATABASE ${LOAD_DB}`);
    const u = new URL(`postgres://postgres@${url.host}/${LOAD_DB}`); u.password = password;
    const env = { ...process.env, DATABASE_URL: u.href, PORT: String(TEST_PORT), MIGRATE_ON_START: 'true' }; delete env.MIGRATE_DATABASE_URL;
    const log = []; const child = spawn(process.execPath, ['src/index.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', d => log.push(String(d))); child.stderr.on('data', d => log.push(String(d)));
    const base = `http://localhost:${TEST_PORT}/api`, db = new pg.Client(as(LOAD_DB)); db.on('error', () => {});
    try {
      let up = false; for (let i = 0; i < 60 && !up; i++) { await sleep(500); up = child.exitCode === null && await fetch(`${base}/health`).then(r => r.ok, () => false); }
      if (!up) throw new Error(`the test copy did not start: ${log.join('').slice(0, 300)}`);
      await db.connect();
      const { hashPassword } = await import('../src/auth.js'); const pw = 'Check1234', hash = await hashPassword(pw);
      const role = i => ['hrmo', 'pacd', 'viewer', 'lead', 'hrmo'][i % 5];
      for (let i = 0; i < PEOPLE; i++) await db.query('INSERT INTO users(username,full_name,role,password_hash,must_change_password) VALUES($1,$1,$2,$3,false)', [`load${i}`, role(i), hash]);
      await db.query(`INSERT INTO documents(control_no,direction,doc_type,date_received,subject,sender,office_code,transaction_type,classification,clock_start,ack_due,deadline,status,created_by)
        SELECT 'LOAD-'||g,'IN','Letter',date_trunc('year',now()) + g*interval '1 minute','Made-up record '||g,'Made-up sender','HRM','Request','Simple',current_date,current_date,current_date,CASE WHEN g%10=0 THEN 'Received' ELSE 'Closed' END,(SELECT id FROM users LIMIT 1)
        FROM generate_series(1,6000) g`);
      await db.query('ANALYZE');
      const rec = [];
      const signIn = async i => {
        let cookie = '';
        const call = async (name, method, p, body) => {
          const s = performance.now(); let status = 'no answer', data = null;
          try {
            const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'ordo', Cookie: cookie }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
            status = r.status; const text = await r.text(); try { data = JSON.parse(text); } catch { /* CSV */ }
            if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
          } catch { /* counted as an error */ }
          rec.push({ name, ms: performance.now() - s, ok: status === 200 || status === 201, status }); return data;
        };
        await call('Sign in', 'POST', '/auth/login', { username: `load${i}`, password: pw }); return call;
      };
      const usage = [process.cpuUsage(), Date.now()];
      const people = await Promise.all(Array.from({ length: PEOPLE }, async (_, i) => { await sleep(Math.random() * 4000); return signIn(i); }));
      const reg = n => ({ direction: 'IN', doc_type: 'Letter', subject: `Load ${n}`, sender: 'Made-up', office_code: 'HRM', transaction_type: 'Request', classification: 'Simple' });
      const end = Date.now() + SECONDS * 1000;
      await Promise.all(people.map(async (call, i) => {
        const r = role(i);
        while (Date.now() < end) {
          await sleep(2000 + Math.random() * 3000); const k = Math.random();
          if (r === 'lead') await call(...(k < .5 ? ['Dashboard', 'GET', '/dashboard'] : ['Projects', 'GET', '/projects']));
          else if (k < .3) await call('Dashboard', 'GET', '/dashboard');
          else if (k < .55) await call('Register list', 'GET', '/documents');
          else if (r === 'viewer') await call(...(k < .8 ? ['Audit trail', 'GET', '/audit'] : ['Export', 'GET', '/documents/export.csv']));
          else { const d = await call('Register a record', 'POST', '/documents', reg(i)); if (d?.id) { await sleep(1000); await call('Release', 'PATCH', `/documents/${d.id}`, { status: 'Released' }); } }
        }
      }));
      const secs = (Date.now() - usage[1]) / 1000;
      const st = a => { const m = a.map(x => x.ms).sort((x, y) => x - y), at = p => Math.round(m[Math.min(m.length - 1, Math.floor(m.length * p))]); return `${a.length} actions, average ${Math.round(m.reduce((x, y) => x + y, 0) / m.length)} ms, 95 of 100 within ${at(.95)} ms, 99 of 100 within ${at(.99)} ms, slowest ${at(1)} ms`; };
      for (const n of [...new Set(rec.map(x => x.name))]) info(n, st(rec.filter(x => x.name === n)));
      const bad = rec.filter(x => !x.ok), all = rec.map(x => x.ms).sort((a, b) => a - b), p95 = all[Math.floor(all.length * .95)];
      info('All', `${st(rec)}, ${(rec.length / secs).toFixed(1)} a second`);
      check(p95 < 3000, '95 of 100 actions within 3 seconds', `${Math.round(p95)} ms`);
      check(bad.length === 0, 'Errors', `${bad.length} of ${rec.length}${bad.length ? ' ' + [...new Set(bad.map(x => `${x.name} ${x.status}`))].join(', ') : ''}`);
      const writers = people.filter((_, i) => ['hrmo', 'pacd'].includes(role(i)));
      const s = performance.now(), burst = (await Promise.all(Array.from({ length: 40 }, (_, i) => writers[i % writers.length]('Burst', 'POST', '/documents', reg('burst'))))).map(x => x?.control_no);
      check(new Set(burst.filter(Boolean)).size === 40, '40 registrations in the same moment, each with its own number', `${new Set(burst.filter(Boolean)).size} of 40 in ${Math.round(performance.now() - s)} ms`);
    } finally { await db.end().catch(() => {}); child.kill(); await sleep(500); await drop(LOAD_DB); }
  });
}

await live.end().catch(() => {});
say(`\nRESULT: ${failed ? `${failed} FAILED` : 'no failure'}, ${warned} to look at.${FULL ? '' : ' (Daily check. For the restore and load tests add: -- --full)'}`);
const d = new Date(), p2 = n => String(n).padStart(2, '0');
const file = path.join(root, `server-check-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.txt`);
fs.writeFileSync(file, lines.join(os.EOL) + os.EOL); console.log(`\nReport saved: ${file}`);
process.exit(failed ? 1 : 0);
