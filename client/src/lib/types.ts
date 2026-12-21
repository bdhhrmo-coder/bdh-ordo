// Shapes returned by the API (server/src/routes/*.js).
export type Role = 'admin' | 'hrmo' | 'pacd' | 'viewer' | 'lead' | 'qms' | 'owner';
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrator (HRMU)', hrmo: 'HRMU encoder', pacd: 'Public Assistance (encode only)', viewer: 'AO / COH (view only)', lead: 'Project Lead',
  qms: 'QMS Coordinator', owner: 'Section head / focal person'
};

export interface Me { id: string; username: string; full_name: string; position: string; role: Role; section_code: string | null; must_change_password: boolean; }

export type DocStatus = 'Received' | 'In Progress' | 'For Signature' | 'For Release' | 'Released' | 'Returned' | 'Closed' | 'Void';
export const DOC_STATUSES: DocStatus[] = ['Received', 'In Progress', 'For Signature', 'For Release', 'Released', 'Returned', 'Closed'];
export const TRANSACTION_TYPES = ['Communication', 'Request', 'Complaint', 'General'] as const;
export const CLASSIFICATIONS = ['Simple', 'Complex', 'Highly Technical'] as const;

export interface Doc {
  id: string; control_no: string; direction: 'IN' | 'OUT' | 'INT'; doc_type: string; date_received: string; received_on: string;
  date_of_document: string | null; subject: string; sender: string; addressee: string; office_code: string | null;
  transaction_type: string | null; classification: string | null; clock_start: string | null; ack_due: string | null;
  acknowledged_on: string | null; deadline: string | null; status: DocStatus; action_taken: string; released_on: string | null;
  referred: boolean; referred_to: string; referral_date: string | null; endorsement_no: string | null; confidential: boolean;
  remarks: string; void_reason: string | null; created_by_name: string; updated_by_name: string | null; updated_at: string | null;
  is_open: boolean; overdue: boolean; due_soon: boolean; wd_left: number | null; ack_overdue: boolean; met_deadline: boolean | null;
  masked?: boolean;
  history?: AuditRow[];
}

export interface AuditRow { id?: string; ts: string; username: string; role: string; action: string; entity?: string; target?: string; prev: Record<string, unknown> | null; next: Record<string, unknown> | null; details: string; ip?: string; }

export type ProjectStatus = 'Approved' | 'Ongoing' | 'On Hold' | 'Completed' | 'Closed' | 'Cancelled';
export type Health = 'On Track' | 'At Risk' | 'Delayed' | 'Not Updated' | '—';
export interface Milestone { id: string; name: string; target_date: string; actual_date: string | null; status: 'Pending' | 'Achieved' | 'Missed'; weight: number; }
export interface Task { id: string; title: string; workstream: string; assignee: string; due_date: string; status: 'Not Started' | 'In Progress' | 'Blocked' | 'Completed' | 'Cancelled'; weight: number; completed_on: string | null; }
export interface ProjectUpdate { id: string; rag: 'On Track' | 'At Risk' | 'Blocked'; summary: string; next_steps: string; author: string; created_at: string; }
export interface Project {
  id: string; code: string; title: string; category: string; description: string; objectives: string; owner_section: string | null;
  lead_user_id: string | null; lead_name: string | null; sponsor: string; approval_ref: string; start_date: string; target_date: string;
  status: ProjectStatus; completed_on: string | null; closure_note: string | null; last_update_at: string | null; created_at: string;
  progress: number; health: Health; days_since_update: number; latest_rag: string | null; milestone_count: number; task_count: number;
  next_milestone: Milestone | null;
  milestones?: Milestone[]; tasks?: Task[]; updates?: ProjectUpdate[];
}

export interface Reference {
  today: string;
  sections: { code: string; name: string; active: boolean }[];
  settings: { key: string; value: string; description: string }[];
  holidays: { day: string; name: string }[];
  docTypes: string[];
  projectCategories: string[];
}
