// Calibration Master List and Schedule (BDH-ADM-AO-14F01 Rev 0) and the governing procedure BDH-ADM-AO-14.
// Pure functions, same results as the F01 Excel (checked in test/p4calc.test.js against LibreOffice recalculation):
//   Next due = EDATE(last calibrated, interval months)
//   Status   = Do not use (result Out of calibration) / No record (no next due) / Overdue / Due in 30 days / Calibrated
//   Header   = calibrated; due + overdue + do not use; "% on time" = calibrated / all items listed
// The system adds a history of calibrations (decision C2) and flags for out-of-calibration follow-up (AO-14 Section 5).
import { addCalendarDays, addMonths } from './qms.js';

export const CAL_LISTS = {
  check: ['Calibration', 'Verification'],
  result: ['Within limits', 'Adjusted, within limits', 'Out of calibration'],
  status: ['Calibrated', 'Due in 30 days', 'Overdue', 'Do not use', 'No record'],
};
export const OUT = 'Out of calibration';
export const DUE_SOON_DAYS = 30;   // F01: J - TODAY() <= 30

const has = v => v !== null && v !== undefined && String(v).trim() !== '';
const num = v => (has(v) ? Number(v) : null);

/** J: next due = EDATE(last, interval). Blank if either is blank. */
export const nextDue = (last, interval) => (has(last) && num(interval) != null ? addMonths(last, num(interval)) : null);

/** K: status as in the Excel. `item` = { equipment, interval_months, last_on, last_result }. */
export function calStatus(item, today) {
  if (!has(item.equipment)) return null;
  if (item.last_result === OUT) return 'Do not use';
  const due = nextDue(item.last_on, item.interval_months);
  if (!due) return 'No record';
  if (due < today) return 'Overdue';
  if (due <= addCalendarDays(today, DUE_SOON_DAYS)) return 'Due in 30 days';
  return 'Calibrated';
}

/** Latest calibration record (by date done, then entry time). */
export function latestRecord(records = []) {
  return [...records].sort((a, b) => (a.done_on === b.done_on ? String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) : a.done_on < b.done_on ? -1 : 1)).at(-1) ?? null;
}

/**
 * Everything the screens need for one equipment item.
 * `eq` = equipment row, `records` = its calibration records (any order).
 * Flags (AO-14 Section 5): "Check effect on earlier results" while the latest record is out of calibration and its
 * action is blank; "SIR needed" when that record says patients could have been affected and no SIR is linked.
 */
export function equipmentCalc(eq, records, today) {
  const last = latestRecord(records);
  const item = { equipment: eq.equipment, interval_months: eq.interval_months, last_on: last?.done_on ?? null, last_result: last?.result ?? null };
  const retired = !!eq.retired_on;
  const status = retired ? 'Retired' : calStatus(item, today);
  const due = nextDue(item.last_on, item.interval_months);
  const flags = [];
  if (!retired && last?.result === OUT) {
    if (!has(last.action)) flags.push('Check effect on earlier results');
    if (last.patients_may_be_affected && !last.sir_action_id) flags.push('SIR needed');
  }
  return { last, lastOn: item.last_on, lastResult: item.last_result, nextDue: due, status,
    daysToDue: due ? Math.round((Date.parse(due) - Date.parse(today)) / 86400000) : null, flags };
}

/** F01 header counts plus the dashboard counts. Retired items are not counted. */
export function calSummary(rows) {
  const live = rows.filter(r => r.calc.status !== 'Retired');
  const n = s => live.filter(r => r.calc.status === s).length;
  const calibrated = n('Calibrated');
  return {
    items: live.length, calibrated, dueSoon: n('Due in 30 days'), overdue: n('Overdue'), doNotUse: n('Do not use'), noRecord: n('No record'),
    dueOverdueDoNotUse: n('Due in 30 days') + n('Overdue') + n('Do not use'),
    // Excel's "% on time" = calibrated / all items listed: really the share calibrated now (shown as "% currently calibrated")
    pctCalibrated: live.length ? Math.round((calibrated / live.length) * 1000) / 10 : null,
    flagged: live.filter(r => r.calc.flags.length).length,
    sirNeeded: live.filter(r => r.calc.flags.includes('SIR needed')).length,
  };
}

const T = (label, max = 2000) => ({ type: 'text', label, max });
export const EQUIPMENT_SPEC = {
  equipment_no: { ...T('Equipment no.', 40), required: true }, equipment: { ...T('Equipment', 200), required: true },
  brand_model: T('Brand/ model', 200), serial_no: T('Serial no.', 100), location: T('Unit/ location', 100),
  section_code: T('Section', 10), clinical_use: { type: 'enum', label: 'Clinical use', values: ['Y', 'N'] },
  check_type: { type: 'enum', label: 'Type of check', values: CAL_LISTS.check },
  interval_months: { type: 'int', label: 'Interval (months)', min: 1, max: 120 }, remarks: T('Remarks'),
};
export const CALIBRATION_SPEC = {
  done_on: { type: 'date', label: 'Date calibrated/ verified', required: true },
  result: { type: 'enum', label: 'Result', values: CAL_LISTS.result, required: true },
  provider: T('Calibrated by (provider)', 200), certificate_no: T('Certificate no.', 100), remarks: T('Remarks'),
};
/** Follow-up of an out-of-calibration result (AO-14 Section 5), filled in later on the same record. */
export const CAL_ACTION_SPEC = {
  action: T('Action taken, incl. effect on earlier results (SIR/ IR no.)'),
  patients_may_be_affected: { type: 'bool', label: 'Earlier results may have affected patients' },
};
