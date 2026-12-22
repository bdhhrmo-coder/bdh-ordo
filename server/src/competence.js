// Competence Matrix (BDH-ADM-AO-15F01 Rev 0, to be recoded AO-05F01) and the governing procedure Competence and Awareness.
// Pure functions, same results as the F01 Excel Personnel tab (checked in test/p5calc.test.js against LibreOffice):
//   License status   = no expiry: N/A; expiry before today: Expired; within 90 days: Expiring; else Valid
//   Refresher due    = latest of orientation date and last awareness refresher, plus 365 days
//   Competence gap?  = any of education/ training/ experience/ critical competencies = N, or license Expired:
//                      Closed if the effectiveness result is Competent, otherwise Yes; else No
// Added by the system (plan): flags for license, overdue refresher, gap actions and the 3-month effectiveness check,
// and Review due on position requirements not reviewed in 12 months.
import { addCalendarDays, addMonths } from './qms.js';

export const LICENSE_SOON_DAYS = 90;
export const YN = ['Y', 'N'];
export const EFFECT = ['Competent', 'Not yet'];
const has = v => v !== null && v !== undefined && String(v).trim() !== '';
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/** E: license status. */
export function licenseStatus(p, today) {
  if (!has(p.name)) return '';
  if (!has(p.license_expiry)) return 'N/A';
  if (p.license_expiry < today) return 'Expired';
  return days(p.license_expiry, today) <= LICENSE_SOON_DAYS ? 'Expiring' : 'Valid';
}
/** L: refresher due. */
export function refresherDue(p) {
  if (!has(p.name) || (!has(p.oriented_on) && !has(p.refresher_on))) return null;
  const last = [p.oriented_on, p.refresher_on].filter(has).sort().at(-1);
  return addCalendarDays(last, 365);
}
/** M: competence gap. */
export function competenceGap(p, today) {
  if (!has(p.name)) return '';
  const lic = licenseStatus(p, today);
  const short = ['meets_education', 'meets_training', 'meets_experience', 'critical_current'].some(k => p[k] === 'N') || lic === 'Expired';
  if (!short) return 'No';
  return p.effectiveness === 'Competent' ? 'Closed' : 'Yes';
}

/** Everything the register shows for one person. Inactive people get no flags. */
export function personCalc(p, today) {
  const license = licenseStatus(p, today), due = refresherDue(p), gap = competenceGap(p, today);
  const flags = [];
  if (p.active !== false) {
    if (license === 'Expired') flags.push('License expired');
    if (license === 'Expiring') flags.push('License expiring');
    if (due && due < today) flags.push('Refresher overdue');
    if (gap === 'Yes') {
      if (p.critical_current === 'N') flags.push('Work under supervision');
      if (!has(p.action)) flags.push('Gap, no action yet');
      else if (has(p.target_date) && p.target_date < today) {
        flags.push(addMonths(p.target_date, 3) < today ? 'Effectiveness check overdue' : 'Past target date');
      }
    }
  }
  return { license, refresherDue: due, gap, awarenessRecorded: has(p.oriented_on) || has(p.refresher_on), flags };
}

/** Requirements tab: reviewed every year (AO-15 Policy). */
export const requirementCalc = (r, today) => {
  const due = has(r.last_reviewed) ? addMonths(r.last_reviewed, 12) : null;
  return { reviewDue: due, flags: !due || due < today ? ['Review due'] : [] };
};

export function competenceSummary(rows) {
  const live = rows.filter(r => r.active !== false);
  const f = s => live.filter(r => r.calc.flags.includes(s)).length;
  return {
    personnel: live.length,
    licenseExpired: f('License expired'), licenseExpiring: f('License expiring'),
    gapsOpen: live.filter(r => r.calc.gap === 'Yes').length, gapsClosed: live.filter(r => r.calc.gap === 'Closed').length,
    supervision: f('Work under supervision'), refresherOverdue: f('Refresher overdue'),
    awarenessNotRecorded: live.filter(r => !r.calc.awarenessRecorded).length,
    actionsLate: f('Past target date') + f('Effectiveness check overdue') + f('Gap, no action yet'),
  };
}

/** Counts by section, for people who may not see names (decision C1). */
export function competenceBySection(rows) {
  const out = {};
  for (const r of rows.filter(x => x.active !== false)) {
    const s = (out[r.section_code ?? '—'] ??= { section: r.section_code ?? '—', personnel: 0, licenseExpired: 0, licenseExpiring: 0, gapsOpen: 0, refresherOverdue: 0 });
    s.personnel++;
    if (r.calc.license === 'Expired') s.licenseExpired++;
    if (r.calc.license === 'Expiring') s.licenseExpiring++;
    if (r.calc.gap === 'Yes') s.gapsOpen++;
    if (r.calc.flags.includes('Refresher overdue')) s.refresherOverdue++;
  }
  return Object.values(out).sort((a, b) => a.section.localeCompare(b.section));
}

/**
 * Monthly staff list (decision C2): rows pasted from the Kaagapay Excel export, tab- or comma-separated, first line =
 * headers. Columns found by name: Employee No., Name, Position, Section (Ordo section code), License expiry.
 * Returns the parsed rows and the errors; matching to existing records is done by the route.
 */
const HEAD = {
  employee_no: /^(employee\s*(no|number|id)\.?|emp\.?\s*no\.?|id\s*no\.?)$/i,
  name: /^(name|full\s*name|employee\s*name)$/i,
  position: /^(position|position\s*title|designation)$/i,
  section_code: /^(section|section\s*code|unit|office)$/i,
  license_expiry: /^(license\s*expiry|prc\s*license\s*expiry|license\s*valid\s*until|license\s*expiration)(\s*\(.*\))?$/i,
};
function splitLine(line, sep) {
  if (sep === '\t') return line.split('\t').map(s => s.trim());
  const out = []; let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim()); return out;
}
export function toIsoDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) { m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/); if (m) m = [m[0], m[3].length === 2 ? `20${m[3]}` : m[3], m[1], m[2]]; }
  if (!m) return undefined;
  const iso = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? undefined : iso;
}
export function parseStaffList(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter(l => l.trim() !== '');
  if (!lines.length) return { rows: [], errors: ['Nothing was pasted.'] };
  const sep = lines[0].includes('\t') ? '\t' : ',';
  const heads = splitLine(lines[0], sep);
  const col = {};
  for (const [k, re] of Object.entries(HEAD)) { const i = heads.findIndex(h => re.test(h)); if (i >= 0) col[k] = i; }
  const missing = ['employee_no', 'name', 'position', 'section_code'].filter(k => col[k] === undefined);
  if (missing.length) return { rows: [], errors: [`Columns not found: ${missing.join(', ')}. The first line must hold the column names.`] };
  const rows = [], errors = [], seen = new Set();
  lines.slice(1).forEach((line, i) => {
    const c = splitLine(line, sep), at = `Line ${i + 2}`;
    const r = Object.fromEntries(Object.entries(col).map(([k, j]) => [k, (c[j] ?? '').trim()]));
    if (!r.employee_no || !r.name) { errors.push(`${at}: employee no. and name are required.`); return; }
    if (seen.has(r.employee_no)) { errors.push(`${at}: employee no. ${r.employee_no} appears twice.`); return; }
    seen.add(r.employee_no);
    r.section_code = r.section_code.toUpperCase();
    const exp = col.license_expiry === undefined ? null : toIsoDate(r.license_expiry);
    if (exp === undefined) { errors.push(`${at}: license expiry "${r.license_expiry}" is not a date (use mm/dd/yyyy or yyyy-mm-dd).`); return; }
    r.license_expiry = exp;
    rows.push(r);
  });
  return { rows, errors, hasLicenseColumn: col.license_expiry !== undefined };
}

const T = (label, max = 2000) => ({ type: 'text', label, max });
const yn = label => ({ type: 'enum', label, values: YN });
export const REQUIREMENT_SPEC = {
  position: { ...T('Position', 150), required: true }, section_code: { type: 'text', label: 'Unit', max: 10, required: true },
  education: T('Education (CSC qualification standard)'), license: T('License required', 300),
  training: T('Required training/ certifications'), critical: T('Critical competencies (patient safety)'),
  refresh_months: { type: 'int', label: 'Refresh interval (months)', min: 1, max: 120 }, experience: T('Experience', 500),
  last_reviewed: { type: 'date', label: 'Last reviewed' },
};
// Section heads assess their own staff; HRMU may also enter these (decision C1).
export const ASSESS_SPEC = {
  meets_education: yn('Meets education?'), meets_training: yn('Meets training?'), meets_experience: yn('Meets experience?'),
  critical_current: yn('Critical competencies current?'), gap_description: T('Gap description'),
  action: T('Action (training, coaching, supervised practice, reassignment)'), target_date: { type: 'date', label: 'Target date' },
  effectiveness: { type: 'enum', label: 'Effectiveness result', values: EFFECT }, checked_on: { type: 'date', label: 'Date checked' },
};
// HRMU only.
export const PERSON_SPEC = {
  employee_no: { ...T('Employee No.', 30), required: true }, name: { ...T('Name', 150), required: true },
  position: { ...T('Position', 150), required: true }, section_code: { type: 'text', label: 'Unit', max: 10, required: true },
  license_expiry: { type: 'date', label: 'License expiry' }, oriented_on: { type: 'date', label: 'Orientation date' },
  refresher_on: { type: 'date', label: 'Last awareness refresher' },
};
