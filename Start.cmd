@echo off
cd /d "%~dp0"
python -B -X utf8 -m neko_sandbox.server --open
if errorlevel 1 pause
