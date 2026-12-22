// Phase 5 calculations: Monitoring of Audit Findings (AO-08F06) and Competence Matrix (AO-15F01). Pure functions, no database.
// The fixtures hold the Excel's own results (LibreOffice recalculation, test/fixtures/make_p5_cases.py).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { areaScores, CLAUSES, DEFAULT_AREAS, findingCalc, findingNo, findingSummary, frequencyFor, summaryMatrix } from '../src/auditFindings.js';
import { competenceBySection, competenceGap, competenceSummary, licenseStatus, parseStaffList, personCalc, refresherDue, requirementCalc, toIsoDate } from '../src/competence.js';

const fx = f => JSON.parse(readFileSync(new URL(`./fixtures/${f}`, import.meta.url)));
const F06 = fx('audit_findings_excel_cases.json'), F01 = fx('competence_excel_cases.json');
const personOf = c => ({ name: c.A ?? '', license_expiry: c.D ?? null, meets_education: c.F, meets_training: c.G, meets_experience: c.H,
  critical_current: c.I, oriented_on: c.J ?? null, refresher_on: c.K ?? null, effectiveness: c.Q ?? null });

describe('Audit findings: same Summary as the F06 Excel', () => {
  test('clause and area lists match the workbook', () => {
    assert.deepEqual(F06.clauses, CLAUSES);
    assert.deepEqual(F06.areas, DEFAULT_AREAS);
  });
  const m = summaryMatrix(F06.findings.map(f => ({ ...f, type: f.type ?? '' })));
  test('every cell (PO excluded; unknown clause or area not counted; blank type counted)', () => assert.deepEqual(m.cells, F06.cells));
  test('row totals (column V) and column totals (row 37)', () => {
    assert.deepEqual(m.rowTotals, F06.rowTotals);
    assert.deepEqual(m.colTotals, F06.colTotals);
    assert.equal(m.total, F06.colTotals.reduce((a, b) => a + b, 0));
  });
});

describe('Audit findings: flags, area score and frequency (AO-08 Policy, Attachments 1-2)', () => {
  const today = '2026-12-22';
  test('overdue only while on-going and past the target date', () => {
    assert.deepEqual(findingCalc({ type: 'OB', status: 'OG', action_taken: 'x', target_date: '2026-12-21' }, today).flags, ['Overdue, escalate']);
    assert.equal(findingCalc({ type: 'OB', status: 'OG', action_taken: 'x', target_date: '2026-12-21' }, today).daysOverdue, 1);
    assert.deepEqual(findingCalc({ type: 'OB', status: 'OG', action_taken: 'x', target_date: today }, today).flags, []);
    assert.deepEqual(findingCalc({ type: 'OB', status: 'E', action_taken: 'x', target_date: '2026-01-01' }, today).flags, []);
    assert.deepEqual(findingCalc({ type: 'OB', status: 'C', action_taken: 'x', target_date: '2026-01-01' }, today).flags, []);
  });
  test('nonconformities need an SIR; positive findings need nothing', () => {
    assert.deepEqual(findingCalc({ type: 'MiNC', status: 'OG', action_taken: 'x' }, today).flags, ['SIR needed']);
    assert.deepEqual(findingCalc({ type: 'MaNC', status: 'OG', action_taken: 'x', sir_action_id: 'u' }, today).flags, []);
    assert.deepEqual(findingCalc({ type: 'MiNC', status: 'C', action_taken: 'x' }, today).flags, [], 'completed: no longer flagged');
    assert.deepEqual(findingCalc({ type: 'OFI', status: 'OG' }, today).flags, ['No action entered']);
    const po = findingCalc({ type: 'PO', status: 'OG' }, today);
    assert.deepEqual(po.flags, []); assert.equal(po.open, false); assert.equal(po.weight, 0);
  });
  test('weights and frequency bands', () => {
    assert.equal(frequencyFor(0), 'At least once a year (may be limited scope)');
    assert.equal(frequencyFor(4), 'At least once a year (may be limited scope)');
    assert.equal(frequencyFor(5), 'Once a year'); assert.equal(frequencyFor(29), 'Once a year');
    assert.equal(frequencyFor(30), 'Twice a year'); assert.equal(frequencyFor(49), 'Twice a year');
    assert.equal(frequencyFor(50), 'Three times a year');
    const f = [['MaNC', '2027-03-01'], ['MiNC', '2027-03-01'], ['OB', '2027-09-01'], ['OFI', '2027-09-01'], ['PO', '2027-09-01'], ['MaNC', '2026-09-01']]
      .map(([type, audit_date]) => ({ type, audit_date, area: 'Laboratory' }));
    const lab = areaScores(f, 2027).find(a => a.area === 'Laboratory');
    assert.deepEqual(lab, { area: 'Laboratory', findings: 5, score: 16, frequency: 'Once a year' });
  });
  test('summary counts and numbering', () => {
    const rows = [{ type: 'MaNC', status: 'OG' }, { type: 'MiNC', status: 'C', sir_action_id: 'u' }, { type: 'PO', status: 'OG' }, { type: 'OB', status: 'E' }]
      .map(r => ({ ...r, calc: findingCalc({ ...r, action_taken: 'x' }, '2026-12-22') }));
    const s = findingSummary(rows);
    assert.equal(s.findings, 4); assert.equal(s.open, 2); assert.equal(s.completed, 1); assert.equal(s.escalated, 1);
    assert.equal(s.sirNeeded, 1); assert.equal(s.positive, 1);
    assert.equal(findingNo(2027, 7), 'AF-2027-007');
  });
});

describe('Competence matrix: same results as the F01 Personnel tab', () => {
  F01.cases.forEach((c, n) => test(`P${n + 1} ${JSON.stringify(c.input)}`, () => {
    const p = personOf(c.input);
    assert.equal(licenseStatus(p, F01.asOf), c.excel.license);
    assert.equal(refresherDue(p), c.excel.refresherDue);
    assert.equal(competenceGap(p, F01.asOf), c.excel.gap);
  }));
});

describe('Competence matrix: flags added by the system', () => {
  const today = '2026-12-22', base = { name: 'Sample', meets_education: 'Y', meets_training: 'Y', meets_experience: 'Y', critical_current: 'Y', oriented_on: '2026-06-01' };
  test('license and refresher', () => {
    assert.deepEqual(personCalc({ ...base, license_expiry: '2026-12-01' }, today).flags, ['License expired', 'Gap, no action yet']); // expired license = gap (Excel)
    assert.deepEqual(personCalc({ ...base, license_expiry: '2027-01-15' }, today).flags, ['License expiring']);
    assert.deepEqual(personCalc({ ...base, oriented_on: '2025-12-21' }, today).flags, ['Refresher overdue']);
    assert.deepEqual(personCalc({ ...base, oriented_on: '2025-12-22' }, today).flags, []);
    assert.equal(personCalc({ ...base, oriented_on: null }, today).awarenessRecorded, false);
  });
  test('gap actions and the 3-month effectiveness check', () => {
    const g = { ...base, meets_training: 'N' };
    assert.deepEqual(personCalc(g, today).flags, ['Gap, no action yet']);
    assert.deepEqual(personCalc({ ...g, action: 'Training', target_date: '2027-01-31' }, today).flags, []);
    assert.deepEqual(personCalc({ ...g, action: 'Training', target_date: '2026-11-30' }, today).flags, ['Past target date']);
    assert.deepEqual(personCalc({ ...g, action: 'Training', target_date: '2026-09-21' }, today).flags, ['Effectiveness check overdue']);
    assert.deepEqual(personCalc({ ...g, action: 'Training', target_date: '2026-09-21', effectiveness: 'Competent' }, today).flags, []);
    assert.deepEqual(personCalc({ ...base, critical_current: 'N', action: 'BLS', target_date: '2027-01-31' }, today).flags, ['Work under supervision']);
  });
  test('inactive people get no flags; summary and by-section counts', () => {
    assert.deepEqual(personCalc({ ...base, active: false, license_expiry: '2026-01-01' }, today).flags, []);
    const rows = [{ ...base, section_code: 'NUR', license_expiry: '2026-01-01' }, { ...base, section_code: 'NUR', meets_training: 'N' },
      { ...base, section_code: 'LAB', oriented_on: null }, { ...base, section_code: 'LAB', active: false, meets_training: 'N' }]
      .map(r => ({ ...r, calc: personCalc(r, today) }));
    const s = competenceSummary(rows);
    assert.equal(s.personnel, 3); assert.equal(s.licenseExpired, 1); assert.equal(s.gapsOpen, 2); assert.equal(s.awarenessNotRecorded, 1); assert.equal(s.actionsLate, 2);
    assert.deepEqual(competenceBySection(rows).map(x => [x.section, x.personnel, x.gapsOpen]), [['LAB', 1, 0], ['NUR', 2, 2]]);
  });
  test('requirements review due after 12 months', () => {
    assert.deepEqual(requirementCalc({ last_reviewed: '2026-01-10' }, today).flags, []);
    assert.deepEqual(requirementCalc({ last_reviewed: '2025-12-21' }, today).flags, ['Review due']);
    assert.deepEqual(requirementCalc({}, today).flags, ['Review due']);
  });
});

describe('Competence matrix: monthly staff list paste (decision C2)', () => {
  test('tab-separated with headers in any order', () => {
    const r = parseStaffList('Name\tEmployee No.\tSection\tPosition\tPRC License Expiry\nSample One\tE-1\tnur\tNurse II\t03/31/2027\nSample Two\tE-2\tADM\tClerk\t');
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.rows, [{ name: 'Sample One', employee_no: 'E-1', section_code: 'NUR', position: 'Nurse II', license_expiry: '2027-03-31' },
      { name: 'Sample Two', employee_no: 'E-2', section_code: 'ADM', position: 'Clerk', license_expiry: null }]);
  });
  test('comma-separated with quotes', () => {
    const r = parseStaffList('Employee No,Name,Position,Unit\nE-3,"Sample, Three",Medical Technologist,LAB');
    assert.equal(r.rows[0].name, 'Sample, Three'); assert.equal(r.hasLicenseColumn, false);
  });
  test('errors: missing columns, duplicates, bad dates', () => {
    assert.match(parseStaffList('Name\tPosition\nA\tB').errors[0], /Columns not found: employee_no, section_code/);
    const r = parseStaffList('Employee No\tName\tPosition\tSection\tLicense expiry\nE-1\tA\tX\tNUR\t\nE-1\tB\tX\tNUR\t\nE-2\tC\tX\tNUR\t31/31/2027\nE-3\t\tX\tNUR\t');
    assert.equal(r.rows.length, 1); assert.equal(r.errors.length, 3);
    assert.equal(toIsoDate('2/29/2027'), undefined); assert.equal(toIsoDate('2/28/27'), '2027-02-28');
  });
});
