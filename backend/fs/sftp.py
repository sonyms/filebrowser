import os
import stat
import asyncssh
from typing import List
from backend.models.dto import FileItem, DirectoryListing

async def list_remote_directory(sftp: asyncssh.SFTPClient, path_str: str) -> DirectoryListing:
    target_path = os.path.normpath(path_str)
    
    # Resolve relative or empty paths
    if not target_path or target_path == ".":
        target_path = await sftp.realpath(".")
    
    try:
        entries = await sftp.readdir(target_path)
    except asyncssh.SFTPError as e:
        raise FileNotFoundError(f"Remote path error ({path_str}): {str(e)}")

    items: List[FileItem] = []

    # Include parent directory entry if not root
    parent_path = os.path.dirname(target_path)
    if parent_path and parent_path != target_path:
        try:
            parent_attrs = await sftp.stat(parent_path)
            items.append(FileItem(
                name="..",
                path=parent_path,
                type="directory",
                size=0,
                mtime=parent_attrs.mtime or 0,
                mode=oct(parent_attrs.permissions or 0o755),
                readable=True,
                writable=True,
            ))
        except Exception:
            pass

    for entry in entries:
        filename = entry.filename
        if filename in (".", ".."):
            continue
        
        full_path = os.path.join(target_path, filename)
        attrs = entry.attrs
        
        # Check item type
        mode_val = getattr(attrs, 'mode', 0) or getattr(attrs, 'permissions', 0) or 0
        is_dir = (
            (hasattr(attrs, 'type') and attrs.type == asyncssh.sftp.FILEXFER_TYPE_DIRECTORY) or
            stat.S_ISDIR(mode_val)
        )
        is_link = (
            (hasattr(attrs, 'type') and attrs.type == asyncssh.sftp.FILEXFER_TYPE_SYMLINK) or
            stat.S_ISLNK(mode_val)
        )

        # A symlink's own attrs just describe the link, not its target, so a
        # symlinked directory would otherwise be reported as type "symlink"
        # and be neither openable as a folder nor as a file. Follow it once
        # to see what it actually points at.
        if is_link:
            try:
                target_attrs = await sftp.stat(full_path)
                target_mode = getattr(target_attrs, 'permissions', 0) or 0
                is_dir = (
                    (hasattr(target_attrs, 'type') and target_attrs.type == asyncssh.sftp.FILEXFER_TYPE_DIRECTORY) or
                    stat.S_ISDIR(target_mode)
                )
            except Exception:
                pass  # broken symlink; leave is_dir as False

        entry_type = "directory" if is_dir else "file"

        mode_str = oct((attrs.permissions or 0) & 0o777)
        
        owner = "unknown"
        group = "unknown"

        if hasattr(entry, "longname") and entry.longname:
            parts = entry.longname.split()
            if len(parts) >= 4:
                owner = parts[2]
                group = parts[3]
        if owner == "unknown" and attrs.uid is not None:
            owner = str(attrs.uid)
        if group == "unknown" and attrs.gid is not None:
            group = str(attrs.gid)

        items.append(FileItem(
            name=filename,
            path=full_path,
            type=entry_type,
            size=attrs.size if not is_dir else 0,
            mtime=float(attrs.mtime or 0),
            mode=mode_str,
            owner=owner,
            group=group,
            readable=True,
            writable=True,
            is_symlink=is_link
        ))

    # Sort directories first, then files alphabetically
    items.sort(key=lambda x: (0 if x.name == ".." else (1 if x.type == "directory" else 2), x.name.lower()))

    return DirectoryListing(
        path=target_path,
        items=items,
        total=len(items)
    )

async def mkdir_remote(sftp: asyncssh.SFTPClient, path_str: str) -> bool:
    try:
        await sftp.makedirs(path_str)
    except Exception:
        await sftp.mkdir(path_str)
    return True

async def rename_remote(sftp: asyncssh.SFTPClient, old_path: str, new_path: str) -> bool:
    await sftp.rename(old_path, new_path)
    return True

async def delete_remote(sftp: asyncssh.SFTPClient, path_str: str) -> bool:
    attrs = await sftp.stat(path_str)
    if stat.S_ISDIR(attrs.permissions or 0):
        await sftp.rmtree(path_str)
    else:
        await sftp.remove(path_str)
    return True
