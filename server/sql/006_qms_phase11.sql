-- QMS Phase 1.1 (v1.6.1): due-date confirmation, escalation history, finalized report snapshots, indexes.
-- Additive only: no column dropped, no existing row changed or deleted. Rules: docs/QMS.md.

/* ---------- 1. Document Controller confirms each requirement's due date ---------- */
ALTER TABLE qms_requirements
  ADD COLUMN due_confirmed    boolean NOT NULL DEFAULT false,
  ADD COLUMN due_confirmed_by uuid REFERENCES users(id),
  ADD COLUMN due_confirmed_at timestamptz;

/* ---------- 2. Escalation history: any number of escalations per action ---------- */
CREATE TABLE qms_action_escalations (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_id            uuid NOT NULL REFERENCES qms_actions(id),
  level                int NOT NULL CHECK (level BETWEEN 1 AND 9),
  escalated_to         text NOT NULL CHECK (length(escalated_to) BETWEEN 1 AND 120),
  escalated_at         timestamptz NOT NULL,          -- when the escalation was made (may be earlier than created_at)
  initiated_by         uuid NOT NULL REFERENCES users(id),
  remarks              text NOT NULL CHECK (length(remarks) BETWEEN 1 AND 2000),
  response             text,                          -- management response, recorded once
  response_on          date,
  response_recorded_by uuid REFERENCES users(id),
  response_recorded_at timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK ((response IS NULL) = (response_recorded_at IS NULL))
);
CREATE INDEX qms_action_escalations_action_idx ON qms_action_escalations (action_id, escalated_at);

-- Rows are evidence: never deleted; the only change allowed is filling the response once.
CREATE FUNCTION qms_escalation_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'qms_action_escalations rows cannot be deleted'; END IF;
  IF OLD.response IS NOT NULL THEN RAISE EXCEPTION 'the management response is already recorded'; END IF;
  IF NEW.id <> OLD.id OR NEW.action_id <> OLD.action_id OR NEW.level <> OLD.level OR NEW.escalated_to <> OLD.escalated_to
     OR NEW.escalated_at <> OLD.escalated_at OR NEW.initiated_by <> OLD.initiated_by OR NEW.remarks <> OLD.remarks
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'only the management response can be added to an escalation';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER qms_escalation_guard BEFORE UPDATE OR DELETE ON qms_action_escalations
  FOR EACH ROW EXECUTE FUNCTION qms_escalation_guard();
CREATE TRIGGER qms_escalation_no_truncate BEFORE TRUNCATE ON qms_action_escalations
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_block_change();

/* ---------- 3. Finalized report snapshots: immutable, versioned ---------- */
CREATE TABLE qms_report_snapshots (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year                int NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  quarter             int CHECK (quarter BETWEEN 1 AND 4),   -- NULL = whole year
  period_from         date NOT NULL,
  period_to           date NOT NULL,
  version             int NOT NULL CHECK (version >= 1),
  data_cutoff_at      timestamptz NOT NULL,
  figures             jsonb NOT NULL,
  definitions_version text NOT NULL,
  finalized_by        uuid NOT NULL REFERENCES users(id),
  finalized_at        timestamptz NOT NULL DEFAULT now(),
  note                text NOT NULL DEFAULT '',
  CHECK (version = 1 OR length(note) > 0)
);
CREATE UNIQUE INDEX qms_report_snapshots_version_idx ON qms_report_snapshots (year, COALESCE(quarter, 0), version);

CREATE FUNCTION qms_snapshot_block_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'finalized QMS reports cannot be changed; finalize a new version instead';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER qms_snapshot_no_change BEFORE UPDATE OR DELETE ON qms_report_snapshots
  FOR EACH ROW EXECUTE FUNCTION qms_snapshot_block_change();
CREATE TRIGGER qms_snapshot_no_truncate BEFORE TRUNCATE ON qms_report_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION qms_snapshot_block_change();

/* ---------- 4. Indexes for the actual dashboard queries (see the Phase 1.1 plan, 3.4) ---------- */
-- Already in 004: qms_schedule (year) for the year filter, qms_schedule (due_date) for the trend and "as of today"
-- queries, qms_actions (section_code). A (year, due_date) index would duplicate these, so it is not added.
CREATE INDEX qms_schedule_to_verify_idx ON qms_schedule (due_date) WHERE done_on IS NOT NULL AND verify_result IS NULL;
CREATE INDEX qms_actions_created_idx ON qms_actions (created_at);

/* ---------- 5. Setting: who an action can be escalated to ---------- */
INSERT INTO settings (key, value, description) VALUES
  ('QMS_ESCALATION_TO', 'Department head|Administrative Officer|Chief of Hospital|Management Committee',
     'QMS: who an overdue action can be escalated to (separated by |)')
ON CONFLICT (key) DO NOTHING;

/* ---------- 6. Hardened setup ---------- */
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ordo_app') THEN
    GRANT SELECT, INSERT, UPDATE ON qms_action_escalations TO ordo_app;  -- UPDATE limited by trigger to the response
    GRANT SELECT, INSERT ON qms_report_snapshots TO ordo_app;
  END IF;
END $$;
