@echo off
setlocal
cd /d "%~dp0"
call CHECK-DEPLOY.bat
if errorlevel 1 goto fail
call npx --yes wrangler@4.173.1 whoami
if errorlevel 1 goto fail
set /p CONFIRM=Type DEPLOY to back up and deploy to the configured Cloudflare account: 
if not "%CONFIRM%"=="DEPLOY" exit /b 1
for /f %%i in ('node -p "Date.now()"') do set STAMP=%%i
if not exist private-backups mkdir private-backups
call npx --yes wrangler@4.173.1 d1 export giapha-hotran-db --remote --output=private-backups\before-6-%STAMP%.sql
if errorlevel 1 goto fail
if not exist private-backups\before-6-%STAMP%.sql goto fail
call npx --yes wrangler@4.173.1 d1 execute giapha-hotran-db --remote --file=cloudflare/migration-4.6.sql
if errorlevel 1 goto fail
call npx --yes wrangler@4.173.1 deploy
if errorlevel 1 goto fail
echo Deployment command succeeded. Verify /api/health and browser workflows.
pause
exit /b 0
:fail
echo STOP: a step failed. Review output. Earlier remote steps may have succeeded.
pause
exit /b 1
