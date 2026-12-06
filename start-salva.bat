@echo off
rem Double-click to start Salva. Options: -NoBuild, -Stop, -ImportBackup <file>, -InstallAutostart
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-salva.ps1" %*
