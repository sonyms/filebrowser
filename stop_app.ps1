# Remote Workspace Windows Stop Script (PowerShell)
Write-Host "Stopping Remote Workspace..." -ForegroundColor Yellow

Get-NetTCPConnection -LocalPort 8765 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Get-NetTCPConnection -LocalPort 5173 -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }

Write-Host "Remote Workspace has been stopped successfully." -ForegroundColor Green
