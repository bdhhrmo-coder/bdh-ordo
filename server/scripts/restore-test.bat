@echo off
REM ============================================================
REM  BDH Ordo - monthly RESTORE TEST (does not touch the live database)
REM  Usage: restore-test.bat D:\OrdoBackups\ordo-20270131-2200.dump
REM  Restores into a scratch database "ordo_restoretest", prints record counts,
REM  then removes the scratch database. Record the result in the restore-test log.
REM ============================================================
setlocal
set "PGBIN=C:\Program Files\PostgreSQL\16\bin"
set "PGHOST=localhost"
set "PGPORT=5432"
set "PGUSER=postgres"
if "%~1"=="" ( echo Usage: restore-test.bat path\to\backup.dump & exit /b 1 )

"%PGBIN%\dropdb.exe" --if-exists ordo_restoretest
"%PGBIN%\createdb.exe" ordo_restoretest || exit /b 1
"%PGBIN%\pg_restore.exe" --no-owner --no-privileges -d ordo_restoretest "%~1" || ( echo RESTORE FAILED & exit /b 1 )
"%PGBIN%\psql.exe" -d ordo_restoretest -c "SELECT (SELECT count(*) FROM documents) AS documents, (SELECT count(*) FROM projects) AS projects, (SELECT count(*) FROM audit_log) AS audit_entries, (SELECT max(ts) FROM audit_log) AS last_activity;"
"%PGBIN%\dropdb.exe" ordo_restoretest
echo Restore test finished. Compare the counts with the live system.
endlocal
