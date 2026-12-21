# Subay release notes (internal code name: BDH Ordo)

## Rebrand to Subay (not released; branch claude/project-thread-rq1i50, on top of v1.6.1)
- New system name on screen: **Subay: BDH Document and Quality Monitoring System** (replaces "BDH Ordo").
  Changed: browser tab title, login page (wordmark, welcome line, footer; description and three feature lines worded by Athan, incl. Quality & Compliance Monitoring), sidebar name, server-down banner,
  paper register printout, Email panel notes, QMS report footer and dashboard note, user guide, README, install guide prose.
- Not changed (internal code name "ordo"): database and role names, `.env` keys, package and file names,
  the `X-Requested-With: ordo` header, Windows service `BDH-Ordo`, folder `C:\BDH\Ordo`, firewall rule name.
  No migration, no data change, no new settings. An update is the usual client rebuild + service restart.
- Email Response Matrix text (`client/src/data/emailMatrix.json`) still says "BDH Ordo" because it is copied word for word
  from the controlled document BDH-ADM-ARTA-01; it changes when that document is revised and re-imported.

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
