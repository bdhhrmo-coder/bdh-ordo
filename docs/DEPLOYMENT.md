# Installation guide — for ICTU (Windows Server)

> **Name:** staff see **BDH Atiman**. The program folder `C:\BDH\Ordo`, the service `BDH-Ordo`, the database `ordo`, its accounts and the firewall rule keep the old name on purpose. Do not rename them.

Target: the hospital server already running the HRIS. Install after clinic hours, under ICTU change control.
Estimated time: 1½–2 hours including checks. Have the HRMU system owner present for step 7.

## 0. Before you start (resource check)

- [ ] Free RAM ≥ 2 GB and free disk ≥ 10 GB on the data drive (PostgreSQL + 30 days of backups).
- [ ] Port **8090** (web) and **5432** (PostgreSQL) are not used: `netstat -ano | findstr ":8090 :5432"`. If 5432 is taken, install PostgreSQL on 5433 and use that port below.
- [ ] Take the usual server snapshot / backup of the HRIS and health information system first.
- [ ] Installers ready (offline copies are fine): **Node.js 22 LTS (x64 .msi)**, **PostgreSQL 16 (x64, EDB installer)**, optional **NSSM 2.24** (service wrapper).

## 1. Install PostgreSQL 16

Run the EDB installer → keep defaults (service “postgresql-x64-16”, port 5432) → set a strong **postgres** superuser password and store it in the ICTU password register. Skip Stack Builder.

## 2. Install Node.js 22 LTS

Run the .msi with defaults. Check in a new Command Prompt: `node -v` → v22.x.

## 3. Create the database

Open **SQL Shell (psql)** as `postgres`, then:

```sql
CREATE ROLE ordo LOGIN PASSWORD 'TEMP-SETUP-PASSWORD';
CREATE DATABASE ordo OWNER ordo;
```

## 4. Copy the application

Unzip the release to `C:\BDH\Ordo` (so you have `C:\BDH\Ordo\server` and `C:\BDH\Ordo\client\dist`).

```bat
cd C:\BDH\Ordo\server
npm ci --omit=dev
copy .env.example .env
notepad .env
```

In `.env` set for now:

```
PORT=8090
DATABASE_URL=postgres://ordo:TEMP-SETUP-PASSWORD@localhost:5432/ordo
CLIENT_DIST=../client/dist
SESSION_HOURS=10
```

## 5. Create the tables and the first administrator

```bat
npm run migrate
npm run create-admin -- hrmu.admin "Full Name of the HRMU Head"
```

Write down the temporary password shown; hand it to the HRMU head in person. The HRMU head is the only Administrator in BDH Atiman.

## 6. Harden the database accounts (once)

Edit `server\sql-admin\hardening.sql`: replace the two passwords. Then:

```bat
"C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -d ordo -f sql-admin\hardening.sql
```

Update `.env` so the running app uses the restricted account and does **not** hold the owner password:

```
DATABASE_URL=postgres://ordo_app:APP-PASSWORD@localhost:5432/ordo
MIGRATE_ON_START=false
```

The app account can read and write records but **cannot delete records, change audit entries, or alter tables**.
Migrations (only during updates) are run with the owner account: see “Updating” below.

## 7. Run as a Windows service

With NSSM (recommended):

```bat
nssm install BDH-Ordo "C:\Program Files\nodejs\node.exe" "src\index.js"
nssm set BDH-Ordo AppDirectory C:\BDH\Ordo\server
nssm set BDH-Ordo AppStdout C:\BDH\Ordo\logs\service.log
nssm set BDH-Ordo AppStderr C:\BDH\Ordo\logs\service-error.log
nssm set BDH-Ordo Start SERVICE_AUTO_START
nssm start BDH-Ordo
```

(Without NSSM: Task Scheduler → “At startup”, run `node.exe src\index.js` in `C:\BDH\Ordo\server`, “Run whether user is logged on or not”, restart on failure every 1 minute.)

Firewall: allow inbound TCP 8090 from the hospital LAN only:

```bat
netsh advfirewall firewall add rule name="BDH Ordo 8090" dir=in action=allow protocol=TCP localport=8090 remoteip=localsubnet
```

Check from another PC: `http://<server-ip>:8090` shows the sign-in page. The system owner signs in and sets a new password.

## 8. Backups (same day)

1. As the Windows account that will run the task, create `%APPDATA%\postgresql\pgpass.conf` with one line:
   `localhost:5432:ordo:ordo_owner:OWNER-PASSWORD` (restrict the file to that account).
2. Edit paths at the top of `server\scripts\backup.bat` (`BACKUP_DIR` on the data or backup drive).
3. Task Scheduler → daily **10:00 PM** → `backup.bat`. Run it once now and check `backup-log.txt` says OK.
4. Weekly: copy the latest `.dump` to the off-server backup drive.
5. **Restore test before go-live, then monthly:** `restore-test.bat D:\OrdoBackups\ordo-YYYYMMDD-HHMM.dump` → counts must match the live dashboard.

## 9. Power and outages

- Put the server (and the network switch it uses) on a **UPS** so short brownouts do not stop BDH Atiman. The Windows service starts again by itself after a reboot.
- BDH Atiman needs **no internet**: fonts, seal and all code are served from this server. Only the hospital network must be up.
- If the server stops while staff have BDH Atiman open, a red banner tells them to keep open forms as they are and use the **paper register** (`http://<server>:8090/paper-register.html`, print copies in advance). It checks again every 15 seconds and disappears when the server is back; nothing is stored on the PCs.
- If the server is already down when someone opens BDH Atiman, the browser shows its own "can't reach this page" error. Showing BDH Atiman's own outage page in that case would need HTTPS on the LAN (a local certificate). That is an option for later, not needed for go-live.

## 10. Check of the server (`npm run server-check`)

Open Command Prompt **as Administrator**:

```bat
cd C:\BDH\Ordo\server
npm run server-check
```

It only reads. It checks the computer, settings, Windows service, database, audit trail, training accounts, holidays and last backup, and saves `server-check-<date>.txt` in the same folder. The report has counts only, no names or records. Run it every working day in the first two weeks, then weekly. `[FAIL]` must be corrected; `[LOOK]` needs someone to look.

Before go-live and after each update, run the full check **after office hours** (about 2 minutes; the computer is busy during the test):

```bat
npm run server-check -- --full
```

It asks for the `postgres` password, then also restores the newest backup and tests the speed with 30 made-up users. Both use separate databases (`ordo_check_restore`, `ordo_check_load`) that are removed afterwards. The live records are not touched.

## 11. Restoring the live database from a backup

Only when the live database is lost or damaged, with the HRMU head's approval. Everything entered after the backup is lost and must be encoded again from the paper register.

```bat
nssm stop BDH-Ordo
cd "C:\Program Files\PostgreSQL\16\bin"
psql -U postgres -c "ALTER DATABASE ordo RENAME TO ordo_damaged"
psql -U postgres -c "CREATE DATABASE ordo OWNER ordo_owner"
pg_restore -U postgres -d ordo D:\OrdoBackups\ordo-YYYYMMDD-HHMM.dump
nssm start BDH-Ordo
```

Always restore into the new, empty database, never over the old one. Then run `npm run server-check` and keep `ordo_damaged` until the HRMU head confirms the records.

## Updating to a new version

Do this outside office hours, after telling users that BDH Atiman will be down for about 15 minutes. Data stays in PostgreSQL; an update replaces the program files only.

1. **Stop and back up.** Open Command Prompt as Administrator:
   ```bat
   nssm stop BDH-Ordo
   cd C:\BDH\Ordo\server\scripts
   backup.bat
   ```
   Check that `backup-log.txt` ends with OK before going on.
2. **Keep a copy of the old version.** Rename `C:\BDH\Ordo` to `C:\BDH\Ordo-old` (this is your way back).
3. **Unzip the new release** to `C:\BDH\Ordo`, then copy `.env` from `C:\BDH\Ordo-old\server\.env` into `C:\BDH\Ordo\server\`. Also set the paths at the top of the new `backup.bat` as in the old one, and copy the `logs` folder.
4. **Install and migrate:**
   ```bat
   cd C:\BDH\Ordo\server
   npm ci --omit=dev
   set MIGRATE_DATABASE_URL=postgres://ordo_owner:OWNER-PASSWORD@localhost:5432/ordo
   npm run migrate
   set MIGRATE_DATABASE_URL=
   ```
   Type the owner password at the prompt line yourself; do not save it in a file.
5. **Start and check:**
   ```bat
   nssm start BDH-Ordo
   ```
   Open `http://<server>:8090` from another PC, press **Ctrl+F5**, sign in, and check that the dashboard counts match those before the update. Ask each user to press Ctrl+F5 once so the browser loads the new version.
6. **If something is wrong:** `nssm stop BDH-Ordo`, rename the new folder away, rename `Ordo-old` back to `Ordo`, `nssm start BDH-Ordo`. If a migration ran, restore the backup from step 1 with the steps in section 11.

Delete `C:\BDH\Ordo-old` after one week of normal use. If a release adds new tables, its notes will include the extra `GRANT` lines for `ordo_app`. See `docs/RELEASE-NOTES.md` for what each version changes.

## Troubleshooting

| Symptom | Check |
|---|---|
| Page does not open from other PCs | Service running? (`nssm status BDH-Ordo`), firewall rule, correct IP/port |
| “Cannot reach the server” in the app | Service stopped or crashed — see `logs\service-error.log` |
| “Something went wrong on the server” | Details in `logs\service-error.log` with time stamp |
| Sign-in locked | 5 wrong passwords lock that username for 5 minutes |
| Forgotten password | Administrator → Users → Reset password |
