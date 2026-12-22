// Shared types and small parts for the QMS registers (Phase 2): ROA Register, Compliance, Licenses.
import { Badge, type Tone } from '../../components/ui';
import type { History } from './qmsBits';

export interface RoaCalc { rs: number | null; rating: Rating | null; residualRs: number | null; residualRating: Rating | null; os: number | null;
  oppRating: 'Excellent' | 'Fair' | 'Poor' | null; flags: string[]; rankScore: number | null; }
export type Rating = 'High' | 'Moderate' | 'Low';
export interface Roa {
  id: string; ref_no: string; validation: string; source: string | null; unit: string; issue: string; comp_status: string | null;
  existing_controls: string; risk_type: string; causal_factors: string; risk_desc: string; occ: number | null; sev: number | null; ctl: number | null;
  basis: string | null; coh_reported_on: string | null; rtap: string; r_occ: number | null; r_sev: number | null; r_ctl: number | null; contingency: string;
  risk_owner: string; owner_section: string | null; owner_section_name: string | null; rtap_target: string | null; rtap_status: string | null;
  rtap_done_on: string | null; rtap_effect: string | null; opp_desc: string; opp_scores: (number | null)[] | null; opp_decision: string | null;
  opp_plan: string; opp_owner: string; opp_target: string | null; opp_status: string | null; opp_done_on: string | null; opp_result: string | null;
  remarks: string; sir_action_id: string | null; sir_ref: string | null; created_at: string; updated_at: string | null; updated_by_name: string | null;
  calc: RoaCalc; editable?: string[]; history?: History[];
}
export interface RoaLists { validation: string[]; source: string[]; risk_type: string[]; comp_status: string[]; basis: string[]; action_status: string[];
  effectiveness: string[]; decision: string[]; opp_result: string[]; }
export interface ByRating { High: number; Moderate: number; Low: number; }
export interface RoaDash {
  summary: Record<string, number>; initial: ByRating; residual: ByRating; opportunities: { key: string; count: number; pursue: number }[];
  top10: { id: string; ref_no: string; risk_desc: string; score: number; rating: Rating }[]; heat: { occ: number; cells: number[] }[];
  bySource: (ByRating & { key: string; total: number; unrated: number })[]; byRiskType: (ByRating & { key: string; total: number; unrated: number })[];
  flags: { key: string; count: number }[];
}
export interface RoaList { today: string; rows: Roa[]; dashboard: RoaDash; units: string[]; lists: RoaLists; indicators: [string, string, number][];
  canCreate: boolean; ownerFields: string[]; canApprove: boolean; canLinkSir: boolean; }
export interface RoaVersion { id: string; version: number; as_of: string; approved_on: string; note: string; recorded_at: string; recorded_by_name: string; entries: number; }

export interface Evaluation { id: string; year: number; quarter: number; status: string; details: string; evaluated_on: string; recorded_by_name: string; recorded_at: string; }
export interface Obligation {
  id: string; seq: number; law: string; requirement: string; accountability: string; section_code: string | null; section_name: string | null;
  origin: string; remarks: string; active: boolean; roa_id: string | null; roa_ref: string | null; roa_comp_status: string | null;
  sir_action_id: string | null; sir_ref: string | null; catchup_resources: string; catchup_department: string; catchup_function: string;
  catchup_commit: string | null; catchup_status: string | null; catchup_remarks: string;
  latest: { year: number; quarter: number; status: string; details: string; evaluated_on: string; by: string } | null; flags: string[];
  evaluations?: Evaluation[]; licenses?: { id: string; license_no: string; title: string; expiry_date: string | null; superseded_by: string | null }[];
  editable?: boolean; history?: History[];
}
export interface ObligationList { today: string; quarter: { year: number; quarter: number }; rows: Obligation[]; canEdit: boolean; canLinkSir: boolean;
  summary: { active: number; F: number; P: number; NC: number; NA: number; notEvaluated: number; flagged: number }; }

export type LicenseStatus = 'Valid' | 'Renewal due' | 'Renewal overdue' | 'Filed, awaiting new license' | 'Expired' | 'Superseded' | 'No expiry';
export interface License {
  id: string; license_no: string; title: string; agency: string; section_code: string | null; section_name: string | null; obligation_id: string | null;
  obligation_law: string | null; date_issued: string | null; expiry_date: string | null; lead_months: number; renewal_filed_on: string | null;
  previous_id: string | null; previous_no: string | null; superseded_by: string | null; superseded_by_no: string | null; copy_holder: string;
  copy_issued_on: string | null; copy_retrieved_on: string | null; remarks: string; renewal_date: string | null; status: LicenseStatus;
  editable?: boolean; history?: History[];
}
export interface LicenseList { today: string; rows: License[]; canEdit: boolean; dueDays: number;
  summary: { current: number; valid: number; due: number; overdue: number; filed: number; expired: number; noExpiry: number; attention: number }; }

export const RATING_TONE: Record<string, Tone> = { High: 'rose', Moderate: 'amber', Low: 'green', Excellent: 'green', Fair: 'amber', Poor: 'gray' };
export const RatingBadge = ({ r, title }: { r: string | null | undefined; title?: string }) =>
  r ? <span title={title}><Badge tone={RATING_TONE[r] ?? 'gray'}>{r}</Badge></span> : <span className="text-xs text-slate-500 dark:text-slate-400">Not rated</span>;
export const COMP_TONE: Record<string, Tone> = { F: 'green', P: 'amber', NC: 'rose', 'N/A': 'gray' };
export const COMP_LABEL: Record<string, string> = { F: 'Full compliance', P: 'Partial compliance', NC: 'Noncompliance', 'N/A': 'Not applicable' };
export const LICENSE_TONE: Record<LicenseStatus, Tone> = { Valid: 'green', 'Renewal due': 'amber', 'Renewal overdue': 'rose', 'Filed, awaiting new license': 'blue',
  Expired: 'rose', Superseded: 'gray', 'No expiry': 'gray' };
export const Flags = ({ flags }: { flags: string[] }) => flags.length
  ? <div className="flex flex-wrap gap-1">{flags.map(f => <Badge key={f} tone={/overdue|COH|SIR|NC|expired|supervision|escalate/i.test(f) ? 'rose' : 'amber'}>{f}</Badge>)}</div> : null;
export const clip = (s: string, n = 110) => (s.length > n ? s.slice(0, n) + '…' : s);
export const OCC = ['1 Rare', '2 Unlikely', '3 Possible', '4 Likely', '5 Almost certain'];
export const SEV = ['1 Slight', '2 Minor', '3 Serious', '4 Major', '5 Catastrophic'];
export const CTL = ['1 Very effective', '2 Effective', '3 Partially effective', '4 Weak', '5 None']; // A01 Rev 1 Table C

/* ---------------- Phase 3: KPI Monitoring (AO-12F01) and Incident Log (AO-10F02) ---------------- */
export type KpiStatus = 'Met' | 'Below target' | 'No data' | 'No target';
export interface KpiCalc { latest: number | null; status: KpiStatus | null; quartersBelow: number | null; excelTrend: string | null; reviewReasons: string[]; missing: number[]; flags: string[]; }
export interface Kpi {
  id: string; year: number; seq: number; direction: string | null; kpi: string; definition: string; data_source: string; unit: string; section_code: string | null;
  section_name: string | null; owner_position: string; better: 'Higher' | 'Lower'; target: number | null; frequency: string;
  q1: number | null; q2: number | null; q3: number | null; q4: number | null; explanation: string; system_cause: boolean; sir_action_id: string | null; sir_ref: string | null;
  active: boolean; remarks: string; prev_id: string | null; updated_at: string | null; updated_by_name: string | null; calc: KpiCalc;
  approved_on?: string | null; editable?: string[]; history?: History[];
}
export interface KpiGroup { key: string; total: number; met: number; below: number; noData: number; }
export interface KpiList {
  today: string; year: number; years: { year: number; approved_on: string | null; n: number }[]; approved_on: string | null; rows: Kpi[];
  dashboard: { summary: Record<string, number>; byDirection: KpiGroup[]; bySection: KpiGroup[] };
  lists: { direction: string[]; better: string[]; frequency: string[] }; canManage: boolean; ownerFields: string[]; canLinkSir: boolean;
}
export const KPI_TONE: Record<string, Tone> = { Met: 'green', 'Below target': 'rose', 'No data': 'gray', 'No target': 'gray' };
export const KpiBadge = ({ s }: { s: string | null }) => s ? <Badge tone={KPI_TONE[s] ?? 'gray'}>{s}</Badge> : null;
export const fmtNum = (v: number | null | undefined) => (v == null ? '' : Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));

export interface IncidentCalc { reviewLevel: string | null; reviewDue: string | null; daysOpen: number | null; flags: string[]; suggestedSeverity: number | null; }
export interface Incident {
  id: string; ir_no: string; received_on: string; occurred_on: string | null; unit: string; person: string | null; category: string | null; description: string;
  harm: string | null; severity: number | null; sentinel: boolean; sir_no: string; sir_action_id: string | null; sir_ref: string | null; external: string | null;
  disclosed: string | null; status: string; closed_on: string | null; roa_ref: string; remarks: string; updated_at: string | null; updated_by_name: string | null;
  calc: IncidentCalc; editable?: boolean; history?: History[];
}
export interface MonthRow { key: string; months: number[]; total: number; }
export interface IncidentSummary {
  year: number; byCategory: MonthRow[]; categoryTotal: number[]; byHarm: MonthRow[]; harmTotal: number[]; byPerson: MonthRow[]; personTotal: number[];
  status: { open: number; reviewOverdue: number; sentinel: number; rca: number }; last12: { key: string; count: number }[]; last12From: string;
}
export interface IncidentList {
  today: string; year: number; rows: Incident[]; summary: IncidentSummary; canEdit: boolean; units: string[];
  lists: { person: string[]; category: string[]; harm: string[]; external: string[]; disclosed: string[]; status: string[] };
}
export const INC_STATUS_TONE: Record<string, Tone> = { Open: 'amber', 'Under review': 'blue', 'Actions ongoing': 'blue', Closed: 'green' };

/* ---------------- Phase 4: Calibration (AO-14F01) and Providers (AO-13F01) ---------------- */
export type CalStatus = 'Calibrated' | 'Due in 30 days' | 'Overdue' | 'Do not use' | 'No record' | 'Retired';
export interface CalRecord {
  id: string; equipment_id: string; done_on: string; result: string; provider: string; certificate_no: string; remarks: string; action: string;
  patients_may_be_affected: boolean; sir_action_id: string | null; sir_ref: string | null; recorded_by_name: string | null; created_at: string;
}
export interface Equipment {
  id: string; equipment_no: string; equipment: string; brand_model: string; serial_no: string; location: string; section_code: string | null; section_name: string | null;
  clinical_use: 'Y' | 'N' | null; check_type: string | null; interval_months: number | null; remarks: string; retired_on: string | null; retired_reason: string;
  calc: { last: CalRecord | null; lastOn: string | null; lastResult: string | null; nextDue: string | null; status: CalStatus; daysToDue: number | null; flags: string[] };
  records?: CalRecord[]; canEdit?: boolean; canRecord?: boolean; history?: History[];
}
export interface CalSummary { items: number; calibrated: number; dueSoon: number; overdue: number; doNotUse: number; noRecord: number; dueOverdueDoNotUse: number; pctCalibrated: number | null; flagged: number; sirNeeded: number; }
export interface EquipmentList { today: string; rows: Equipment[]; summary: CalSummary; lists: { check: string[]; result: string[]; status: string[] }; canManage: boolean; canLinkSir: boolean; }
export const CAL_TONE: Record<CalStatus, Tone> = { Calibrated: 'green', 'Due in 30 days': 'amber', Overdue: 'rose', 'Do not use': 'rose', 'No record': 'gray', Retired: 'gray' };

export interface ProviderEval {
  id: string; provider_id: string; period: string; evaluated_on: string; quality: number; timeliness: number; documents: number; responsiveness: number; safety: number;
  problems: string; sir_action_id: string | null; sir_ref: string | null; evaluated_by_name: string | null; total: number | null; rating: string | null;
}
export interface Provider {
  id: string; name: string; product_service: string; section_code: string | null; section_name: string | null; end_user_unit: string; critical: boolean;
  contract_no: string; contract_end: string | null; reg_docs_valid: 'Y' | 'N' | null; remarks: string; registered_on: string; active: boolean;
  calc: { last: ProviderEval | null; rating: string | null; total: number | null; lastOn: string | null; evalDue: string | null; nextText: string | null; notYetEvaluated: boolean; flags: string[] };
  evaluations?: ProviderEval[]; canEdit?: boolean; canEvaluate?: boolean; history?: History[];
}
export interface ProviderSummary { providers: number; critical: number; acceptable: number; improve: number; notAcceptable: number; notYetEvaluated: number; evaluationDue: number; docsNotValid: number; contractSoon: number; sirNeeded: number; }
export interface ProviderList { today: string; rows: Provider[]; summary: ProviderSummary; criteria: [string, string, string[]][]; canManage: boolean; canLinkSir: boolean; }
export const PROV_RATING_TONE: Record<string, Tone> = { Acceptable: 'green', 'Improvement required': 'amber', 'Not acceptable': 'rose' };
/** Same rule as the server and the F01 Excel (AO-13 Attachment 1), for the live preview on the evaluation form. */
export function previewRating(s: (number | null)[]): { total: number | null; rating: string | null } {
  if (s.some(x => x == null)) return { total: null, rating: null };
  const v = s as number[]; const t = v.reduce((a, b) => a + b, 0);
  if (Math.min(...v) === 1) return { total: t, rating: t >= 9 ? 'Improvement required' : 'Not acceptable' };
  return { total: t, rating: t >= 13 ? 'Acceptable' : t >= 9 ? 'Improvement required' : 'Not acceptable' };
}

/* ---------------- Phase 5: Audit findings (AO-08F06) and Competence matrix (AO-15F01) ---------------- */
export type FindingType = 'PO' | 'MaNC' | 'MiNC' | 'OB' | 'OFI';
export interface Finding {
  id: string; finding_no: string; audit_title: string; audit_date: string; auditors: string; statement: string; type: FindingType; clause: string; area: string;
  section_code: string; section_name: string | null; action_taken: string; target_date: string | null; status: 'OG' | 'C' | 'E'; verified_by: string | null;
  verified_by_name: string | null; verified_on: string | null; remarks: string; sir_action_id: string | null; sir_ref: string | null;
  calc: { weight: number; open: boolean; daysOverdue: number | null; flags: string[] };
  canEdit?: boolean; canAct?: boolean; canVerify?: boolean; canLinkSir?: boolean; history?: History[];
}
export interface FindingSummary { findings: number; major: number; minor: number; observations: number; ofi: number; positive: number; open: number; completed: number; escalated: number; overdue: number; sirNeeded: number; }
export interface AreaScore { area: string; findings: number; score: number; frequency: string; }
export interface FindingList {
  today: string; year: number; years: number[]; rows: Finding[]; summary: FindingSummary; areaScores: AreaScore[];
  matrix: { clauses: string[]; areas: string[]; cells: number[][]; rowTotals: number[]; colTotals: number[]; total: number };
  lists: { types: FindingType[]; typeLabel: Record<string, string>; statusLabel: Record<string, string>; clauses: string[]; areas: string[] };
  canRecord: boolean; canLinkSir: boolean;
}
export const TYPE_TONE: Record<FindingType, Tone> = { PO: 'green', MaNC: 'rose', MiNC: 'amber', OB: 'blue', OFI: 'gray' };
export const FSTATUS_TONE: Record<string, Tone> = { OG: 'amber', C: 'green', E: 'rose' };

export type YN = 'Y' | 'N' | null;
export interface PersonCalc { license: string; refresherDue: string | null; gap: string; awarenessRecorded: boolean; flags: string[]; }
export interface Person {
  id: string; employee_no: string; name: string; position: string; section_code: string; section_name: string | null; license_expiry: string | null;
  meets_education: YN; meets_training: YN; meets_experience: YN; critical_current: YN; oriented_on: string | null; refresher_on: string | null;
  gap_description: string; action: string; target_date: string | null; effectiveness: 'Competent' | 'Not yet' | null; checked_on: string | null;
  checked_by_name: string | null; active: boolean; calc: PersonCalc;
  requirement?: CompRequirement | null; canEdit?: boolean; canAssess?: boolean;
  history?: { changed_at: string; how: string; prev: Record<string, unknown> | null; next: Record<string, unknown> | null; changed_by_name: string }[];
}
export interface CompRequirement {
  id: string; position: string; section_code: string; section_name: string | null; education: string; license: string; training: string; critical: string;
  refresh_months: number | null; experience: string; last_reviewed: string | null; active: boolean; calc: { reviewDue: string | null; flags: string[] };
}
export interface CompSummary { personnel: number; licenseExpired: number; licenseExpiring: number; gapsOpen: number; gapsClosed: number; supervision: number; refresherOverdue: number; awarenessNotRecorded: number; actionsLate: number; }
export interface CompBySection { section: string; personnel: number; licenseExpired: number; licenseExpiring: number; gapsOpen: number; refresherOverdue: number; }
export interface CompetenceList {
  today: string; summary: CompSummary; bySection: CompBySection[]; requirements: CompRequirement[]; requirementsReviewDue: number;
  canManage: boolean; canEditRequirements: boolean; seesNames: boolean; rows?: Person[];
}
export const LIC_STATUS_TONE: Record<string, Tone> = { Valid: 'green', Expiring: 'amber', Expired: 'rose', 'N/A': 'gray' };
export const GAP_TONE: Record<string, Tone> = { No: 'green', Yes: 'rose', Closed: 'blue' };
