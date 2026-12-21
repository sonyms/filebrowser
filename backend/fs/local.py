import os
import stat
import shutil
import subprocess
from pathlib import Path
from typing import List
from backend.models.dto import FileItem, DirectoryListing

try:
    import pwd
except ImportError:
    pwd = None

try:
    import grp
except ImportError:
    grp = None

def _resolve_owner(uid: int) -> str:
    if pwd is not None:
        try:
            return pwd.getpwuid(uid).pw_name
        except Exception:
            pass
    return str(uid)

def _resolve_group(gid: int) -> str:
    if grp is not None:
        try:
            return grp.getgrgid(gid).gr_name
        except Exception:
            pass
    return str(gid)

def list_local_directory(path_str: str) -> DirectoryListing:
    target_path = Path(path_str).expanduser().resolve()
    
    if not target_path.exists():
        raise FileNotFoundError(f"Local path does not exist: {path_str}")
    if not target_path.is_dir():
        raise NotADirectoryError(f"Local path is not a directory: {path_str}")
    
    items: List[FileItem] = []
    
    # Include parent directory entry if not root
    if target_path.parent != target_path:
        try:
            parent_st = target_path.parent.stat()
            items.append(FileItem(
                name="..",
                path=str(target_path.parent),
                type="directory",
                size=0,
                mtime=parent_st.st_mtime,
                mode=oct(parent_st.st_mode),
                owner=_resolve_owner(getattr(parent_st, 'st_uid', 0)),
                group=_resolve_group(getattr(parent_st, 'st_gid', 0)),
                readable=os.access(target_path.parent, os.R_OK),
                writable=os.access(target_path.parent, os.W_OK),
            ))
        except Exception:
            pass

    for entry in target_path.iterdir():
        try:
            st = entry.lstat()
            is_symlink = entry.is_symlink()
            # entry.is_dir() follows a symlink to see what it points at, so a
            # symlinked folder is still reported as "directory" (and remains
            # navigable) instead of always being typed "symlink".
            is_dir = entry.is_dir()

            entry_type = "directory" if is_dir else "file"
            mode_str = oct(st.st_mode & 0o777)

            items.append(FileItem(
                name=entry.name,
                path=str(entry.resolve() if is_symlink and entry.exists() else entry),
                type=entry_type,
                size=st.st_size if not is_dir else 0,
                mtime=st.st_mtime,
                mode=mode_str,
                owner=_resolve_owner(getattr(st, 'st_uid', 0)),
                group=_resolve_group(getattr(st, 'st_gid', 0)),
                readable=os.access(entry, os.R_OK),
                writable=os.access(entry, os.W_OK),
                is_symlink=is_symlink,
            ))
        except Exception:
            continue

    # Sort directories first, then files alphabetically
    items.sort(key=lambda x: (0 if x.name == ".." else (1 if x.type == "directory" else 2), x.name.lower()))
    
    return DirectoryListing(
        path=str(target_path),
        items=items,
        total=len(items)
    )

import platform

def open_local_file(path_str: str) -> bool:
    target_path = Path(path_str).expanduser().resolve()
    if not target_path.exists():
        raise FileNotFoundError(f"Local file does not exist: {path_str}")
    
    sys_name = platform.system()
    try:
        if sys_name == "Darwin":
            result = subprocess.run(["open", str(target_path)], capture_output=True, text=True)
            if result.returncode == 0:
                return True
            result_textedit = subprocess.run(["open", "-e", str(target_path)], capture_output=True, text=True)
            if result_textedit.returncode == 0:
                return True
            err_msg = result.stderr.strip() or result_textedit.stderr.strip()
            raise RuntimeError(f"macOS open failed: {err_msg}")
        elif sys_name == "Windows":
            os.startfile(str(target_path))
            return True
        else:
            result = subprocess.run(["xdg-open", str(target_path)], capture_output=True, text=True)
            if result.returncode == 0:
                return True
            raise RuntimeError(f"xdg-open failed: {result.stderr.strip()}")
    except Exception as e:
        raise RuntimeError(f"Could not open file on {sys_name}: {str(e)}")

def mkdir_local(path_str: str) -> bool:
    target_path = Path(path_str).expanduser()
    target_path.mkdir(parents=True, exist_ok=True)
    return True

def rename_local(old_path_str: str, new_path_str: str) -> bool:
    old_p = Path(old_path_str).expanduser().resolve()
    new_p = Path(new_path_str).expanduser()
    old_p.rename(new_p)
    return True

def delete_local(path_str: str) -> bool:
    p = Path(path_str).expanduser().resolve()
    if not p.exists():
        return True
    
    if p.is_dir() and not p.is_symlink():
        def remove_readonly(func, path, _):
            try:
                os.chmod(path, stat.S_IWRITE | stat.S_IREAD)
                func(path)
            except Exception:
                pass
        shutil.rmtree(p, onerror=remove_readonly)
    else:
        p.unlink()
    return True
