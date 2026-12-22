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

/* ---------------- Dashboard (Phase 1.1): definitions version 1.1, see docs/QMS.md ---------------- */
export const DEFINITIONS_VERSION = '1.5';  // 1.2: Phase 2 register counts (roaFlagged, obligationsNC, licensesAttention); 1.3: KPI and incident counts; 1.4: calibration and provider counts; 1.5: audit finding and competence counts
export const NO_SECTION = 'No section (hospital-wide role)';
export const NO_ACCOUNT = 'No account assigned';

/**
 * Accountability keys of a line. Every line has exactly one value for each breakdown.
 * Per-section lines: the section, role "Section head", person = the section's head account(s).
 * Other lines: the assigned person's section (or NO_SECTION), the role as written in the requirement,
 * and the assigned person (or NO_ACCOUNT).
 */
export function accountKeys(l) {
  if (l.per_section) {
    return { manual: l.manual, section: l.section_code ?? NO_SECTION, role: 'Section head', person: l.section_head_names || NO_ACCOUNT };
  }
  return { manual: l.manual, section: l.owner_section ?? NO_SECTION, role: (l.responsible || '').trim() || 'Not stated', person: l.owner_name ?? NO_ACCOUNT };
}

/** On-time figures grouped by one accountability key; `open` = still to come in the range. */
export function rateGroups(lines, key, from, to, today) {
  const m = new Map();
  for (const l of lines) {
    if (l.due_date < from || l.due_date > to) continue;
    const k = accountKeys(l)[key];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(l);
  }
  return [...m.entries()].map(([k, ls]) => ({
    key: k, ...onTime(ls, from, to, today),
    open: ls.filter(l => !l.not_applicable && !l.done_on && l.due_date >= today).length
  })).sort((a, b) => a.key.localeCompare(b.key));
}

const monthEnd = ym => `${ym}-${pad(lastDay(Number(ym.slice(0, 4)), Number(ym.slice(5, 7))))}`;
/** The `n` months ending with the month of `today`, oldest first: ['2026-01', …]. */
export function lastMonths(today, n = 12) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addMonths(`${today.slice(0, 7)}-01`, -i).slice(0, 7));
  return out;
}

/**
 * 12-month trend by month of the due date. For each month: lines already due (not applicable left out),
 * done on time, and not done by the month's end (never done, or done after the month ended).
 * The current month counts only lines due before today.
 */
export function monthlyTrend(lines, today, n = 12) {
  return lastMonths(today, n).map(ym => {
    const end = monthEnd(ym);
    const cut = end < today ? end : addCalendarDays(today, -1);
    const due = lines.filter(l => !l.not_applicable && l.due_date.slice(0, 7) === ym && l.due_date <= cut);
    const done = due.filter(lineDone);
    const ontime = done.filter(l => l.done_on <= l.due_date).length;
    const notDone = due.filter(l => !lineDone(l) || l.done_on > end).length;
    return { month: ym, due: due.length, onTime: ontime, notDoneByMonthEnd: notDone, pct: due.length ? Math.round(100 * ontime / due.length) : null };
  });
}

/** Age in calendar days between two dates. */
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
export const AGE_BUCKETS = ['0–30 days', '31–60 days', '61–90 days', 'Over 90 days'];
const ageBucket = d => d <= 30 ? AGE_BUCKETS[0] : d <= 60 ? AGE_BUCKETS[1] : d <= 90 ? AGE_BUCKETS[2] : AGE_BUCKETS[3];
/** Date an action is counted as closed (implementation or effectiveness verified), or null. */
export const closedOn = a => a.cancelled ? null : a.kind === 'SIR' ? a.eff_verified_on ?? null : (a.impl_result === 'Implemented' ? a.impl_verified_on : null);

/**
 * SIR and action analytics. Open items are counted as of today; closures within [from, to].
 * Closed on time = completed on or before its action due date (committed date, or the default for change reviews).
 * `a` must already carry actionState() fields (stage, open, action_due).
 */
export function actionAnalytics(actions, today, from, to) {
  const open = actions.filter(a => a.open);
  const count = (list, f) => {
    const m = new Map();
    for (const a of list) { const k = f(a) || 'Not stated'; m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.entries()].map(([key, count]) => ({ key, count })).sort((x, y) => y.count - x.count || x.key.localeCompare(y.key));
  };
  const aging = AGE_BUCKETS.map(key => ({ key, count: 0 }));
  for (const a of open) aging[AGE_BUCKETS.indexOf(ageBucket(daysBetween(a.detected_on ?? ymd(new Date(a.created_at)), today)))].count++;
  const closed = actions.filter(a => { const c = closedOn(a); return c && c >= from && c <= to; });
  const timed = closed.filter(a => a.action_due && a.completed_on);
  const onTimeN = timed.filter(a => a.completed_on <= a.action_due).length;
  return {
    open: open.length,
    byStage: count(open, a => a.stage),
    bySource: count(open, a => a.source),
    byClassification: count(open.filter(a => a.kind === 'SIR'), a => a.classification),
    byKind: count(open, a => a.kind),
    aging,
    closedInRange: closed.length,
    closedOnTime: onTimeN,
    closedWithDue: timed.length,
    closedOnTimePct: timed.length ? Math.round(100 * onTimeN / timed.length) : null
  };
}
