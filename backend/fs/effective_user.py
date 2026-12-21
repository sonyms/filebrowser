import os
import uuid
import asyncssh
from typing import List, Optional, Tuple
from backend.models.dto import FileItem, DirectoryListing

async def _run_as_browse_user(
    conn: asyncssh.SSHClientConnection,
    browse_as: str,
    inner_cmd: str,
    sudo_password: Optional[str] = None
) -> Tuple[str, int, Optional[str]]:
    """Run inner_cmd as browse_as.

    Some sudoers configs grant NOPASSWD only for the bare `su - <user>`
    command (the one people type interactively), not for `sudo -u <user>
    <cmd>` or `su - <user> -c <cmd>` — sudo matches the full invocation,
    so adding arguments makes it a different, disallowed command. The only
    way to run arbitrary commands under that kind of grant is to start the
    permitted `su -` session and feed it commands over stdin, the same way
    a person does when they type further commands after switching user.

    Returns (output, inner_exit_code, error). `error` is set when the
    su/sudo invocation itself was rejected (no access to browse_as at
    all); otherwise inner_exit_code is inner_cmd's own exit status.
    """
    start = f"__CDWS_START_{uuid.uuid4().hex}__"
    end = f"__CDWS_END_{uuid.uuid4().hex}__"
    # Merge inner_cmd's own stderr into the captured body so a failure (e.g.
    # "Permission denied" from a plain cp/mkdir) is visible to the caller
    # instead of silently vanishing into the su session's stderr stream.
    script = f"echo {start}\n( {inner_cmd} ) 2>&1\necho {end}:$?\nexit\n"

    res = await conn.run(f"sudo -n su - {browse_as}", check=False, input=script)
    if start not in (res.stdout or "") and sudo_password:
        res = await conn.run(f"sudo -S su - {browse_as}", check=False, input=f"{sudo_password}\n{script}")

    out = res.stdout or ""
    if start in out and end in out:
        body = out.split(start, 1)[1]
        body, _, tail = body.partition(end)
        code_str = tail.lstrip(":").strip().split("\n", 1)[0].strip()
        try:
            inner_exit = int(code_str)
        except ValueError:
            inner_exit = 1
        return body.strip("\n"), inner_exit, None

    err = (res.stderr or res.stdout or "").strip() or f"exit code {res.exit_status}"
    return "", 1, err

async def list_remote_directory_effective(
    conn: asyncssh.SSHClientConnection,
    browse_as: str,
    path_str: str,
    sudo_password: Optional[str] = None
) -> DirectoryListing:
    target_path = path_str.strip() or "."

    # 1. Resolve canonical path via cd & pwd
    pwd_inner = f"cd '{target_path}' 2>/dev/null && pwd || readlink -f '{target_path}'"
    pwd_out, pwd_exit, pwd_err = await _run_as_browse_user(conn, browse_as, pwd_inner, sudo_password)
    if pwd_err:
        raise PermissionError(f"Failed to switch to '{browse_as}': {pwd_err}")

    resolved_path = pwd_out.strip().split("\n")[-1] if pwd_exit == 0 and pwd_out.strip() else target_path

    # 2. List entries inside resolved_path via `find`, which (unlike a stat glob)
    # naturally includes dotfiles and reports both the raw type (%y, 'l' for a
    # symlink) and the type after following a symlink (%Y, e.g. 'd' when the
    # link points at a directory) in one pass, so symlinked files/folders can
    # be told apart from their target type instead of always reading "symlink".
    stat_inner = f"cd '{resolved_path}' 2>/dev/null && find . -mindepth 1 -maxdepth 1 -printf '%f|%s|%T@|%m|%y|%Y\\n' 2>/dev/null"
    stat_out, stat_exit, stat_err = await _run_as_browse_user(conn, browse_as, stat_inner, sudo_password)

    # 3. Fallback: if effective user listing returned empty, try as SSH login user
    if not stat_err and not stat_out:
        fallback_cmd = f"sh -c \"cd '{resolved_path}' 2>/dev/null && find . -mindepth 1 -maxdepth 1 -printf '%f|%s|%T@|%m|%y|%Y\\n' 2>/dev/null\""
        res = await conn.run(fallback_cmd, check=False)
        stat_out = res.stdout or ""

    # If every attempt failed outright (not just "directory is empty"), surface it
    # instead of silently returning zero items, so callers can fall back to a
    # plain SFTP listing rather than showing an empty file browser with no error.
    if stat_err or (stat_exit != 0 and not stat_out):
        probe_out, probe_exit, probe_err = await _run_as_browse_user(
            conn, browse_as, f"cd '{resolved_path}' 2>/dev/null && echo OK", sudo_password
        )
        if probe_err or probe_exit != 0 or probe_out.strip() != "OK":
            err_msg = stat_err or probe_err or (probe_out.strip() or f"exit code {probe_exit}")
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

    lines = stat_out.strip().split("\n") if stat_out else []
    for line in lines:
        if not line or "|" not in line:
            continue
        parts = line.split("|")
        if len(parts) < 6:
            continue

        rel_p, sz_str, mtime_str, mode_oct, ftype_raw, ftype_resolved = parts[0], parts[1], parts[2], parts[3], parts[4], parts[5]
        fname = os.path.basename(rel_p)

        if fname in (".", ".."):
            continue

        full_p = os.path.normpath(os.path.join(resolved_path, rel_p))
        is_symlink = ftype_raw.strip() == "l"
        effective_ftype = ftype_resolved.strip() if is_symlink else ftype_raw.strip()
        is_dir = effective_ftype == "d"
        entry_type = "directory" if is_dir else "file"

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
            writable=True,
            is_symlink=is_symlink
        ))

    items.sort(key=lambda x: (0 if x.name == ".." else (1 if x.type == "directory" else 2), x.name.lower()))

    return DirectoryListing(
        path=resolved_path,
        items=items,
        total=len(items)
    )

async def mkdir_remote_effective(conn: asyncssh.SSHClientConnection, browse_as: str, path_str: str, sudo_password: Optional[str] = None):
    _, exit_code, err = await _run_as_browse_user(conn, browse_as, f"mkdir -p '{path_str}'", sudo_password)
    if err or exit_code != 0:
        await conn.run(f"mkdir -p '{path_str}'", check=False)

async def rename_remote_effective(conn: asyncssh.SSHClientConnection, browse_as: str, old_path: str, new_path: str, sudo_password: Optional[str] = None):
    # Tier 1: browse_as mv
    _, exit_code, err = await _run_as_browse_user(conn, browse_as, f"mv '{old_path}' '{new_path}'", sudo_password)

    # Tier 2: SSH login user mv
    if err or exit_code != 0:
        res = await conn.run(f"mv '{old_path}' '{new_path}'", check=False)
        exit_code, err = res.exit_status, None

    # Tier 3: root mv
    if exit_code != 0:
        cmd = f"sudo -n mv '{old_path}' '{new_path}'"
        res = await conn.run(cmd, check=False)
        if res.exit_status != 0 and sudo_password:
            cmd = f"echo '{sudo_password}' | sudo -S mv '{old_path}' '{new_path}'"
            res = await conn.run(cmd, check=False)
        exit_code, err = res.exit_status, res.stderr or res.stdout

    if exit_code != 0:
        raise PermissionError(f"Rename failed for '{old_path}' -> '{new_path}': {(err or '').strip() or f'exit code {exit_code}'}")

async def delete_remote_effective(conn: asyncssh.SSHClientConnection, browse_as: str, path_str: str, sudo_password: Optional[str] = None):
    # Tier 1: browse_as rm -rf
    _, exit_code, err = await _run_as_browse_user(conn, browse_as, f"rm -rf '{path_str}'", sudo_password)

    # Tier 2: SSH login user rm -rf
    if err or exit_code != 0:
        res = await conn.run(f"rm -rf '{path_str}'", check=False)
        exit_code, err = res.exit_status, None

    # Tier 3: root rm -rf
    if exit_code != 0:
        cmd = f"sudo -n rm -rf '{path_str}'"
        res = await conn.run(cmd, check=False)
        if res.exit_status != 0 and sudo_password:
            cmd = f"echo '{sudo_password}' | sudo -S rm -rf '{path_str}'"
            res = await conn.run(cmd, check=False)
        exit_code, err = res.exit_status, res.stderr or res.stdout

    if exit_code != 0:
        raise PermissionError(f"Delete failed for '{path_str}': {(err or '').strip() or f'exit code {exit_code}'}")
