@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0ovr-abzug.ps1"
echo.
echo Fertig. Du kannst das Fenster schliessen und Claude Bescheid geben.
pause
