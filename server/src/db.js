// PostgreSQL connection pool and transaction helper.
import 'dotenv/config';
import pg from 'pg';

process.env.TZ = 'Asia/Manila';

// Return DATE columns as 'YYYY-MM-DD' strings (no time-zone shifting).
pg.types.setTypeParser(1082, v => v);

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
pool.on('connect', c => c.query("SET TIME ZONE 'Asia/Manila'"));

export const query = (text, params) => pool.query(text, params);

/** Run fn(client) inside a transaction; rolls back on any error. */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
