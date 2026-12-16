# Go / No-Go — 29 December 2026

**Decides:** HRMU head. **Rule:** every item marked ★ must pass. If any ★ item fails, the HRMU tracker continues for January and go-live moves to **1 February 2027**.

## A. Installation (ICTU) — complete by 28 December
| # | Check | Pass when | Result |
|---|---|---|---|
| ★A1 | Installed on the hospital server as a service | `http://<server>:8090` opens from 3 different PCs (HRMU, PACD, AO) | |
| ★A2 | Survives a restart | Server rebooted → app comes back without anyone signing in to Windows | |
| ★A3 | Hardened database accounts | `.env` uses `ordo_app`; owner password not in `.env` | |
| ★A4 | Nightly backup runs | `backup-log.txt` shows OK for at least one scheduled run | |
| ★A5 | Restore tested | `restore-test.bat` counts match the dashboard | |
| A6 | Resource check | HRIS and health information system still respond normally after install | |
| A7 | Power | Server and its network switch on a UPS | |
| A8 | Administrator | HRMU head signed in once, changed the temporary password, and can open Administration → Users | |

## B. Set-up (HRMU system owner)
| # | Check | Pass when | Result |
|---|---|---|---|
| ★B1 | Accounts | Every HRMU, PACD, AO and COH user has an individual account and has signed in once | |
| ★B2 | 2027 holidays | All regular, special non-working and local holidays for 2027 entered (Admin → Holidays) | |
| ★B3 | Deadline settings | ARTA and internal working-day periods checked against current policy (Admin → Deadlines & lists) | |
| B4 | Lists | Offices and document types match HRMU usage | |
| B5 | Project leads | Accounts made for the first project leads (onboarding last week of January) | |

## C. Function test (HRMU + PACD, on the live server, then void the test records)
| # | Check | Pass when | Result |
|---|---|---|---|
| ★C1 | Register incoming ARTA request | Number `BDH-IN-2026-…` issued; acknowledgement and deadline dates correct by hand-count | |
| ★C2 | Acknowledge, release | Flags clear; status Released; history shows both | |
| ★C3 | Referral | Endorsement No. issued once; cannot change | |
| ★C4 | Confidential | PACD sees “Confidential record” only; cannot edit it | |
| ★C5 | Void | Needs a reason; record stays, marked Void; number not reused | |
| ★C6 | Roles | AO/COH cannot change anything; PACD cannot open Projects or Audit | |
| ★C7 | Audit | “Check integrity” says Intact | |
| C8 | Export | CSV opens in Excel with correct columns | |
| C9 | Projects | Create a project, lead posts an update, dashboard shows it | |

> Test records created on 29 December are numbered in the **2026** series and stay voided. The 2027 series starts clean at `BDH-IN-2027-000001` on 4 January.

## D. People
| # | Check | Pass when | Result |
|---|---|---|---|
| ★D1 | Encoders trained | HRMU and PACD encoders each registered, acknowledged and released one record unaided | |
| ★D2 | Fallback ready | Printed paper registers (Register → Paper register) at the HRMU and PACD desks; encoders know to log there when the red “cannot reach the server” banner shows, encode later and write the control number on the sheet; HRMU corrects the ARTA clock start | |
| D3 | Old tracker | No new entries in HRMO_Document_Tracker_2 after 31 December 2026; HRMU keeps updating its open 2026 items there until closed | |

## Decision

☐ **GO** — live on 4 January 2027  ☐ **NO-GO** — tracker continues; new date: ____________

Signed: ______________________ (HRMU head)  Date: ____________
