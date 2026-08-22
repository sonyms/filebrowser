# Remote Workspace Cross-Platform PowerShell Launcher
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host " Starting Remote Workspace (Local-First Desktop App) " -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
$env:PYTHONPATH = $ScriptDir

$PythonExe = if (Test-Path "$ScriptDir\backend\.venv\Scripts\python.exe") {
    "$ScriptDir\backend\.venv\Scripts\python.exe"
} else {
    "$ScriptDir/backend/.venv/bin/python"
}

Write-Host "🚀 Starting Python FastAPI backend on http://127.0.0.1:8765..." -ForegroundColor Yellow
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "cd /d ""$ScriptDir"" && ""$PythonExe"" -m uvicorn backend.app:app --host 127.0.0.1 --port 8765 --reload" -WindowStyle Hidden

Write-Host "🎨 Starting Vite React frontend on http://127.0.0.1:5173..." -ForegroundColor Yellow
$NpmCmd = if (Get-Command "npm.cmd" -ErrorAction SilentlyContinue) { "npm.cmd" } else { "npm" }
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "cd /d ""$ScriptDir\frontend"" && ""$NpmCmd"" run dev -- --host 127.0.0.1" -WindowStyle Hidden

Write-Host ""
Write-Host "✅ Remote Workspace is running!" -ForegroundColor Green
Write-Host "   - Web UI: http://127.0.0.1:5173" -ForegroundColor Green
Write-Host "   - API Health: http://127.0.0.1:8765/api/health" -ForegroundColor Green
