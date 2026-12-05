# Builds dist\Weekly Notes.exe (a single file you can double-click).
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not (Test-Path .venv)) { python -m venv .venv }
.\.venv\Scripts\python.exe -m pip install --quiet -r requirements.txt
.\.venv\Scripts\python.exe make_icon.py
.\.venv\Scripts\pyinstaller.exe --noconfirm --onefile --windowed `
    --name "Weekly Notes" --icon icon.ico --add-data "icon.ico;." weekly_notes.py

Write-Host "Built: dist\Weekly Notes.exe"
