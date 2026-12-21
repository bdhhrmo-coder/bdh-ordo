// QMS Phase 2: register formulas. The ROA cases come from the approved Excel (AO-03F03 Rev 1),
// recalculated by LibreOffice (test/fixtures/make_roa_cases.py). Pure functions: no database needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { licenseStatus, obligationFlags, oppScore, renewalDate, roaCalc, roaDashboard, riskRating } from '../src/registers.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/roa_excel_cases.json', import.meta.url)));
const COL = {
  B: 'validation', C: 'source', D: 'unit', E: 'issue', F: 'comp_status', J: 'risk_desc', K: 'occ', L: 'sev', M: 'ctl', Q: 'coh_reported_on',
  R: 'rtap', S: 'r_occ', T: 'r_sev', U: 'r_ctl', X: 'contingency', Z: 'rtap_target', AA: 'rtap_status', AB: 'rtap_done_on', AC: 'rtap_effect',
  AE: 'opp_desc', AR: 'opp_decision', AS: 'opp_plan', AU: 'opp_target', AV: 'opp_status', AW: 'opp_done_on',
};
const OPP = ['AF', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AO'];
export const fromExcel = input => {
  const r = {};
  for (const [k, v] of Object.entries(input)) if (COL[k]) r[COL[k]] = v;
  if (OPP.some(c => c in input)) r.opp_scores = OPP.map(c => input[c] ?? null);
  return r;
};

describe('ROA formulas match the approved Excel (F03 Rev 1)', () => {
  fx.cases.forEach((c, i) => test(`case ${i + 1}: ${JSON.stringify(c.input)}`, () => {
    const got = roaCalc(fromExcel(c.input), fx.today);
    const e = c.excel;
    assert.equal(got.rs, e.rs, 'RS'); assert.equal(got.rating, e.rating, 'Risk Rating');
    assert.equal(got.residualRs, e.residualRs, 'Residual RS'); assert.equal(got.residualRating, e.residualRating, 'Residual Rating');
    assert.equal(got.os, e.os, 'OS'); assert.equal(got.oppRating, e.oppRating, 'Opportunity Rating');
    assert.deepEqual(got.flags.map(f => f.toLowerCase()), e.flags.map(f => f.toLowerCase()), 'Flags');
  }));
});

describe('ROA formula edge cases', () => {
  test('rating boundaries 27 / 28 / 64 / 65 and Severity 5', () => {
    assert.equal(riskRating(27, 3), 'Low'); assert.equal(riskRating(28, 2), 'Moderate');
    assert.equal(riskRating(64, 4), 'Moderate'); assert.equal(riskRating(65, 1), 'High');
    assert.equal(riskRating(5, 5), 'Moderate'); assert.equal(riskRating(null, 5), null);
    assert.equal(riskRating(null, null, 'NC'), 'High');
  });
  test('OS needs all ten ratings', () => {
    assert.equal(oppScore([1, 1, 1, 1, 1, 1, 1, 1, 1, 1]), 30);
    assert.equal(oppScore([1, 1, 1, 1, 1, 1, 1, 1, 1]), null);
    assert.equal(oppScore(null), null);
  });
});

describe('ROA dashboard (Dashboard sheet)', () => {
  const today = fx.today;
  const rows = fx.cases.map((c, i) => {
    const r = { id: String(i), ref_no: `RO-${String(i + 1).padStart(3, '0')}`, ...fromExcel(c.input) };
    r.calc = roaCalc(r, today);
    return r;
  });
  const d = roaDashboard(rows, today);
  test('summary counts follow the Excel COUNTIFS (dropped and opportunity-only rows left out)', () => {
    const risks = rows.filter(r => r.validation !== 'Dropped' && r.risk_desc);
    assert.equal(d.summary.entries, risks.length);
    assert.equal(d.summary.high, risks.filter(r => r.calc.rating === 'High').length);
    assert.equal(d.initial.High + d.initial.Moderate + d.initial.Low + d.summary.notRated, d.summary.entries);
    assert.equal(d.heat.flatMap(h => h.cells).reduce((a, b) => a + b, 0), risks.filter(r => r.occ && r.sev).length);
    assert.equal(d.summary.overdueRiskActions, 1);
    assert.equal(d.summary.overdueOppActions, 1);
  });
  test('top 10 ranks by residual score, else initial score; dropped rows never ranked', () => {
    assert.ok(d.top10.length <= 10);
    assert.ok(!d.top10.some(t => rows.find(r => r.id === t.id).validation === 'Dropped'));
    for (let i = 1; i < d.top10.length; i++) assert.ok(d.top10[i - 1].score >= d.top10[i].score);
    const res = rows.find(r => r.calc.residualRs === 5 && r.calc.rs === 125);
    assert.equal(d.top10.find(t => t.id === res.id)?.score ?? 5, 5);
  });
});

describe('Compliance flags', () => {
  const today = '2026-11-20';
  const base = { active: true, catchup_commit: null, catchup_status: null, sir_action_id: null, roa_id: null };
  test('not evaluated this quarter', () => {
    assert.deepEqual(obligationFlags({ ...base, latest: null }, today), ['Not yet evaluated for Q4 2026']);
    assert.deepEqual(obligationFlags({ ...base, latest: { year: 2026, quarter: 3, status: 'F' } }, today), ['Not yet evaluated for Q4 2026']);
    assert.deepEqual(obligationFlags({ ...base, latest: { year: 2026, quarter: 4, status: 'F' } }, today), []);
  });
  test('P and NC need a catch-up plan; NC needs an SIR and a matching ROA entry', () => {
    const q4 = s => ({ year: 2026, quarter: 4, status: s });
    assert.deepEqual(obligationFlags({ ...base, latest: q4('P') }, today), ['Catch-up plan needed']);
    assert.deepEqual(obligationFlags({ ...base, latest: q4('NC'), roa_id: 'x', roa_comp_status: 'P' }, today), ['Catch-up plan needed', 'SIR needed', 'Linked ROA entry not marked NC']);
    assert.deepEqual(obligationFlags({ ...base, latest: q4('NC'), catchup_commit: '2026-11-01', catchup_status: 'Ongoing', sir_action_id: 'a', roa_id: 'x', roa_comp_status: 'NC' }, today), ['Catch-up plan overdue']);
    assert.deepEqual(obligationFlags({ ...base, latest: q4('NC'), catchup_commit: '2026-11-01', catchup_status: 'Completed', sir_action_id: 'a' }, today), []);
  });
  test('inactive obligations have no flags', () => assert.deepEqual(obligationFlags({ ...base, active: false, latest: null }, today), []));
});

describe('License status (renewal 1 month before expiry)', () => {
  const l = { expiry_date: '2027-03-31' };
  test('renewal date', () => {
    assert.equal(renewalDate(l), '2027-02-28');
    assert.equal(renewalDate({ ...l, lead_months: 3 }), '2026-12-31');
    assert.equal(renewalDate({}), null);
  });
  test('status at each boundary', () => {
    assert.equal(licenseStatus(l, '2027-01-28'), 'Valid');
    assert.equal(licenseStatus(l, '2027-01-29'), 'Renewal due'); // 30 days before Feb 28
    assert.equal(licenseStatus(l, '2027-02-28'), 'Renewal due');
    assert.equal(licenseStatus(l, '2027-03-01'), 'Renewal overdue');
    assert.equal(licenseStatus({ ...l, renewal_filed_on: '2027-03-02' }, '2027-03-10'), 'Filed, awaiting new license');
    assert.equal(licenseStatus(l, '2027-03-31'), 'Renewal overdue');
    assert.equal(licenseStatus(l, '2027-04-01'), 'Expired');
    assert.equal(licenseStatus({ ...l, renewal_filed_on: '2027-03-02' }, '2027-04-01'), 'Expired');
    assert.equal(licenseStatus({ ...l, superseded_by: 'n' }, '2027-04-01'), 'Superseded');
    assert.equal(licenseStatus({}, '2027-04-01'), 'No expiry');
    assert.equal(licenseStatus(l, '2027-01-15', 45), 'Renewal due');
  });
});
