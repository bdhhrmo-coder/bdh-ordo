# QMS Monitoring (v1.6.0, Phase 1)

One place to see whether the monitoring activities required by the QMS manuals (AO-00 to AO-14) are done on time,
and to follow every SIR, management review action and change review until it is closed.
Signed forms (SIR form AO-09F02, minutes, reports) stay on paper or e-signature. The system keeps dates, status and
where the record is filed. No attachments in this version. Never type patient or employee names.

## Who does what

| Role | What they do |
|---|---|
| Administrator (Document Controller) | Keeps the requirements list; can do everything below |
| QMS Coordinator (`qms`) | Creates the yearly schedule, verifies or returns records, moves due dates (with reason), marks lines not applicable, verifies actions, extends committed dates, cancels items, prints the quarterly report |
| HRMU encoder (`hrmo`) | Records lines and opens SIRs/actions from submissions received; cannot verify |
| Section head / focal person (`owner`, must have a section) | Sees and records only their section's lines and lines assigned to them; updates their SIRs/actions (correction, root cause, action, dates) |
| AO / COH (`viewer`) | Read only |

Nobody verifies their own entry: the person who recorded a line, or who completed or is responsible for an action,
cannot verify it. The assigned verifier (e.g. the internal auditor for an audit SIR) may verify actions.
The Document Controller verifies the QMS Coordinator's own items.

## Monitoring schedule

- The requirements list (37 activities, QR-001 to QR-037) was taken from the manuals. Due dates marked "assumed" in
  the notes must be confirmed by the Document Controller.
- **Create schedule** builds one line per requirement per period (month, quarter, half or year) for the chosen year;
  per-section requirements get one line for each section (the sections ticked, or every section with a section head
  account). Running it again only adds missing lines.
- Due date: either N working days after the period ends (weekends and listed holidays skipped), or a fixed month/day
  each year (moved back to the last working day).
- Status: Pending, Due soon (within `QMS_DUE_SOON_DAYS`, default 7), Overdue, Submitted (recorded, waiting for
  verification), Returned, Verified, Not applicable. "Late" = done after the due date.
- **On-time rate** = lines done on or before the due date ÷ lines already due in the period (not-applicable excluded).

## SIR and Action Tracker (ACT-YYYY-NNN)

| Stage (SIR) | Due |
|---|---|
| SIR issued | 3 working days after detection |
| Root cause analysis | Minor 10, Major 15 working days after issue; Sentinel 30 days after detection |
| Corrective action completed | Committed date |
| Implementation verified | 1 month after the committed date |
| Effectiveness verified | 3 to 6 months after completion; "Not effective" means re-issue the SIR with a new number |

MR actions and Other items: target date, completion, one verification. Change review: post-implementation review due
3 months after the change unless a date is set. An overdue action is flagged "escalate to the next management level".
Extending a committed date: QMS Coordinator only, with the reason (delay beyond the section's control); audited.

## Report

QMS Monitoring > Dashboard > **Report for Qn**: printable summary, rates by manual and section, overdue activities and
open items, with "Prepared by: QMS Coordinator" and "Noted by: Chief of Hospital" lines for wet signature.

## Database

Migrations `004_qms.sql` (roles, `users.section_code`, sections CQI/ENG/ICT/PSU, tables `qms_requirements`,
`qms_schedule`, `qms_actions`, two settings) and `005_qms_requirements.sql` (the 37 requirements).
Hardened installs: grant `SELECT, INSERT, UPDATE` on the three tables to `ordo_app` (see `sql-admin/hardening.sql`).
