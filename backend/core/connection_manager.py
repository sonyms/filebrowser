import os
import uuid
import json
import asyncio
import asyncssh
from typing import Dict, Optional
from backend.models.dto import ConnectionProfile, ConnectionStatus

class SSHSession:
    def __init__(self, profile: ConnectionProfile, conn: asyncssh.SSHClientConnection):
        self.profile = profile
        self.conn = conn
        self.sftp_client: Optional[asyncssh.SFTPClient] = None

    async def get_sftp(self) -> asyncssh.SFTPClient:
        if self.sftp_client is None or self.conn.is_closed():
            self.sftp_client = await self.conn.start_sftp_client()
        return self.sftp_client

    async def close(self):
        if self.sftp_client:
            self.sftp_client.exit()
            self.sftp_client = None
        if not self.conn.is_closed():
            self.conn.close()
            await self.conn.wait_closed()

class ConnectionManager:
    def __init__(self):
        self.active_sessions: Dict[str, SSHSession] = {}
        self.config_file = os.path.expanduser("~/.remote_workspace_config.json")

    def _load_config(self) -> dict:
        if os.path.exists(self.config_file):
            try:
                with open(self.config_file, "r") as f:
                    return json.load(f)
            except Exception as e:
                print(f"[CONFIG LOAD ERROR] {e}")
        return {"profiles": [], "last_profile_id": None}

    def _save_config(self, data: dict):
        try:
            with open(self.config_file, "w") as f:
                json.dump(data, f, indent=2)
        except Exception as e:
            print(f"[CONFIG SAVE ERROR] {e}")

    def get_profiles(self) -> dict:
        return self._load_config()

    def save_profile(self, profile: ConnectionProfile) -> ConnectionProfile:
        cfg = self._load_config()
        profiles = cfg.get("profiles", [])
        prof_dict = profile.dict()

        if not prof_dict.get("id"):
            prof_dict["id"] = "prof_" + str(int(asyncio.get_event_loop().time() * 1000))

        existing_idx = next((i for i, p in enumerate(profiles) if p.get("id") == prof_dict["id"]), -1)
        if existing_idx >= 0:
            profiles[existing_idx] = prof_dict
        else:
            profiles.append(prof_dict)

        cfg["profiles"] = profiles
        cfg["last_profile_id"] = prof_dict["id"]
        self._save_config(cfg)
        return ConnectionProfile(**prof_dict)

    def delete_profile(self, profile_id: str) -> bool:
        cfg = self._load_config()
        profiles = cfg.get("profiles", [])
        updated = [p for p in profiles if p.get("id") != profile_id]
        cfg["profiles"] = updated
        if cfg.get("last_profile_id") == profile_id:
            cfg["last_profile_id"] = updated[0]["id"] if updated else None
        self._save_config(cfg)
        return True

    def get_active_status(self) -> Optional[ConnectionStatus]:
        for conn_id, session in list(self.active_sessions.items()):
            if not session.conn.is_closed():
                return ConnectionStatus(
                    id=conn_id,
                    connected=True,
                    host=session.profile.host,
                    username=session.profile.username,
                    browse_as=session.profile.browse_as,
                    error=None
                )
            else:
                del self.active_sessions[conn_id]
        return None

    async def connect(self, profile: ConnectionProfile) -> ConnectionStatus:
        conn_id = profile.id or str(uuid.uuid4())
        profile.id = conn_id

        # Save profile to server-side config file
        try:
            self.save_profile(profile)
        except Exception:
            pass

        # Close existing connection if reconnecting
        if conn_id in self.active_sessions:
            try:
                await self.active_sessions[conn_id].close()
            except Exception:
                pass
            self.active_sessions.pop(conn_id, None)

        client_keys = None
        if profile.private_key_path:
            expanded_key_path = os.path.expanduser(profile.private_key_path)
            if os.path.exists(expanded_key_path):
                client_keys = [expanded_key_path]

        try:
            # Connect via AsyncSSH
            conn = await asyncssh.connect(
                host=profile.host,
                port=profile.port,
                username=profile.username,
                password=profile.password,
                client_keys=client_keys,
                passphrase=profile.passphrase,
                known_hosts=None,  # Accept unknown host keys in dev or load standard known_hosts
                keepalive_interval=30
            )

            session = SSHSession(profile, conn)
            self.active_sessions[conn_id] = session

            return ConnectionStatus(
                id=conn_id,
                connected=True,
                host=profile.host,
                username=profile.username,
                browse_as=profile.browse_as,
                error=None
            )
        except Exception as e:
            return ConnectionStatus(
                id=conn_id,
                connected=False,
                host=profile.host,
                username=profile.username,
                browse_as=profile.browse_as,
                error=str(e)
            )

    def get_session(self, conn_id: str) -> Optional[SSHSession]:
        session = self.active_sessions.get(conn_id)
        if session and session.conn.is_closed():
            del self.active_sessions[conn_id]
            return None
        return session

    async def disconnect(self, conn_id: str) -> bool:
        if conn_id in self.active_sessions:
            await self.active_sessions[conn_id].close()
            del self.active_sessions[conn_id]
            return True
        return False

# Global instance
connection_manager = ConnectionManager()
