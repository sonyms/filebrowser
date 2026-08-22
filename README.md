# 🚀 CyberDeck Workspace — Remote & Local File Manager

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Python_3.9+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.0-38B2AC?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Platform](https://img.shields.io/badge/Platform-Windows_%7C_macOS_%7C_Linux-indigo.svg)]()

**CyberDeck Workspace** is a local-first desktop application providing a dual-pane file explorer (Local Filesystem ↔ Remote Linux SSH/SFTP), a multi-split interactive SSH terminal workstation, file transfer queueing, side-by-side file diff comparison (In-App & VS Code), and power-user keyboard shortcuts.

---

## ✨ Features

- **🌐 Dual-Pane File Explorer**:
  - Browse local filesystem (Windows, macOS, Linux) and remote Linux SSH server side-by-side.
  - Seamless drag-and-drop file transfers between Local and Remote.
  - Sudo / Effective User mode ("Browse as") for remote administrative tasks.
  - Wildcard file search (`*.py`, `test_*`) with recursive directory scanning.
  - Multi-item batch deletion with live progress modal.

- **⚡ Multi-Split SSH Terminal Workstation**:
  - Built-in interactive WebSockets PTY terminal powered by `xterm.js`.
  - Resizable vertical split terminal panes (`✂️` split button & drag resizer handles).
  - Built-in Command Snippet Palette (`⌘ + K`) for quick-executing frequent commands.
  - Session state recovery across browser refreshes.

- **🔍 File Diff Comparison Engine**:
  - In-App Side-by-Side Visual Diff Viewer.
  - One-click VS Code Diff Integration (`code --diff local_file remote_file`).

- **⌨️ Pro Keyboard Shortcuts**:
  - Dedicated **Keyboard Shortcuts Guide Modal** (`?` or `⌘ + /`).
  - Native macOS & Windows/Linux layout key support (`⌥ + N` / `Ctrl + N` for New Folder, `⌥ + R` or `F2` for Rename, `⌥ + W` for Closing Terminal Split Panes).

---

## 🛠️ Architecture & Tech Stack

```
filebrowser/
├── backend/                  # Python 3.9+ FastAPI Backend Server
│   ├── api/                  # REST & WebSockets API routes (connections, files, terminal, diff, transfers)
│   ├── core/                 # Core managers (SSH connection pool, PTY terminal, SFTP transfers)
│   ├── fs/                   # Filesystem adapters (Local & Remote SFTP)
│   ├── models/               # Data Transfer Objects (Pydantic schemas)
│   └── requirements.txt      # Python dependencies (FastAPI, Paramiko, PyTest, etc.)
│
├── frontend/                 # React + Vite Frontend App
│   ├── src/
│   │   ├── components/       # UI Components (Panes, Terminal, Modals, Diff, Queue)
│   │   ├── services/         # Axios API Client & WebSockets wrappers
│   │   └── types/            # TypeScript interfaces
│   └── package.json          # Node dependencies & scripts
│
├── start_app.sh              # One-click startup script (FastAPI backend + Vite frontend)
└── stop_app.sh               # One-click shutdown script
```

- **Frontend**: Vite + React 19 + TypeScript + Tailwind CSS + Lucide Icons + XTerm.js
- **Backend**: Python 3.9+ FastAPI + Paramiko (SSH/SFTP) + AsyncWebSockets + Uvicorn

---

## 🚀 Quick Start & Cross-Platform Support

This application is **100% cross-platform** and runs natively on **Windows**, **Linux**, and **macOS**.

### Prerequisites
- **Node.js**: 18.0 or higher
- **Python**: 3.9 or higher
- **SSH Access**: A remote Linux SSH host (password or SSH key authentication)

---

### Running on macOS & Linux (Bash)

1. **Start the app daemon**:
   ```bash
   ./start_app.sh
   ```

2. **Stop the app daemon**:
   ```bash
   ./stop_app.sh
   ```

---

### Running on Windows (CMD or PowerShell)

- **Option A: Command Prompt (CMD)**
  - Start: `start_app.bat`
  - Stop: `stop_app.bat`

- **Option B: PowerShell**
  - Start: `.\start_app.ps1`
  - Stop: `.\stop_app.ps1`

- **Option C: Git Bash / WSL**
  - Start: `./start_app.sh`
  - Stop: `./stop_app.sh`

---

### App URLs
Once launched, open your web browser (Chrome, Edge, Firefox, Safari):
- **Web Application UI**: `http://127.0.0.1:5173`
- **FastAPI Backend API**: `http://127.0.0.1:8765`

---

## ⌨️ Keyboard Shortcuts Reference

| Category | Shortcut | Description |
| :--- | :--- | :--- |
| **Global** | `?` or `⌘ + /` | Open Keyboard Shortcuts Guide |
| **Global** | `⌘ + J` / `Ctrl + J` | Toggle Terminal Drawer |
| **Global** | `⌘ + R` / `Ctrl + R` | Refresh File Listings |
| **Global** | `⌘ + Shift + N` | New SSH Connection Modal |
| **Global** | `ESC` | Close active modal / palette / drawer |
| **Terminal** | `⌘ + K` | Open Command Snippet Palette |
| **Terminal** | `⌘ + D` | Split active terminal pane vertically |
| **Terminal** | `⌥ + W` or `⌘ + Shift + W` | Close focused terminal pane |
| **Terminal** | `⌥ + ← / →` | Switch focus between split terminal panes |
| **File Explorer**| `⌥ + N` | Create New Folder (Inline) |
| **File Explorer**| `F2` or `⌥ + R` | Rename selected file or folder |
| **File Explorer**| `Delete` / `Backspace` | Delete selected items |
| **File Explorer**| `⌘ + A` | Select all files in active pane |
| **File Explorer**| `⌘ + Click` / `Shift + Click` | Multi-select files & range selection |

---

## 🧪 Testing & Verification

Run automated backend tests:
```bash
cd backend
.venv/bin/pytest tests/
```

Run frontend build verification:
```bash
cd frontend
npm run build
```

---

## 👤 Author

Created and maintained by **sonyms** ([@sonyms](https://github.com/sonyms)).

---

## 📜 License

Distributed under the MIT License. Copyright (c) 2026 sonyms.
