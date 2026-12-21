// Phase 3 calculations: KPI Monitoring (AO-12F01) and Incident Log (AO-10F02). Pure functions, no database.
// The fixtures hold the Excel's own results (LibreOffice recalculation, test/fixtures/make_p3_cases.py).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { excelTrendFlag, kpiCalc, kpiDashboard, kpiStatus, latestResult, missingResults, quartersBelow, resultDue, reviewReasons } from '../src/kpi.js';
import { incidentCalc, incidentSummary, reviewDue, reviewLevel, SUGGESTED_SEVERITY } from '../src/incidents.js';

const fx = f => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));
const KPI = fx('kpi_excel_cases.json'), INC = fx('incident_excel_cases.json');
const kpiOf = c => ({ kpi: c.C ?? '', better: c.H ?? 'Higher', target: c.I ?? null, q1: c.K ?? null, q2: c.L ?? null, q3: c.M ?? null, q4: c.N ?? null });
const incOf = c => ({ received_on: c.B ?? null, occurred_on: c.C ?? null, person: c.E, category: c.F, harm: c.H, severity: c.I ?? null,
  sentinel: c.J === 'Yes', sir_no: c.M ?? '', status: c.P, closed_on: c.Q ?? null });
const NOHOL = new Set();

describe('KPI Monitoring: same results as the F01 Excel', () => {
  KPI.cases.forEach((c, n) => test(`K${n + 1} ${JSON.stringify(c.input)}`, () => {
    const k = kpiOf(c.input);
    assert.equal(latestResult(k), c.excel.latest);
    assert.equal(kpiStatus(k), c.excel.status);
    assert.equal(quartersBelow(k), c.excel.quartersBelow);
    assert.equal(excelTrendFlag(k), c.excel.trend);
  }));
});

describe('KPI: review needed (AO-12 Section 5, decision K3) and other flags', () => {
  const H = (...q) => ({ kpi: 'x', better: 'Higher', target: 90, q1: q[0] ?? null, q2: q[1] ?? null, q3: q[2] ?? null, q4: q[3] ?? null });
  test('two consecutive periods below target', () => {
    assert.deepEqual(reviewReasons(H(85, 86)), ['Two consecutive periods below target']);
    assert.deepEqual(reviewReasons(H(85, 95, 80)), [], 'Excel flags this one (2 of 3 below); AO-12 does not (not consecutive)');
    assert.deepEqual(reviewReasons(H(85, null, 80)), [], 'a blank quarter breaks the run');
  });
  test('worsening over three periods, even when the target is met', () => {
    assert.deepEqual(reviewReasons(H(99, 97, 95)), ['Worsening over three periods']);
    assert.deepEqual(reviewReasons(H(89, 88, 87)), ['Two consecutive periods below target', 'Worsening over three periods']);
    assert.deepEqual(reviewReasons(H(95, 95, 94)), [], 'equal is not worsening');
    const L = { kpi: 'x', better: 'Lower', target: 5, q1: 1, q2: 2, q3: 3 };
    assert.deepEqual(reviewReasons(L), ['Worsening over three periods']);
  });
  test('previous year carries over into Q1', () => {
    assert.deepEqual(reviewReasons(H(85), H(null, null, null, 80)), ['Two consecutive periods below target']);
    assert.deepEqual(reviewReasons(H(85), null), []);
  });
  test('result due 10 working days after the quarter; Result not entered by frequency', () => {
    assert.equal(resultDue(2027, 1), '2027-04-14');
    const k = { kpi: 'x', better: 'Higher', target: 90, year: 2027, frequency: 'Quarterly', q1: null, q2: 95 };
    assert.deepEqual(missingResults(k, '2027-04-14'), []);
    assert.deepEqual(missingResults(k, '2027-04-15'), [1]);
    assert.deepEqual(missingResults({ ...k, frequency: 'Semestral' }, '2027-12-31'), []);
    assert.deepEqual(missingResults({ ...k, frequency: 'Annual', q2: null }, '2028-01-20'), [4]);
    assert.deepEqual(missingResults({ ...k, active: false }, '2027-12-31'), []);
  });
  test('explanation needed, SIR needed', () => {
    const base = { kpi: 'x', better: 'Higher', target: 90, year: 2027, frequency: 'Annual', q4: 80 };
    assert.deepEqual(kpiCalc(base, '2027-12-31').flags, ['Explanation needed']);
    assert.deepEqual(kpiCalc({ ...base, explanation: 'Staff shortage; hiring requested' }, '2027-12-31').flags, []);
    assert.deepEqual(kpiCalc({ ...base, explanation: 'e', system_cause: true }, '2027-12-31').flags, ['SIR needed']);
    assert.deepEqual(kpiCalc({ ...base, explanation: 'e', system_cause: true, sir_action_id: 'a' }, '2027-12-31').flags, []);
  });
  test('dashboard counts', () => {
    const rows = [{ kpi: 'a', better: 'Higher', target: 90, q1: 95, direction: 'Excellence in Healthcare Service Delivery', section_code: 'LAB' },
      { kpi: 'b', better: 'Higher', target: 90, q1: 80, direction: 'Excellence in Healthcare Service Delivery', section_code: 'LAB' },
      { kpi: 'c', better: 'Lower', target: 5, direction: 'Excellence in Healthcare Service Delivery', section_code: 'NUR' },
      { kpi: 'd', better: 'Lower', target: 5, q1: 9, active: false }]
      .map(r => ({ ...r, year: 2027, calc: kpiCalc({ ...r, year: 2027 }, '2027-02-01') }));
    const d = kpiDashboard(rows);
    assert.deepEqual([d.summary.total, d.summary.met, d.summary.below, d.summary.noData], [3, 1, 1, 1]);
    assert.equal(d.byDirection[0].total, 3);
    assert.deepEqual(d.bySection.map(s => s.key), ['LAB', 'NUR']);
  });
});

describe('Incident Log: same results as the F02 Excel', () => {
  INC.cases.forEach((c, n) => test(`I${n + 1} ${c.input.F} ${c.input.H}`, () => {
    const i = incOf(c.input);
    const calc = incidentCalc(i, INC.today, NOHOL);
    assert.equal(calc.reviewLevel, c.excel.reviewLevel);
    assert.equal(calc.reviewDue, c.excel.reviewDue);
    assert.equal(calc.daysOpen, c.excel.daysOpen);
    assert.deepEqual(calc.flags, c.excel.flags);
  }));
  test('Summary sheet for the year', () => {
    const rows = INC.cases.map(c => { const i = incOf(c.input); return { ...i, calc: incidentCalc(i, INC.today, NOHOL) }; });
    const s = incidentSummary(rows, INC.year, INC.today);
    for (const r of s.byCategory) assert.deepEqual(r.months, INC.summary.byCategory[r.key], r.key);
    for (const r of s.byHarm) assert.deepEqual(r.months, INC.summary.byHarm[r.key], r.key);
    for (const r of s.byPerson) assert.deepEqual(r.months, INC.summary.byPerson[r.key], r.key);
    assert.deepEqual(s.status, INC.summary.status);
    assert.ok(s.last12.length > 0);
  });
});

describe('Incident Log: system additions', () => {
  test('unit review due skips Ordo holidays (the Excel does not)', () => {
    const i = { received_on: '2027-01-04', severity: 3 };
    assert.equal(reviewDue(i), '2027-01-13');
    assert.equal(reviewDue(i, new Set(['2027-01-05'])), '2027-01-14');
  });
  test('sentinel without severity is RCA; no severity and not sentinel is blank', () => {
    assert.equal(reviewLevel({ received_on: '2027-01-04', sentinel: true }), 'RCA (PSC)');
    assert.equal(reviewLevel({ received_on: '2027-01-04', sentinel: false }), null);
  });
  test('suggested severity from harm level (AO-10 Section 5)', () => {
    assert.deepEqual(SUGGESTED_SEVERITY, { Death: 5, Severe: 4, Moderate: 3, Mild: 2, 'No harm': 1, 'Near miss': 1 });
  });
  test('a linked SIR in the tracker clears SIR needed', () => {
    const i = { received_on: '2027-01-04', severity: 4, status: 'Open', sir_action_id: 'x' };
    assert.deepEqual(incidentCalc(i, '2027-01-05').flags, []);
  });
});
