// QMS registers (Phase 2): Risks and Opportunities (AO-03F03), Compliance Obligations (AO-04F01/F03),
// Licenses and Permits (AO-04F02). Pure functions, no database.
// The ROA formulas are copied from BDH-ADM-AO-03F03 Rev 1 (Register columns N, O, V, W, AD, AP, AQ, AZ and the
// Dashboard sheet). Keep them identical to the approved Excel file; change only with a revision of A01/F03.
import { addCalendarDays, addMonths } from './qms.js';

/* ---------------- Lists (F03 "Lists" sheet, A01 and A02 Rev 1) ---------------- */
export const ROA_LISTS = {
  validation: ['For validation', 'Validated', 'Revised', 'Dropped'],
  source: ['Organizational Context - Internal', 'Organizational Context - External', 'Interested Party', 'Compliance Obligation', 'Environmental Aspect', 'Operational / Process'],
  risk_type: ['Compliance risk', 'Environmental risk', 'Financial risk', 'Health and safety risk', 'Clinical/ Patient safety risk', 'Operational risk',
    'Service quality risk', 'Reputational risk', 'Strategic risk', 'Political risk', 'Infection prevention and control risk', 'Information/ IT and data privacy risk'],
  comp_status: ['F', 'P', 'NC', 'N/A'],
  basis: ['Data-based', 'Internal records', 'Internal judgment'],
  action_status: ['Not started', 'Ongoing', 'Completed', 'Deferred', 'Not required'],
  effectiveness: ['Not yet evaluated', 'Effective', 'Not effective'],
  decision: ['Pursue', 'Refer to management review', 'Not pursued'],
  opp_result: ['Not yet evaluated', 'Achieved', 'Partly achieved', 'Not achieved'],
};
/** Units list as approved in F03 Rev 1. The Document Controller may add units (setting QMS_ROA_UNITS). */
export const ROA_UNITS_DEFAULT = ['Hospital-wide', 'Administrative', 'HRMU', 'HRMU / Hospital-wide', 'Accounting / Budget', 'Supply / Procurement',
  'PhilHealth / Billing', 'Medical Records', 'ICT', 'ICT / Medical Records', 'Engineering / Maintenance', 'Security / Hospital-wide', 'Housekeeping / Linen',
  'Dietary', 'Medical Service', 'Nursing Service', 'Nursing / Medical', 'Nursing / IPC', 'Pharmacy', 'Pharmacy / Supply', 'Pharmacy / Nursing / Medical',
  'Laboratory', 'Laboratory / Medical Service', 'Radiology', 'ER', 'ER / Medical Service', 'OPD', 'OPD / ER', 'Ward', 'Delivery Room / OR',
  'IPC / Hospital-wide', 'HPA-PEU', 'Bataraza LGU and community'];
/** Opportunity indicators and weights (A01 Part 2). Order = F03 columns AF..AO. */
export const OPP_INDICATORS = [
  ['I - STRAT', 'Strategic direction', 5], ['II - COMP', 'Compliance obligation', 5], ['III - QUAL', 'Service quality/ patient satisfaction', 5],
  ['IV - CIA', 'Cost of implementing', 2], ['V - CMA', 'Cost of maintaining', 2], ['VI - ROI', 'Return of investment', 2],
  ['VII - BRD', 'Image/ brand', 3], ['VIII - MAN', 'Manpower utilization', 1], ['IX - AVR', 'Availability of supplies/ equipment/ service', 2],
  ['X - BEN', 'Beneficiaries', 3],
];
export const OCCURRENCE = ['1 Rare', '2 Unlikely', '3 Possible', '4 Likely', '5 Almost certain'];
export const SEVERITY = ['1 Slight', '2 Minor', '3 Serious', '4 Major', '5 Catastrophic'];

/* ---------------- ROA formulas ---------------- */
const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const has = v => v !== null && v !== undefined && String(v).trim() !== '';

/** N / V: product of the three ratings, or null until all three are entered. */
export function riskScore(o, s, c) {
  const [a, b, d] = [num(o), num(s), num(c)];
  return a == null || b == null || d == null ? null : a * b * d;
}
/** O: NC → High; else RS ≥ 65 High; RS ≥ 28 or Severity 5 Moderate; else Low. '' (null) when RS is blank. */
export function riskRating(rs, sev, compStatus) {
  if (compStatus === 'NC') return 'High';
  if (rs == null) return null;
  if (rs >= 65) return 'High';
  return rs >= 28 || num(sev) === 5 ? 'Moderate' : 'Low';
}
/** W: same as O without the NC rule. */
export const residualRating = (rs, sev) => riskRating(rs, sev, null);
/** AP: Σ rating × weight, only when all ten ratings are entered. */
export function oppScore(scores) {
  const s = (scores ?? []).map(num);
  if (s.length !== 10 || s.some(v => v == null)) return null;
  return s.reduce((t, v, i) => t + v * OPP_INDICATORS[i][2], 0);
}
/** AQ */
export const oppRating = os => os == null ? null : os >= 90 ? 'Excellent' : os >= 60 ? 'Fair' : 'Poor';

const openAction = (target, doneOn, status, today) =>
  has(target) && !has(doneOn) && status !== 'Completed' && status !== 'Not required' && target < today;

/** AD: the nine flags, in the Excel's order. Empty for dropped rows and rows with neither a risk nor an opportunity. */
export function roaFlags(r, c, today) {
  if (!(r.validation !== 'Dropped' && (has(r.risk_desc) || has(r.opp_desc)))) return [];
  const f = [];
  const valid = r.validation === 'Validated' || r.validation === 'Revised';
  const modHigh = c.rating === 'Moderate' || c.rating === 'High';
  const sev5 = num(r.sev) === 5;
  if (valid && has(r.risk_desc) && !c.rating) f.push('Rate risk');
  if (modHigh && !has(r.rtap)) f.push('RTAP needed');
  if ((c.rating === 'High' || sev5) && !has(r.coh_reported_on)) f.push('Report to COH');
  if (modHigh && c.residualRs == null) f.push('Rate residual');
  if ((c.residualRating === 'Moderate' || c.residualRating === 'High' || sev5) && !has(r.contingency)) f.push('Contingency plan needed');
  if (openAction(r.rtap_target, r.rtap_done_on, r.rtap_status, today)) f.push('RTAP overdue');
  if (valid && has(r.opp_desc) && c.os == null) f.push('Rate opportunity');
  if (r.opp_decision === 'Pursue' && !has(r.opp_plan)) f.push('Opportunity plan needed');
  if (openAction(r.opp_target, r.opp_done_on, r.opp_status, today)) f.push('Opp. action overdue');
  return f;
}
export const ROA_FLAGS = ['Rate risk', 'RTAP needed', 'Report to COH', 'Rate residual', 'Contingency plan needed', 'RTAP overdue',
  'Rate opportunity', 'Opportunity plan needed', 'Opp. action overdue'];

/** All automatic columns of one register row. */
export function roaCalc(r, today) {
  const rs = riskScore(r.occ, r.sev, r.ctl);
  const rating = riskRating(rs, r.sev, r.comp_status);
  const residualRs = riskScore(r.r_occ, r.r_sev, r.r_ctl);
  const resRating = residualRating(residualRs, r.r_sev);
  const os = oppScore(r.opp_scores);
  const c = { rs, rating, residualRs, residualRating: resRating, os, oppRating: oppRating(os) };
  c.flags = roaFlags(r, c, today);
  // AZ rank key: residual score if rated, else initial score; blank when dropped or not rated
  c.rankScore = r.validation === 'Dropped' || rs == null ? null : (residualRs ?? rs);
  return c;
}

/** The F03 Dashboard sheet. `rows` already carry `.calc` (roaCalc). Same COUNTIFS conditions as the Excel. */
export function roaDashboard(rows, today) {
  const live = rows.filter(r => r.validation !== 'Dropped');
  const risks = live.filter(r => has(r.risk_desc)); // Register!J<>"" and not Dropped
  const cnt = (list, fn) => list.filter(fn).length;
  const byRating = (list, key) => ({ High: cnt(list, r => r.calc[key] === 'High'), Moderate: cnt(list, r => r.calc[key] === 'Moderate'), Low: cnt(list, r => r.calc[key] === 'Low') });
  const group = (key, values) => values.map(v => {
    const l = risks.filter(r => r[key] === v);
    return { key: v, total: l.length, ...byRating(l, 'rating'), unrated: cnt(l, r => !r.calc.rating) };
  });
  const openSt = s => s === 'Not started' || s === 'Ongoing';
  const opp = ['Excellent', 'Fair', 'Poor'].map(k => ({ key: k, count: cnt(live, r => r.calc.oppRating === k), pursue: cnt(live, r => r.calc.oppRating === k && r.opp_decision === 'Pursue') }));
  const heat = [5, 4, 3, 2, 1].map(o => ({ occ: o, cells: [1, 2, 3, 4, 5].map(s => cnt(risks, r => num(r.occ) === o && num(r.sev) === s)) }));
  const ranked = rows.filter(r => r.calc.rankScore != null)
    .map(r => ({ r, idx: rows.indexOf(r) }))
    .sort((a, b) => b.r.calc.rankScore - a.r.calc.rankScore || b.idx - a.idx) // Excel: ROW()/100000 breaks ties toward the lower row
    .slice(0, 10)
    .map(({ r }) => ({ id: r.id, ref_no: r.ref_no, risk_desc: r.risk_desc, score: r.calc.rankScore, rating: r.calc.residualRating || r.calc.rating }));
  return {
    summary: {
      entries: risks.length,
      forValidation: cnt(rows, r => r.validation === 'For validation' && has(r.risk_desc)),
      validatedOrRevised: cnt(rows, r => (r.validation === 'Validated' || r.validation === 'Revised') && has(r.risk_desc)),
      notRated: cnt(risks, r => !r.calc.rating),
      high: cnt(risks, r => r.calc.rating === 'High'),
      severity5: cnt(risks, r => num(r.sev) === 5),
      highNotReported: cnt(live, r => (r.calc.rating === 'High' || num(r.sev) === 5) && !has(r.coh_reported_on)),
      modHighNoRtap: cnt(live, r => (r.calc.rating === 'Moderate' || r.calc.rating === 'High') && !has(r.rtap)),
      openRiskActions: cnt(live, r => openSt(r.rtap_status)),
      overdueRiskActions: cnt(live, r => openAction(r.rtap_target, r.rtap_done_on, r.rtap_status, today)),
      notEffective: cnt(live, r => r.rtap_effect === 'Not effective'),
      pursueNoPlan: cnt(live, r => r.opp_decision === 'Pursue' && !has(r.opp_plan)),
      openOppActions: cnt(live, r => openSt(r.opp_status)),
      overdueOppActions: cnt(live, r => openAction(r.opp_target, r.opp_done_on, r.opp_status, today)),
      oppAchieved: cnt(live, r => r.opp_result === 'Achieved'),
      oppNotAchieved: cnt(live, r => r.opp_result === 'Not achieved'),
      flagged: cnt(rows, r => r.calc.flags.length > 0),
    },
    initial: byRating(risks, 'rating'),
    residual: byRating(risks, 'residualRating'),
    opportunities: opp,
    top10: ranked,
    heat,
    bySource: group('source', ROA_LISTS.source),
    byRiskType: group('risk_type', ROA_LISTS.risk_type),
    flags: ROA_FLAGS.map(f => ({ key: f, count: cnt(rows, r => r.calc.flags.includes(f)) })),
  };
}

/* ---------------- Compliance obligations (AO-04) ---------------- */
export const COMP_STATUS_LABEL = { F: 'Full compliance', P: 'Partial compliance', NC: 'Noncompliance', 'N/A': 'Not applicable' };
export const CATCHUP_STATUS = ['Not started', 'Ongoing', 'Completed'];
export const quarterOf = d => ({ year: Number(d.slice(0, 4)), quarter: Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1 });

/**
 * Flags of one obligation. `o.latest` = latest evaluation {year, quarter, status} or null;
 * `o.roa_comp_status` = compliance status of the linked ROA entry (if linked).
 */
export function obligationFlags(o, today) {
  if (!o.active) return [];
  const f = [];
  const q = quarterOf(today);
  const st = o.latest?.status;
  if (!o.latest || o.latest.year !== q.year || o.latest.quarter !== q.quarter) f.push(`Not yet evaluated for Q${q.quarter} ${q.year}`);
  if ((st === 'P' || st === 'NC') && !has(o.catchup_commit)) f.push('Catch-up plan needed');
  if ((st === 'P' || st === 'NC') && has(o.catchup_commit) && o.catchup_commit < today && o.catchup_status !== 'Completed') f.push('Catch-up plan overdue');
  if (st === 'NC' && !o.sir_action_id) f.push('SIR needed');
  if (st === 'NC' && o.roa_id && o.roa_comp_status !== 'NC') f.push('Linked ROA entry not marked NC');
  return f;
}

/* ---------------- Licenses and permits (AO-04F02) ---------------- */
export const LICENSE_DUE_DAYS_DEFAULT = 30;
/** Renewal must be filed not later than lead_months (default 1) month(s) before expiry (AO-04 Rev 1). */
export const renewalDate = l => has(l.expiry_date) ? addMonths(l.expiry_date, -(num(l.lead_months) ?? 1)) : null;
export const LICENSE_STATUS = ['Valid', 'Renewal due', 'Renewal overdue', 'Filed, awaiting new license', 'Expired', 'Superseded', 'No expiry'];
export function licenseStatus(l, today, dueDays = LICENSE_DUE_DAYS_DEFAULT) {
  if (l.superseded_by) return 'Superseded';
  if (!has(l.expiry_date)) return 'No expiry';
  if (today > l.expiry_date) return 'Expired';
  if (has(l.renewal_filed_on)) return 'Filed, awaiting new license';
  const rd = renewalDate(l);
  if (today > rd) return 'Renewal overdue';
  if (today >= addCalendarDays(rd, -dueDays)) return 'Renewal due';
  return 'Valid';
}
export const LICENSE_ATTENTION = new Set(['Renewal due', 'Renewal overdue', 'Expired']);

/* ---------------- Field specs (for common.clean) ---------------- */
const T = (label, max = 4000) => ({ type: 'text', label, max });
const E = (label, values) => ({ type: 'enum', label, values });
const R5 = label => ({ type: 'int', label, min: 1, max: 5 });
const D = label => ({ type: 'date', label });
export const ROA_SPEC = {
  validation: E('Validation Status', ROA_LISTS.validation), source: E('Source', ROA_LISTS.source), unit: T('Unit/ Process', 120),
  issue: T('Issue'), comp_status: E('Compliance Status', ROA_LISTS.comp_status), existing_controls: T('Existing Controls'),
  risk_type: E('Risk Type', ROA_LISTS.risk_type), causal_factors: T('Causal Factor(s)'), risk_desc: T('Description of Risk'),
  occ: R5('Occurrence'), sev: R5('Severity'), ctl: R5('Control'), basis: E('Basis of Rating', ROA_LISTS.basis), coh_reported_on: D('Date Reported to COH'),
  rtap: T('RTAP'), r_occ: R5('Residual Occurrence'), r_sev: R5('Residual Severity'), r_ctl: R5('Residual Control'), contingency: T('Contingency Plan'),
  risk_owner: T('Risk Owner (position)', 200), owner_section: { type: 'text', label: 'Risk Owner section', max: 20 },
  rtap_target: D('RTAP Target Date'), rtap_status: E('RTAP Status', ROA_LISTS.action_status), rtap_done_on: D('RTAP Date Completed'),
  rtap_effect: E('RTAP Effectiveness', ROA_LISTS.effectiveness),
  opp_desc: T('Description of Opportunity'), opp_scores: { type: 'scores', label: 'Opportunity ratings' },
  opp_decision: E('Management Decision', ROA_LISTS.decision), opp_plan: T('Opportunity Action Plan'), opp_owner: T('Opp. Action Owner (position)', 200),
  opp_target: D('Opp. Target Date'), opp_status: E('Opp. Action Status', ROA_LISTS.action_status), opp_done_on: D('Opp. Date Completed'),
  opp_result: E('Opp. Result', ROA_LISTS.opp_result), remarks: T('Remarks'),
};
/** What a Risk Owner (section head) may change on their own entries (decision 1, Dec 21, 2026). */
export const ROA_OWNER_FIELDS = ['rtap_status', 'rtap_done_on', 'opp_status', 'opp_done_on', 'remarks'];

/** 10 opportunity ratings, each 1-4 or blank; all blank = null. Throws a message string on bad input. */
export function cleanScores(v) {
  if (v == null || v === '') return null;
  if (!Array.isArray(v) || v.length !== 10) throw 'Opportunity ratings must be a list of 10 values.';
  const s = v.map(x => (x === '' || x == null ? null : Number(x)));
  if (s.some(x => x != null && (!Number.isInteger(x) || x < 1 || x > 4))) throw 'Each opportunity rating must be 1 to 4.';
  return s.every(x => x == null) ? null : s;
}

export const OBLIGATION_SPEC = {
  law: { ...T('Law/ regulation', 500), required: true }, requirement: T('Specific requirements'), accountability: T('Accountability', 300),
  section_code: { type: 'text', label: 'Section', max: 20 }, origin: E('Origin', ['Statutory/ regulatory', 'Interested party', 'Other']),
  remarks: T('Remarks'), active: { type: 'bool', label: 'Active' }, roa_id: { type: 'uuid', label: 'Related ROA entry' },
  catchup_resources: T('Resources'), catchup_department: T('Department', 200), catchup_function: T('Function responsible', 200),
  catchup_commit: D('Commit date'), catchup_status: E('Catch-up status', CATCHUP_STATUS), catchup_remarks: T('Catch-up remarks'),
};
export const EVALUATION_SPEC = {
  status: { ...E('Status', ROA_LISTS.comp_status), required: true }, details: T('Details of compliance'),
  evaluated_on: { ...D('Date evaluated'), required: true },
};
export const LICENSE_SPEC = {
  license_no: T('Permit/ license no.', 100), title: { ...T('Title', 300), required: true }, agency: T('Issuing agency', 200),
  section_code: { type: 'text', label: 'Section', max: 20 }, obligation_id: { type: 'uuid', label: 'Compliance obligation' },
  date_issued: D('Date issued'), expiry_date: D('Expiry date'), lead_months: { type: 'int', label: 'File renewal (months before expiry)', min: 1, max: 24 },
  renewal_filed_on: D('Renewal filed on'), copy_holder: T('Copy holder (position/ office)', 200), copy_issued_on: D('Copy issued on'),
  copy_retrieved_on: D('Copy retrieved on'), remarks: T('Remarks'),
};
