// QMS Monitoring: shared types, status badges and small pieces (server: routes/qms.js, rules: docs/QMS.md).
import { Badge, type Tone } from '../../components/ui';
import { fmtTs } from '../../lib/format';
import type { Me } from '../../lib/types';
import { FAINT, INK, MUTED } from '../../lib/ui';

export type LineStatus = 'Not applicable' | 'Verified' | 'Returned' | 'Submitted' | 'Overdue' | 'Due soon' | 'Pending';
export interface Line {
  id: string; requirement_id: string; year: number; period: string; period_label: string; section_code: string | null; section_name: string | null;
  due_date: string; due_moved: boolean; due_move_reason: string; done_on: string | null; record_ref: string; remarks: string;
  recorded_by: string | null; recorded_by_name: string | null; recorded_at: string | null;
  verify_result: 'Verified' | 'Returned' | null; verify_remark: string; verified_by: string | null; verified_by_name: string | null; verified_at: string | null;
  not_applicable: boolean; na_reason: string;
  code: string; manual: string; clause: string; title: string; record_form: string; responsible: string; frequency: string; per_section: boolean;
  owner_user_id: string | null; owner_name: string | null;
  status: LineStatus; open: boolean; late: boolean; accountable: string | null; accountable_section: string | null;
  keys: Keys;
  history?: History[];
}
export interface History { ts: string; username: string; role: string; action: string; prev: Record<string, unknown> | null; next: Record<string, unknown> | null; details: string; }

export type Kind = 'SIR' | 'MR action' | 'Change review' | 'Other';
export const KINDS: Kind[] = ['SIR', 'MR action', 'Change review', 'Other'];
export interface Action {
  id: string; ref_no: string; kind: Kind; sir_no: string | null; source: string; source_ref: string; classification: 'Minor' | 'Major' | 'Sentinel' | null;
  title: string; description: string; section_code: string | null; section_name: string | null; responsible_user_id: string | null; responsible_name: string | null;
  verifier_user_id: string | null; verifier_name: string | null; issued_by: string; detected_on: string | null; issued_on: string | null;
  correction: string; root_cause: string; corrective_action: string; rca_done_on: string | null; committed_date: string | null; extension_reason: string;
  completed_on: string | null; completed_by: string | null; impl_result: string | null; impl_verified_on: string | null; impl_verified_by_name: string | null;
  eff_result: string | null; eff_verified_on: string | null; eff_verified_by_name: string | null; verify_remarks: string;
  reissue_of: string | null; reissue_of_ref: string | null; reissued_as: string | null; cancelled: boolean; cancel_reason: string | null;
  created_by_name: string; created_at: string;
  escalation_count: number; escalations_awaiting: number; last_escalation: string | null;
  issue_due: string | null; rca_due: string | null; action_due: string | null; impl_check_due: string | null; eff_from: string | null; eff_due: string | null;
  stage: string; open: boolean; next_due: string | null; flags: string[]; overdue: boolean;
  history?: History[];
  escalations?: Escalation[];
}

export interface Requirement {
  id: string; code: string; manual: string; clause: string; title: string; record_form: string; responsible: string;
  owner_user_id: string | null; owner_name: string | null; per_section: boolean; sections: string[] | null;
  frequency: 'Monthly' | 'Quarterly' | 'Semestral' | 'Yearly'; due_rule: 'end' | 'fixed'; due_wd: number; due_month: number | null; due_day: number | null;
  notes: string; active: boolean; due_confirmed: boolean; due_confirmed_at: string | null; due_confirmed_by_name: string | null;
}

/** QMS manual titles (BDH-ADM-AO-xx). Short = for screens; full = official title, used in tooltips and the printed report. */
export const MANUALS: Record<string, { short: string; full: string }> = {
  'AO-00': { short: 'Quality Manual', full: 'Quality Manual' },
  'AO-01': { short: 'Policy Manual', full: 'Policy Manual' },
  'AO-02': { short: 'Documented Information', full: 'Control of Documented Information' },
  'AO-03': { short: 'Risks and Opportunities', full: 'Risks and Opportunities Assessment' },
  'AO-04': { short: 'Compliance Obligations', full: 'Identification, Access, Updating and Evaluation of Compliance Obligations' },
  'AO-05': { short: 'Competence and Awareness', full: 'Competence and Awareness' },
  'AO-06': { short: 'Management of Change', full: 'Management of Change' },
  'AO-07': { short: 'Communication', full: 'Internal and External Communication' },
  'AO-08': { short: 'Internal Quality Audit', full: 'Internal Quality Audit' },
  'AO-09': { short: 'Nonconformity and Corrective Action', full: 'Nonconformity and Corrective Action' },
  'AO-10': { short: 'Incident Reporting and Learning', full: 'Incident Reporting and Learning System' },
  'AO-11': { short: 'Management Review', full: 'Management Review' },
  'AO-12': { short: 'Monitoring and Measurement', full: 'Monitoring, Measurement, Analysis and Evaluation' },
  'AO-13': { short: 'External Providers', full: 'Control of Externally Provided Products and Services' },
  'AO-14': { short: 'Calibration', full: 'Calibration of Monitoring and Measuring Equipment' },
};
/** "AO-03 Risks and Opportunities"; unknown codes are shown as typed. */
export const manualName = (code: string, full = false) => { const m = MANUALS[code]; return m ? `${code} ${full ? m.full : m.short}` : code; };
export const manualFull = (code: string) => MANUALS[code] ? `BDH-ADM-${code} ${MANUALS[code].full}` : code;

export type KeyName = 'manual' | 'section' | 'role' | 'person';
export type Keys = Record<KeyName, string>;
export const KEY_LABEL: Record<KeyName, string> = { manual: 'QMS manual', section: 'Section', role: 'Responsible role', person: 'Responsible individual' };
export interface Escalation { id: string; level: number; escalated_to: string; escalated_at: string; remarks: string; initiated_by_name: string;
  response: string | null; response_on: string | null; response_recorded_by_name: string | null; response_recorded_at: string | null; }
export interface Counted { key: string; count: number; }
export interface Rate { due: number; onTime: number; late: number; overdue: number; pct: number | null; }
export interface RegistersSummary {
  asOf: string;
  roa: { entries: number; forValidation: number; high: number; moderate: number; low: number; flagged: number; overdueActions: number; opportunitiesPursued: number };
  compliance: { quarter: string; active: number; F: number; P: number; NC: number; NA: number; notEvaluated: number; catchupOverdue: number; sirNeeded: number };
  licenses: { current: number; due: number; overdue: number; filed: number; expired: number };
  // definitions 1.3 (absent in older reports). Incidents: counts only (decision I2).
  kpi?: { total: number; met: number; below: number; noData: number; reviewNeeded: number; missing: number };
  incidents?: { open: number; reviewOverdue: number; sentinelThisYear: number; rcaThisYear: number; thisYear: number };
  // definitions 1.4 (absent in older reports)
  calibration?: { items: number; calibrated: number; dueSoon: number; overdue: number; doNotUse: number; noRecord: number; pctCalibrated: number | null; flagged: number; sirNeeded: number };
  providers?: { providers: number; critical: number; acceptable: number; improve: number; notAcceptable: number; notYetEvaluated: number; evaluationDue: number; docsNotValid: number; sirNeeded: number };
  findings?: { findings: number; major: number; minor: number; observations: number; ofi: number; positive: number; open: number; completed: number; escalated: number; overdue: number; sirNeeded: number;
    areaScores: { area: string; findings: number; score: number; frequency: string }[] };
  competence?: { personnel: number; licenseExpired: number; licenseExpiring: number; gapsOpen: number; gapsClosed: number; supervision: number; refresherOverdue: number; awarenessNotRecorded: number; actionsLate: number;
    bySection: { section: string; personnel: number; licenseExpired: number; licenseExpiring: number; gapsOpen: number; refresherOverdue: number }[] };
}
export interface Summary {
  today: string; year: number; quarter: number | null; from: string; to: string; scheduleExists: boolean;
  schedule: Rate & { dueSoon: number; overdueAll: number; awaitingVerification: number;
    byManual: (Rate & { key: string; open: number })[]; bySection: (Rate & { key: string; open: number })[];
    overdueList: { id: string; code: string; manual: string; title: string; period_label: string; due_date: string; accountable: string | null; status: string }[] };
  actions: { open: number; overdue: number; sirOpen: number; closedInRange: number; byStage: { stage: string; count: number }[];
    openList: { id: string; ref_no: string; kind: Kind; sir_no: string | null; title: string; section_name: string | null; responsible_name: string | null; stage: string; next_due: string | null; flags: string[]; overdue: boolean }[] };
  definitionsVersion: string;
  period: Rate & { breakdowns: Record<KeyName, (Rate & { key: string; open: number })[]> };
  current: { overdue: number; dueSoon: number; awaitingVerification: number; returned: number; actionsOpen: number; actionsOverdue: number; escalationsAwaitingResponse: number;
    roaFlagged?: number; obligationsNC?: number; licensesAttention?: number; // definitions 1.2 (absent in 1.1 reports)
    kpiBelow?: number; kpiReview?: number; incidentsOpen?: number; incidentReviewsOverdue?: number; // definitions 1.3
    calAttention?: number; providersBelow?: number; // definitions 1.4
    findingsOpen?: number; findingsOverdue?: number; competenceAttention?: number; // definitions 1.5
    overdueList: { id: string; code: string; manual: string; title: string; period_label: string; due_date: string; accountable: string | null; status: string; keys: Keys }[];
    overdueActions: { id: string; ref_no: string; kind: Kind; sir_no: string | null; title: string; section_name: string | null; responsible_name: string | null; stage: string; next_due: string | null; flags: string[] }[] };
  registers?: RegistersSummary; // definitions 1.2
  trend: { month: string; due: number; onTime: number; notDoneByMonthEnd: number; pct: number | null }[];
  actionAnalytics: { open: number; byStage: Counted[]; bySource: Counted[]; byClassification: Counted[]; byKind: Counted[]; aging: Counted[];
    closedInRange: number; closedOnTime: number; closedWithDue: number; closedOnTimePct: number | null };
}

export const MANAGERS = ['admin', 'qms'] as const;
export const RECORDERS = ['admin', 'qms', 'hrmo'] as const;
export const isManager = (me: Me | null) => !!me && (MANAGERS as readonly string[]).includes(me.role);
export const isRecorder = (me: Me | null) => !!me && (RECORDERS as readonly string[]).includes(me.role);
export const canRecordLine = (me: Me | null, l: Line) => isRecorder(me) ||
  (!!me && me.role === 'owner' && ((!!l.section_code && l.section_code === me.section_code) || l.owner_user_id === me.id));
export const isMineAction = (me: Me | null, a: Action) => !!me && ((!!a.section_code && a.section_code === me.section_code) || a.responsible_user_id === me.id);

const LINE_TONE: Record<LineStatus, Tone> = {
  'Not applicable': 'gray', Verified: 'green', Returned: 'rose', Submitted: 'blue', Overdue: 'rose', 'Due soon': 'amber', Pending: 'gray'
};
export const LINE_HINT: Record<LineStatus, string> = {
  Pending: 'Not yet due', 'Due soon': 'Due within the warning period', Overdue: 'Past the due date, nothing recorded',
  Submitted: 'Recorded, waiting for the QMS Coordinator to verify', Returned: 'Record returned: correct and record again',
  Verified: 'Checked by the QMS Coordinator', 'Not applicable': 'Does not apply this period'
};
export const LineBadge = ({ s, late }: { s: LineStatus; late?: boolean }) =>
  <span className="inline-flex gap-1 flex-wrap"><Badge tone={LINE_TONE[s]}>{s}</Badge>{late && s !== 'Overdue' && <Badge tone="amber">Late</Badge>}</span>;

export function StageBadge({ stage, overdue }: { stage: string; overdue?: boolean }) {
  const tone: Tone = overdue ? 'rose' : stage.startsWith('Closed – not') ? 'rose' : stage.startsWith('Closed') ? 'green' : stage === 'Cancelled' ? 'gray' : stage.startsWith('For') ? 'blue' : 'amber';
  return <Badge tone={tone}>{stage}</Badge>;
}

/** Group key '—' = requirements owned by a QMS role, not by one section. */
export const AGE_BUCKETS = ['0–30 days', '31–60 days', '61–90 days', 'Over 90 days'];
/** Age in days of an open action (from detection, else from entry). */
export const actionAge = (a: { detected_on: string | null; created_at: string }, today: string) => {
  const c = new Date(a.created_at);
  const from = a.detected_on ?? `${c.getFullYear()}-${String(c.getMonth() + 1).padStart(2, '0')}-${String(c.getDate()).padStart(2, '0')}`;
  const [y1, m1, d1] = from.split('-').map(Number), [y2, m2, d2] = today.split('-').map(Number);
  return Math.round((new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime()) / 86400000);
};
export const ageBucket = (d: number) => d <= 30 ? AGE_BUCKETS[0] : d <= 60 ? AGE_BUCKETS[1] : d <= 90 ? AGE_BUCKETS[2] : AGE_BUCKETS[3];
export const monthLabel = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('en-PH', { month: 'short', year: '2-digit' });
export const groupLabel = (k: string) => k === '—' ? 'Hospital-wide (QMS roles)' : k;
export const pctTone = (p: number | null) => p == null ? '' : p >= 90 ? 'text-brand dark:text-pebble' : p >= 75 ? 'text-amber-700 dark:text-amber-400' : 'text-rose-700 dark:text-rose-400';
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function dueRuleText(q: Requirement) {
  if (q.due_rule === 'fixed') return `Every ${MONTHS[(q.due_month ?? 1) - 1]} ${q.due_day ?? '(last day)'}`;
  return q.due_wd ? `${q.due_wd} working days after the ${q.frequency === 'Yearly' ? 'year' : 'period'}` : `By the end of the ${q.frequency === 'Yearly' ? 'year' : 'period'}`;
}

const ACTION_LABEL: Record<string, string> = {
  QMS_LINE_RECORDED: 'Recorded as done', QMS_LINE_CORRECTED: 'Record corrected', QMS_LINE_VERIFIED: 'Verified', QMS_LINE_RETURNED: 'Returned',
  QMS_LINE_NOT_APPLICABLE: 'Marked not applicable', QMS_LINE_REOPENED: 'Applies again', QMS_LINE_DUE_MOVED: 'Due date moved',
  QMS_ACTION_CREATED: 'Opened', QMS_ACTION_UPDATED: 'Updated', QMS_ACTION_EXTENDED: 'Committed date extended',
  QMS_ACTION_IMPLEMENTATION_CHECKED: 'Implementation checked', QMS_ACTION_EFFECTIVENESS_CHECKED: 'Effectiveness checked', QMS_ACTION_CANCELLED: 'Cancelled',
  QMS_ACTION_ESCALATED: 'Escalation recorded', QMS_ESCALATION_RESPONSE: 'Management response recorded'
};
const short = (v: unknown) => v == null || v === '' ? '—' : String(v).length > 60 ? String(v).slice(0, 60) + '…' : String(v);
export function HistoryList({ rows }: { rows?: History[] }) {
  if (!rows?.length) return <p className={`text-sm ${MUTED}`}>No changes yet.</p>;
  return (
    <ol className="space-y-2.5">
      {rows.map((h, i) => (
        <li key={i} className="text-sm">
          <div className={INK}><b>{ACTION_LABEL[h.action] ?? h.action}</b> <span className={`text-xs ${FAINT}`}>· {h.username} · {fmtTs(h.ts)}</span></div>
          {h.next && <div className={`text-xs ${MUTED}`}>{Object.entries(h.next).filter(([k]) => !k.endsWith('_id')).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${h.prev && k in h.prev ? `${short(h.prev[k])} → ` : ''}${short(v)}`).join(' · ')}</div>}
          {h.details && <div className={`text-xs ${MUTED}`}>“{h.details}”</div>}
        </li>
      ))}
    </ol>
  );
}

/** Label/value pair for drawers. */
export const Info = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0"><div className={`text-[11px] uppercase tracking-wide ${FAINT}`}>{label}</div><div className={`text-sm ${INK} break-words`}>{children || '—'}</div></div>
);
