-- QMS Monitoring (Phase 1): monitoring requirements from the QMS system manuals,
-- the yearly monitoring schedule built from them, and the SIR and Action Tracker.
-- Plan: "QMS Compliance Tracker in BDH Ordo" (December 21, 2026).

/* ---------- Roles and user sections ---------- */
-- qms:   QMS Coordinator (Chair, CQIC) — follows up the schedule and the SIR tracker, verifies
-- owner: section head or focal person — updates only the items of their own section or assigned to them
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','hrmo','pacd','viewer','lead','qms','owner'));
ALTER TABLE users ADD COLUMN section_code text REFERENCES sections(code);

INSERT INTO sections (code, name) VALUES
  ('CQI','CQI Committee / QMS'),
  ('ENG','Engineering and Maintenance'),
  ('ICT','Information Technology'),
  ('PSU','Patient Safety Unit')
ON CONFLICT (code) DO NOTHING;

/* ---------- Monitoring requirements (entered once) ---------- */
CREATE TABLE qms_requirements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code            text NOT NULL UNIQUE,                 -- QR-001
  manual          text NOT NULL,                        -- AO-02 … AO-14, AO-05
  clause          text NOT NULL DEFAULT '',             -- ISO 9001:2026 clause
  title           text NOT NULL,                        -- what must be done
  record_form     text NOT NULL DEFAULT '',             -- record or form that shows it was done
  responsible     text NOT NULL DEFAULT '',             -- function named in the manual
  owner_user_id   uuid REFERENCES users(id),            -- accountable person (single-line requirements)
  per_section     boolean NOT NULL DEFAULT false,       -- one line per section (e.g. each Risk Owner)
  sections        text[],                               -- per_section: only these sections (empty = every section with an owner account)
  frequency       text NOT NULL CHECK (frequency IN ('Monthly','Quarterly','Semestral','Yearly')),
  -- Due rule: 'end' = N working days after the end of the period (0 = last working day of the period);
  --           'fixed' = a set month and day in the year (Yearly only; day empty = last day of the month)
  due_rule        text NOT NULL DEFAULT 'end' CHECK (due_rule IN ('end','fixed')),
  due_wd          int  NOT NULL DEFAULT 0 CHECK (due_wd BETWEEN 0 AND 60),
  due_month       int  CHECK (due_month BETWEEN 1 AND 12),
  due_day         int  CHECK (due_day BETWEEN 1 AND 31),
  notes           text NOT NULL DEFAULT '',
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (due_rule = 'end' OR (frequency = 'Yearly' AND due_month IS NOT NULL))
);

/* ---------- Monitoring schedule (one line per requirement, period and section) ---------- */
CREATE TABLE qms_schedule (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_id  uuid NOT NULL REFERENCES qms_requirements(id),
  year            int  NOT NULL,
  period          text NOT NULL,                        -- 2027-01, 2027-Q1, 2027-H1, 2027
  section_code    text REFERENCES sections(code),       -- per-section lines only
  due_date        date NOT NULL,
  due_moved       boolean NOT NULL DEFAULT false,       -- moved by hand; not recomputed when the rule changes
  due_move_reason text NOT NULL DEFAULT '',
  done_on         date,
  record_ref      text NOT NULL DEFAULT '',
  remarks         text NOT NULL DEFAULT '',
  recorded_by     uuid REFERENCES users(id),
  recorded_at     timestamptz,
  verify_result   text CHECK (verify_result IN ('Verified','Returned')),
  verify_remark   text NOT NULL DEFAULT '',
  verified_by     uuid REFERENCES users(id),
  verified_at     timestamptz,
  not_applicable  boolean NOT NULL DEFAULT false,
  na_reason       text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX qms_schedule_one_line ON qms_schedule (requirement_id, period, COALESCE(section_code, ''));
CREATE INDEX qms_schedule_due_idx ON qms_schedule (due_date);
CREATE INDEX qms_schedule_year_idx ON qms_schedule (year);

/* ---------- SIR and Action Tracker ---------- */
-- One row per SIR (BDH-ADM-AO-09F01), management review action (AO-11F01 Part C),
-- post-implementation review of a change (AO-06) or other QMS action.
CREATE TABLE qms_actions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_no             text NOT NULL UNIQUE,              -- ACT-2027-001 (system number)
  kind               text NOT NULL CHECK (kind IN ('SIR','MR action','Change review','Other')),
  sir_no             text UNIQUE,                       -- number on the paper SIR form, when there is one
  source             text NOT NULL DEFAULT '',          -- internal audit, incident, compliance, KPI, …
  source_ref         text NOT NULL DEFAULT '',          -- finding no., IR no., RO ref, MR date, MOC no.
  classification     text CHECK (classification IN ('Minor','Major','Sentinel')),
  title              text NOT NULL,
  description        text NOT NULL DEFAULT '',
  section_code       text REFERENCES sections(code),    -- issued to / responsible section
  responsible_user_id uuid REFERENCES users(id),
  verifier_user_id   uuid REFERENCES users(id),         -- e.g. the internal auditor for an audit SIR
  issued_by          text NOT NULL DEFAULT '',
  detected_on        date,                              -- SIR: date detected; Change review: date the change was implemented
  issued_on          date,                              -- SIR: date issued (root-cause clock starts here)
  correction         text NOT NULL DEFAULT '',
  root_cause         text NOT NULL DEFAULT '',
  corrective_action  text NOT NULL DEFAULT '',
  rca_done_on        date,
  committed_date     date,                              -- committed completion / target date
  extension_reason   text NOT NULL DEFAULT '',
  completed_on       date,
  completed_by       uuid REFERENCES users(id),
  impl_result        text CHECK (impl_result IN ('Implemented','Not implemented')),
  impl_verified_on   date,
  impl_verified_by   uuid REFERENCES users(id),
  eff_result         text CHECK (eff_result IN ('Effective','Not effective')),
  eff_verified_on    date,
  eff_verified_by    uuid REFERENCES users(id),
  verify_remarks     text NOT NULL DEFAULT '',
  reissue_of         uuid REFERENCES qms_actions(id),
  cancelled          boolean NOT NULL DEFAULT false,
  cancel_reason      text NOT NULL DEFAULT '',
  created_by         uuid NOT NULL REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz
);
CREATE INDEX qms_actions_section_idx ON qms_actions (section_code);

INSERT INTO settings (key, value, description) VALUES
  ('QMS_DUE_SOON_DAYS', '7', 'QMS: calendar days before a due date when a line shows as "Due soon"'),
  ('QMS_SIR_SOURCES', 'Internal audit|External audit|Incident|Compliance obligation|KPI below target|Provider performance|Complaint|Change not effective|Risk action not effective|Repeated deviation|Management review|Other',
     'QMS: sources of SIRs and actions (separated by |)')
ON CONFLICT (key) DO NOTHING;

/* ---------- Hardened setup: give the app account the same rights as other record tables ---------- */
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ordo_app') THEN
    GRANT SELECT, INSERT, UPDATE ON qms_requirements, qms_schedule, qms_actions TO ordo_app;
  END IF;
END $$;
