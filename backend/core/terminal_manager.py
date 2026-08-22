import uuid
import asyncio
import asyncssh
from typing import Dict, Optional
from backend.core.connection_manager import connection_manager

class TerminalSession:
    def __init__(self, session_id: str, connection_id: str, process: asyncssh.SSHClientProcess):
        self.session_id = session_id
        self.connection_id = connection_id
        self.process = process

    def resize(self, cols: int, rows: int):
        try:
            self.process.change_terminal_size(width=cols, height=rows)
        except Exception:
            pass

    def close(self):
        try:
            self.process.close()
        except Exception:
            pass

class TerminalManager:
    def __init__(self):
        self.sessions: Dict[str, TerminalSession] = {}

    async def create_session(
        self, connection_id: str, initial_path: Optional[str] = None, cols: int = 80, rows: int = 24
    ) -> TerminalSession:
        session = connection_manager.get_session(connection_id)
        if not session:
            raise ValueError("SSH Session not active or disconnected")

        session_id = str(uuid.uuid4())

        # Spawn SSH process with PTY requested
        process = await session.conn.create_process(
            term_type="xterm-256color",
            term_size=(cols, rows)
        )

        term_session = TerminalSession(session_id, connection_id, process)
        self.sessions[session_id] = term_session

        browse_as = session.profile.browse_as
        username = session.profile.username
        use_effective = browse_as and browse_as != username

        # Intelligent path-aware user switching:
        # If target path is under /home/username, stay as username.
        # If target path is under /home/browse_as or general, switch to browse_as.
        should_switch = use_effective
        if initial_path and username and f"/home/{username}" in initial_path:
            should_switch = False

        if should_switch:
            process.stdin.write(f"sudo -n -u {browse_as} -i || sudo -n su - {browse_as} || sudo su - {browse_as}\n")

        if initial_path:
            process.stdin.write(f"cd '{initial_path}'\n")

        return term_session

    def get_session(self, session_id: str) -> Optional[TerminalSession]:
        return self.sessions.get(session_id)

    def remove_session(self, session_id: str):
        if session_id in self.sessions:
            self.sessions[session_id].close()
            del self.sessions[session_id]

# Global instance
terminal_manager = TerminalManager()
