@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Update modules
"%~dp0..\.venv\Scripts\python.exe" "%~dp0tools\sync_modules.py"
pause
