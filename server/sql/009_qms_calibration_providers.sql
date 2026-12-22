-- QMS Phase 4 (v1.9.0): Calibration Master List and Schedule (AO-14F01 Rev 0) and Provider Register and Performance
-- Evaluation (AO-13F01 Rev 0). Additive only. Rows are never deleted (equipment is retired; providers become inactive).
-- Calculated columns (next due, status, total, rating, flags) are not stored: src/calibration.js, src/providers.js.
-- Rules: docs/QMS.md.

/* ---------- 1. Equipment (one row per item) and its calibration/ verification history (decision C2) ---------- */
CREATE TABLE qms_equipment (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_no    text NOT NULL UNIQUE CHECK (length(equipment_no) > 0),
  equipment       text NOT NULL CHECK (length(equipment) > 0),
  brand_model     text NOT NULL DEFAULT '',
  serial_no       text NOT NULL DEFAULT '',
  location        text NOT NULL DEFAULT '',                 -- Unit/ location as written on F01
  section_code    text REFERENCES sections(code),           -- its head records calibration results (decision C1)
  clinical_use    text CHECK (clinical_use IN ('Y','N')),
  check_type      text CHECK (check_type IN ('Calibration','Verification')),
  interval_months smallint CHECK (interval_months BETWEEN 1 AND 120),
  remarks         text NOT NULL DEFAULT '',
  retired_on      date,                                     -- disposed of: kept on record, no longer monitored
  retired_reason  text NOT NULL DEFAULT '',
  created_by      uuid NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES users(id),
  updated_at      timestamptz
);
CREATE INDEX qms_equipment_section_idx ON qms_equipment (section_code);
CREATE TRIGGER qms_equipment_no_delete BEFORE DELETE ON qms_equipment FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_equipment_no_truncate BEFORE TRUNCATE ON qms_equipment FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

CREATE TABLE qms_calibrations (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id             uuid NOT NULL REFERENCES qms_equipment(id),
  done_on                  date NOT NULL,
  result                   text NOT NULL CHECK (result IN ('Within limits','Adjusted, within limits','Out of calibration')),
  provider                 text NOT NULL DEFAULT '',
  certificate_no           text NOT NULL DEFAULT '',
  remarks                  text NOT NULL DEFAULT '',
  -- follow-up of an out-of-calibration result (AO-14 Section 5), filled in later
  action                   text NOT NULL DEFAULT '',
  patients_may_be_affected boolean NOT NULL DEFAULT false,
  sir_action_id            uuid REFERENCES qms_actions(id),
  created_by               uuid NOT NULL REFERENCES users(id),
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_by               uuid REFERENCES users(id),
  updated_at               timestamptz
);
CREATE INDEX qms_calibrations_equipment_idx ON qms_calibrations (equipment_id, done_on);
CREATE TRIGGER qms_calibrations_no_delete BEFORE DELETE ON qms_calibrations FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_calibrations_no_truncate BEFORE TRUNCATE ON qms_calibrations FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 2. Providers (one row each) and their evaluations, one per period (decision P3) ---------- */
CREATE TABLE qms_providers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL CHECK (length(name) > 0),
  product_service text NOT NULL CHECK (length(product_service) > 0),
  section_code    text REFERENCES sections(code),           -- end-user unit: its head evaluates (decision P1)
  end_user_unit   text NOT NULL DEFAULT '',
  critical        boolean NOT NULL DEFAULT false,
  contract_no     text NOT NULL DEFAULT '',
  contract_end    date,
  reg_docs_valid  text CHECK (reg_docs_valid IN ('Y','N')),  -- as in F01 (Y/N); blank = not yet checked
  remarks         text NOT NULL DEFAULT '',
  registered_on   date NOT NULL DEFAULT CURRENT_DATE,        -- date added to the register (AO-13 Step 4)
  active          boolean NOT NULL DEFAULT true,
  created_by      uuid NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES users(id),
  updated_at      timestamptz
);
CREATE INDEX qms_providers_section_idx ON qms_providers (section_code);
CREATE TRIGGER qms_providers_no_delete BEFORE DELETE ON qms_providers FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_providers_no_truncate BEFORE TRUNCATE ON qms_providers FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

CREATE TABLE qms_provider_evaluations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id     uuid NOT NULL REFERENCES qms_providers(id),
  period          text NOT NULL CHECK (length(period) > 0),  -- e.g. "1st Quarter 2027", "Delivery of PO 2027-014"
  evaluated_on    date NOT NULL,
  quality         smallint NOT NULL CHECK (quality BETWEEN 1 AND 3),
  timeliness      smallint NOT NULL CHECK (timeliness BETWEEN 1 AND 3),
  documents       smallint NOT NULL CHECK (documents BETWEEN 1 AND 3),
  responsiveness  smallint NOT NULL CHECK (responsiveness BETWEEN 1 AND 3),
  safety          smallint NOT NULL CHECK (safety BETWEEN 1 AND 3),
  problems        text NOT NULL DEFAULT '',
  sir_action_id   uuid REFERENCES qms_actions(id),
  created_by      uuid NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX qms_provider_evaluations_idx ON qms_provider_evaluations (provider_id, evaluated_on);
CREATE TRIGGER qms_provider_evaluations_no_delete BEFORE DELETE ON qms_provider_evaluations FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_provider_evaluations_no_truncate BEFORE TRUNCATE ON qms_provider_evaluations FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 3. Setting: Engineering focal person, who keeps the calibration list (decision C1) ---------- */
INSERT INTO settings (key, value, description) VALUES
  ('QMS_CALIBRATION_FOCAL', '',
     'QMS: username(s) of the Engineering/ Biomedical focal person, who keeps the Calibration Master List with the Document Controller (separated by |)')
ON CONFLICT (key) DO NOTHING;

/* ---------- 4. Hardened setup ---------- */
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ordo_app') THEN
    GRANT SELECT, INSERT, UPDATE ON qms_equipment, qms_calibrations, qms_providers TO ordo_app;
    GRANT SELECT, INSERT, UPDATE ON qms_provider_evaluations TO ordo_app;
  END IF;
END $$;
