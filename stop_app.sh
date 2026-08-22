#!/usr/bin/env bash
echo "Stopping Remote Workspace..."
pkill -9 -f "uvicorn" 2>/dev/null || true
pkill -9 -f "vite" 2>/dev/null || true
lsof -ti :8765 | xargs kill -9 2>/dev/null || true
lsof -ti :5173 | xargs kill -9 2>/dev/null || true
echo "Remote Workspace has been stopped successfully."
