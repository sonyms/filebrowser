@echo off
echo ========================================================
echo  Starting Remote Workspace (Local-First Desktop App)
echo ========================================================

set "SCRIPT_DIR=%~dp0"
set "PYTHONPATH=%SCRIPT_DIR%"

echo 🚀 Starting Python FastAPI backend on http://127.0.0.1:8765...
start "RemoteWorkspace-Backend" cmd /k "cd /d "%SCRIPT_DIR%" && "%SCRIPT_DIR%backend\.venv\Scripts\python.exe" -m uvicorn backend.app:app --host 127.0.0.1 --port 8765 --reload"

echo 🎨 Starting Vite React frontend on http://127.0.0.1:5173...
start "RemoteWorkspace-Frontend" cmd /k "cd /d "%SCRIPT_DIR%frontend" && npm run dev -- --host 127.0.0.1"

echo.
echo ✅ Remote Workspace is running!
echo    - Web UI: http://127.0.0.1:5173
echo    - API Health: http://127.0.0.1:8765/api/health
echo.
