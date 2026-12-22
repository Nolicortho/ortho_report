@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Nolic Report Viewer
"%~dp0..\.venv\Scripts\python.exe" "%~dp0tools\serve.py"
pause
