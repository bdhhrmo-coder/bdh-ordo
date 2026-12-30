# BDH Atiman release notes (formerly BDH Ordo)

## v1.5.9 (December 30, 2026)
- Sign-in page: "Atiman:" is green text only, without the highlight box. No other change from v1.5.8.

## v1.5.8 (December 30, 2026)
- Final title: "Atiman: BDH Document and Quality Monitoring System". No other change from v1.5.7.

## v1.5.7 (December 30, 2026)
Sign-in page only. No change to sign-in rules, records, settings or tables; no migration.
- Larger official seal, hospital name and system title. **Atiman** is highlighted in green.
- Full title shown as "Atiman: BDH Documents and Quality Management System" (replaced in v1.5.8).

## v1.5.6 (December 30, 2026)
Everything in v1.5.5, plus the new name and sign-in page. No change to records, rules, settings or tables; no migration.
- **New name:** Atiman: BDH Document and Quality Monitoring System. The sign-in page, browser tab, sidebar, red banner, paper register, email panel and guide say BDH Atiman. The server folder, service, database and backup names stay the same.
- **New sign-in page.** Usernames, passwords, lockout and "Remember me" work as before. "System unavailable. Use the paper register." appears only when the server does not answer.
- **Version number** shown on the sign-in page and at the bottom of the sidebar.
- The email templates keep the wording of BDH-ADM-ARTA-01 Rev. 1, which still says "BDH Ordo" in two notes, until that document is revised.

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
