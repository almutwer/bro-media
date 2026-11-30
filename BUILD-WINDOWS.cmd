@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto no_node
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22||(major===22&&minor>=13)?0:1)"
if errorlevel 1 goto no_node
call npm ci
if errorlevel 1 goto failed
call npm run desktop:win
if errorlevel 1 goto failed
echo.
echo Build complete. Open the release folder to find the Windows installer.
pause
exit /b 0
:no_node
echo Install Node.js 24 LTS, then run this file again.
pause
exit /b 1
:failed
echo Build failed. Check the messages above and ELECTRON-SETUP.md.
echo For the PE resource error only, see the optional compatibility build.
pause
exit /b 1
