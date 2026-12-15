@echo off
rem BM-Sync: liest den Box Score aus NBA 2K14 (nur lesen) fuer die Manager-Seite.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0bm-sync.ps1"
pause
