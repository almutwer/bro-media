@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto no_node
call npm run app:build
if errorlevel 1 goto failed
echo.
echo Build complete. Extract the Windows ZIP from release, then open PRO MEDIA.exe.
pause
exit /b 0
:no_node
echo Install Node.js 24 LTS, then run this file again.
pause
exit /b 1
:failed
echo Build failed. Read the error above. No NSIS installer is used by app:build.
pause
exit /b 1
