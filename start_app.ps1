# Remote Workspace Cross-Platform PowerShell Launcher
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " Starting Remote Workspace (Local-First Desktop App) " -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$env:PYTHONPATH = $ScriptDir

$PythonExe = if (Test-Path "$ScriptDir\backend\.venv\Scripts\python.exe") {
    "$ScriptDir\backend\.venv\Scripts\python.exe"
} else {
    "$ScriptDir\backend\.venv\bin\python"
}

if (-not (Test-Path $PythonExe)) {
    Write-Host "❌ Python virtual environment not found at: $PythonExe" -ForegroundColor Red
    Write-Host "   Please build venv using: python -m venv backend\.venv" -ForegroundColor Yellow
    exit 1
}

Write-Host "🚀 Starting Python FastAPI backend on http://127.0.0.1:8765..." -ForegroundColor Yellow
Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", "`$env:PYTHONPATH='$ScriptDir'; Set-Location '$ScriptDir'; & '$PythonExe' -m uvicorn backend.app:app --host 127.0.0.1 --port 8765 --reload"

Write-Host "🎨 Starting Vite React frontend on http://127.0.0.1:5173..." -ForegroundColor Yellow
Start-Process powershell.exe -ArgumentList "-NoExit", "-Command", "Set-Location '$ScriptDir\frontend'; npm run dev -- --host 127.0.0.1"

Write-Host ""
Write-Host "✅ Remote Workspace is running!" -ForegroundColor Green
Write-Host "   - Web UI: http://127.0.0.1:5173" -ForegroundColor Green
Write-Host "   - API Health: http://127.0.0.1:8765/api/health" -ForegroundColor Green
