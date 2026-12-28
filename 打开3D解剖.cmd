@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -File "%~dp0Start-Atlas.ps1" -Open
if errorlevel 1 pause
