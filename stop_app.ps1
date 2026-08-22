# Remote Workspace Windows Stop Script (PowerShell)
Write-Host "Stopping Remote Workspace..." -ForegroundColor Yellow

# 1. Kill all Python processes running uvicorn / backend app (parent reloader + worker children)
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like "*backend.app:app*" -or $_.CommandLine -like "*uvicorn*" } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

# 2. Kill all Node processes running Vite frontend
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like "*vite*" } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

# 3. Kill any process owning port 8765 (filtering out PID 0 TimeWait)
Get-NetTCPConnection -LocalPort 8765 -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -gt 0 } | ForEach-Object {
    Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
}

# 4. Kill any process owning port 5173 (filtering out PID 0 TimeWait)
Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -gt 0 } | ForEach-Object {
    Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue
}

# 5. Taskkill fallback for any background python.exe/node.exe servers
taskkill /f /im python.exe 2>$null
taskkill /f /im node.exe 2>$null

Write-Host "✅ Remote Workspace has been stopped successfully." -ForegroundColor Green
