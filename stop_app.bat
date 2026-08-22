@echo off
echo Stopping Remote Workspace...

wmic process where "commandline like '%%backend.app:app%%'" call terminate 2>nul
wmic process where "commandline like '%%uvicorn%%'" call terminate 2>nul
wmic process where "commandline like '%%vite%%'" call terminate 2>nul

taskkill /f /im python.exe 2>nul
taskkill /f /im node.exe 2>nul

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8765"') do (
    if not "%%a"=="0" taskkill /f /pid %%a 2>nul
)
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5173"') do (
    if not "%%a"=="0" taskkill /f /pid %%a 2>nul
)

echo Remote Workspace has been stopped successfully.
