// Append-only, hash-chained audit log.
// Each row stores the hash of the previous row, so any later change to a row
// (e.g. directly in the database) breaks the chain and shows up in verifyChain().
import crypto from 'node:crypto';

// Stable JSON (sorted keys) — jsonb re-orders keys, so hashing must not depend on order.
const stable = v => Array.isArray(v) ? `[${v.map(stable).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
  : JSON.stringify(v ?? null);
const canonical = r => stable([
  r.ts, r.user_id, r.username, r.role, r.action, r.entity, r.entity_id, r.target,
  r.prev ?? null, r.next ?? null, r.details, r.ip, r.prev_hash
]);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

/**
 * Write one audit row inside the caller's transaction.
 * @param client pg client inside a transaction
 * @param actor  { id, username, role } (req.user) or a system actor
 */
export async function writeAudit(client, actor, { action, entity, entityId = null, target = '', prev = null, next = null, details = '', ip = '' }) {
  // Normalise exactly as jsonb will store it (drops undefined keys), so the hash matches on re-read.
  prev = prev == null ? null : JSON.parse(JSON.stringify(prev));
  next = next == null ? null : JSON.parse(JSON.stringify(next));
  await client.query('SELECT pg_advisory_xact_lock(7531)'); // one writer at a time keeps the chain linear
  const last = await client.query('SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1');
  const prev_hash = last.rows[0]?.hash ?? 'GENESIS';
  const ts = new Date().toISOString();
  const row = {
    ts, user_id: actor?.id ?? null, username: actor?.username ?? 'system', role: actor?.role ?? 'system',
    action, entity, entity_id: entityId == null ? null : String(entityId), target, prev, next, details, ip, prev_hash
  };
  const hash = sha(canonical(row));
  await client.query(
    `INSERT INTO audit_log (ts,user_id,username,role,action,entity,entity_id,target,prev,next,details,ip,prev_hash,hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [ts, row.user_id, row.username, row.role, action, entity, row.entity_id, target,
     prev == null ? null : JSON.stringify(prev), next == null ? null : JSON.stringify(next), details, ip, prev_hash, hash]
  );
}

/** Recompute the whole chain. Returns { ok, checked, brokenAt }. */
export async function verifyChain(pool) {
  const { rows } = await pool.query(
    `SELECT id, to_char(ts AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ts, user_id, username, role, action, entity, entity_id,
            target, prev, next, details, ip, prev_hash, hash FROM audit_log ORDER BY id`);
  let expectedPrev = 'GENESIS';
  for (const r of rows) {
    if (r.prev_hash !== expectedPrev || sha(canonical(r)) !== r.hash) return { ok: false, checked: rows.length, brokenAt: Number(r.id) };
    expectedPrev = r.hash;
  }
  return { ok: true, checked: rows.length, brokenAt: null };
}

/** Field-level diff for prev/next columns (only changed keys). */
export function diff(before, after, keys) {
  const prev = {}, next = {};
  for (const k of keys) {
    const a = before?.[k] ?? null, b = after?.[k] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) { prev[k] = a; next[k] = b; }
  }
  return Object.keys(next).length ? { prev, next } : null;
}
