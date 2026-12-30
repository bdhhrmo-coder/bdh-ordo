// Working-day maths (Manila dates) and settings cache.
import { query } from './db.js';

let cache = null;
let cacheAt = 0;

/** Settings and holidays, cached for 60 s (refreshed immediately after admin edits). Inside tx() pass its client. */
export async function config(client = { query }) {
  if (cache && Date.now() - cacheAt < 60_000) return cache;
  const [s, h] = await Promise.all([client.query('SELECT key, value FROM settings'), client.query('SELECT day FROM holidays')]);
  cache = { settings: Object.fromEntries(s.rows.map(r => [r.key, r.value])), holidays: new Set(h.rows.map(r => r.day)) };
  cacheAt = Date.now();
  return cache;
}
export const invalidateConfig = () => { cache = null; };

const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => ymd(new Date());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };

export const isWorkday = (s, holidays) => { const g = parse(s).getDay(); return g !== 0 && g !== 6 && !holidays.has(s); };

/** Date `n` working days after `start` (start day not counted). */
export function addWorkdays(start, n, holidays) {
  let d = start, left = n;
  while (left > 0) { d = addDays(d, 1); if (isWorkday(d, holidays)) left--; }
  return d;
}

/** Working days from `from` to `to` (negative if `to` is earlier). */
export function workdaysBetween(from, to, holidays) {
  if (from === to) return 0;
  const fwd = to > from; let d = from, n = 0;
  while (d !== to) { d = addDays(d, fwd ? 1 : -1); if (isWorkday(d, holidays)) n += fwd ? 1 : -1; }
  return n;
}

/** ARTA dates for a document: acknowledgement due and processing deadline. */
export function artaDates({ transaction_type, classification, clock_start }, cfg) {
  if (!transaction_type || !clock_start) return { ack_due: null, deadline: null };
  const ack = Number(cfg.settings.ACK_DUE_WD ?? 1);
  const ack_due = addWorkdays(clock_start, ack, cfg.holidays);
  if (transaction_type === 'Complaint' || !classification) return { ack_due, deadline: null };
  const days = Number(cfg.settings[`SLA_${transaction_type}_${classification}`]);
  return { ack_due, deadline: Number.isFinite(days) && days > 0 ? addWorkdays(clock_start, days, cfg.holidays) : null };
}
