import os
import uuid
import difflib
import shutil
import asyncio
import subprocess
from typing import Optional, List
from pydantic import BaseModel
from fastapi import APIRouter, HTTPException
from backend.core.connection_manager import connection_manager
from backend.core.editor_bridge import editor_bridge

router = APIRouter(prefix="/api/diff", tags=["diff"])

class DiffRequest(BaseModel):
    local_path: str
    remote_path: str
    connection_id: str

class SaveFileRequest(BaseModel):
    path: str
    content: str
    connection_id: Optional[str] = None

class DiffChunk(BaseModel):
    chunk_id: str
    type: str  # "equal", "modified", "delete", "add"
    left_start_line: Optional[int] = None
    left_end_line: Optional[int] = None
    right_start_line: Optional[int] = None
    right_end_line: Optional[int] = None
    left_lines: List[str] = []
    right_lines: List[str] = []

class DiffResponse(BaseModel):
    local_path: str
    remote_path: str
    additions: int
    deletions: int
    chunks: List[DiffChunk]

@router.post("/compare", response_model=DiffResponse)
async def compare_files(req: DiffRequest):
    expanded_local = os.path.expanduser(req.local_path)
    if not os.path.exists(expanded_local):
        raise HTTPException(status_code=400, detail=f"Local file does not exist: {req.local_path}")

    # Read local text content
    try:
        with open(expanded_local, "r", encoding="utf-8", errors="replace") as f:
            local_raw = f.readlines()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read local file: {str(e)}")

    # Read remote text content
    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")

    browse_as = session.profile.browse_as
    use_effective = browse_as and browse_as != session.profile.username
    remote_text = ""

    try:
        if use_effective:
            cmd = f"sudo -n -u {browse_as} cat '{req.remote_path}'"
            res = await session.conn.run(cmd, check=False)
            if res.exit_status != 0 and session.profile.password:
                cmd = f"echo '{session.profile.password}' | sudo -S -u {browse_as} cat '{req.remote_path}'"
                res = await session.conn.run(cmd, check=False)
            
            if res.exit_status != 0:
                res = await session.conn.run(f"cat '{req.remote_path}'", check=False)

            if res.exit_status == 0:
                remote_text = res.stdout
            else:
                err_msg = res.stderr.strip() or f"exit code {res.exit_status}"
                raise RuntimeError(f"Could not read remote file: {err_msg}")
        else:
            sftp = await session.get_sftp()
            async with sftp.open(req.remote_path, "r", encoding="utf-8", errors="replace") as rf:
                remote_text = await rf.read()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read remote file: {str(e)}")

    remote_raw = remote_text.splitlines(keepends=True)

    local_lines = [l.rstrip("\r\n") for l in local_raw]
    remote_lines = [r.rstrip("\r\n") for r in remote_raw]

    # Compute chunk-based diff using SequenceMatcher
    matcher = difflib.SequenceMatcher(None, local_lines, remote_lines)
    chunks: List[DiffChunk] = []
    additions = 0
    deletions = 0
    chunk_idx = 0

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        chunk_idx += 1
        cid = f"chunk_{chunk_idx}"

        if tag == "equal":
            chunks.append(DiffChunk(
                chunk_id=cid,
                type="equal",
                left_start_line=i1 + 1 if i1 < i2 else None,
                left_end_line=i2,
                right_start_line=j1 + 1 if j1 < j2 else None,
                right_end_line=j2,
                left_lines=local_lines[i1:i2],
                right_lines=remote_lines[j1:j2]
            ))
        elif tag == "replace":
            l_lines = local_lines[i1:i2]
            r_lines = remote_lines[j1:j2]
            deletions += len(l_lines)
            additions += len(r_lines)

            chunks.append(DiffChunk(
                chunk_id=cid,
                type="modified",
                left_start_line=i1 + 1,
                left_end_line=i2,
                right_start_line=j1 + 1,
                right_end_line=j2,
                left_lines=l_lines,
                right_lines=r_lines
            ))
        elif tag == "delete":
            l_lines = local_lines[i1:i2]
            deletions += len(l_lines)

            chunks.append(DiffChunk(
                chunk_id=cid,
                type="delete",
                left_start_line=i1 + 1,
                left_end_line=i2,
                right_start_line=None,
                right_end_line=None,
                left_lines=l_lines,
                right_lines=[]
            ))
        elif tag == "insert":
            r_lines = remote_lines[j1:j2]
            additions += len(r_lines)

            chunks.append(DiffChunk(
                chunk_id=cid,
                type="add",
                left_start_line=None,
                left_end_line=None,
                right_start_line=j1 + 1,
                right_end_line=j2,
                left_lines=[],
                right_lines=r_lines
            ))

    return DiffResponse(
        local_path=req.local_path,
        remote_path=req.remote_path,
        additions=additions,
        deletions=deletions,
        chunks=chunks
    )

def find_vscode_binary() -> Optional[str]:
    for name in ["code", "code.cmd", "code.exe"]:
        system_code = shutil.which(name)
        if system_code:
            return system_code
    
    candidates = [
        # macOS
        "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code",
        os.path.expanduser("~/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"),
        "/usr/local/bin/code",
        "/opt/homebrew/bin/code",
        # Windows
        os.path.expanduser("~/AppData/Local/Programs/Microsoft VS Code/bin/code.cmd"),
        os.path.expanduser("~/AppData/Local/Programs/Microsoft VS Code/Code.exe"),
        "C:\\Program Files\\Microsoft VS Code\\bin\\code.cmd",
        "C:\\Program Files\\Microsoft VS Code\\Code.exe",
        # Linux
        "/usr/bin/code",
        "/snap/bin/code",
    ]
    for candidate in candidates:
        if os.path.exists(candidate) and (os.access(candidate, os.X_OK) or candidate.endswith(".cmd") or candidate.endswith(".exe")):
            return candidate
    return None

@router.post("/open-vscode")
async def open_vscode_diff(req: DiffRequest):
    expanded_local = os.path.expanduser(req.local_path)
    if not os.path.exists(expanded_local):
        raise HTTPException(status_code=400, detail=f"Local file does not exist: {req.local_path}")

    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")

    browse_as = session.profile.browse_as
    use_effective = browse_as and browse_as != session.profile.username
    remote_text = ""

    try:
        if use_effective:
            cmd = f"sudo -n -u {browse_as} cat '{req.remote_path}'"
            res = await session.conn.run(cmd, check=False)
            if res.exit_status != 0 and session.profile.password:
                cmd = f"echo '{session.profile.password}' | sudo -S -u {browse_as} cat '{req.remote_path}'"
                res = await session.conn.run(cmd, check=False)
            if res.exit_status != 0:
                res = await session.conn.run(f"cat '{req.remote_path}'", check=False)
            if res.exit_status == 0:
                remote_text = res.stdout
            else:
                err_msg = res.stderr.strip() or f"exit code {res.exit_status}"
                raise RuntimeError(f"Could not read remote file: {err_msg}")
        else:
            sftp = await session.get_sftp()
            async with sftp.open(req.remote_path, "r", encoding="utf-8", errors="replace") as rf:
                remote_text = await rf.read()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read remote file: {str(e)}")

    cache_dir = os.path.expanduser(f"~/.cache/CyberDeckWorkspace/diffs/{req.connection_id}")
    os.makedirs(cache_dir, exist_ok=True)
    fname = os.path.basename(req.remote_path)
    remote_temp_path = os.path.join(cache_dir, f"remote_{fname}")

    with open(remote_temp_path, "w", encoding="utf-8") as tf:
        tf.write(remote_text)

    # 1. Register watchdog observer for automatic remote save-back
    editor_bridge.register_remote_file_watcher(req.connection_id, req.remote_path, remote_temp_path)

    # 2. Find VS Code binary
    vscode_bin = find_vscode_binary()
    if not vscode_bin:
        raise HTTPException(
            status_code=500,
            detail="Visual Studio Code CLI binary ('code') not found. Please install the 'code' command in PATH via VS Code Command Palette."
        )

    # 3. Launch VS Code diff
    try:
        proc = await asyncio.create_subprocess_exec(
            vscode_bin, "--diff", expanded_local, remote_temp_path,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE
        )
        await proc.communicate()
        return {"status": "success", "message": f"Opened diff in VS Code via {vscode_bin}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to launch VS Code diff: {str(e)}")

@router.post("/save-local")
async def save_local_file(req: SaveFileRequest):
    expanded = os.path.expanduser(req.path)
    try:
        with open(expanded, "w", encoding="utf-8") as f:
            f.write(req.content)
        return {"status": "success", "path": req.path}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/save-remote")
async def save_remote_file(req: SaveFileRequest):
    if not req.connection_id:
        raise HTTPException(status_code=400, detail="connection_id is required")
    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH session not active")

    browse_as = session.profile.browse_as
    use_effective = browse_as and browse_as != session.profile.username
    tmp_path = f"/tmp/.rw_save_{uuid.uuid4().hex[:8]}"

    try:
        sftp = await session.get_sftp()
        async with sftp.open(tmp_path, "w", encoding="utf-8") as rf:
            await rf.write(req.content)

        if use_effective:
            cp_cmd = f"sudo -n -u {browse_as} cp '{tmp_path}' '{req.path}' || sudo -n cp '{tmp_path}' '{req.path}'"
            res = await session.conn.run(cp_cmd, check=False)
            if res.exit_status != 0 and session.profile.password:
                cp_cmd = f"echo '{session.profile.password}' | sudo -S -u {browse_as} cp '{tmp_path}' '{req.path}' || echo '{session.profile.password}' | sudo -S cp '{tmp_path}' '{req.path}'"
                res = await session.conn.run(cp_cmd, check=False)
            try:
                await sftp.remove(tmp_path)
            except Exception:
                pass

            if res.exit_status != 0:
                raise PermissionError(res.stderr.strip() or f"exit code {res.exit_status}")
        else:
            try:
                await sftp.rename(tmp_path, req.path)
            except Exception:
                await session.conn.run(f"mv '{tmp_path}' '{req.path}'", check=True)

        return {"status": "success", "path": req.path}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
