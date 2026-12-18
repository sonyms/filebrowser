import os
import stat
import asyncssh
from typing import List, Optional
from backend.models.dto import FileItem, DirectoryListing

async def _run_sudo(conn: asyncssh.SSHClientConnection, cmd: str):
    # Many sudoers configs set `Defaults requiretty`, so sudo fails (often
    # silently, with -n) over a plain exec channel. Request a pty, same as
    # an interactive SSH/terminal session gets, so sudo behaves the same way
    # here as it does in a normal terminal.
    return await conn.run(cmd, check=False, term_type="xterm")

def _su(browse_as: str, inner_cmd: str) -> str:
    # Some sudoers configs only grant NOPASSWD for `su - <user>` (the command
    # people run interactively), not for arbitrary `sudo -u <user> ...`.
    # Route through `su` the same way an interactive session does, so the
    # permission actually matches what's configured.
    return f"sudo -n su - {browse_as} -c \"{inner_cmd}\""

def _su_with_password(browse_as: str, inner_cmd: str, sudo_password: str) -> str:
    return f"echo '{sudo_password}' | sudo -S su - {browse_as} -c \"{inner_cmd}\""

async def list_remote_directory_effective(
    conn: asyncssh.SSHClientConnection,
    browse_as: str,
    path_str: str,
    sudo_password: Optional[str] = None
) -> DirectoryListing:
    target_path = path_str.strip() or "."

    # 1. Resolve canonical path via cd & pwd
    pwd_inner = f"cd '{target_path}' 2>/dev/null && pwd || readlink -f '{target_path}'"
    res = await _run_sudo(conn, _su(browse_as, pwd_inner))
    if res.exit_status != 0 and sudo_password:
        res = await _run_sudo(conn, _su_with_password(browse_as, pwd_inner, sudo_password))

    resolved_path = res.stdout.strip().split("\n")[-1] if res.exit_status == 0 and res.stdout.strip() else target_path

    # 2. Stat entries inside resolved_path cleanly without globbing parent directory '..'
    stat_inner = f"cd '{resolved_path}' 2>/dev/null && stat -c '%n|%s|%Y|%a|%F' * .[!.]* ..?* 2>/dev/null"
    res = await _run_sudo(conn, _su(browse_as, stat_inner))

    if (res.exit_status != 0 or not res.stdout) and sudo_password:
        res = await _run_sudo(conn, _su_with_password(browse_as, stat_inner, sudo_password))

    # 3. Fallback: if effective user stat returned empty, try stat as SSH login user
    if not res.stdout:
        fallback_cmd = f"sh -c \"cd '{resolved_path}' 2>/dev/null && stat -c '%n|%s|%Y|%a|%F' * .[!.]* ..?* 2>/dev/null\""
        res = await conn.run(fallback_cmd, check=False)

    # If every attempt failed outright (not just "directory is empty"), surface it
    # instead of silently returning zero items, so callers can fall back to a
    # plain SFTP listing rather than showing an empty file browser with no error.
    if res.exit_status != 0:
        probe_inner = f"cd '{resolved_path}' 2>/dev/null && echo OK"
        probe = await _run_sudo(conn, _su(browse_as, probe_inner))
        if probe.exit_status != 0 and sudo_password:
            probe = await _run_sudo(conn, _su_with_password(browse_as, probe_inner, sudo_password))
        if probe.exit_status != 0 or probe.stdout.strip() != "OK":
            err_msg = (res.stderr or probe.stderr or res.stdout or "").strip() or f"exit code {res.exit_status}"
            raise PermissionError(f"Failed to list '{resolved_path}' as '{browse_as}': {err_msg}")

    items: List[FileItem] = []

    # Include parent directory entry if not root
    parent_path = os.path.dirname(resolved_path)
    if parent_path and parent_path != resolved_path:
        items.append(FileItem(
            name="..",
            path=parent_path,
            type="directory",
            size=0,
            mtime=0,
            mode="0755",
            readable=True,
            writable=True
        ))

    lines = res.stdout.strip().split("\n") if res.stdout else []
    for line in lines:
        if not line or "|" not in line:
            continue
        parts = line.split("|")
        if len(parts) < 5:
            continue

        rel_p, sz_str, mtime_str, mode_oct, ftype = parts[0], parts[1], parts[2], parts[3], parts[4]
        fname = os.path.basename(rel_p)

        if fname in (".", ".."):
            continue

        full_p = os.path.normpath(os.path.join(resolved_path, rel_p))
        is_dir = "directory" in ftype.lower()
        is_link = "symbolic link" in ftype.lower()
        entry_type = "directory" if is_dir else ("symlink" if is_link else "file")

        items.append(FileItem(
            name=fname,
            path=full_p,
            type=entry_type,
            size=int(sz_str) if sz_str.isdigit() and not is_dir else 0,
            mtime=float(mtime_str) if mtime_str.replace('.', '', 1).isdigit() else 0.0,
            mode=f"0{mode_oct}",
            owner=browse_as,
            group=browse_as,
            readable=True,
            writable=True
        ))

    items.sort(key=lambda x: (0 if x.name == ".." else (1 if x.type == "directory" else 2), x.name.lower()))

    return DirectoryListing(
        path=resolved_path,
        items=items,
        total=len(items)
    )

async def mkdir_remote_effective(conn: asyncssh.SSHClientConnection, browse_as: str, path_str: str, sudo_password: Optional[str] = None):
    inner = f"mkdir -p '{path_str}'"
    res = await _run_sudo(conn, _su(browse_as, inner))
    if res.exit_status != 0 and sudo_password:
        res = await _run_sudo(conn, _su_with_password(browse_as, inner, sudo_password))
    if res.exit_status != 0:
        cmd = f"mkdir -p '{path_str}'"
        res = await conn.run(cmd, check=False)

async def rename_remote_effective(conn: asyncssh.SSHClientConnection, browse_as: str, old_path: str, new_path: str, sudo_password: Optional[str] = None):
    # Tier 1: browse_as mv
    inner = f"mv '{old_path}' '{new_path}'"
    res = await _run_sudo(conn, _su(browse_as, inner))
    if res.exit_status != 0 and sudo_password:
        res = await _run_sudo(conn, _su_with_password(browse_as, inner, sudo_password))

    # Tier 2: SSH login user mv
    if res.exit_status != 0:
        cmd = f"mv '{old_path}' '{new_path}'"
        res = await conn.run(cmd, check=False)

    # Tier 3: root mv
    if res.exit_status != 0:
        cmd = f"sudo -n mv '{old_path}' '{new_path}'"
        res = await _run_sudo(conn, cmd)
        if res.exit_status != 0 and sudo_password:
            cmd = f"echo '{sudo_password}' | sudo -S mv '{old_path}' '{new_path}'"
            res = await _run_sudo(conn, cmd)

    if res.exit_status != 0:
        err_msg = res.stderr.strip() or res.stdout.strip() or f"exit code {res.exit_status}"
        raise PermissionError(f"Rename failed for '{old_path}' -> '{new_path}': {err_msg}")

async def delete_remote_effective(conn: asyncssh.SSHClientConnection, browse_as: str, path_str: str, sudo_password: Optional[str] = None):
    # Tier 1: browse_as rm -rf
    inner = f"rm -rf '{path_str}'"
    res = await _run_sudo(conn, _su(browse_as, inner))
    if res.exit_status != 0 and sudo_password:
        res = await _run_sudo(conn, _su_with_password(browse_as, inner, sudo_password))

    # Tier 2: SSH login user rm -rf
    if res.exit_status != 0:
        cmd = f"rm -rf '{path_str}'"
        res = await conn.run(cmd, check=False)

    # Tier 3: root rm -rf
    if res.exit_status != 0:
        cmd = f"sudo -n rm -rf '{path_str}'"
        res = await _run_sudo(conn, cmd)
        if res.exit_status != 0 and sudo_password:
            cmd = f"echo '{sudo_password}' | sudo -S rm -rf '{path_str}'"
            res = await _run_sudo(conn, cmd)

    if res.exit_status != 0:
        err_msg = res.stderr.strip() or res.stdout.strip() or f"exit code {res.exit_status}"
        raise PermissionError(f"Delete failed for '{path_str}': {err_msg}")
