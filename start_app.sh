#!/usr/bin/env bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"

echo "========================================================"
echo " Starting Remote Workspace (Local-First Desktop App) "
echo "========================================================"

# Start backend service
echo "🚀 Starting Python FastAPI backend on http://127.0.0.1:8765..."
PYTHONPATH="$DIR" "$DIR/backend/.venv/bin/uvicorn" backend.app:app --host 127.0.0.1 --port 8765 --reload &
BACKEND_PID=$!

# Start frontend dev server
echo "🎨 Starting Vite React frontend on http://127.0.0.1:5173..."
cd "$DIR/frontend"
npm run dev -- --host 127.0.0.1 &
FRONTEND_PID=$!

trap "kill $BACKEND_PID $FRONTEND_PID" EXIT

echo ""
echo "✅ Remote Workspace is running!"
echo "   - Web UI: http://127.0.0.1:5173"
echo "   - API Health: http://127.0.0.1:8765/api/health"
echo ""

wait
