-- QMS Phase 3 (v1.8.0): Quality Objectives and KPI Monitoring (AO-12F01 Rev 0) and the confidential Incident Log
-- and Monitoring (AO-10F02 Rev 0). Additive only. Rows are never deleted (KPIs become inactive; incidents are closed).
-- Calculated columns (latest result, status, review level, review due, flags) are not stored: src/kpi.js, src/incidents.js.
-- Rules: docs/QMS.md.

/* ---------- 1. KPI list: one list per year (decision K2), one row per KPI, columns as in F01 ---------- */
CREATE TABLE qms_kpi_years (
  year         int PRIMARY KEY CHECK (year BETWEEN 2020 AND 2100),
  approved_on  date,                                       -- date the COH approved the list (paper/ e-signature, AO-12 Step 1)
  recorded_by  uuid REFERENCES users(id),
  recorded_at  timestamptz
);

CREATE TABLE qms_kpis (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year           int NOT NULL REFERENCES qms_kpi_years(year),
  seq            int NOT NULL,                             -- No.
  direction      text CHECK (direction IN ('Excellence in Healthcare Service Delivery',
                   'Quality Management, Patient Safety and Clinical Governance', 'Human Capital Development and Organizational Excellence',
                   'Digital Transformation and Smart Hospital Development', 'Infrastructure and Healthcare Capability Expansion',
                   'Good Governance, Operational Efficiency and Financial Sustainability')),
  kpi            text NOT NULL CHECK (length(kpi) > 0),
  definition     text NOT NULL DEFAULT '',
  data_source    text NOT NULL DEFAULT '',
  unit           text NOT NULL DEFAULT '',
  section_code   text REFERENCES sections(code),           -- indicator owner's section: its head enters the results
  owner_position text NOT NULL DEFAULT '',
  better         text NOT NULL DEFAULT 'Higher' CHECK (better IN ('Higher','Lower')),
  target         numeric,
  frequency      text NOT NULL DEFAULT 'Quarterly' CHECK (frequency IN ('Monthly','Quarterly','Semestral','Annual')),
  q1 numeric, q2 numeric, q3 numeric, q4 numeric,
  explanation    text NOT NULL DEFAULT '',                 -- required when below target (AO-12 Step 5)
  system_cause   boolean NOT NULL DEFAULT false,           -- owner: the cause is in the system, so an SIR is raised
  sir_action_id  uuid REFERENCES qms_actions(id),
  active         boolean NOT NULL DEFAULT true,
  remarks        text NOT NULL DEFAULT '',
  prev_id        uuid REFERENCES qms_kpis(id),             -- same KPI in the previous year's list (copied)
  created_by     uuid NOT NULL REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     uuid REFERENCES users(id),
  updated_at     timestamptz,
  UNIQUE (year, seq)
);
CREATE INDEX qms_kpis_section_idx ON qms_kpis (year, section_code);
CREATE TRIGGER qms_kpis_no_delete BEFORE DELETE ON qms_kpis FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_kpis_no_truncate BEFORE TRUNCATE ON qms_kpis FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 2. Incident Log (CONFIDENTIAL; AO-10 Section 5). No names of patients or personnel in any field. ---------- */
CREATE TABLE qms_incidents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ir_no         text NOT NULL UNIQUE CHECK (ir_no ~ '^IR-[0-9]{4}-[0-9]{3,}$'),
  received_on   date NOT NULL,
  occurred_on   date,
  unit          text NOT NULL DEFAULT '',
  person        text CHECK (person IN ('Patient','Personnel','Visitor/ watcher','Student/ trainee','None')),
  category      text CHECK (category IN ('Medication/ IV fluid','Patient fall','Patient identification','Treatment/ procedure',
                  'Diagnosis/ laboratory/ imaging','Blood/ blood product','Maternal/ newborn care','Referral/ transfer/ transport',
                  'Needlestick/ sharps injury','Blood/ body fluid exposure','Healthcare-associated infection','Pressure injury',
                  'Medical device/ equipment','Utility (power/ water/ oxygen)','Fire/ smoke','Violence/ aggression',
                  'Theft/ loss/ damage of property','Missing patient/ left against advice','Records/ data privacy/ EMR','Other')),
  description   text NOT NULL DEFAULT '',
  harm          text CHECK (harm IN ('Near miss','No harm','Mild','Moderate','Severe','Death','Not applicable (non-patient)')),
  severity      smallint CHECK (severity BETWEEN 1 AND 5),
  sentinel      boolean NOT NULL DEFAULT false,
  sir_no        text NOT NULL DEFAULT '',                  -- SIR No. as written on AO-09F01
  sir_action_id uuid REFERENCES qms_actions(id),           -- the SIR in the tracker (neutral title, no details)
  external      text CHECK (external IN ('None','FDA','NPC','Surveillance','Other')),
  disclosed     text CHECK (disclosed IN ('Yes','No','N/A')),
  status        text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','Under review','Actions ongoing','Closed')),
  closed_on     date,
  roa_ref       text NOT NULL DEFAULT '',
  remarks       text NOT NULL DEFAULT '',
  created_by    uuid NOT NULL REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid REFERENCES users(id),
  updated_at    timestamptz,
  CHECK (status <> 'Closed' OR closed_on IS NOT NULL),     -- decision I3: closing needs the date closed
  CHECK (closed_on IS NULL OR closed_on >= received_on),
  CHECK (occurred_on IS NULL OR occurred_on <= received_on)
);
CREATE INDEX qms_incidents_occurred_idx ON qms_incidents (occurred_on);
CREATE TRIGGER qms_incidents_no_delete BEFORE DELETE ON qms_incidents FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_incidents_no_truncate BEFORE TRUNCATE ON qms_incidents FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 3. Settings: who may open incident details (decision I1) ---------- */
INSERT INTO settings (key, value, description) VALUES
  ('QMS_INCIDENT_PSO', '',
     'QMS: username(s) of the Patient Safety Officer, who encodes and updates the confidential Incident Log (separated by |)'),
  ('QMS_INCIDENT_READERS', '',
     'QMS: username(s) of PSC members and the COH, who may read the confidential Incident Log (separated by |). Everyone else sees counts only')
ON CONFLICT (key) DO NOTHING;

/* ---------- 4. Hardened setup ---------- */
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ordo_app') THEN
    GRANT SELECT, INSERT, UPDATE ON qms_kpi_years, qms_kpis, qms_incidents TO ordo_app;
  END IF;
END $$;
