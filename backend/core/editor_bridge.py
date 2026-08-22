import os
import sys
import time
import shutil
import hashlib
import asyncio
import subprocess
from pathlib import Path
from typing import Dict, Optional, Callable
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler
from backend.core.connection_manager import connection_manager
from backend.core.transfer_manager import transfer_manager
from backend.fs.local import open_local_file

import platform

if platform.system() == "Windows":
    CACHE_DIR = Path(os.getenv("LOCALAPPDATA", "~/.remote_workspace")).expanduser() / "RemoteWorkspace" / "edits"
elif platform.system() == "Darwin":
    CACHE_DIR = Path("~/Library/Caches/RemoteWorkspace/edits").expanduser()
else:
    CACHE_DIR = Path("~/.cache/remote_workspace/edits").expanduser()

class RemoteEditSession:
    def __init__(self, session_id: str, connection_id: str, remote_path: str, local_cache_path: str, initial_hash: str):
        self.session_id = session_id
        self.connection_id = connection_id
        self.remote_path = remote_path
        self.local_cache_path = local_cache_path
        self.last_uploaded_hash = initial_hash
        self.observer: Optional[Observer] = None

class EditWatcherHandler(FileSystemEventHandler):
    def __init__(self, session: RemoteEditSession, callback: Callable[[RemoteEditSession], None]):
        self.session = session
        self.callback = callback
        self.last_trigger_time = 0.0

    def on_any_event(self, event):
        if event.is_directory:
            return
        
        src = os.path.abspath(event.src_path)
        dest = os.path.abspath(event.dest_path) if hasattr(event, 'dest_path') and event.dest_path else ""
        target = os.path.abspath(self.session.local_cache_path)

        # Catch modifications, atomic renames, and file replacements (common in macOS editors)
        if src == target or dest == target:
            now = time.time()
            if now - self.last_trigger_time > 0.5:
                self.last_trigger_time = now
                self.callback(self.session)

class EditorBridge:
    def __init__(self):
        self.sessions: Dict[str, RemoteEditSession] = {}
        self.main_loop: Optional[asyncio.AbstractEventLoop] = None
        CACHE_DIR.mkdir(parents=True, exist_ok=True)

    def register_remote_file_watcher(self, connection_id: str, remote_path: str, local_cache_path: str) -> str:
        """Register a watchdog observer on a local temp file to automatically upload changes back to remote upon save."""
        try:
            self.main_loop = asyncio.get_running_loop()
        except Exception:
            pass

        initial_hash = ""
        if os.path.exists(local_cache_path):
            with open(local_cache_path, "rb") as f:
                initial_hash = hashlib.sha256(f.read()).hexdigest()

        path_hash = hashlib.sha256(f"{connection_id}:{remote_path}".encode("utf-8")).hexdigest()[:16]
        session_id = f"edit_diff_{path_hash}"

        # Close previous watcher if active
        if session_id in self.sessions:
            old_sess = self.sessions.pop(session_id)
            if old_sess and old_sess.observer:
                try:
                    old_sess.observer.stop()
                except Exception:
                    pass

        edit_session = RemoteEditSession(
            session_id=session_id,
            connection_id=connection_id,
            remote_path=remote_path,
            local_cache_path=local_cache_path,
            initial_hash=initial_hash
        )
        self.sessions[session_id] = edit_session

        event_handler = EditWatcherHandler(edit_session, self._on_local_save)
        observer = Observer()
        observer.schedule(event_handler, path=os.path.dirname(local_cache_path), recursive=False)
        observer.start()
        edit_session.observer = observer

        print(f"👀 Started watching local temp diff file for remote save-back: {local_cache_path}")
        return session_id

    async def open_remote_edit(self, connection_id: str, remote_path: str) -> str:
        # Capture main FastAPI asyncio event loop
        try:
            self.main_loop = asyncio.get_running_loop()
        except Exception:
            pass

        session = connection_manager.get_session(connection_id)
        if not session:
            raise ValueError("SSH Connection not found or disconnected")

        # Generate unique cache path
        path_hash = hashlib.sha256(f"{connection_id}:{remote_path}".encode("utf-8")).hexdigest()[:16]
        filename = os.path.basename(remote_path)
        cache_subdir = CACHE_DIR / connection_id / path_hash
        cache_subdir.mkdir(parents=True, exist_ok=True)
        local_cache_path = str(cache_subdir / filename)

        # 1. Download remote file to local cache
        download_job = await transfer_manager.start_download(connection_id, remote_path, local_cache_path)
        
        # Wait up to 10 seconds for download to finish
        for _ in range(100):
            if download_job.status == "completed":
                break
            if download_job.status == "failed":
                raise RuntimeError(f"Failed to download remote file for editing: {download_job.error}")
            await asyncio.sleep(0.1)

        # 2. Register file watcher
        session_id = self.register_remote_file_watcher(connection_id, remote_path, local_cache_path)

        # 3. Open cached file with macOS default editor / TextEdit
        open_local_file(local_cache_path)
        return session_id

    def close_connection_sessions(self, connection_id: str):
        """Clean up watchers and local temp edit cache files when disconnecting."""
        to_delete = [sid for sid, sess in self.sessions.items() if sess.connection_id == connection_id]
        for sid in to_delete:
            sess = self.sessions.pop(sid, None)
            if sess and sess.observer:
                try:
                    sess.observer.stop()
                    sess.observer.join()
                except Exception:
                    pass

        conn_cache_dir = CACHE_DIR / connection_id
        if conn_cache_dir.exists():
            try:
                shutil.rmtree(conn_cache_dir)
                print(f"🧹 Cleaned up local edit cache directory: {conn_cache_dir}")
            except Exception as err:
                print(f"⚠️ Failed to remove edit cache dir {conn_cache_dir}: {err}")

    def _on_local_save(self, edit_session: RemoteEditSession):
        # Safely schedule async upload task on main FastAPI event loop from watchdog OS thread
        if self.main_loop and self.main_loop.is_running():
            asyncio.run_coroutine_threadsafe(self._upload_save_back(edit_session), self.main_loop)
        else:
            print("⚠️ Main event loop not active for save-back dispatch")

    async def _upload_save_back(self, edit_session: RemoteEditSession):
        # Brief pause to allow editor file flush
        await asyncio.sleep(0.15)

        if not os.path.exists(edit_session.local_cache_path):
            return

        try:
            with open(edit_session.local_cache_path, "rb") as f:
                content_hash = hashlib.sha256(f.read()).hexdigest()
        except Exception as read_err:
            print(f"⚠️ Read error during save-back check: {read_err}")
            return

        if edit_session.last_uploaded_hash == content_hash:
            return

        edit_session.last_uploaded_hash = content_hash
        print(f"🔄 Auto-uploading save-back for remote file: {edit_session.remote_path}")

        try:
            upload_job = await transfer_manager.start_upload(
                edit_session.connection_id,
                edit_session.local_cache_path,
                edit_session.remote_path
            )
            print(f"🚀 Triggered upload job {upload_job.id} for {edit_session.remote_path}")
        except Exception as e:
            print(f"❌ Failed to save back remote file: {e}")

# Global instance
editor_bridge = EditorBridge()
