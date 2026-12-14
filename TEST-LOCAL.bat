@echo off
cd /d "%~dp0"
call npm ci
if errorlevel 1 goto fail
call npm run build
if errorlevel 1 goto fail
call npx wrangler dev --local --ip 127.0.0.1 --port 8787
exit /b %errorlevel%
:fail
pause
exit /b 1
