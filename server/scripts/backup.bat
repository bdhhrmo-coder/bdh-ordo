@echo off
REM ============================================================
REM  BDH Ordo - nightly database backup (Windows)
REM  Schedule in Task Scheduler: daily, 10:00 PM, "Run whether user is logged on or not".
REM  The password is read from pgpass.conf of the Windows account that runs the task:
REM    %APPDATA%\postgresql\pgpass.conf   ->   localhost:5432:ordo:ordo_owner:PASSWORD
REM ============================================================
setlocal
set "PGBIN=C:\Program Files\PostgreSQL\16\bin"
set "BACKUP_DIR=D:\OrdoBackups"
set "DBNAME=ordo"
set "PGHOST=localhost"
set "PGPORT=5432"
set "PGUSER=ordo_owner"

for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmm"') do set "STAMP=%%i"
if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%"

REM The file is named INCOMPLETE until the backup has finished, so a broken file is never taken for a good one.
"%PGBIN%\pg_dump.exe" -Fc -d %DBNAME% -f "%BACKUP_DIR%\INCOMPLETE-%STAMP%.dump"
if errorlevel 1 (
  echo %date% %time% BACKUP FAILED>> "%BACKUP_DIR%\backup-log.txt"
  exit /b 1
)
ren "%BACKUP_DIR%\INCOMPLETE-%STAMP%.dump" "ordo-%STAMP%.dump"
if errorlevel 1 (
  echo %date% %time% BACKUP FAILED>> "%BACKUP_DIR%\backup-log.txt"
  exit /b 1
)
echo %date% %time% OK ordo-%STAMP%.dump>> "%BACKUP_DIR%\backup-log.txt"

REM Keep the last 30 days of nightly files on this drive (copy weekly to the off-server backup drive).
forfiles /p "%BACKUP_DIR%" /m ordo-*.dump /d -30 /c "cmd /c del @path" 2>nul
endlocal
