# BDH Ordo release notes

## v1.10.1 (December 30, 2026; not released)
- Contains all v1.5.5 corrections below, and the same corrections in QMS Monitoring. No migration.

## v1.10.0 (not released; branch qms-5, on top of v1.9.0)
- QMS Monitoring gets the last two registers (rules: `docs/QMS.md`):
  **Audit findings** (AO-08F06: auditors record and verify, section heads enter the action and target date; Overdue,
  escalate and SIR needed flags; F06 Summary by clause and area and the area score/ audit frequency of AO-08
  Attachments 1-2; Print F06) and **Competence** (AO-15F01: HRMU keeps the matrix and pastes the monthly Kaagapay staff
  list with a preview; section heads assess their own staff; everyone else sees counts by section; same license,
  refresher and gap formulas as the Excel; position requirements with Review due).
- After migrating: Administration > Deadlines & lists: set `QMS_AUDITORS` (usernames of the Lead, Internal Audit and
  the internal auditors, separated by `|`); check `QMS_AUDIT_AREAS` against the org chart.
- QMS dashboard and quarterly report section 11 show audit finding and competence counts (definitions version 1.5).
- Migration `010_qms_audit_competence.sql` (additive; rows cannot be deleted). **New tables**: hardened installs must run, as `ordo_owner`:
  `GRANT SELECT, INSERT, UPDATE ON qms_audit_findings, qms_competence_requirements, qms_personnel TO ordo_app;`
  `GRANT SELECT, INSERT ON qms_personnel_history TO ordo_app; GRANT USAGE, SELECT ON SEQUENCE qms_personnel_history_id_seq TO ordo_app;`
  (the migration does it if `ordo_app` exists).
- No new packages. No email or SMS. No file upload (the staff list is pasted). No import (the F06 and F01 Excel files
  had only example rows).

## v1.9.0 (not released; branch qms-4, on top of v1.8.0)
- QMS Monitoring gets two more registers (rules: `docs/QMS.md`):
  **Calibration** (AO-14F01: master list with the full history of results; same next-due and status formulas as the
  Excel; out-of-calibration follow-up and SIR; retire instead of delete; Print F01) and **Providers** (AO-13F01:
  register with one evaluation per period; Attachment 1 rating with a live preview; Evaluation due after 12 months;
  SIR when below Acceptable; Print F01 for the BAC, COH and management review).
- Calibration list kept by the Engineering focal person (Administration > Deadlines & lists > `QMS_CALIBRATION_FOCAL`)
  and the Document Controller; section heads record results for their own equipment. Provider register kept by the
  Compliance Focal Person and the Document Controller; end-user section heads evaluate their own providers.
- QMS dashboard and quarterly report section 10 show calibration and provider counts (definitions version 1.4).
- Migration `009_qms_calibration_providers.sql` (additive; rows cannot be deleted). **New tables**: hardened installs must run, as `ordo_owner`:
  `GRANT SELECT, INSERT, UPDATE ON qms_equipment, qms_calibrations, qms_providers, qms_provider_evaluations TO ordo_app;`
  (the migration does it if `ordo_app` exists).
- No new packages. No email or SMS. No import (the F01 Excel files had only example rows).

## v1.8.0 (not released; branch qms-3, on top of v1.7.0)
- QMS Monitoring gets two more registers (rules: `docs/QMS.md`):
  **KPIs** (AO-12F01: one list per year, copied each January; COH approval date recorded; section heads enter their
  own quarterly results and explanations; Review needed follows AO-12; Open SIR when the cause is in the system;
  Print F01) and the **Incident Log** (AO-10F02: confidential; only the PSO logs and updates, PSC members and the COH
  read, everyone else sees counts only; review level and due date as in the Excel; monthly summary; counts-only printout).
- QMS dashboard and quarterly report show KPIs below target and incident reviews overdue (definitions version 1.3).
- Migration `008_qms_kpi_incidents.sql` (additive; rows cannot be deleted). **New tables**: hardened installs must run, as `ordo_owner`:
  `GRANT SELECT, INSERT, UPDATE ON qms_kpi_years, qms_kpis, qms_incidents TO ordo_app;` (the migration does it if `ordo_app` exists).
- After migrating: Administration > Deadlines & lists: set `QMS_INCIDENT_PSO` (the PSO's username) and
  `QMS_INCIDENT_READERS` (PSC members and the COH, separated by `|`). Then the Coordinator enters the year's KPI list.
- No new packages. No email or SMS. No import (the F01 and F02 Excel files had no real rows).

## v1.7.0 (not released; branch qms-2, on top of v1.6.1)
- QMS Monitoring gets three registers, replacing the Excel files (rules: `docs/QMS.md`):
  **Risks and opportunities** (AO-03F03 Rev 1: same formulas, flags and dashboard as the Excel; approved versions kept
  as fixed copies; Open SIR when an RTAP is not effective), **Compliance** (AO-04F01 master list, quarterly
  evaluations kept per quarter, catch-up plan AO-04F03, SIR link) and **Licenses and permits** (AO-04F02, renewal
  date = expiry minus 1 month, status calculated; a renewed license is a new row, the old one kept as superseded).
- Compliance and licenses: maintained by the Document Controller and the Compliance Focal Person
  (Administration > Deadlines & lists > `QMS_COMPLIANCE_FOCAL`, account username); HRMU encoder view only.
  Risk owners update only the status and completion dates of their own ROA actions.
- QMS dashboard, menu badge and quarterly report show register counts (definitions version 1.2).
- Migration `007_qms_registers.sql` (additive; rows cannot be deleted). **New tables**: hardened installs must run, as `ordo_owner`:
  `GRANT SELECT, INSERT, UPDATE ON qms_roa, qms_obligations, qms_licenses TO ordo_app;`
  `GRANT SELECT, INSERT ON qms_obligation_evaluations, qms_register_snapshots TO ordo_app;` (the migration does it if `ordo_app` exists).
- After migrating: set `QMS_COMPLIANCE_FOCAL`, then import the Excel registers once (preview first):
  `python3 scripts/registers_from_excel.py <F03.xlsx> <F01.xlsx> registers.json`, then
  `npm run import-registers -- registers.json --as <admin>` and again with `--apply`. Licenses are entered by hand
  (the F02 had no rows).
- No new packages. No email or SMS.

## v1.6.1 (not released; branch feature/qms-phase-1.1-dashboard-enhancement, on top of v1.6.0)
- QMS dashboard rebuilt on the same page in four areas: selected-period performance (by manual, section, role or
  person), current management attention, 12-month trend (chart or table), SIR and action analytics. Numbers open the
  matching filtered list.
- **Verify selected** on the monitoring schedule (verify only; no self-verification; one audit entry per line).
- **Escalation history** on SIRs and actions, with management response.
- **Due-date confirmation** of requirements by the Document Controller.
- Red count on the QMS Monitoring menu.
- Quarterly report: **Draft** and **Finalized** versions (fixed snapshots, never overwritten).
- Migration `006_qms_phase11.sql` (additive). **New tables**: hardened installs must run, as `ordo_owner`:
  `GRANT SELECT, INSERT, UPDATE ON qms_action_escalations TO ordo_app;`
  `GRANT SELECT, INSERT ON qms_report_snapshots TO ordo_app;` (the migration does it if `ordo_app` exists).
- No new packages. No email or SMS. Rules and definitions: `docs/QMS.md`.

## v1.6.0 (not released; branch qms-1)
- New **QMS Monitoring** menu: monitoring schedule from the QMS manuals (37 activities), SIR and action tracker,
  QMS dashboard, My items, printable quarterly report, CSV exports. Rules: `docs/QMS.md`.
- New roles: **QMS Coordinator** and **Section head / focal person** (needs a section; sees only their section's QMS
  items and the projects they lead). Users now have a section (Administration > Users).
- New sections CQI, ENG, ICT, PSU. New number series ACT.
- Main dashboard shows four QMS cards for Admin, HRMU, QMS Coordinator, AO/COH and section heads.
- Migrations `004_qms.sql`, `005_qms_requirements.sql`. **New tables**: hardened installs must run
  `GRANT SELECT, INSERT, UPDATE ON qms_requirements, qms_schedule, qms_actions TO ordo_app;` as `ordo_owner` after migrating.
- `npm run seed-demo` now also loads QMS demo data (training databases only).

## v1.5.5 (December 30, 2026)
Corrections from the go-live tests. No new screen, rule, setting, table or package; no migration.
- **System freeze:** when about ten people pressed Register or Save at the same moment, the system could stop answering until it was restarted. Corrected.
- **Work undone by an old form:** if two people had the same record open, the second to save could undo the first one's release or acknowledgement without a warning. The second person now sees a message and nothing is overwritten.
- **Office left blank:** a record with no responsible office, or a project with no owner section, could not be saved ("Something went wrong on the server"). Corrected.
- **Database restart:** a restart of PostgreSQL stopped the BDH Ordo program. It now keeps running, shows the red banner, and continues when the database is back.
- **Same-moment changes:** two people changing the same milestone, task or user account at once now both keep their change; nothing can be added to a project after it is cancelled or closed.
- **Error log** no longer prints the contents of a record.
- **Backup:** an unfinished backup file is named INCOMPLETE. Copy the new `backup.bat` and set your paths again.
- **New check for ICTU:** `npm run server-check` (see DEPLOYMENT.md, section 10).

## v1.5.4 (December 16, 2026)
- The email matrix importer (`scripts/import_email_matrix.py`) also reads the Matrix in the BDH manual format (BDH-ADM-ARTA-01 Rev. 1, 42 pages). No change to the running system.

## v1.5.3 (December 16, 2026)
- Email panel: "After sending" note telling staff what to record in BDH Ordo (Matrix Part II-B / 6.3).
- Email templates loaded from the Matrix Rev. 1.

## v1.5 (December 15, 2026)
- Sign-in: **Remember me** (7 days, unticked by default, recorded in the audit trail). Changing or resetting a password ends all remembered sign-ins.
- Document panel: **Recommended email response** from BDH-ADM-ARTA-01.
- Migration `003_email_settings.sql`: adds three settings (office email, trunk line, PACD contact) shown under Administration > Deadlines & lists. No new tables, so no new GRANT lines.

After updating to v1.5 or later, the HRMU Head enters the official office email, trunk line and PACD contact under **Administration > Deadlines & lists**. Until then the emails show [CONTACT DETAILS].
