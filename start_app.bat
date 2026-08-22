@echo off
echo ========================================================
echo  Starting Remote Workspace (Local-First Desktop App)
echo ========================================================

echo 🚀 Starting Python FastAPI backend on http://127.0.0.1:8765...
set "PYTHONPATH=%~dp0"
start "RemoteWorkspace-Backend" cmd /c "cd /d %~dp0 && backend\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8765 --reload"

echo 🎨 Starting Vite React frontend on http://127.0.0.1:5173...
start "RemoteWorkspace-Frontend" cmd /c "cd /d %~dp0frontend && npm run dev -- --host 127.0.0.1"

echo.
echo ✅ Remote Workspace is running!
echo    - Web UI: http://127.0.0.1:5173
echo    - API Health: http://127.0.0.1:8765/api/health
echo.
