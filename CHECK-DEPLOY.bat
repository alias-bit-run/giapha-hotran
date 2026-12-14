@echo off
cd /d "%~dp0"
node -e "if(Number(process.versions.node.split('.')[0])<24)process.exit(1)"
if errorlevel 1 goto fail
call npm ci
if errorlevel 1 goto fail
call npm run build
if errorlevel 1 goto fail
node cloudflare/test.mjs cloudflare/demo-d1.sql
if errorlevel 1 goto fail
call npm run test -w apps/web
if errorlevel 1 goto fail
call npx --yes wrangler@4.173.1 deploy --dry-run
if errorlevel 1 goto fail
echo PASS: local checks and dry run. No remote deployment performed.
pause
exit /b 0
:fail
echo FAILED: check output above. No remote deployment performed.
pause
exit /b 1
