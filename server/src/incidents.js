// QMS Phase 3: Incident Log and Monitoring (BDH-ADM-AO-10F02 Rev 0). Pure functions, no database.
// Columns K, L, R, S and the Summary sheet are copied from the approved F02 Excel (checked against the Excel's own
// results, test/fixtures/incident_excel_cases.json). The Excel's WORKDAY has no holidays; the system also skips the
// holidays set in Ordo (Administration > Holidays), so a unit review can fall due a day later than in the Excel.
// CONFIDENTIAL (AO-10 Section 5): details only for the PSO, the PSC and the COH. Never put names in any field.
import { addCalendarDays } from './qms.js';
import { addWorkdays } from './workdays.js';

/* ---------------- Lists (F02 "Lists" sheet) ---------------- */
export const INCIDENT_LISTS = {
  person: ['Patient', 'Personnel', 'Visitor/ watcher', 'Student/ trainee', 'None'],
  category: ['Medication/ IV fluid', 'Patient fall', 'Patient identification', 'Treatment/ procedure', 'Diagnosis/ laboratory/ imaging',
    'Blood/ blood product', 'Maternal/ newborn care', 'Referral/ transfer/ transport', 'Needlestick/ sharps injury', 'Blood/ body fluid exposure',
    'Healthcare-associated infection', 'Pressure injury', 'Medical device/ equipment', 'Utility (power/ water/ oxygen)', 'Fire/ smoke',
    'Violence/ aggression', 'Theft/ loss/ damage of property', 'Missing patient/ left against advice', 'Records/ data privacy/ EMR', 'Other'],
  harm: ['Near miss', 'No harm', 'Mild', 'Moderate', 'Severe', 'Death', 'Not applicable (non-patient)'],
  external: ['None', 'FDA', 'NPC', 'Surveillance', 'Other'],
  disclosed: ['Yes', 'No', 'N/A'],
  status: ['Open', 'Under review', 'Actions ongoing', 'Closed'],
};
export const RCA = 'RCA (PSC)', UNIT_REVIEW = 'Unit review', TREND = 'Trend/ unit action';
export const RCA_DAYS = 30, UNIT_REVIEW_WD = 7;  // AO-10 Section 5 table

const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const has = v => v !== null && v !== undefined && String(v).trim() !== '';
const days = (from, to) => Math.round((Date.UTC(...to.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) -
  Date.UTC(...from.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0)))) / 86400000);

/** Suggested A01 Severity from the harm level (AO-10 Section 5). The PSO confirms it: Severe may be 5 if permanent. */
export const SUGGESTED_SEVERITY = { Death: 5, Severe: 4, Moderate: 3, Mild: 2, 'No harm': 1, 'Near miss': 1 };

/** K: RCA (PSC) if sentinel or Severity 4-5; Unit review if 3; otherwise trend/ unit action ('' until a severity is given). */
export function reviewLevel(i) {
  if (!has(i.received_on)) return null;
  const sev = num(i.severity);
  if (i.sentinel === true || i.sentinel === 'Yes' || (sev != null && sev >= 4)) return RCA;
  if (sev === 3) return UNIT_REVIEW;
  return sev == null ? null : TREND;
}
/** L: RCA = received + 30 calendar days; Unit review = 7 working days after receipt. */
export function reviewDue(i, holidays = new Set()) {
  const lvl = reviewLevel(i);
  if (lvl === RCA) return addCalendarDays(i.received_on, RCA_DAYS);
  if (lvl === UNIT_REVIEW) return addWorkdays(i.received_on, UNIT_REVIEW_WD, holidays);
  return null;
}
/** R: days from receipt to closure, or to today while open. */
export const daysOpen = (i, today) => (has(i.received_on) ? days(i.received_on, has(i.closed_on) ? i.closed_on : today) : null);

export const INCIDENT_FLAGS = ['Review overdue', 'SIR needed', 'Enter date closed'];
/** S. "Enter date closed" cannot happen in the system (closing requires the date, decision I3) but is kept for safety. */
export function incidentFlags(i, today, holidays = new Set()) {
  if (!has(i.received_on)) return [];
  const f = [];
  const due = reviewDue(i, holidays);
  if (due && i.status !== 'Closed' && today > due) f.push('Review overdue');
  if (reviewLevel(i) === RCA && !has(i.sir_no) && !i.sir_action_id) f.push('SIR needed');
  if (i.status === 'Closed' && !has(i.closed_on)) f.push('Enter date closed');
  return f;
}
export const incidentCalc = (i, today, holidays) => ({
  reviewLevel: reviewLevel(i), reviewDue: reviewDue(i, holidays), daysOpen: daysOpen(i, today), flags: incidentFlags(i, today, holidays),
  suggestedSeverity: SUGGESTED_SEVERITY[i.harm] ?? null,
});

/**
 * Summary sheet for one year, by date of incident: by category, harm level and person affected per month,
 * and the status box. Also the last 12 months by category, as data for the ROA occurrence rating (AO-10 Step 10).
 */
export function incidentSummary(rows, year, today) {
  const inYear = rows.filter(r => has(r.occurred_on) && r.occurred_on.startsWith(`${year}-`));
  const byMonth = (key, values) => values.map(v => {
    const m = Array(12).fill(0);
    for (const r of inYear) if (r[key] === v) m[Number(r.occurred_on.slice(5, 7)) - 1]++;
    return { key: v, months: m, total: m.reduce((a, b) => a + b, 0) };
  });
  const total = t => t.reduce((m, r) => m.map((x, i) => x + r.months[i]), Array(12).fill(0));
  const from12 = addCalendarDays(today, -365);
  const last12 = INCIDENT_LISTS.category.map(c => ({ key: c, count: rows.filter(r => r.category === c && has(r.occurred_on) && r.occurred_on > from12 && r.occurred_on <= today).length }))
    .filter(x => x.count);
  const cat = byMonth('category', INCIDENT_LISTS.category), harm = byMonth('harm', INCIDENT_LISTS.harm), person = byMonth('person', INCIDENT_LISTS.person);
  return {
    year, byCategory: cat, categoryTotal: total(cat), byHarm: harm, harmTotal: total(harm), byPerson: person, personTotal: total(person),
    status: {
      open: rows.filter(r => has(r.received_on) && r.status !== 'Closed').length,               // all years
      reviewOverdue: rows.filter(r => r.calc?.flags.includes('Review overdue')).length,           // all years
      sentinel: inYear.filter(r => r.sentinel === true || r.sentinel === 'Yes').length,
      rca: inYear.filter(r => reviewLevel(r) === RCA).length,
    },
    last12, last12From: addCalendarDays(from12, 1),
  };
}

/* ---------------- Field spec for clean() ---------------- */
const T = (label, max = 2000) => ({ type: 'text', label, max });
const E = (label, values) => ({ type: 'enum', label, values });
const D = label => ({ type: 'date', label });
export const INCIDENT_SPEC = {
  received_on: { ...D('Date received'), required: true }, occurred_on: D('Date of incident'), unit: T('Unit/ area', 100),
  person: E('Person affected', INCIDENT_LISTS.person), category: E('Category', INCIDENT_LISTS.category),
  description: T('Brief description (no names)', 1000), harm: E('Harm level', INCIDENT_LISTS.harm),
  severity: { type: 'int', label: 'A01 Severity', min: 1, max: 5 }, sentinel: { type: 'bool', label: 'Sentinel event' },
  sir_no: T('SIR No. (AO-09F01)', 50), external: E('External report', INCIDENT_LISTS.external), disclosed: E('Disclosed to patient/ family', INCIDENT_LISTS.disclosed),
  status: E('Status', INCIDENT_LISTS.status), closed_on: D('Date closed'), roa_ref: T('Linked ROA ref.', 20), remarks: T('Remarks'),
};
