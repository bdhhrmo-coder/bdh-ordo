# QMS Monitoring (v1.6.1, Phase 1.1)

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

- The requirements list (37 activities, QR-001 to QR-037) was taken from the manuals. The plan listed 38: the 38th,
  "file renewal of each license or permit" (AO-04F02), is not a calendar activity because each license has its own
  expiry date. It will be tracked per license in the Phase 2 Licenses register (decided December 21, 2026).
- **Due-date confirmation:** every requirement shows "Confirmed" or "Not yet confirmed". Only the Document Controller
  (Administrator) can click **Confirm due date**; it records who and when, and is audited. Changing the frequency or
  due rule of a requirement sets it back to "Not yet confirmed". Filter: Requirements > "Due date not yet confirmed".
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

## Verify Selected (QMS Coordinator)

Monitoring schedule > **Verify selected**. Tick boxes appear only on lines you may verify: Submitted, and not recorded
by you. The review window lists every ticked record by name before you confirm. Rules:
- Verify only. To return a record, open it and give the reason (one record at a time).
- If any ticked line cannot be verified (not applicable, not recorded, already verified or returned, or recorded by
  you), nothing is saved and the problem lines are named.
- Each line gets its own audit entry ("Verified in a batch of N"). At most 200 lines at once.

## Escalation history (SIR and actions)

This records escalations made under the existing SIR rules (manual AO-09); it adds no new procedure.
In an action, **Escalations > Record escalation**: level (defaults to the next level), escalated to (from the setting
`QMS_ESCALATION_TO`, or Other), date and time, remarks. Later, **Record management response** once per escalation.
Entries cannot be edited or deleted (database guard); every entry and response is audited. An action can have many
escalations. The list shows "Last escalation" and the dashboard counts escalations still awaiting a response.

## Dashboard (indicator definitions version 1.1)

| Area | Time frame | Indicators |
|---|---|---|
| Selected-period performance | Year or quarter chosen | On-time rate; done late; not done; breakdown by manual, section, responsible role or responsible person |
| Current management attention | Today, all years | Overdue, due soon, waiting for verification, returned, escalations awaiting response, open and overdue actions |
| 12-month trend | Last 12 months by due month | Lines due, done on time, not done by month end, on-time % (current month: only lines already due) |
| SIR and corrective action analytics | Open now; closures in the selected period | Open by stage, source, classification, kind; age (0-30, 31-60, 61-90, over 90 days from detection); closed on time % |

- **On-time rate** = lines done on or before the due date ÷ lines already due (not applicable excluded).
- **Closed on time** = actions closed on or before their committed or target date ÷ closed actions that had a date.
- Breakdowns: per-section lines count under the section, role "Section head", person = the section head account(s).
  Hospital-wide lines count under the responsible role and the assigned account. **"No section (hospital-wide role)"**
  means the activity belongs to a QMS role, not a section. **"No account assigned"** means nobody holds the account yet.
- Every number is clickable and opens the matching filtered list. The chart has a "Show as table" switch.

## Menu badge

QMS Monitoring shows a red count: for section heads, their own overdue, due-soon and returned lines; for the QMS
Coordinator and Administrator, submitted lines waiting for verification that they did not record.

## Quarterly report: draft and finalized versions

QMS Monitoring > Dashboard > **Report for Qn** shows a live **DRAFT**. The QMS Coordinator clicks **Finalize** to save
a fixed copy (snapshot): year, quarter, data cut-off time, all figures, finalized by and when, version number and
indicator-definitions version. Snapshots cannot be changed or deleted (database guard). Finalizing again creates
version 2, 3 … and needs a reason; older versions show "Superseded by version N". Each finalization is audited.
The printout keeps "Prepared by: QMS Coordinator" and "Noted by: Chief of Hospital" for wet signature.
Who can open finalized reports: Administrator, QMS Coordinator, HRMU and AO/COH. Section heads cannot (hospital-wide figures).

## Database

Migrations `004_qms.sql` (roles, `users.section_code`, sections CQI/ENG/ICT/PSU, tables `qms_requirements`,
`qms_schedule`, `qms_actions`, two settings) and `005_qms_requirements.sql` (the 37 requirements).
Hardened installs: grant `SELECT, INSERT, UPDATE` on the three tables to `ordo_app` (see `sql-admin/hardening.sql`).
`006_qms_phase11.sql` (additive only): due-date confirmation columns on `qms_requirements`; tables
`qms_action_escalations` (insert, response filled once, no delete) and `qms_report_snapshots` (insert only); two
indexes (submitted lines awaiting verification; actions by creation date; year and due-date indexes already exist
from 004); setting `QMS_ESCALATION_TO`. Grants: `SELECT, INSERT, UPDATE ON qms_action_escalations` and
`SELECT, INSERT ON qms_report_snapshots` to `ordo_app` (done by the migration when the role exists).
