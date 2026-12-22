-- Hardened database accounts (run ONCE as the PostgreSQL superuser, after the first
-- `npm run migrate`). Two accounts:
--   ordo_owner : owns the tables; used only for migrations (npm run migrate)
--   ordo_app   : used by the running app; can read/write records but cannot
--                    alter tables, disable triggers, or change/delete audit rows.
-- Replace the passwords before running.

CREATE ROLE ordo_owner LOGIN PASSWORD 'CHANGE_OWNER_PASSWORD';
CREATE ROLE ordo_app   LOGIN PASSWORD 'CHANGE_APP_PASSWORD';

-- Hand every object to the owner account (replace "ordo" if you used another name)
REASSIGN OWNED BY ordo TO ordo_owner;
ALTER DATABASE ordo OWNER TO ordo_owner;

\connect ordo
GRANT CONNECT ON DATABASE ordo TO ordo_app;
GRANT USAGE ON SCHEMA public TO ordo_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Records: read and write, no delete (records are voided, never deleted)
GRANT SELECT, INSERT, UPDATE ON users, documents, projects, milestones, tasks, project_updates, settings, sections, sequences TO ordo_app;
-- QMS registers (v1.6.0, migration 004): same rule, no delete
GRANT SELECT, INSERT, UPDATE ON qms_requirements, qms_schedule, qms_actions TO ordo_app;
-- QMS Phase 1.1 (migration 006): escalations UPDATE is limited by a trigger to adding the response; snapshots are insert-only
GRANT SELECT, INSERT, UPDATE ON qms_action_escalations TO ordo_app;
GRANT SELECT, INSERT ON qms_report_snapshots TO ordo_app;
-- QMS Phase 2 (migration 007): registers are never deleted (trigger); evaluations and approved versions are insert-only
GRANT SELECT, INSERT, UPDATE ON qms_roa, qms_obligations, qms_licenses TO ordo_app;
GRANT SELECT, INSERT ON qms_obligation_evaluations, qms_register_snapshots TO ordo_app;
-- QMS Phase 3 (migration 008): KPI lists and the confidential Incident Log, never deleted (trigger)
GRANT SELECT, INSERT, UPDATE ON qms_kpi_years, qms_kpis, qms_incidents TO ordo_app;
-- QMS Phase 4 (migration 009): calibration list and provider register, never deleted (trigger)
GRANT SELECT, INSERT, UPDATE ON qms_equipment, qms_calibrations, qms_providers, qms_provider_evaluations TO ordo_app;
-- QMS Phase 5 (migration 010): audit findings and competence matrix, never deleted (trigger); history is append-only
GRANT SELECT, INSERT, UPDATE ON qms_audit_findings, qms_competence_requirements, qms_personnel TO ordo_app;
GRANT SELECT, INSERT ON qms_personnel_history TO ordo_app;
GRANT USAGE, SELECT ON SEQUENCE qms_personnel_history_id_seq TO ordo_app;
-- Configuration tables that may lose rows
GRANT SELECT, INSERT, UPDATE, DELETE ON sessions, holidays TO ordo_app;
-- Audit: append and read only
GRANT SELECT, INSERT ON audit_log TO ordo_app;
GRANT USAGE, SELECT ON SEQUENCE audit_log_id_seq TO ordo_app;
GRANT SELECT ON schema_migrations TO ordo_app;

-- Tables added by future migrations must be granted the same way (see docs/DEPLOYMENT.md).
