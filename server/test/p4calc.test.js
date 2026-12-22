// Phase 4 calculations: Calibration Master List (AO-14F01) and Provider Register (AO-13F01). Pure functions, no database.
// The fixtures hold the Excel's own results (LibreOffice recalculation, test/fixtures/make_p4_cases.py).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { calStatus, calSummary, equipmentCalc, latestRecord, nextDue } from '../src/calibration.js';
import { evalRating, evalTotal, nextEvaluationText, providerCalc, providerSummary } from '../src/providers.js';

const fx = f => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));
const CAL = fx('calibration_excel_cases.json'), PROV = fx('provider_excel_cases.json');
const itemOf = c => ({ equipment: c.B ?? '', interval_months: c.H ?? null, last_on: c.I ?? null, last_result: c.L ?? null });
const evalOf = c => ({ quality: c.J, timeliness: c.K, documents: c.L, responsiveness: c.M, safety: c.N });

describe('Calibration: same results as the F01 Excel', () => {
  CAL.cases.forEach((c, n) => test(`C${n + 1} ${JSON.stringify(c.input)}`, () => {
    const it = itemOf(c.input);
    assert.equal(nextDue(it.last_on, it.interval_months), c.excel.nextDue);
    assert.equal(calStatus(it, CAL.asOf), c.excel.status);
  }));
  test('header counts and "% on time" (= share calibrated now)', () => {
    const rows = CAL.cases.filter(c => c.input.B).map(c => ({ calc: { status: calStatus(itemOf(c.input), CAL.asOf), flags: [] } }));
    const s = calSummary(rows);
    assert.equal(s.calibrated, CAL.header.calibrated);
    assert.equal(s.dueOverdueDoNotUse, CAL.header.dueOverdueDoNotUse);
    assert.equal(s.pctCalibrated, Math.round(CAL.header.pct * 1000) / 10);
  });
});

describe('Calibration: history, retired items and out-of-calibration flags (AO-14 Section 5)', () => {
  const eq = { equipment: 'Scale', interval_months: 12 };
  const today = '2026-12-22';
  test('the latest record counts', () => {
    const recs = [{ done_on: '2026-03-01', result: 'Out of calibration' }, { done_on: '2026-03-10', result: 'Adjusted, within limits' }];
    assert.equal(latestRecord(recs).done_on, '2026-03-10');
    const c = equipmentCalc(eq, recs, today);
    assert.equal(c.status, 'Calibrated'); assert.equal(c.nextDue, '2027-03-10'); assert.deepEqual(c.flags, []);
  });
  test('out of calibration: Do not use, check the effect, then SIR', () => {
    let c = equipmentCalc(eq, [{ done_on: '2026-12-01', result: 'Out of calibration', action: '' }], today);
    assert.equal(c.status, 'Do not use'); assert.deepEqual(c.flags, ['Check effect on earlier results']);
    c = equipmentCalc(eq, [{ done_on: '2026-12-01', result: 'Out of calibration', action: 'Results of 3 days rechecked', patients_may_be_affected: true }], today);
    assert.deepEqual(c.flags, ['SIR needed']);
    c = equipmentCalc(eq, [{ done_on: '2026-12-01', result: 'Out of calibration', action: 'Checked', patients_may_be_affected: true, sir_action_id: 'x' }], today);
    assert.deepEqual(c.flags, []);
  });
  test('no record, retired', () => {
    assert.equal(equipmentCalc(eq, [], today).status, 'No record');
    const r = equipmentCalc({ ...eq, retired_on: '2026-06-01' }, [{ done_on: '2026-12-01', result: 'Out of calibration' }], today);
    assert.equal(r.status, 'Retired'); assert.deepEqual(r.flags, []);
    assert.equal(calSummary([{ calc: r }]).items, 0);
  });
});

describe('Providers: same results as the F01 Excel (AO-13 Attachment 1)', () => {
  PROV.cases.forEach((c, n) => test(`P${n + 1} ${JSON.stringify(c.input)}`, () => {
    const e = evalOf(c.input);
    assert.equal(evalTotal(e), c.excel.total);
    assert.equal(evalRating(e), c.excel.rating);
    assert.equal(nextEvaluationText({ name: c.input.B ?? '', critical: c.input.E === 'Y' }), c.excel.next);
  }));
  test('header counts', () => {
    const rows = PROV.cases.filter(c => c.input.B).map(c => ({ active: true, critical: false, calc: { rating: evalRating(evalOf(c.input)), flags: [], notYetEvaluated: false } }));
    const s = providerSummary(rows);
    assert.deepEqual([s.acceptable, s.improve, s.notAcceptable], [PROV.header.acceptable, PROV.header.improve, PROV.header.notAcceptable]);
  });
});

describe('Providers: flags (decision P2)', () => {
  const today = '2026-12-22';
  const p = { name: 'X', active: true, critical: false, registered_on: '2026-01-05', reg_docs_valid: true, contract_end: null };
  test('evaluation due 12 months after the last evaluation, or after registration if never evaluated', () => {
    assert.deepEqual(providerCalc(p, [], today).flags, []);
    assert.deepEqual(providerCalc({ ...p, registered_on: '2025-12-01' }, [], today).flags, ['Evaluation due']);
    assert.deepEqual(providerCalc({ ...p, registered_on: '2024-01-01' }, [{ evaluated_on: '2026-01-10', rating: 'Acceptable' }], today).flags, []);
    assert.deepEqual(providerCalc(p, [{ evaluated_on: '2025-12-21', rating: 'Acceptable' }], today).flags, ['Evaluation due']);
  });
  test('documents not valid, contract ending, SIR needed', () => {
    const c = providerCalc({ ...p, reg_docs_valid: false, contract_end: '2027-01-15' }, [{ evaluated_on: '2026-12-01', rating: 'Improvement required' }], today);
    assert.deepEqual(c.flags, ['Regulatory documents not valid', 'Contract ends in 30 days', 'SIR needed']);
    assert.deepEqual(providerCalc(p, [{ evaluated_on: '2026-12-01', rating: 'Not acceptable', sir_action_id: 'x' }], today).flags, []);
    assert.deepEqual(providerCalc({ ...p, contract_end: '2026-12-01' }, [], today).flags, [], 'an ended contract is not flagged');
  });
  test('inactive providers are not flagged or counted', () => {
    const c = providerCalc({ ...p, active: false, reg_docs_valid: false }, [], today);
    assert.deepEqual(c.flags, []);
    assert.equal(providerSummary([{ active: false, calc: c }]).providers, 0);
  });
});
