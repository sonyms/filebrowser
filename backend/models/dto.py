from typing import List, Optional, Literal
from pydantic import BaseModel, Field

class ConnectionProfile(BaseModel):
    id: Optional[str] = None
    name: str = "New Connection"
    host: str
    port: int = 22
    username: str
    password: Optional[str] = None
    private_key_path: Optional[str] = None
    passphrase: Optional[str] = None
    initial_remote_path: str = "/home"
    initial_local_path: Optional[str] = None
    browse_as: Optional[str] = None  # Privilege escalation effective user

class ConnectionStatus(BaseModel):
    id: str
    connected: bool
    host: str
    username: str
    browse_as: Optional[str] = None
    error: Optional[str] = None

class FileItem(BaseModel):
    name: str
    path: str
    type: Literal["file", "directory", "symlink"]
    size: int
    mtime: float
    mode: str
    owner: str = "unknown"
    group: str = "unknown"
    readable: bool = True
    writable: bool = True
    is_symlink: bool = False

class DirectoryListing(BaseModel):
    path: str
    items: List[FileItem]
    total: int

class TransferRequest(BaseModel):
    connection_id: str
    source_path: str
    destination_path: str

class TransferJob(BaseModel):
    id: str
    connection_id: str
    type: Literal["upload", "download", "delete"]
    source_path: str
    destination_path: str
    total_bytes: int = 0
    transferred_bytes: int = 0
    status: Literal["queued", "in_progress", "completed", "failed", "cancelled"] = "queued"
    speed_bps: float = 0.0
    error: Optional[str] = None

class FileActionRequest(BaseModel):
    path: str
    connection_id: Optional[str] = None
    new_path: Optional[str] = None  # For rename
    browse_as: Optional[str] = None

class MkdirRequest(BaseModel):
    path: str
    connection_id: Optional[str] = None

class LocalOpenRequest(BaseModel):
    path: str

class TerminalSessionCreate(BaseModel):
    connection_id: str
    initial_path: Optional[str] = None
    cols: int = 80
    rows: int = 24

class TerminalSessionInfo(BaseModel):
    session_id: str
    connection_id: str
    rows: int
    cols: int

class PodInfo(BaseModel):
    name: str
    ready: str = "1/1"
    status: str = "Running"
    restarts: str = "0"
    age: str = "0s"

class PodListRequest(BaseModel):
    connection_id: str
    namespace: str = "default"
    sudo_user: Optional[str] = "appuser"
