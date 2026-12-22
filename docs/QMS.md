# QMS Monitoring (v1.9.0, Phase 4)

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
| Compliance Focal Person (any role, named in setting `QMS_COMPLIANCE_FOCAL`) | With the Document Controller, maintains compliance obligations, quarterly evaluations, catch-up plans and licenses; sees all registers |
| Patient Safety Officer (any role, named in setting `QMS_INCIDENT_PSO`) | Only person who logs and updates incident reports (AO-10F02) and links their SIRs |
| PSC members and COH (named in setting `QMS_INCIDENT_READERS`) | Read the Incident Log; everyone else sees counts only |
| Engineering focal person (any role, named in setting `QMS_CALIBRATION_FOCAL`) | With the Document Controller, keeps the calibration master list; records results for any item |

Registers (Phase 2): the Document Controller (admin) and the HRMU encoder keep the ROA Register; risk owners
(section heads) update only the status and completion dates of their own actions. Compliance obligations and licenses
are kept by the Document Controller and the Compliance Focal Person only; the HRMU encoder can view them.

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

## Dashboard (indicator definitions version 1.4)

| Area | Time frame | Indicators |
|---|---|---|
| Selected-period performance | Year or quarter chosen | On-time rate; done late; not done; breakdown by manual, section, responsible role or responsible person |
| Current management attention | Today, all years | Overdue, due soon, waiting for verification, returned, escalations awaiting response, open and overdue actions; (1.2) ROA entries with a flag, obligations rated NC this quarter, licenses with renewal due, overdue or expired |
| 12-month trend | Last 12 months by due month | Lines due, done on time, not done by month end, on-time % (current month: only lines already due) |
| SIR and corrective action analytics | Open now; closures in the selected period | Open by stage, source, classification, kind; age (0-30, 31-60, 61-90, over 90 days from detection); closed on time % |

- **On-time rate** = lines done on or before the due date ÷ lines already due (not applicable excluded).
- **Closed on time** = actions closed on or before their committed or target date ÷ closed actions that had a date.
- Breakdowns: per-section lines count under the section, role "Section head", person = the section head account(s).
  Hospital-wide lines count under the responsible role and the assigned account. **"No section (hospital-wide role)"**
  means the activity belongs to a QMS role, not a section. **"No account assigned"** means nobody holds the account yet.
- Version 1.4 only adds two numbers to "Current management attention": equipment needing calibration (due in 30
  days, overdue or do not use; hint: % currently calibrated) and providers whose latest rating is below Acceptable
  (hint: evaluations due), and section 10 of the quarterly report. All 1.3 definitions are unchanged.
- Version 1.3 only adds two numbers to "Current management attention": KPIs below target this year (hint: review
  needed per AO-12) and incident reviews overdue (hint: open incident reports; counts only), and section 9 of the
  quarterly report. All 1.2 definitions are unchanged; reports finalized under 1.2 show no section 9.
- Version 1.2 only adds the three register numbers and a short register section in the quarterly report; all 1.1
  definitions are unchanged. Reports finalized under 1.1 show no register section.
- Every number is clickable and opens the matching filtered list. The chart has a "Show as table" switch.

## Menu badge

QMS Monitoring shows a red count: for section heads, their own overdue, due-soon and returned lines; for the QMS
Coordinator and Administrator, submitted lines waiting for verification that they did not record. Phase 2 adds
register items the person must act on: risk owners, their overdue RTAP or opportunity actions; ROA editors, entries to
report to the COH or with an overdue RTAP; Document Controller and Compliance Focal Person, licenses needing renewal
action and obligations needing a catch-up plan or an SIR.

## Quarterly report: draft and finalized versions

QMS Monitoring > Dashboard > **Report for Qn** shows a live **DRAFT**. The QMS Coordinator clicks **Finalize** to save
a fixed copy (snapshot): year, quarter, data cut-off time, all figures, finalized by and when, version number and
indicator-definitions version. Snapshots cannot be changed or deleted (database guard). Finalizing again creates
version 2, 3 … and needs a reason; older versions show "Superseded by version N". Each finalization is audited.
The printout keeps "Prepared by: QMS Coordinator" and "Noted by: Chief of Hospital" for wet signature.
Who can open finalized reports: Administrator, QMS Coordinator, HRMU and AO/COH. Section heads cannot (hospital-wide figures).

## Risks and Opportunities Register (AO-03F03 Rev 1)

QMS Monitoring > **Risks and opportunities**. Same columns, lists and formulas as the Excel register (checked
against the Excel recalculated by LibreOffice, `server/test/fixtures/roa_excel_cases.json`):

- **RS** = Occurrence × Severity × Degree of control (each 1-5), only when all three are entered.
- **Rating**: compliance status NC → High; otherwise RS 65+ High; RS 28+ or Severity 5 Moderate; else Low.
  Residual rating: the same rule on the residual ratings, without the NC rule.
- **OS** = Σ feasibility score (1-4) × weight (5,5,5,2,2,2,3,1,2,3), only when all 10 are scored: 90+ Excellent,
  60-89 Fair, below 60 Poor.
- **Flags** (the Excel's column AD, in sentence case): Rate risk, RTAP needed, Report to COH, Rate residual,
  Contingency plan needed, RTAP overdue, Rate opportunity, Opportunity plan needed, Opp. action overdue.
- Dashboard = the Excel Dashboard sheet: ratings initial/residual, opportunities, flags, top 10 (residual score, or
  initial if not yet re-rated), heat map (occurrence × severity), by source, by risk type.
- New entries start "For validation"; RO numbers are given by the system. Entries are never deleted: drop them.
- RTAP evaluated "Not effective": **Open SIR** from the entry (AO-03 Step 15); the SIR is linked to the entry.
- **Approved versions**: after the COH approves the register on paper or by e-signature, the Document Controller
  records it; the system saves a fixed copy of all entries with their ratings (version 2, 3 … need a reason).
- Print (F03 layout, landscape) and CSV.

## Compliance obligations (AO-04F01, AO-04F03)

QMS Monitoring > **Compliance**. The master list with each obligation's latest quarterly evaluation (F, P, NC, N/A).
Every evaluation is kept (one row per evaluation, never changed); the latest is the current status. The quarter is
taken from the date evaluated. Flags: Not yet evaluated for the current quarter; Catch-up plan needed (P or NC without
a commit date); Catch-up plan overdue; SIR needed (NC without a linked SIR); Linked ROA entry not marked NC.
Prints: Master List (F01) and Catch-up Plan (F03), with signature lines. Obligations are never deleted: untick Active.

## Licenses and permits (AO-04F02)

QMS Monitoring > **Licenses and permits**. Status is calculated, never typed:
- **File renewal by** = expiry date minus 1 month (AO-04), or the lead time set for the license (1-24 months).
- Valid → **Renewal due** from `QMS_LICENSE_DUE_DAYS` (default 30) days before the file-by date → **Renewal overdue**
  after it while not filed → **Filed, awaiting new license** once the filing date is recorded → **Expired** after the
  expiry date. No expiry date → "No expiry".
- When the new license arrives, **Record new license**: a new row is added and the old one is kept, marked
  **Superseded** and locked. This tracks plan activity No. 16 (license and permit renewal).

## Quality objectives and KPI monitoring (AO-12F01 Rev 0)

- One list per year (decision K2). In January, **Copy from last year** copies definitions and targets, not results.
  The COH approves the list on paper or e-signature; the Coordinator records the date (**Record COH approval**).
  After approval, a change to a KPI, its definition, direction (better when), target or frequency needs a reason and
  the date the COH approved the change; both go into the audit trail. A KPI is never deleted: untick **Active**.
- Who enters results (K1): the head of the indicator owner's section enters Q1-Q4, the explanation and "cause in the
  system"; the QMS Coordinator or Document Controller may enter on their behalf (e.g. KPIs with no section).
- Calculations (same as the F01 Excel, checked against it): latest result = last quarter with a value; status = Met /
  Below target / No data / No target, comparing the latest result with the target in the KPI's direction; quarters
  below target = count of Q1-Q4 below target (shown for comparison with the Excel).
- **Review needed** follows AO-12 Section 5 (decision K3), not the Excel's flag: the last two periods both below
  target, OR the last three results getting worse. The reason is shown.
- Flags: **Result not entered (Qn)** when a quarter's result is still blank 10 working days after the quarter ends
  (Semestral: Q2 and Q4; Annual: Q4); **Explanation needed** when below target with no explanation (saving a result
  below target already requires one, so this appears mainly after a target is changed); **Review needed**; **SIR needed** when below target with a system cause and
  no SIR linked. The Coordinator opens the SIR from the KPI (source "KPI below target"); it links itself.
- Print: **Print F01** (landscape, for signature); CSV for the Coordinator, Document Controller, HRMU and AO/COH.

## Incident Log (AO-10F02 Rev 0) — confidential

- Access (decisions I1, I2): only the PSO logs and updates; PSC members and the COH read; nobody else sees the tab,
  the list or any detail. The QMS dashboard, the menu badge and the quarterly report show counts only. No CSV export.
  The audit trail records the IR No. and the names of the fields changed, never their content.
- Never type names of patients, staff or reporters. The signed incident report form stays with the PSO.
- IR No. = IR-YYYY-NNN by the year received, restarting each year. The date received cannot move to another year.
- Calculated as in the F02 Excel (checked against it): suggested A01 severity from the harm level (the PSO confirms);
  review level = **RCA (PSC)** if sentinel or severity 4-5, **Unit review** if 3, else trend/ unit action; review due =
  received + 30 calendar days (RCA) or + 7 working days (unit review). The system skips Ordo holidays; the Excel did not.
- Flags: **Review overdue** (not Closed and past the review due date, as in the Excel; it stays until Closed),
  **SIR needed** (RCA level with no SIR), **Enter date closed**. Status Closed requires the date closed (I3).
- SIRs: the QMS Coordinator opens the SIR with a neutral title (e.g. "Follow-up of IR-2027-004"); the PSO links it by
  its ACT number.
- Monthly summary (by category, harm level and person affected, by date of incident) and the last-12-months count by
  category for the ROA likelihood review. **Print summary** prints counts only, for the PSC and management review.

## Calibration Master List (AO-14F01 Rev 0)

- Who (decision C1): the Engineering focal person and the Document Controller add, edit and retire equipment and may
  correct a recorded result (with a reason, kept in the audit trail). The head of the equipment's section records
  calibration or verification results and the follow-up of an out-of-calibration result. Others view; section heads see
  their own section's equipment only.
- Every result is kept (decision C2); the list shows the latest. Equipment is never deleted: **Retire** (date and reason)
  keeps it on record and stops monitoring.
- Calculated as in the F01 Excel (checked against it): next due = last calibrated + interval (months, same day of the
  month, as EDATE); status = **Do not use** (latest result out of calibration), **No record** (no date or no interval),
  **Overdue** (next due passed), **Due in 30 days**, **Calibrated**. "% on time" in F01 = calibrated ÷ items listed; the
  screens call it "% currently calibrated" because that is what it measures.
- Out of calibration (decision C3, AO-14 Section 5): the item stays **Do not use** until a later result is within limits.
  Flags: **Check effect on earlier results** until the action is written; **SIR needed** when the action says earlier
  results may have affected patients and no SIR is linked. The Coordinator opens the SIR from the record. An incident
  report is written in the action only by its IR No. (the Incident Log stays confidential).
- Print F01 (items in service) and CSV.

## Provider Register (AO-13F01 Rev 0)

- Who (decision P1): the Compliance Focal Person and the Document Controller register and edit providers (Step 4).
  The head of the end-user section evaluates the providers of that section (Step 8); the focal person and the Document
  Controller may evaluate any provider. HRMU encoder, Coordinator and AO/COH view. A provider is never deleted: untick
  **Active**.
- Each evaluation is kept (decision P3), with its period; the register shows the latest. Calculated as in the F01 Excel
  (checked against it) and Attachment 1: total of the five scores (only when all five are given); 13-15 Acceptable,
  9-12 Improvement required, 5-8 Not acceptable; any score of 1 cannot be Acceptable. Next evaluation: "After each
  delivery/ period" (critical) or "Annually".
- Flags (decision P2): **Evaluation due** when there is no evaluation in the last 12 months (from the date registered
  if never evaluated), the AO-13 minimum for all providers. The system does not invent a date for "after each
  delivery". **Regulatory documents not valid** (field N). **Contract ends in 30 days**. **SIR needed** when the latest
  rating is below Acceptable and no SIR is linked to it (Step 9; source "Provider performance").
- Print F01 (latest evaluation of each active provider) for the BAC, the COH and the management review; CSV.

## One-time import of the Excel registers

1. On a PC with Python and openpyxl: `python3 scripts/registers_from_excel.py <F03 Rev 1.xlsx> <F01 Rev 1.xlsx> registers.json`
   (reads the RO- rows of the register and the rows of the master list; drops the "[To be filled by Risk Owner]" text).
2. On the server: `npm run import-registers -- registers.json --as <admin username>` shows a preview and any problems.
3. If the preview is right: the same command with `--apply`. One audit entry per row; an F01 status becomes the first
   evaluation. The import refuses to run if a register already has rows.

## Database

Migrations `004_qms.sql` (roles, `users.section_code`, sections CQI/ENG/ICT/PSU, tables `qms_requirements`,
`qms_schedule`, `qms_actions`, two settings) and `005_qms_requirements.sql` (the 37 requirements).
Hardened installs: grant `SELECT, INSERT, UPDATE` on the three tables to `ordo_app` (see `sql-admin/hardening.sql`).
`006_qms_phase11.sql` (additive only): due-date confirmation columns on `qms_requirements`; tables
`qms_action_escalations` (insert, response filled once, no delete) and `qms_report_snapshots` (insert only); two
indexes (submitted lines awaiting verification; actions by creation date; year and due-date indexes already exist
from 004); setting `QMS_ESCALATION_TO`. Grants: `SELECT, INSERT, UPDATE ON qms_action_escalations` and
`SELECT, INSERT ON qms_report_snapshots` to `ordo_app` (done by the migration when the role exists).
`007_qms_registers.sql` (additive only): tables `qms_roa`, `qms_obligations`, `qms_obligation_evaluations` (insert only),
`qms_licenses`, `qms_register_snapshots` (insert only); delete blocked on all of them; settings `QMS_ROA_UNITS`,
`QMS_COMPLIANCE_FOCAL`, `QMS_LICENSE_DUE_DAYS`. Grants to `ordo_app` (done by the migration when the role exists):
`SELECT, INSERT, UPDATE ON qms_roa, qms_obligations, qms_licenses` and `SELECT, INSERT ON qms_obligation_evaluations, qms_register_snapshots`.
`008_qms_kpi_incidents.sql` (additive only): tables `qms_kpi_years`, `qms_kpis` (one row per KPI per year) and
`qms_incidents` (IR No. format, Closed requires the date closed, dates in order); delete blocked; settings
`QMS_INCIDENT_PSO` and `QMS_INCIDENT_READERS` (usernames separated by `|`). Grant to `ordo_app` (done by the migration
when the role exists): `SELECT, INSERT, UPDATE ON qms_kpi_years, qms_kpis, qms_incidents`.
Known limit: an administrator can change the two incident settings and so give themselves access; every setting change
is in the audit trail.
`009_qms_calibration_providers.sql` (additive only): tables `qms_equipment`, `qms_calibrations`, `qms_providers`,
`qms_provider_evaluations`; delete blocked; setting `QMS_CALIBRATION_FOCAL`. Grant to `ordo_app` (done by the migration
when the role exists): `SELECT, INSERT, UPDATE ON qms_equipment, qms_calibrations, qms_providers, qms_provider_evaluations`.
