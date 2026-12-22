// Monitoring of Audit Findings (BDH-ADM-AO-08F06 Rev 1) and the governing procedure BDH-ADM-AO-08.
// Pure functions, same results as the F06 Excel (checked in test/p5calc.test.js against LibreOffice recalculation):
//   Summary = count of findings per clause x area, excluding positive findings (PO), with row and column totals
// Added by the system (plan decisions A1-A3):
//   Overdue, escalate = status On-going and the target date has passed (AO-08 Policy: escalate findings not acted on)
//   SIR needed        = major or minor nonconformity with no SIR linked (AO-08 Step 13, AO-09)
//   Area score        = sum of the year's finding weights per area (AO-08 Attachment 1) and the audit frequency it
//                       suggests (Attachment 2). The Chair, CQIC still sets the program and any risk/change adjustment.
import { addCalendarDays } from './qms.js';

export const TYPES = ['PO', 'MaNC', 'MiNC', 'OB', 'OFI'];
export const TYPE_LABEL = { PO: 'Positive finding', MaNC: 'Major nonconformity', MiNC: 'Minor nonconformity', OB: 'Observation', OFI: 'Opportunity for improvement' };
export const WEIGHT = { PO: 0, OFI: 1, OB: 3, MiNC: 5, MaNC: 7 };
export const NC = new Set(['MaNC', 'MiNC']);
export const STATUSES = ['OG', 'C', 'E'];
export const STATUS_LABEL = { OG: 'Action on-going', C: 'Completed', E: 'Escalated' };
// F06 Summary column A (clause 8.3 is not applicable per the Quality Manual).
export const CLAUSES = ['4.1', '4.2', '4.3', '4.4', '5.1', '5.2', '5.3', '6.1', '6.2', '6.3', '7.1', '7.2', '7.3', '7.4', '7.5',
  '8.1', '8.2', '8.4', '8.5', '8.6', '8.7', '9.1', '9.2', '9.3', '10.1', '10.2', '10.3'];
// F06 Summary row 4; kept in the QMS_AUDIT_AREAS setting so the Lead, Internal Audit can match it to the org chart.
export const DEFAULT_AREAS = ['Top Management', 'QMS/ CQIC/ Document Control', 'Medical Service', 'Nursing Service', 'Emergency Room',
  'Outpatient Department', 'Laboratory', 'Radiology', 'Pharmacy', 'HRMU', 'Supply and Property', 'Accounting/ Budget',
  'Billing and PhilHealth Claims', 'Medical Records', 'HPA-PEU', 'Infection Prevention and Control', 'Engineering and Maintenance',
  'Dietary', 'Housekeeping and Waste Management', 'Information Technology'];

const has = v => v !== null && v !== undefined && String(v).trim() !== '';

/** Flags for one finding. Positive findings need no action. */
export function findingCalc(f, today) {
  const flags = [];
  if (f.type !== 'PO') {
    if (f.status === 'OG' && has(f.target_date) && f.target_date < today) flags.push('Overdue, escalate');
    if (NC.has(f.type) && !f.sir_action_id && f.status !== 'C') flags.push('SIR needed');
    if (f.status === 'OG' && !has(f.action_taken)) flags.push('No action entered');
  }
  const daysOverdue = flags.includes('Overdue, escalate') ? Math.round((Date.parse(today) - Date.parse(f.target_date)) / 864e5) : null;
  return { weight: WEIGHT[f.type] ?? 0, open: f.type !== 'PO' && f.status !== 'C', daysOverdue, flags };
}

/** F06 Summary: COUNTIFS(clause, area, type <> PO), row totals (column V) and column totals (row 37). */
export function summaryMatrix(findings, areas = DEFAULT_AREAS, clauses = CLAUSES) {
  const cells = clauses.map(c => areas.map(a => findings.filter(f => f.clause === c && f.area === a && f.type !== 'PO').length));
  const rowTotals = cells.map(r => r.reduce((x, y) => x + y, 0));
  const colTotals = areas.map((_, j) => cells.reduce((x, r) => x + r[j], 0));
  return { clauses, areas, cells, rowTotals, colTotals, total: rowTotals.reduce((x, y) => x + y, 0) };
}

/** AO-08 Attachment 2: suggested audit frequency for an area score S. */
export function frequencyFor(score) {
  if (score >= 50) return 'Three times a year';
  if (score >= 30) return 'Twice a year';
  if (score >= 5) return 'Once a year';
  return 'At least once a year (may be limited scope)';
}

/** AO-08 Attachment 1: score per area for the findings of one year (by audit date). */
export function areaScores(findings, year, areas = DEFAULT_AREAS) {
  const inYear = findings.filter(f => String(f.audit_date ?? '').startsWith(String(year)));
  return areas.map(area => {
    const mine = inYear.filter(f => f.area === area);
    const score = mine.reduce((s, f) => s + (WEIGHT[f.type] ?? 0), 0);
    return { area, findings: mine.length, score, frequency: frequencyFor(score) };
  });
}

export function findingSummary(rows) {
  const n = t => rows.filter(r => r.type === t).length;
  return {
    findings: rows.length, major: n('MaNC'), minor: n('MiNC'), observations: n('OB'), ofi: n('OFI'), positive: n('PO'),
    open: rows.filter(r => r.calc.open).length, completed: rows.filter(r => r.type !== 'PO' && r.status === 'C').length,
    escalated: rows.filter(r => r.status === 'E').length,
    overdue: rows.filter(r => r.calc.flags.includes('Overdue, escalate')).length,
    sirNeeded: rows.filter(r => r.calc.flags.includes('SIR needed')).length,
  };
}

/** Next finding number for a year: AF-YYYY-NNN. */
export const findingNo = (year, n) => `AF-${year}-${String(n).padStart(3, '0')}`;

const T = (label, max = 2000) => ({ type: 'text', label, max });
export const FINDING_SPEC = {
  audit_title: { ...T('Audit', 200), required: true },
  audit_date: { type: 'date', label: 'Audit date', required: true },
  auditors: { ...T('Auditors', 300), required: true },
  statement: { ...T('Audit finding statement', 3000), required: true },
  type: { type: 'enum', label: 'Type', values: TYPES, required: true },
  clause: { type: 'enum', label: 'Clause', values: CLAUSES, required: true },
  area: { ...T('Area/ process/ function', 120), required: true },
  section_code: { type: 'text', label: 'Responsible function', max: 10, required: true },
  remarks: T('Remarks'),
};
// What the head of the responsible section may change (decision A1).
export const AUDITEE_SPEC = {
  action_taken: T('Action taken', 3000),
  target_date: { type: 'date', label: 'Target completion date' },
};
export const VERIFY_SPEC = {
  status: { type: 'enum', label: 'Status', values: STATUSES, required: true },
  remarks: T('Remarks'),
};
