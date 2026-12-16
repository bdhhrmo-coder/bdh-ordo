// Client-side preview of ARTA dates (the server is the source of truth).
import type { Reference } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

export function addWorkdays(start: string, n: number, holidays: Set<string>) {
  const d = parse(start); let left = n;
  while (left > 0) { d.setDate(d.getDate() + 1); const s = ymd(d); if (d.getDay() !== 0 && d.getDay() !== 6 && !holidays.has(s)) left--; }
  return ymd(d);
}

export function previewDates(ref: Reference, start: string, type: string | null, cls: string | null) {
  if (!type || !start) return { ack: null, deadline: null, days: null };
  const s = Object.fromEntries(ref.settings.map(x => [x.key, x.value]));
  const hol = new Set(ref.holidays.map(h => h.day));
  const ack = addWorkdays(start, Number(s.ACK_DUE_WD ?? 1), hol);
  if (type === 'Complaint' || !cls) return { ack, deadline: null, days: null };
  const days = Number(s[`SLA_${type}_${cls}`]);
  return { ack, deadline: days > 0 ? addWorkdays(start, days, hol) : null, days };
}
