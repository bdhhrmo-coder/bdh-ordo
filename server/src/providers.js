// Provider Register and Performance Evaluation (BDH-ADM-AO-13F01 Rev 0) and the governing procedure BDH-ADM-AO-13.
// Pure functions, same results as the F01 Excel (checked in test/p4calc.test.js against LibreOffice recalculation):
//   Total  = sum of the 5 scores, only when all 5 are given
//   Rating = AO-13 Attachment 1: 13-15 Acceptable, 9-12 Improvement required, 5-8 Not acceptable; a score of 1 anywhere
//            means it cannot be Acceptable
//   Next evaluation = "After each delivery/ period" if critical, else "Annually"
// The system keeps one evaluation per period (decision P3) and flags (decision P2).
import { addCalendarDays, addMonths } from './qms.js';

export const CRITERIA = [
  ['quality', 'Quality/ conformity', ['Rejected items or outputs, or a defect that affected care', 'Minor nonconformities, corrected at once', 'All items or outputs met specifications']],
  ['timeliness', 'Timeliness', ['Delayed, with effect on service', 'Delayed, without effect on service', 'Delivered or performed on time']],
  ['documents', 'Documents', ['Missing or invalid', 'Incomplete but supplied on request', 'Complete (e.g., FDA, certificates, reports)']],
  ['responsiveness', 'Responsiveness', ['Not resolved', 'Resolved, but late', 'Problems resolved within the agreed time']],
  ['safety', 'Safety and regulatory compliance', ['Serious lapse', 'Minor lapse, corrected', 'No issue']],
];
export const KEYS = CRITERIA.map(c => c[0]);
export const RATINGS = ['Acceptable', 'Improvement required', 'Not acceptable'];
export const BELOW = new Set(['Improvement required', 'Not acceptable']);
export const CONTRACT_SOON_DAYS = 30;

const has = v => v !== null && v !== undefined && String(v).trim() !== '';
const scores = e => KEYS.map(k => (has(e?.[k]) ? Number(e[k]) : null));

/** O: total only when all five are given. */
export function evalTotal(e) {
  const s = scores(e);
  return s.some(x => x == null || !Number.isFinite(x)) ? null : s.reduce((a, b) => a + b, 0);
}
/** P: rating as in the Excel (Attachment 1). */
export function evalRating(e) {
  const t = evalTotal(e);
  if (t == null) return null;
  if (Math.min(...scores(e)) === 1) return t >= 9 ? 'Improvement required' : 'Not acceptable';
  return t >= 13 ? 'Acceptable' : t >= 9 ? 'Improvement required' : 'Not acceptable';
}
/** Q: next evaluation text as in the Excel. */
export const nextEvaluationText = p => (!has(p.name) ? null : p.critical ? 'After each delivery/ period' : 'Annually');

export function latestEvaluation(evals = []) {
  return [...evals].sort((a, b) => (a.evaluated_on === b.evaluated_on ? String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) : a.evaluated_on < b.evaluated_on ? -1 : 1)).at(-1) ?? null;
}

/**
 * `p` = provider row (registered_on = date added), `evals` = its evaluations.
 * Flags (P2): Evaluation due = no evaluation in the last 12 months (counted from the date registered if never
 * evaluated); Regulatory documents not valid; Contract ends in 30 days; SIR needed = latest rating below Acceptable
 * and no SIR linked to that evaluation (AO-13 Step 9).
 */
export function providerCalc(p, evals, today) {
  const last = latestEvaluation(evals);
  const inactive = !p.active;
  const evalDue = addMonths(last?.evaluated_on ?? p.registered_on, 12);
  const flags = [];
  if (!inactive) {
    if (evalDue && evalDue < today) flags.push('Evaluation due');
    if (p.reg_docs_valid === 'N') flags.push('Regulatory documents not valid');
    if (has(p.contract_end) && p.contract_end >= today && p.contract_end <= addCalendarDays(today, CONTRACT_SOON_DAYS)) flags.push('Contract ends in 30 days');
    if (last && BELOW.has(last.rating) && !last.sir_action_id) flags.push('SIR needed');
  }
  return { last, rating: last?.rating ?? null, total: last?.total ?? null, lastOn: last?.evaluated_on ?? null, evalDue,
    nextText: nextEvaluationText(p), notYetEvaluated: !last, flags };
}

export function providerSummary(rows) {
  const live = rows.filter(r => r.active);
  const n = s => live.filter(r => r.calc.rating === s).length;
  return {
    providers: live.length, critical: live.filter(r => r.critical).length, acceptable: n('Acceptable'), improve: n('Improvement required'),
    notAcceptable: n('Not acceptable'), notYetEvaluated: live.filter(r => r.calc.notYetEvaluated).length,
    evaluationDue: live.filter(r => r.calc.flags.includes('Evaluation due')).length,
    docsNotValid: live.filter(r => r.calc.flags.includes('Regulatory documents not valid')).length,
    contractSoon: live.filter(r => r.calc.flags.includes('Contract ends in 30 days')).length,
    sirNeeded: live.filter(r => r.calc.flags.includes('SIR needed')).length,
  };
}

const T = (label, max = 2000) => ({ type: 'text', label, max });
export const PROVIDER_SPEC = {
  name: { ...T('Provider name', 200), required: true }, product_service: { ...T('Product or service provided', 300), required: true },
  section_code: T('End-user unit (section)', 10), end_user_unit: T('End-user unit', 100), critical: { type: 'bool', label: 'Critical' },
  contract_no: T('Contract/ PO no.', 100), contract_end: { type: 'date', label: 'Contract end' },
  reg_docs_valid: { type: 'enum', label: 'Regulatory documents valid', values: ['Y', 'N'] }, remarks: T('Remarks'),
};
const S = label => ({ type: 'int', label, min: 1, max: 3, required: true });
export const EVALUATION_SPEC = {
  period: { ...T('Evaluation period', 60), required: true }, evaluated_on: { type: 'date', label: 'Date evaluated', required: true },
  ...Object.fromEntries(CRITERIA.map(([k, label]) => [k, S(label)])),
  problems: T('Problems noted/ action'),
};
