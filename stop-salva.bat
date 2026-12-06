@echo off
rem Double-click to stop Salva. The data is kept.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-salva.ps1" -Stop
