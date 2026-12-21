// QMS Monitoring: periods, due dates and statuses (pure functions, no database).
// Used by routes/qms.js and the dashboard. Dates are 'YYYY-MM-DD' strings (Manila).
import { addWorkdays, isWorkday, ymd } from './workdays.js';

const pad = n => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(y, m, 0).getDate(); // m = 1..12
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addCalendarDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
/** Same day n months later (clamped to the month's last day). */
export function addMonths(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1 + n, 1);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(Math.min(d, lastDay(t.getFullYear(), t.getMonth() + 1)))}`;
}

/** Last working day on or before `s`. */
export function workdayOnOrBefore(s, holidays) {
  let d = s;
  for (let i = 0; i < 15 && !isWorkday(d, holidays); i++) d = addCalendarDays(d, -1);
  return d;
}

/** Periods of a year for a frequency: [{ period, start, end }]. */
export function periodsOf(year, frequency) {
  const span = (label, m1, m2) => ({ period: label, start: `${year}-${pad(m1)}-01`, end: `${year}-${pad(m2)}-${pad(lastDay(year, m2))}` });
  switch (frequency) {
    case 'Monthly': return Array.from({ length: 12 }, (_, i) => span(`${year}-${pad(i + 1)}`, i + 1, i + 1));
    case 'Quarterly': return [1, 2, 3, 4].map(q => span(`${year}-Q${q}`, q * 3 - 2, q * 3));
    case 'Semestral': return [span(`${year}-H1`, 1, 6), span(`${year}-H2`, 7, 12)];
    case 'Yearly': return [span(String(year), 1, 12)];
    default: throw new Error(`Unknown frequency ${frequency}`);
  }
}

/** Due date of one period under a requirement's due rule. */
export function dueDateOf(req, p, holidays) {
  if (req.due_rule === 'fixed') {
    const y = Number(p.start.slice(0, 4)), m = req.due_month;
    const d = Math.min(req.due_day ?? lastDay(y, m), lastDay(y, m));
    return workdayOnOrBefore(`${y}-${pad(m)}-${pad(d)}`, holidays);
  }
  const wd = Number(req.due_wd ?? 0);
  return wd > 0 ? addWorkdays(p.end, wd, holidays) : workdayOnOrBefore(p.end, holidays);
}

export const PERIOD_LABEL = p => {
  if (/^\d{4}$/.test(p)) return p;
  const [y, x] = p.split('-');
  if (x.startsWith('Q')) return `${x} ${y}`;
  if (x === 'H1') return `Jan–Jun ${y}`;
  if (x === 'H2') return `Jul–Dec ${y}`;
  return new Date(Number(y), Number(x) - 1, 1).toLocaleDateString('en-PH', { month: 'short', year: 'numeric' });
};

/* ---------------- Schedule lines ---------------- */
export const LINE_OPEN = new Set(['Pending', 'Due soon', 'Overdue', 'Returned']);

/** Status of a schedule line. */
export function lineStatus(l, today, soonDays) {
  if (l.not_applicable) return 'Not applicable';
  if (l.done_on && l.verify_result === 'Verified') return 'Verified';
  if (l.done_on && l.verify_result === 'Returned') return 'Returned';
  if (l.done_on) return 'Submitted';
  if (l.due_date < today) return 'Overdue';
  if (l.due_date <= addCalendarDays(today, soonDays)) return 'Due soon';
  return 'Pending';
}
/** Done and not returned. */
export const lineDone = l => !l.not_applicable && !!l.done_on && l.verify_result !== 'Returned';
export const lineLate = l => lineDone(l) && l.done_on > l.due_date;

/**
 * On-time figures for lines due in a date range, counting only lines that are already
 * due (or done early). Not applicable lines are left out.
 */
export function onTime(lines, from, to, today) {
  const base = lines.filter(l => !l.not_applicable && l.due_date >= from && l.due_date <= to && (l.due_date < today || lineDone(l)));
  const done = base.filter(lineDone);
  const ontime = done.filter(l => l.done_on <= l.due_date);
  return {
    due: base.length, onTime: ontime.length, late: done.length - ontime.length,
    overdue: base.filter(l => !lineDone(l) && l.due_date < today).length,
    pct: base.length ? Math.round(100 * ontime.length / base.length) : null
  };
}

/* ---------------- SIR and Action Tracker ---------------- */
export const RCA_WD = { Minor: 10, Major: 15 };

/** Due dates of each stage of an action (null where not applicable yet). */
export function actionDues(a, holidays) {
  const out = { issue_due: null, rca_due: null, action_due: null, impl_check_due: null, eff_from: null, eff_due: null };
  if (a.kind === 'SIR') {
    if (a.detected_on) out.issue_due = addWorkdays(a.detected_on, 3, holidays);
    if (a.classification === 'Sentinel' && a.detected_on) out.rca_due = addCalendarDays(a.detected_on, 30);
    else if (a.issued_on) out.rca_due = addWorkdays(a.issued_on, RCA_WD[a.classification] ?? RCA_WD.Minor, holidays);
  }
  if (a.kind === 'Change review') out.action_due = a.committed_date ?? (a.detected_on ? addMonths(a.detected_on, 3) : null);
  else out.action_due = a.committed_date ?? null;
  if (out.action_due) out.impl_check_due = addMonths(out.action_due, 1);
  if (a.kind === 'SIR' && a.completed_on) { out.eff_from = addMonths(a.completed_on, 3); out.eff_due = addMonths(a.completed_on, 6); }
  return out;
}

export const ACTION_CLOSED = new Set(['Closed', 'Closed – effective', 'Closed – not effective', 'Cancelled']);

/** Stage, open/closed, flags and the next due date of an action. */
export function actionState(a, today, holidays) {
  const d = actionDues(a, holidays);
  const flags = [];
  let stage, next = null;
  if (a.cancelled) stage = 'Cancelled';
  else if (a.kind === 'SIR') {
    if (a.eff_result) stage = a.eff_result === 'Effective' ? 'Closed – effective' : 'Closed – not effective';
    else if (!a.issued_on) { stage = 'For issuing'; next = d.issue_due; if (d.issue_due && today > d.issue_due) flags.push('Not issued within 3 working days'); }
    else if (!a.rca_done_on) { stage = 'For root cause'; next = d.rca_due; if (d.rca_due && today > d.rca_due) flags.push('Root cause analysis overdue'); }
    else if (!a.completed_on) { stage = 'Action ongoing'; next = d.action_due; if (d.action_due && today > d.action_due) flags.push('Action overdue: escalate to the next management level'); }
    else if (a.impl_result !== 'Implemented') { stage = 'For implementation check'; next = d.impl_check_due; if (d.impl_check_due && today > d.impl_check_due) flags.push('Implementation check overdue'); }
    else {
      stage = 'For effectiveness check'; next = d.eff_due;
      if (d.eff_due && today > d.eff_due) flags.push('Effectiveness check overdue');
      else if (d.eff_from && today >= d.eff_from) flags.push('Effectiveness check due');
    }
  } else {
    if (a.impl_result === 'Implemented') stage = 'Closed';
    else if (!a.completed_on) {
      stage = 'Open'; next = d.action_due;
      if (d.action_due && today > d.action_due) flags.push(a.kind === 'Change review' ? 'Post-implementation review overdue' : 'Action overdue');
    } else { stage = 'For verification'; next = d.impl_check_due; if (d.impl_check_due && today > d.impl_check_due) flags.push('Verification overdue'); }
  }
  if (a.kind === 'SIR' && a.eff_result === 'Not effective' && !a.reissued_as) flags.push('Re-issue the SIR');
  const open = !ACTION_CLOSED.has(stage);
  return { ...d, stage, open, next_due: next, flags, overdue: flags.some(f => /overdue/i.test(f)) };
}
