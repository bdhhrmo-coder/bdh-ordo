// First-time setup: create the first administrator account.
// Usage: npm run create-admin -- <username> "<Full Name>"
import crypto from 'node:crypto';
import { hashPassword } from '../src/auth.js';
import { pool, tx } from '../src/db.js';
import { writeAudit } from '../src/audit.js';
import { migrate } from '../src/migrate.js';

const [username, fullName] = process.argv.slice(2);
if (!username || !fullName) {
  console.error('Usage: npm run create-admin -- <username> "<Full Name>"');
  process.exit(1);
}
await migrate({ quiet: true });
const temp = 'Bdh' + crypto.randomInt(100000, 999999) + crypto.randomBytes(2).toString('hex');
try {
  await tx(async c => {
    const { rows } = await c.query(
      "INSERT INTO users (username, full_name, role, password_hash) VALUES ($1,$2,'admin',$3) RETURNING id", [username.toLowerCase(), fullName, await hashPassword(temp)]);
    await writeAudit(c, null, { action: 'USER_CREATED', entity: 'user', entityId: rows[0].id, target: username.toLowerCase(), next: { role: 'admin' }, details: 'Created by setup script' });
  });
  console.log(`Admin "${username.toLowerCase()}" created. Temporary password: ${temp}`);
  console.log('You will be asked to change it at first sign-in.');
} catch (e) {
  console.error(e.code === '23505' ? 'That username already exists.' : e.message);
  process.exitCode = 1;
} finally { await pool.end(); }
