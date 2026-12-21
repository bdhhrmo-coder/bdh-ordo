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
  ? <div className="flex flex-wrap gap-1">{flags.map(f => <Badge key={f} tone={/overdue|COH|SIR|NC/i.test(f) ? 'rose' : 'amber'}>{f}</Badge>)}</div> : null;
export const clip = (s: string, n = 110) => (s.length > n ? s.slice(0, n) + '…' : s);
export const OCC = ['1 Rare', '2 Unlikely', '3 Possible', '4 Likely', '5 Almost certain'];
export const SEV = ['1 Slight', '2 Minor', '3 Serious', '4 Major', '5 Catastrophic'];
export const CTL = ['1 Very effective', '2 Effective', '3 Partially effective', '4 Weak', '5 None']; // A01 Rev 1 Table C
