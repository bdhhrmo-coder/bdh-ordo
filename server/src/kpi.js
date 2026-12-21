// QMS Phase 3: Quality Objectives and KPI Monitoring (BDH-ADM-AO-12F01 Rev 0). Pure functions, no database.
// Columns O, P, Q, R are copied from the approved F01 Excel (checked against the Excel's own results,
// test/fixtures/kpi_excel_cases.json). "Review needed" follows BDH-ADM-AO-12 Section 5 (decision K3, Dec 21, 2026):
// two consecutive periods below target, or a worsening trend over three periods.
import { addWorkdays } from './workdays.js';

/* ---------------- Lists (F01 "Lists" sheet) ---------------- */
export const KPI_LISTS = {
  direction: ['Excellence in Healthcare Service Delivery', 'Quality Management, Patient Safety and Clinical Governance',
    'Human Capital Development and Organizational Excellence', 'Digital Transformation and Smart Hospital Development',
    'Infrastructure and Healthcare Capability Expansion', 'Good Governance, Operational Efficiency and Financial Sustainability'],
  better: ['Higher', 'Lower'],
  frequency: ['Monthly', 'Quarterly', 'Semestral', 'Annual'],
};
/** Quarters in which a result is expected, by frequency. Monthly KPIs report one figure per quarter (F01 has quarterly columns). */
export const EXPECTED_QUARTERS = { Monthly: [1, 2, 3, 4], Quarterly: [1, 2, 3, 4], Semestral: [2, 4], Annual: [4] };
export const RESULT_DUE_WD = 10; // AO-12 Step 2: by the 10th working day after the period

const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const has = v => v !== null && v !== undefined && String(v).trim() !== '';
const results = k => [k.q1, k.q2, k.q3, k.q4].map(num);
/** true when value v misses the target (Higher: below; Lower: above). */
export const isBelow = (v, target, better) => v != null && target != null && (better === 'Lower' ? v > target : v < target);

/** O: latest quarter with a result. */
export function latestResult(k) {
  const r = results(k);
  for (let i = 3; i >= 0; i--) if (r[i] != null) return r[i];
  return null;
}
/** P: Met, Below target, No data, No target ('' if no KPI name). */
export function kpiStatus(k) {
  if (!has(k.kpi)) return null;
  const o = latestResult(k), t = num(k.target);
  if (o == null) return 'No data';
  if (t == null) return 'No target';
  return isBelow(o, t, k.better) ? 'Below target' : 'Met';
}
/** Q: number of quarters below target. */
export function quartersBelow(k) {
  const t = num(k.target);
  if (!has(k.kpi) || t == null) return null;
  return results(k).filter(v => isBelow(v, t, k.better)).length;
}
/** R as in the Excel: latest below target and 2+ quarters below. Kept for comparison; the system uses reviewNeeded(). */
export function excelTrendFlag(k) {
  const q = quartersBelow(k);
  return q != null && kpiStatus(k) === 'Below target' && q >= 2 ? 'Review needed' : null;
}

/**
 * AO-12 Section 5: the series is the previous year's results (if the KPI was carried over) followed by this year's,
 * in quarter order. Looks at the latest result and the periods just before it.
 *   - two consecutive periods below target, or
 *   - three consecutive results each worse than the one before (Higher: falling; Lower: rising).
 */
export function reviewReasons(k, prior = null) {
  const series = [...(prior ? results(prior) : []), ...results(k)];
  const t = num(k.target);
  let i = series.length - 1;
  while (i >= 0 && series[i] == null) i--;
  if (i < 0) return [];
  const out = [];
  if (i >= 1 && isBelow(series[i], t, k.better) && isBelow(series[i - 1], t, k.better)) out.push('Two consecutive periods below target');
  if (i >= 2 && series[i - 1] != null && series[i - 2] != null) {
    const [a, b, c] = [series[i - 2], series[i - 1], series[i]];
    if (k.better === 'Lower' ? a < b && b < c : a > b && b > c) out.push('Worsening over three periods');
  }
  return out;
}
export const reviewNeeded = (k, prior = null) => reviewReasons(k, prior).length > 0;

/** Last day of quarter q of year y. */
export const quarterEnd = (y, q) => ({ 1: `${y}-03-31`, 2: `${y}-06-30`, 3: `${y}-09-30`, 4: `${y}-12-31` })[q];
/** Date the quarter's result is due (10 working days after the quarter). */
export const resultDue = (y, q, holidays = new Set()) => addWorkdays(quarterEnd(y, q), RESULT_DUE_WD, holidays);

/** Quarters whose result is due (by `today`) and still blank. */
export function missingResults(k, today, holidays = new Set()) {
  if (!has(k.kpi) || k.active === false) return [];
  return (EXPECTED_QUARTERS[k.frequency] ?? EXPECTED_QUARTERS.Quarterly)
    .filter(q => num(k[`q${q}`]) == null && resultDue(k.year, q, holidays) < today);
}

export const KPI_FLAGS = ['Result not entered', 'Explanation needed', 'Review needed', 'SIR needed'];
/** All automatic columns of one KPI row. `prior` = the same KPI's row of the previous year, if carried over. */
export function kpiCalc(k, today, holidays = new Set(), prior = null) {
  const status = kpiStatus(k);
  const reasons = has(k.kpi) ? reviewReasons(k, prior) : [];
  const missing = missingResults(k, today, holidays);
  const flags = [];
  if (k.active !== false && has(k.kpi)) {
    if (missing.length) flags.push(`Result not entered (${missing.map(q => `Q${q}`).join(', ')})`);
    if ((status === 'Below target' || reasons.length) && !has(k.explanation)) flags.push('Explanation needed');
    if (reasons.length) flags.push('Review needed');
    if (status === 'Below target' && k.system_cause && !k.sir_action_id) flags.push('SIR needed');
  }
  return { latest: latestResult(k), status, quartersBelow: quartersBelow(k), excelTrend: excelTrendFlag(k), reviewReasons: reasons, missing, flags };
}

/** KPI dashboard: counts by status, by strategic direction and by section. */
export function kpiDashboard(rows) {
  const live = rows.filter(r => r.active !== false && has(r.kpi));
  const cnt = (xs, f) => xs.filter(f).length;
  const st = s => cnt(live, r => r.calc.status === s);
  const group = (key, keys) => (keys ?? [...new Set(live.map(r => r[key] ?? '—'))].sort()).map(g => {
    const xs = live.filter(r => (r[key] ?? '—') === g);
    return { key: g, total: xs.length, met: cnt(xs, r => r.calc.status === 'Met'), below: cnt(xs, r => r.calc.status === 'Below target'),
      noData: cnt(xs, r => r.calc.status === 'No data' || r.calc.status === 'No target') };
  }).filter(g => g.total);
  return {
    summary: { total: live.length, met: st('Met'), below: st('Below target'), noData: st('No data'), noTarget: st('No target'),
      reviewNeeded: cnt(live, r => r.calc.flags.includes('Review needed')), missing: cnt(live, r => r.calc.missing.length > 0),
      explanationNeeded: cnt(live, r => r.calc.flags.includes('Explanation needed')), sirNeeded: cnt(live, r => r.calc.flags.includes('SIR needed')) },
    byDirection: group('direction', KPI_LISTS.direction),
    bySection: group('section_code'),
  };
}

/* ---------------- Field specs for clean() ---------------- */
const T = (label, max = 2000) => ({ type: 'text', label, max });
const E = (label, values) => ({ type: 'enum', label, values });
const R = label => ({ type: 'number', label });
export const KPI_SPEC = {
  direction: E('Strategic direction', KPI_LISTS.direction), kpi: { ...T('Quality objective/ KPI', 500), required: true },
  definition: T('Definition and formula'), data_source: T('Data source', 500), unit: T('Unit', 100),
  section_code: { type: 'text', label: 'Indicator owner (section)', max: 20 }, owner_position: T('Indicator owner (position)', 200),
  better: { ...E('Better when', KPI_LISTS.better), required: true }, target: R('Target'), frequency: E('Frequency', KPI_LISTS.frequency),
  active: { type: 'bool', label: 'Active' }, remarks: T('Remarks'),
};
/** What the indicator owner fills in (AO-12 Steps 2 and 5). */
export const KPI_RESULT_SPEC = { q1: R('Q1'), q2: R('Q2'), q3: R('Q3'), q4: R('Q4'), explanation: T('Explanation and action'), system_cause: { type: 'bool', label: 'Cause is in the system' } };
export const KPI_OWNER_FIELDS = Object.keys(KPI_RESULT_SPEC);
