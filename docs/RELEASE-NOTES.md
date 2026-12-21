# BDH Ordo release notes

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
