# BDH Ordo release notes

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
