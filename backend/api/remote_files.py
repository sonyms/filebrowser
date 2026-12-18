import os
from typing import List
from pydantic import BaseModel
from fastapi import APIRouter, HTTPException, Query
from backend.models.dto import DirectoryListing, MkdirRequest, FileActionRequest
from backend.core.connection_manager import connection_manager
from backend.fs.sftp import list_remote_directory, mkdir_remote, rename_remote, delete_remote
from backend.fs.effective_user import list_remote_directory_effective, mkdir_remote_effective, rename_remote_effective, delete_remote_effective
from backend.core.editor_bridge import editor_bridge

router = APIRouter(prefix="/api/remote", tags=["remote_files"])

class RemoteBatchDeleteRequest(BaseModel):
    connection_id: str
    paths: List[str]

async def _perform_remote_delete(session, path: str):
    browse_as = session.profile.browse_as
    if browse_as and browse_as != session.profile.username:
        try:
            await delete_remote_effective(session.conn, browse_as, path, sudo_password=session.profile.password)
            return
        except Exception:
            pass

    # Fallback multi-tier deletion
    res = await session.conn.run(f"rm -rf '{path}'", check=False)
    if res.exit_status != 0:
        root_cmd = f"sudo -n rm -rf '{path}'"
        res = await session.conn.run(root_cmd, check=False, term_type="xterm")
        if res.exit_status != 0 and session.profile.password:
            root_cmd = f"echo '{session.profile.password}' | sudo -S rm -rf '{path}'"
            res = await session.conn.run(root_cmd, check=False, term_type="xterm")

    if res.exit_status != 0:
        err_msg = res.stderr.strip() or res.stdout.strip() or f"exit code {res.exit_status}"
        raise PermissionError(f"Delete failed for '{path}': {err_msg}")

@router.get("/list", response_model=DirectoryListing)
async def get_remote_directory(connection_id: str = Query(...), path: str = Query(default=".")):
    session = connection_manager.get_session(connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")
    
    browse_as = session.profile.browse_as
    effective_error: str | None = None
    if browse_as and browse_as != session.profile.username:
        try:
            return await list_remote_directory_effective(session.conn, browse_as, path, sudo_password=session.profile.password)
        except Exception as e:
            effective_error = str(e)

    try:
        sftp = await session.get_sftp()
        return await list_remote_directory(sftp, path)
    except Exception as e:
        detail = f"Browse as '{browse_as}' failed: {effective_error}; plain SFTP also failed: {str(e)}" if effective_error else str(e)
        raise HTTPException(status_code=400, detail=detail)

@router.get("/search", response_model=DirectoryListing)
async def search_remote_files(connection_id: str = Query(...), path: str = Query(default="."), query: str = Query(...)):
    session = connection_manager.get_session(connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")
    
    pattern = query.strip()
    if not pattern.startswith("*") and not pattern.endswith("*") and "?" not in pattern:
        pattern = f"*{pattern}*"

    browse_as = session.profile.browse_as
    use_effective = browse_as and browse_as != session.profile.username

    find_expr = f"find '{path}' -iname '{pattern}' -maxdepth 5 -printf '%y %p\\n' 2>/dev/null | head -n 200"

    if use_effective:
        cmd = f"sudo -n su - {browse_as} -c \"{find_expr}\" || {find_expr}"
        res = await session.conn.run(cmd, check=False, term_type="xterm")
        if res.exit_status != 0 and session.profile.password:
            su_cmd = f"echo '{session.profile.password}' | sudo -S su - {browse_as} -c \"{find_expr}\""
            res = await session.conn.run(su_cmd, check=False, term_type="xterm")
    else:
        res = await session.conn.run(find_expr, check=False)

    lines = res.stdout.strip().split("\n") if res.stdout else []
    items = []
    for line in lines:
        line = line.strip()
        if not line:
            continue
        parts = line.split(" ", 1)
        if len(parts) == 2:
            ftype_code, p = parts[0], parts[1]
        else:
            ftype_code, p = "f", line

        fname = os.path.basename(p)
        item_type = "directory" if ftype_code == "d" else ("symlink" if ftype_code == "l" else "file")

        items.append({
            "name": os.path.relpath(p, path) if p != path else fname,
            "path": p,
            "type": item_type,
            "size": 0,
            "mtime": 0,
            "mode": "0755" if item_type == "directory" else "0644",
            "readable": True,
            "writable": True
        })

    return DirectoryListing(
        path=path,
        items=items,
        total=len(items)
    )

@router.post("/edit")
async def open_remote_edit(req: FileActionRequest):
    if not req.connection_id:
        raise HTTPException(status_code=400, detail="connection_id is required")
    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")
    try:
        session_id = await editor_bridge.open_remote_edit(req.connection_id, req.path)
        return {"status": "success", "session_id": session_id, "path": req.path}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/mkdir")
async def create_remote_dir(req: MkdirRequest):
    if not req.connection_id:
        raise HTTPException(status_code=400, detail="connection_id is required")
    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")
    
    browse_as = session.profile.browse_as
    if browse_as and browse_as != session.profile.username:
        try:
            await mkdir_remote_effective(session.conn, browse_as, req.path, sudo_password=session.profile.password)
            return {"status": "success", "path": req.path}
        except Exception:
            pass

    try:
        sftp = await session.get_sftp()
        await mkdir_remote(sftp, req.path)
        return {"status": "success", "path": req.path}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/rename")
async def rename_remote_item(req: FileActionRequest):
    if not req.connection_id or not req.new_path:
        raise HTTPException(status_code=400, detail="connection_id and new_path are required")
    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")
    
    browse_as = session.profile.browse_as
    if browse_as and browse_as != session.profile.username:
        try:
            await rename_remote_effective(session.conn, browse_as, req.path, req.new_path, sudo_password=session.profile.password)
            return {"status": "success"}
        except Exception:
            pass

    try:
        sftp = await session.get_sftp()
        await rename_remote(sftp, req.path, req.new_path)
        return {"status": "success"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.delete("/delete")
async def delete_remote_item(connection_id: str = Query(...), path: str = Query(...)):
    session = connection_manager.get_session(connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")
    try:
        await _perform_remote_delete(session, path)
        return {"status": "success"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/delete-batch")
async def delete_remote_batch(req: RemoteBatchDeleteRequest):
    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")

    errors = []
    for p in req.paths:
        try:
            await _perform_remote_delete(session, p)
        except Exception as e:
            errors.append(f"{p}: {str(e)}")

    if errors:
        raise HTTPException(status_code=400, detail="Batch delete errors: " + "; ".join(errors))
    return {"status": "success"}

class RemoteWriteFileRequest(BaseModel):
    connection_id: str
    path: str
    content: str

@router.get("/read-file")
async def read_remote_file(connection_id: str = Query(...), path: str = Query(...)):
    session = connection_manager.get_session(connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")

    browse_as = session.profile.browse_as
    try:
        if browse_as and browse_as != session.profile.username:
            res = await session.conn.run(f"sudo -n su - {browse_as} -c \"cat '{path}'\"", check=False, term_type="xterm")
            if res.exit_status != 0 and session.profile.password:
                res = await session.conn.run(
                    f"echo '{session.profile.password}' | sudo -S su - {browse_as} -c \"cat '{path}'\"",
                    check=False, term_type="xterm"
                )
            if res.exit_status == 0:
                return {"path": path, "content": res.stdout}

        sftp = await session.get_sftp()
        async with sftp.open(path, "r") as f:
            content = await f.read()
            if isinstance(content, bytes):
                content = content.decode("utf-8", errors="replace")
            return {"path": path, "content": content}
    except Exception as e:
        res = await session.conn.run(f"cat '{path}'", check=False)
        if res.exit_status == 0:
            return {"path": path, "content": res.stdout}
        raise HTTPException(status_code=400, detail=f"Failed to read file '{path}': {str(e)}")

@router.post("/write-file")
async def write_remote_file(req: RemoteWriteFileRequest):
    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=400, detail="SSH Session not active")

    browse_as = session.profile.browse_as
    try:
        if browse_as and browse_as != session.profile.username:
            proc = await session.conn.create_process(
                f"sudo -n su - {browse_as} -c \"tee '{req.path}' > /dev/null\"", term_type="xterm"
            )
            await proc.communicate(req.content)
            if proc.exit_status != 0 and session.profile.password:
                proc = await session.conn.create_process(
                    f"echo '{session.profile.password}' | sudo -S su - {browse_as} -c \"tee '{req.path}' > /dev/null\"",
                    term_type="xterm"
                )
                await proc.communicate(req.content)
            if proc.exit_status == 0:
                return {"status": "success", "path": req.path}

        sftp = await session.get_sftp()
        async with sftp.open(req.path, "w") as f:
            await f.write(req.content)
        return {"status": "success", "path": req.path}
    except Exception as e:
        try:
            proc = await session.conn.create_process(f"tee '{req.path}' > /dev/null")
            await proc.communicate(req.content)
            if proc.exit_status == 0:
                return {"status": "success", "path": req.path}
        except Exception:
            pass
        raise HTTPException(status_code=400, detail=f"Failed to write file '{req.path}': {str(e)}")
