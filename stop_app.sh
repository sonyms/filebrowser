#!/bin/bash
echo "Stopping CyberDeck Workspace..."
pkill -f "uvicorn backend.app:app" 2>/dev/null
pkill -f "vite" 2>/dev/null
lsof -ti :8765 | xargs kill -9 2>/dev/null
lsof -ti :5173 | xargs kill -9 2>/dev/null
echo "CyberDeck Workspace has been stopped successfully."
