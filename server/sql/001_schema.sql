-- BDH Ordo — Document Register & Project Monitoring
-- Schema v1. Run through `npm run migrate` (applies each file once, in order).

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()

/* ---------------- Access ---------------- */
CREATE TABLE users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username              text NOT NULL UNIQUE,
  full_name             text NOT NULL,
  position              text NOT NULL DEFAULT '',
  -- admin: HRMU system owner; hrmo: encoder; pacd: encode only, no confidential;
  -- viewer: AO / COH dashboards (read-only); lead: own projects only
  role                  text NOT NULL CHECK (role IN ('admin','hrmo','pacd','viewer','lead')),
  password_hash         text NOT NULL,
  must_change_password  boolean NOT NULL DEFAULT true,
  active                boolean NOT NULL DEFAULT true,
  created_at            timestamptz NOT NULL DEFAULT now(),
  last_login_at         timestamptz
);

CREATE TABLE sessions (
  token       text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

/* ---------------- Configuration ---------------- */
CREATE TABLE settings (
  key          text PRIMARY KEY,
  value        text NOT NULL,
  description  text NOT NULL DEFAULT ''
);

CREATE TABLE holidays (
  day   date PRIMARY KEY,
  name  text NOT NULL
);

CREATE TABLE sections (
  code    text PRIMARY KEY,
  name    text NOT NULL,
  active  boolean NOT NULL DEFAULT true
);

-- Reference-number counters. Incremented inside the same transaction as the insert,
-- with a row lock, so two users can never receive the same number.
CREATE TABLE sequences (
  series      text NOT NULL,   -- IN, OUT, INT, END (endorsement), PRJ
  year        int  NOT NULL,
  last_value  int  NOT NULL DEFAULT 0,
  PRIMARY KEY (series, year)
);

/* ---------------- Document register ---------------- */
CREATE TABLE documents (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  control_no       text NOT NULL UNIQUE,                 -- BDH-IN-2027-000001
  direction        text NOT NULL CHECK (direction IN ('IN','OUT','INT')),
  doc_type         text NOT NULL,
  date_received    timestamptz NOT NULL DEFAULT now(),    -- registration date/time
  date_of_document date,
  subject          text NOT NULL,
  sender           text NOT NULL DEFAULT '',             -- From / origin
  addressee        text NOT NULL DEFAULT '',             -- To (outgoing)
  office_code      text REFERENCES sections(code),       -- responsible office
  -- ARTA (RA 11032). Blank transaction type = outside ARTA scope.
  transaction_type text CHECK (transaction_type IN ('Communication','Request','Complaint','General')),
  classification   text CHECK (classification IN ('Simple','Complex','Highly Technical')),
  clock_start      date,                                 -- processing clock start (default: date received)
  ack_due          date,
  acknowledged_on  date,
  deadline         date,
  status           text NOT NULL DEFAULT 'Received'
                   CHECK (status IN ('Received','In Progress','For Signature','For Release','Released','Returned','Closed','Void')),
  action_taken     text NOT NULL DEFAULT '',
  released_on      date,
  -- Referral / endorsement
  referred         boolean NOT NULL DEFAULT false,
  referred_to      text NOT NULL DEFAULT '',
  referral_date    date,
  endorsement_no   text UNIQUE,                          -- C-2027-0001, issued once, never changed
  confidential     boolean NOT NULL DEFAULT false,
  remarks          text NOT NULL DEFAULT '',
  void_reason      text,
  created_by       uuid NOT NULL REFERENCES users(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid REFERENCES users(id),
  updated_at       timestamptz
);
CREATE INDEX documents_received_idx ON documents(date_received);
CREATE INDEX documents_status_idx ON documents(status);
CREATE INDEX documents_deadline_idx ON documents(deadline);

/* ---------------- Projects ---------------- */
CREATE TABLE projects (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code            text NOT NULL UNIQUE,                  -- PRJ-2027-001
  title           text NOT NULL,
  category        text NOT NULL,
  description     text NOT NULL DEFAULT '',
  objectives      text NOT NULL DEFAULT '',
  owner_section   text REFERENCES sections(code),
  lead_user_id    uuid REFERENCES users(id),
  sponsor         text NOT NULL DEFAULT '',
  approval_ref    text NOT NULL DEFAULT '',              -- CQI / ManCom approval reference
  start_date      date NOT NULL,
  target_date     date NOT NULL,
  status          text NOT NULL DEFAULT 'Approved'
                  CHECK (status IN ('Approved','Ongoing','On Hold','Completed','Closed','Cancelled')),
  completed_on    date,
  closure_note    text,
  last_update_at  timestamptz,
  created_by      uuid NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (target_date >= start_date)
);

CREATE TABLE milestones (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES projects(id),
  name         text NOT NULL,
  target_date  date NOT NULL,
  actual_date  date,
  status       text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Achieved','Missed')),
  weight       int  NOT NULL DEFAULT 1 CHECK (weight BETWEEN 1 AND 5),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX milestones_project_idx ON milestones(project_id);

CREATE TABLE tasks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id    uuid NOT NULL REFERENCES projects(id),
  workstream    text NOT NULL DEFAULT '',
  title         text NOT NULL,
  assignee      text NOT NULL DEFAULT '',     -- free text: section staff need no account
  due_date      date NOT NULL,
  status        text NOT NULL DEFAULT 'Not Started'
                CHECK (status IN ('Not Started','In Progress','Blocked','Completed','Cancelled')),
  weight        int  NOT NULL DEFAULT 1 CHECK (weight BETWEEN 1 AND 5),
  completed_on  date,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_project_idx ON tasks(project_id);

-- Fortnightly status updates posted by the project lead
CREATE TABLE project_updates (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id),
  rag         text NOT NULL CHECK (rag IN ('On Track','At Risk','Blocked')),
  summary     text NOT NULL,
  next_steps  text NOT NULL DEFAULT '',
  created_by  uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_updates_project_idx ON project_updates(project_id, created_at DESC);

/* ---------------- Audit (append-only, hash-chained) ---------------- */
CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  ts         timestamptz NOT NULL DEFAULT now(),
  user_id    uuid,
  username   text NOT NULL,
  role       text NOT NULL,
  action     text NOT NULL,
  entity     text NOT NULL,          -- document, project, milestone, task, user, setting, auth
  entity_id  text,
  target     text NOT NULL DEFAULT '',
  prev       jsonb,
  next       jsonb,
  details    text NOT NULL DEFAULT '',
  ip         text NOT NULL DEFAULT '',
  prev_hash  text NOT NULL,
  hash       text NOT NULL
);
CREATE INDEX audit_entity_idx ON audit_log(entity, entity_id);
CREATE INDEX audit_ts_idx ON audit_log(ts DESC);

-- Block any change to existing audit rows, even by the application account.
CREATE FUNCTION audit_log_block_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_block_change();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_block_change();
