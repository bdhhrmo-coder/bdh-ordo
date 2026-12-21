# Subay: BDH Document and Quality Monitoring System

*Subay* (Bisaya: to follow, to track). Formerly named **BDH Ordo**; "ordo" stays as the internal code name
(repository, package names, database `ordo`, roles `ordo_app`/`ordo_owner`, Windows service `BDH-Ordo`,
folder `C:\BDH\Ordo`). Only the names people see were changed.

Replaces the HRMU document-tracking workbook from **4 January 2027** and adds monitoring of
CQI / Management Committee–approved projects. Register, tracker and monitoring only — **no routing**.

- **Server:** Node.js 20+ (Express) · **Database:** PostgreSQL 16 · **Web client:** React + TypeScript + Tailwind (built files in `client/dist`)
- Runs on the hospital LAN at `http://<server>:8090`. One Windows service, one database.
- Planned to be rebuilt inside the Django HRIS later; the data model in `server/sql/001_schema.sql` is the migration source.

## What it does

| Area | Function |
|---|---|
| Register | Incoming / outgoing / internal records with automatic numbers `BDH-IN-2027-000001`, `BDH-OUT-…`, `BDH-INT-…` (never reused; records are voided, not deleted) |
| ARTA (RA 11032) | Transaction type and classification → acknowledgement due date and working-day deadline computed automatically (weekends and listed holidays skipped); overdue, due-soon and acknowledgement-overdue flags; deadline compliance % |
| Endorsements | Endorsement/Referral No. `C-2027-0001` issued automatically once a referral date is entered on an ARTA item; never changed afterwards |
| Confidential | Flag hides subject and details from Public Assistance accounts (they see number, date, status) |
| Projects | HRMU enters approved projects and assigns a Project Lead; the lead adds milestones (and optional tasks) and posts a status update every two weeks; weighted progress; health = On Track / At Risk / Delayed / **Not Updated (14 days)** |
| Dashboard | Needs-attention list, ARTA compliance, project health — AO and COH see it read-only |
| Audit | Every change recorded with before/after values, user and IP; append-only and hash-chained (“Check integrity” button) |
| Admin | Users and roles, temporary passwords, deadline settings, holidays, offices, number series |

## Roles

| Role | Can do |
|---|---|
| Administrator (HRMU) | Everything, including users and settings |
| HRMU encoder | Register and update records, void records, create projects, export, view audit |
| Public Assistance | Register and update non-confidential records only |
| AO / COH | View everything (dashboards, register, projects, audit); no changes |
| Project Lead | Own projects only: milestones, tasks, status updates. No access to the register |

## Folder layout

```
server/            API + web server (Node.js)
  src/             index.js (app), auth.js, audit.js, numbering.js, workdays.js, routes/*
  sql/             001_schema.sql, 002_reference_data.sql  (applied by `npm run migrate`)
  sql-admin/       hardening.sql (two database accounts; run once by ICTU)
  scripts/         create-admin.js, seed-demo.js (training DB only), backup.bat, restore-test.bat
  test/            api.test.js (22 end-to-end tests against PostgreSQL)
client/            React source; client/dist = built web app served by the server
docs/              DEPLOYMENT.md (ICTU), GO-LIVE-CHECKLIST.md (29 Dec), USER-GUIDE.md
```

## Look and feel

"Jade Pebble Morning" palette with the Bataraza District Hospital seal (`client/src/assets/bdh-seal.png`, favicon in `client/public`).
All colours are set in two places: `client/tailwind.config.js` (palette) and `client/src/lib/ui.ts` (buttons, inputs, status pills).
Light mode is the default; each user can switch to dark mode from the header. Fonts (Inter, JetBrains Mono) are bundled, so the
system needs no internet access to display correctly.

## Developer quick start

```bash
# PostgreSQL running locally with a database "ordo"
cd server && cp .env.example .env    # set DATABASE_URL
npm install && npm run migrate && npm run create-admin -- yourname "Your Name"
npm start                            # http://localhost:8090

cd ../client && npm install && npm run dev   # optional: live-reload UI on :5173 (proxies /api)
npm run build                                # rebuild client/dist after UI changes

cd ../server && npm test             # needs a separate database "ordo_test" (it is wiped)
```

## Known limits (by design for 4 January)

- No routing, notifications or e-mail; flags show in the app only.
- No file attachments — paper originals stay in the HRMU files.
- HTTP on the LAN (same as the HRIS). Passwords travel unencrypted on the local network; add HTTPS when ICTU can issue an internal certificate.
- ARTA compliance scoring (C1–C15) and the response log are not included yet (planned February).
- 2026 records stay in the old tracker (read-only); the register starts clean on 4 January 2027.
