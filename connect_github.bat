@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Connect GitHub
"%~dp0..\.venv\Scripts\python.exe" "%~dp0tools\connect.py"
pause
