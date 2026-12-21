-- QMS Phase 2 (v1.7.0): Risks and Opportunities Register (AO-03F03 Rev 1), Compliance Obligations (AO-04F01, F03),
-- Licenses and Permits (AO-04F02). Additive only. Rows of these registers are never deleted (AO-03: entries no longer
-- applicable are marked Dropped; obligations become inactive; old licenses are superseded). Rules: docs/QMS.md.

CREATE FUNCTION qms_register_no_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be deleted (mark them Dropped, inactive or superseded instead)', TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;

/* ---------- 1. Risks and Opportunities Register: one row per entry, columns as in F03 Rev 1 ---------- */
CREATE TABLE qms_roa (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_no            text NOT NULL UNIQUE CHECK (ref_no ~ '^RO-[0-9]{3,}$'),
  -- Identification (A-F)
  validation        text NOT NULL DEFAULT 'For validation' CHECK (validation IN ('For validation','Validated','Revised','Dropped')),
  source            text CHECK (source IN ('Organizational Context - Internal','Organizational Context - External','Interested Party',
                                           'Compliance Obligation','Environmental Aspect','Operational / Process')),
  unit              text NOT NULL DEFAULT '',
  issue             text NOT NULL DEFAULT '',
  comp_status       text CHECK (comp_status IN ('F','P','NC','N/A')),
  -- Risk (G-J)
  existing_controls text NOT NULL DEFAULT '',
  risk_type         text NOT NULL DEFAULT '',
  causal_factors    text NOT NULL DEFAULT '',
  risk_desc         text NOT NULL DEFAULT '',
  -- Assessment (K-Q); RS and Risk Rating are calculated, not stored
  occ               smallint CHECK (occ BETWEEN 1 AND 5),
  sev               smallint CHECK (sev BETWEEN 1 AND 5),
  ctl               smallint CHECK (ctl BETWEEN 1 AND 5),
  basis             text CHECK (basis IN ('Data-based','Internal records','Internal judgment')),
  coh_reported_on   date,
  -- Treatment, residual risk and contingency (R-X)
  rtap              text NOT NULL DEFAULT '',
  r_occ             smallint CHECK (r_occ BETWEEN 1 AND 5),
  r_sev             smallint CHECK (r_sev BETWEEN 1 AND 5),
  r_ctl             smallint CHECK (r_ctl BETWEEN 1 AND 5),
  contingency       text NOT NULL DEFAULT '',
  -- Monitoring of risk actions (Y-AC)
  risk_owner        text NOT NULL DEFAULT '',                 -- position, as in F03
  owner_section     text REFERENCES sections(code),          -- which section head sees and updates the entry
  rtap_target       date,
  rtap_status       text CHECK (rtap_status IN ('Not started','Ongoing','Completed','Deferred','Not required')),
  rtap_done_on      date,
  rtap_effect       text CHECK (rtap_effect IN ('Not yet evaluated','Effective','Not effective')),
  -- Opportunities (AE-AX); OS and Opportunity Rating are calculated
  opp_desc          text NOT NULL DEFAULT '',
  opp_scores        smallint[] CHECK (opp_scores IS NULL OR (cardinality(opp_scores) = 10
                                       AND array_remove(opp_scores, NULL) <@ ARRAY[1,2,3,4]::smallint[])),  -- NULL elements = not yet rated
  opp_decision      text CHECK (opp_decision IN ('Pursue','Refer to management review','Not pursued')),
  opp_plan          text NOT NULL DEFAULT '',
  opp_owner         text NOT NULL DEFAULT '',
  opp_target        date,
  opp_status        text CHECK (opp_status IN ('Not started','Ongoing','Completed','Deferred','Not required')),
  opp_done_on       date,
  opp_result        text CHECK (opp_result IN ('Not yet evaluated','Achieved','Partly achieved','Not achieved')),
  remarks           text NOT NULL DEFAULT '',
  sir_action_id     uuid REFERENCES qms_actions(id),         -- SIR opened when an RTAP was found not effective
  created_by        uuid NOT NULL REFERENCES users(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        uuid REFERENCES users(id),
  updated_at        timestamptz
);
CREATE INDEX qms_roa_owner_section_idx ON qms_roa (owner_section);
CREATE TRIGGER qms_roa_no_delete BEFORE DELETE ON qms_roa FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_roa_no_truncate BEFORE TRUNCATE ON qms_roa FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 2. Compliance obligations: master list (F01) with the catch-up plan fields (F03) ---------- */
CREATE TABLE qms_obligations (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq                int NOT NULL,                               -- order in the master list
  law                text NOT NULL CHECK (length(law) BETWEEN 1 AND 500),
  requirement        text NOT NULL DEFAULT '',
  accountability     text NOT NULL DEFAULT '',                   -- function(s), as in F01
  section_code       text REFERENCES sections(code),             -- section head who sees it
  origin             text NOT NULL DEFAULT 'Statutory/ regulatory' CHECK (origin IN ('Statutory/ regulatory','Interested party','Other')),
  remarks            text NOT NULL DEFAULT '',
  active             boolean NOT NULL DEFAULT true,
  roa_id             uuid REFERENCES qms_roa(id),                -- related ROA entry (source: Compliance Obligation)
  sir_action_id      uuid REFERENCES qms_actions(id),            -- SIR for an NC (AO-04 Step 7)
  catchup_resources  text NOT NULL DEFAULT '',
  catchup_department text NOT NULL DEFAULT '',
  catchup_function   text NOT NULL DEFAULT '',
  catchup_commit     date,                                       -- commit date / ETC
  catchup_status     text CHECK (catchup_status IN ('Not started','Ongoing','Completed')),
  catchup_remarks    text NOT NULL DEFAULT '',
  created_by         uuid NOT NULL REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         uuid REFERENCES users(id),
  updated_at         timestamptz
);
CREATE INDEX qms_obligations_section_idx ON qms_obligations (section_code);
CREATE TRIGGER qms_obligations_no_delete BEFORE DELETE ON qms_obligations FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_obligations_no_truncate BEFORE TRUNCATE ON qms_obligations FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 3. Quarterly evaluation of each obligation (insert only: each quarter is kept) ---------- */
CREATE TABLE qms_obligation_evaluations (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id  uuid NOT NULL REFERENCES qms_obligations(id),
  year           int NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  quarter        int NOT NULL CHECK (quarter BETWEEN 1 AND 4),
  status         text NOT NULL CHECK (status IN ('F','P','NC','N/A')),
  details        text NOT NULL DEFAULT '',                       -- details of compliance: license no., dates, evidence
  evaluated_on   date NOT NULL,
  recorded_by    uuid NOT NULL REFERENCES users(id),
  recorded_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX qms_obligation_evaluations_idx ON qms_obligation_evaluations (obligation_id, year, quarter, recorded_at);
CREATE FUNCTION qms_evaluation_block_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'compliance evaluations cannot be changed; record a new evaluation instead';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER qms_evaluation_no_change BEFORE UPDATE OR DELETE ON qms_obligation_evaluations
  FOR EACH ROW EXECUTE FUNCTION qms_evaluation_block_change();
CREATE TRIGGER qms_evaluation_no_truncate BEFORE TRUNCATE ON qms_obligation_evaluations
  FOR EACH STATEMENT EXECUTE FUNCTION qms_evaluation_block_change();

/* ---------- 4. Licenses and permits (F02) ---------- */
CREATE TABLE qms_licenses (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_no        text NOT NULL DEFAULT '',
  title             text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  agency            text NOT NULL DEFAULT '',
  section_code      text REFERENCES sections(code),
  obligation_id     uuid REFERENCES qms_obligations(id),
  date_issued       date,
  expiry_date       date,                                        -- NULL = no expiry
  lead_months       smallint NOT NULL DEFAULT 1 CHECK (lead_months BETWEEN 1 AND 24),  -- file renewal this many months before expiry
  renewal_filed_on  date,
  previous_id       uuid REFERENCES qms_licenses(id),            -- the license this one renews
  superseded_by     uuid REFERENCES qms_licenses(id),
  copy_holder       text NOT NULL DEFAULT '',                    -- position/ office holding the controlled copy (names stay on paper F02)
  copy_issued_on    date,
  copy_retrieved_on date,
  remarks           text NOT NULL DEFAULT '',
  created_by        uuid NOT NULL REFERENCES users(id),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_by        uuid REFERENCES users(id),
  updated_at        timestamptz,
  CHECK (expiry_date IS NULL OR date_issued IS NULL OR expiry_date >= date_issued)
);
CREATE INDEX qms_licenses_current_idx ON qms_licenses (expiry_date) WHERE superseded_by IS NULL;
CREATE TRIGGER qms_licenses_no_delete BEFORE DELETE ON qms_licenses FOR EACH ROW EXECUTE FUNCTION qms_register_no_delete();
CREATE TRIGGER qms_licenses_no_truncate BEFORE TRUNCATE ON qms_licenses FOR EACH STATEMENT EXECUTE FUNCTION qms_register_no_delete();

/* ---------- 5. Approved register versions (AO-03 Step 12): insert only ---------- */
CREATE TABLE qms_register_snapshots (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  register     text NOT NULL CHECK (register IN ('roa')),
  version      int NOT NULL CHECK (version >= 1),
  as_of        date NOT NULL,
  approved_on  date NOT NULL,                                    -- date the COH signed the paper/ e-signed register
  rows         jsonb NOT NULL,
  summary      jsonb NOT NULL,
  recorded_by  uuid NOT NULL REFERENCES users(id),
  recorded_at  timestamptz NOT NULL DEFAULT now(),
  note         text NOT NULL DEFAULT '',
  CHECK (version = 1 OR length(note) > 0)
);
CREATE UNIQUE INDEX qms_register_snapshots_version_idx ON qms_register_snapshots (register, version);
CREATE TRIGGER qms_register_snapshot_no_change BEFORE UPDATE OR DELETE ON qms_register_snapshots
  FOR EACH ROW EXECUTE FUNCTION qms_snapshot_block_change();
CREATE TRIGGER qms_register_snapshot_no_truncate BEFORE TRUNCATE ON qms_register_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION qms_snapshot_block_change();

/* ---------- 6. Settings ---------- */
INSERT INTO settings (key, value, description) VALUES
  ('QMS_ROA_UNITS', 'Hospital-wide|Administrative|HRMU|HRMU / Hospital-wide|Accounting / Budget|Supply / Procurement|PhilHealth / Billing|Medical Records|ICT|ICT / Medical Records|Engineering / Maintenance|Security / Hospital-wide|Housekeeping / Linen|Dietary|Medical Service|Nursing Service|Nursing / Medical|Nursing / IPC|Pharmacy|Pharmacy / Supply|Pharmacy / Nursing / Medical|Laboratory|Laboratory / Medical Service|Radiology|ER|ER / Medical Service|OPD|OPD / ER|Ward|Delivery Room / OR|IPC / Hospital-wide|HPA-PEU|Bataraza LGU and community',
     'QMS: Unit/ Process list of the ROA Register (F03 Lists sheet). The Document Controller may add units at the end (separated by |)'),
  ('QMS_COMPLIANCE_FOCAL', '',
     'QMS: username(s) of the Compliance Focal Person(s), who maintain Compliance and Licenses (separated by |)'),
  ('QMS_LICENSE_DUE_DAYS', '30',
     'QMS: calendar days before the renewal date (expiry minus lead time) when a license shows "Renewal due"')
ON CONFLICT (key) DO NOTHING;

/* ---------- 7. Hardened setup ---------- */
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ordo_app') THEN
    GRANT SELECT, INSERT, UPDATE ON qms_roa, qms_obligations, qms_licenses TO ordo_app;
    GRANT SELECT, INSERT ON qms_obligation_evaluations, qms_register_snapshots TO ordo_app;
  END IF;
END $$;
