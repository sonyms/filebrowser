@echo off
echo Stopping Remote Workspace...

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8765"') do taskkill /f /pid %%a 2>nul
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5173"') do taskkill /f /pid %%a 2>nul

echo Remote Workspace has been stopped successfully.
