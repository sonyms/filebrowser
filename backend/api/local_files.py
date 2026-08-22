import os
import fnmatch
from typing import List
from pydantic import BaseModel
from fastapi import APIRouter, HTTPException, Query
from backend.models.dto import DirectoryListing, LocalOpenRequest, MkdirRequest, FileActionRequest, FileItem
from backend.fs.local import list_local_directory, open_local_file, mkdir_local, rename_local, delete_local

router = APIRouter(prefix="/api/local", tags=["local_files"])

class LocalBatchDeleteRequest(BaseModel):
    paths: List[str]

@router.get("/list", response_model=DirectoryListing)
async def get_local_directory(path: str = Query(default="~")):
    try:
        return list_local_directory(path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/search", response_model=DirectoryListing)
async def search_local_files(path: str = Query(default="~"), query: str = Query(...), max_results: int = Query(default=200)):
    expanded_base = os.path.expanduser(path)
    if not os.path.exists(expanded_base):
        raise HTTPException(status_code=400, detail=f"Directory does not exist: {path}")

    items: List[FileItem] = []
    pattern = query.strip()
    if not pattern.startswith("*") and not pattern.endswith("*") and "?" not in pattern:
        pattern = f"*{pattern}*"

    count = 0
    try:
        for root, dirs, files in os.walk(expanded_base):
            if count >= max_results:
                break

            for fname in files + dirs:
                if fnmatch.fnmatch(fname.lower(), pattern.lower()):
                    full_p = os.path.join(root, fname)
                    try:
                        st = os.stat(full_p)
                        is_dir = os.path.isdir(full_p)
                        items.append(FileItem(
                            name=os.path.relpath(full_p, expanded_base),
                            path=full_p,
                            type="directory" if is_dir else "file",
                            size=st.st_size if not is_dir else 0,
                            mtime=st.st_mtime,
                            mode=oct(st.st_mode & 0o777),
                            readable=True,
                            writable=True
                        ))
                        count += 1
                        if count >= max_results:
                            break
                    except Exception:
                        pass
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

    return DirectoryListing(
        path=expanded_base,
        items=items,
        total=len(items)
    )

@router.post("/open")
async def open_local(req: LocalOpenRequest):
    try:
        success = open_local_file(req.path)
        if not success:
            raise HTTPException(status_code=500, detail="macOS open command failed")
        return {"status": "success", "path": req.path}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/mkdir")
async def create_local_dir(req: MkdirRequest):
    try:
        mkdir_local(req.path)
        return {"status": "success", "path": req.path}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/rename")
async def rename_local_item(req: FileActionRequest):
    if not req.new_path:
        raise HTTPException(status_code=400, detail="new_path is required for rename")
    try:
        rename_local(req.path, req.new_path)
        return {"status": "success"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.delete("/delete")
async def delete_local_item(path: str = Query(...)):
    try:
        delete_local(path)
        return {"status": "success"}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/delete-batch")
async def delete_local_batch(req: LocalBatchDeleteRequest):
    errors = []
    for p in req.paths:
        try:
            delete_local(p)
        except Exception as e:
            errors.append(f"{p}: {str(e)}")
    if errors:
        raise HTTPException(status_code=400, detail="Batch delete errors: " + "; ".join(errors))
    return {"status": "success"}

class LocalWriteFileRequest(BaseModel):
    path: str
    content: str

@router.get("/read-file")
async def read_local_file(path: str = Query(...)):
    expanded = os.path.expanduser(path)
    if not os.path.exists(expanded):
        raise HTTPException(status_code=400, detail=f"File does not exist: {path}")
    try:
        with open(expanded, "r", encoding="utf-8", errors="replace") as f:
            content = f.read()
        return {"path": path, "content": content}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to read local file: {str(e)}")

@router.post("/write-file")
async def write_local_file(req: LocalWriteFileRequest):
    expanded = os.path.expanduser(req.path)
    try:
        with open(expanded, "w", encoding="utf-8") as f:
            f.write(req.content)
        return {"status": "success", "path": req.path}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to write local file: {str(e)}")
