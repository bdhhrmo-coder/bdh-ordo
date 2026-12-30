// PostgreSQL connection pool and transaction helper.
import 'dotenv/config';
import pg from 'pg';

process.env.TZ = 'Asia/Manila';

// Return DATE columns as 'YYYY-MM-DD' strings (no time-zone shifting).
pg.types.setTypeParser(1082, v => v);

// Wait at most 10 seconds for a free connection: a request then fails with a clear message instead of hanging.
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10, connectionTimeoutMillis: 10_000 });
const note = e => console.error(new Date().toISOString(), 'Database connection problem:', e.message);
// Without these handlers, a restart of PostgreSQL would stop the whole program.
pool.on('error', note);
pool.on('connect', c => { c.on('error', note); c.query("SET TIME ZONE 'Asia/Manila'").catch(note); });

/** True when the database itself is not reachable (stopped, restarting, or no free connection). */
export const isDbDown = e => ['ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT', '57P01', '57P02', '57P03', '53300'].includes(e?.code)
  || /timeout exceeded when trying to connect|Connection terminated|Client has encountered a connection error/.test(e?.message ?? '');

export const query = (text, params) => pool.query(text, params);

/** Run fn(client) inside a transaction; rolls back on any error.
 *  Inside fn use only `client`, never query(): asking for a second connection while holding one can freeze the system. */
export async function tx(fn) {
  const client = await pool.connect();
  let broken;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(x => { broken = x; });
    throw e;
  } finally {
    client.release(broken); // a broken connection is discarded, not reused
  }
}
