-- QMS Phase 5 (v1.10.0): Monitoring of Audit Findings (AO-08F06 Rev 1) and Competence Matrix (AO-15F01 Rev 0, to be
-- recoded AO-05F01). Additive only. Rows are never deleted (people become inactive; findings stay on record).
-- Calculated columns (summary, area score, license status, refresher due, competence gap, flags) are not stored:
-- src/auditFindings.js, src/competence.js. Rules: docs/QMS.md.

/* ---------- 1. Audit findings (decisions A1-A3) ---------- */
CREATE TABLE qms_audit_findings (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  finding_no      text NOT NULL UNIQUE,                     -- AF-YYYY-NNN (year of the audit date)
  audit_title     text NOT NULL CHECK (length(audit_title) > 0),   -- e.g. "IQA 2027 1st cycle"
  audit_date      date NOT NULL,
  auditors        text NOT NULL DEFAULT '',
  statement       text NOT NULL CHECK (length(statement) > 0),     -- no names of persons
  type            text NOT NULL CHECK (type IN ('PO','MaNC','MiNC','OB','OFI')),
  clause          text NOT NULL,                            -- ISO 9001:2026 clause, F06 Summary list
  area            text NOT NULL,                            -- F06 audit area (setting QMS_AUDIT_AREAS)
  section_code    text NOT NULL REFERENCES sections(code),  -- responsible function: its head enters the action
  action_taken    text NOT NULL DEFAULT '',
  target_date     date,
  status          text NOT NULL DEFAULT 'OG' CHECK (status IN ('OG','C','E')),
  verified_by     uuid REFERENCES users(id),                -- auditor who set Completed or Escalated
  verified_on     date,
  remarks         text NOT NULL DEFAULT '',
  sir_action_id   uuid REFERENCES qms_actions(id),
  created_by      uuid NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES users(id),
  updated_at      timestamptz
);
CREATE INDEX qms_audit_findings_section_idx ON qms_audit_findings (section_code);
CREATE INDEX qms_audit_findings_date_idx ON qms_audit_findings (audit_date);
CREATE TRIGGER qms_audit_findings_no_delete BEFORE DELETE ON qms_audit_findings FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_audit_findings_no_truncate BEFORE TRUNCATE ON qms_audit_findings FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 2. Competence requirements per position (F01 Requirements tab) ---------- */
CREATE TABLE qms_competence_requirements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  position        text NOT NULL CHECK (length(position) > 0),
  section_code    text NOT NULL REFERENCES sections(code),
  education       text NOT NULL DEFAULT '',
  license         text NOT NULL DEFAULT '',
  training        text NOT NULL DEFAULT '',
  critical        text NOT NULL DEFAULT '',
  refresh_months  smallint CHECK (refresh_months BETWEEN 1 AND 120),
  experience      text NOT NULL DEFAULT '',
  last_reviewed   date,
  active          boolean NOT NULL DEFAULT true,
  created_by      uuid NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES users(id),
  updated_at      timestamptz
);
CREATE UNIQUE INDEX qms_competence_requirements_pos_idx ON qms_competence_requirements (lower(position), section_code);
CREATE TRIGGER qms_competence_requirements_no_delete BEFORE DELETE ON qms_competence_requirements FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_competence_requirements_no_truncate BEFORE TRUNCATE ON qms_competence_requirements FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 3. Personnel (F01 Personnel tab): one current row per person (decision C3) ----------
   Personal data (RA 10173). Seen only by HRMU and the head of the person's section (decision C1). The audit trail
   records which fields changed, not their values; the values of each change are kept in qms_personnel_history,
   which has the same access. */
CREATE TABLE qms_personnel (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_no      text NOT NULL UNIQUE CHECK (length(employee_no) > 0),   -- from the Kaagapay staff list (decision C2)
  name             text NOT NULL CHECK (length(name) > 0),
  position         text NOT NULL DEFAULT '',
  section_code     text NOT NULL REFERENCES sections(code),
  license_expiry   date,
  meets_education  text CHECK (meets_education IN ('Y','N')),
  meets_training   text CHECK (meets_training IN ('Y','N')),
  meets_experience text CHECK (meets_experience IN ('Y','N')),
  critical_current text CHECK (critical_current IN ('Y','N')),
  oriented_on      date,
  refresher_on     date,
  gap_description  text NOT NULL DEFAULT '',
  action           text NOT NULL DEFAULT '',
  target_date      date,
  effectiveness    text CHECK (effectiveness IN ('Competent','Not yet')),
  checked_on       date,
  checked_by       uuid REFERENCES users(id),
  active           boolean NOT NULL DEFAULT true,          -- false = no longer on the staff list
  created_by       uuid NOT NULL REFERENCES users(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid REFERENCES users(id),
  updated_at       timestamptz
);
CREATE INDEX qms_personnel_section_idx ON qms_personnel (section_code);
CREATE TRIGGER qms_personnel_no_delete BEFORE DELETE ON qms_personnel FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_personnel_no_truncate BEFORE TRUNCATE ON qms_personnel FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

CREATE TABLE qms_personnel_history (
  id              bigserial PRIMARY KEY,
  personnel_id    uuid NOT NULL REFERENCES qms_personnel(id),
  changed_at      timestamptz NOT NULL DEFAULT now(),
  changed_by      uuid NOT NULL REFERENCES users(id),
  how             text NOT NULL,                            -- Added, Updated, Assessed, Staff list
  prev            jsonb,
  next            jsonb
);
CREATE INDEX qms_personnel_history_idx ON qms_personnel_history (personnel_id, changed_at);
CREATE TRIGGER qms_personnel_history_no_delete BEFORE DELETE ON qms_personnel_history FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_personnel_history_no_truncate BEFORE TRUNCATE ON qms_personnel_history FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 4. Settings ---------- */
INSERT INTO settings (key, value, description) VALUES
  ('QMS_AUDITORS', '',
     'QMS: usernames of the Lead, Internal Audit and the internal auditors (F07), who record audit findings and verify them (separated by |)'),
  ('QMS_AUDIT_AREAS', 'Top Management|QMS/ CQIC/ Document Control|Medical Service|Nursing Service|Emergency Room|Outpatient Department|Laboratory|Radiology|Pharmacy|HRMU|Supply and Property|Accounting/ Budget|Billing and PhilHealth Claims|Medical Records|HPA-PEU|Infection Prevention and Control|Engineering and Maintenance|Dietary|Housekeeping and Waste Management|Information Technology',
     'QMS: audit areas of the F06 Summary, in order (separated by |)')
ON CONFLICT (key) DO NOTHING;

/* ---------- 5. Hardened setup ---------- */
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ordo_app') THEN
    GRANT SELECT, INSERT, UPDATE ON qms_audit_findings, qms_competence_requirements, qms_personnel TO ordo_app;
    GRANT SELECT, INSERT ON qms_personnel_history TO ordo_app;
    GRANT USAGE, SELECT ON SEQUENCE qms_personnel_history_id_seq TO ordo_app;
  END IF;
END $$;
