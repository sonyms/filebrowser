import os
import time
import asyncio
import uuid
from typing import Dict, List, Optional, Callable, Tuple
from backend.models.dto import TransferJob
from backend.core.connection_manager import connection_manager
from backend.fs.sftp import mkdir_remote
from backend.fs.effective_user import mkdir_remote_effective, list_remote_directory_effective, delete_remote_effective
from backend.fs.local import delete_local

class TransferManager:
    def __init__(self):
        self.jobs: Dict[str, TransferJob] = {}
        self.ws_listeners: List[Callable[[TransferJob], None]] = []

    def subscribe(self, callback: Callable[[TransferJob], None]):
        self.ws_listeners.append(callback)

    def unsubscribe(self, callback: Callable[[TransferJob], None]):
        if callback in self.ws_listeners:
            self.ws_listeners.remove(callback)

    def _broadcast(self, job: TransferJob):
        for listener in list(self.ws_listeners):
            try:
                listener(job)
            except Exception:
                pass

    async def start_delete_job(self, connection_id: str, path_str: str, is_remote: bool = True) -> TransferJob:
        job_id = str(uuid.uuid4())
        job = TransferJob(
            id=job_id,
            connection_id=connection_id,
            type="delete",
            source_path=path_str,
            destination_path=path_str,
            total_bytes=100,
            transferred_bytes=0,
            status="queued"
        )
        self.jobs[job_id] = job
        self._broadcast(job)

        asyncio.create_task(self._run_delete(job, is_remote))
        return job

    async def _run_delete(self, job: TransferJob, is_remote: bool):
        job.status = "in_progress"
        job.transferred_bytes = 20
        self._broadcast(job)

        try:
            if is_remote:
                session = connection_manager.get_session(job.connection_id)
                if not session:
                    raise ValueError("SSH Connection not active")

                browse_as = session.profile.browse_as
                job.transferred_bytes = 50
                self._broadcast(job)

                if browse_as and browse_as != session.profile.username:
                    try:
                        await delete_remote_effective(session.conn, browse_as, job.source_path, sudo_password=session.profile.password)
                    except Exception:
                        pass

                # Fallback multi-tier deletion
                res = await session.conn.run(f"rm -rf '{job.source_path}'", check=False)
                if res.exit_status != 0:
                    root_cmd = f"sudo -n rm -rf '{job.source_path}'"
                    res = await session.conn.run(root_cmd, check=False)
                    if res.exit_status != 0 and session.profile.password:
                        root_cmd = f"echo '{session.profile.password}' | sudo -S rm -rf '{job.source_path}'"
                        res = await session.conn.run(root_cmd, check=False)
            else:
                job.transferred_bytes = 50
                self._broadcast(job)
                delete_local(job.source_path)

            job.transferred_bytes = 100
            job.status = "completed"
            self._broadcast(job)

        except Exception as e:
            job.status = "failed"
            job.error = str(e)
            self._broadcast(job)

    async def start_upload(self, connection_id: str, local_path: str, remote_path: str) -> TransferJob:
        job_id = str(uuid.uuid4())
        expanded_local_path = os.path.expanduser(local_path)
        is_dir = os.path.isdir(expanded_local_path)

        total_size = 0
        file_list: List[Tuple[str, str]] = []  # [(local_file_path, remote_file_path)]
        dir_list: List[str] = []               # [remote_dir_path]

        if is_dir:
            dir_name = os.path.basename(expanded_local_path.rstrip('/'))
            remote_base = f"{remote_path.rstrip('/')}/{dir_name}"
            dir_list.append(remote_base)

            for root, dirs, files in os.walk(expanded_local_path):
                for d in dirs:
                    full_local_dir = os.path.join(root, d)
                    rel_dir = os.path.relpath(full_local_dir, expanded_local_path)
                    full_remote_dir = f"{remote_base}/{rel_dir}".replace('\\', '/')
                    dir_list.append(full_remote_dir)

                for f in files:
                    full_local = os.path.join(root, f)
                    rel = os.path.relpath(full_local, expanded_local_path)
                    full_remote = f"{remote_base}/{rel}".replace('\\', '/')
                    sz = os.path.getsize(full_local) if os.path.exists(full_local) else 0
                    total_size += sz
                    file_list.append((full_local, full_remote))
        else:
            total_size = os.path.getsize(expanded_local_path) if os.path.exists(expanded_local_path) else 0
            file_list.append((expanded_local_path, remote_path))

        job = TransferJob(
            id=job_id,
            connection_id=connection_id,
            type="upload",
            source_path=expanded_local_path,
            destination_path=remote_path,
            total_bytes=total_size,
            transferred_bytes=0,
            status="queued"
        )
        self.jobs[job_id] = job
        self._broadcast(job)

        asyncio.create_task(self._run_upload_batch(job, file_list, dir_list))
        return job

    async def _run_upload_batch(self, job: TransferJob, file_list: List[Tuple[str, str]], dir_list: List[str]):
        session = connection_manager.get_session(job.connection_id)
        if not session:
            job.status = "failed"
            job.error = "SSH Connection not found or disconnected"
            self._broadcast(job)
            return

        job.status = "in_progress"
        self._broadcast(job)

        browse_as = session.profile.browse_as
        use_effective = browse_as and browse_as != session.profile.username
        chunk_size = 64 * 1024
        start_time = time.time()
        last_broadcast_time = 0.0

        try:
            # 1. Create all directories (including empty ones like 'lib')
            for remote_dir in dir_list:
                if job.status == "cancelled":
                    break
                if remote_dir and remote_dir != ".":
                    if use_effective:
                        mkdir_cmd = f"printf '%s\\n%s\\n' '{session.profile.password or ''}' 'mkdir -p \"{remote_dir}\"' | sudo -S su - '{browse_as}'"
                        res = await session.conn.run(mkdir_cmd, check=False)
                        if res.exit_status != 0:
                            mkdir_cmd = f"mkdir -p '{remote_dir}'"
                            res = await session.conn.run(mkdir_cmd, check=False)
                    else:
                        mkdir_cmd = f"mkdir -p '{remote_dir}'"
                        res = await session.conn.run(mkdir_cmd, check=False)

            sftp = await session.get_sftp()

            # 2. Upload all files
            for local_file_path, remote_dest_path in file_list:
                if job.status == "cancelled":
                    break

                remote_dir = os.path.dirname(remote_dest_path)
                if remote_dir and remote_dir != ".":
                    if use_effective:
                        mkdir_cmd = f"printf '%s\\n%s\\n' '{session.profile.password or ''}' 'mkdir -p \"{remote_dir}\"' | sudo -S su - '{browse_as}'"
                        await session.conn.run(mkdir_cmd, check=False)
                    else:
                        mkdir_cmd = f"mkdir -p '{remote_dir}'"
                        await session.conn.run(mkdir_cmd, check=False)

                # Stage upload in /tmp
                tmp_remote_path = f"/tmp/.rw_up_{uuid.uuid4().hex[:8]}"

                with open(local_file_path, "rb") as local_file:
                    async with sftp.open(tmp_remote_path, "wb") as remote_file:
                        while True:
                            if job.status == "cancelled":
                                break

                            chunk = local_file.read(chunk_size)
                            if not chunk:
                                break

                            await remote_file.write(chunk)
                            job.transferred_bytes += len(chunk)

                            now = time.time()
                            elapsed = now - start_time
                            if elapsed > 0:
                                job.speed_bps = job.transferred_bytes / elapsed

                            if now - last_broadcast_time >= 0.1 or job.transferred_bytes == job.total_bytes:
                                last_broadcast_time = now
                                self._broadcast(job)

                if job.status == "cancelled":
                    try:
                        await sftp.remove(tmp_remote_path)
                    except Exception:
                        pass
                    break

                # Multi-tier placement: sudo su - -> direct sudo -> SSH login user
                if use_effective:
                    # Tier 1: Elevated sudo su - (stdin piped, works on restricted sudoers hosts)
                    su_cmd = f"printf '%s\\n%s\\n' '{session.profile.password or ''}' 'cp \"{tmp_remote_path}\" \"{remote_dest_path}\"' | sudo -S su - '{browse_as}'"
                    res = await session.conn.run(su_cmd, check=False)

                    # Tier 2: Direct sudo -u
                    if res.exit_status != 0:
                        cp_cmd = f"sudo -n -u {browse_as} cp '{tmp_remote_path}' '{remote_dest_path}'"
                        res = await session.conn.run(cp_cmd, check=False)
                        if res.exit_status != 0 and session.profile.password:
                            cp_cmd = f"echo '{session.profile.password}' | sudo -S -u {browse_as} cp '{tmp_remote_path}' '{remote_dest_path}'"
                            res = await session.conn.run(cp_cmd, check=False)

                    # Tier 3: SSH login user / direct move
                    if res.exit_status != 0:
                        mv_cmd = f"mv '{tmp_remote_path}' '{remote_dest_path}'"
                        res = await session.conn.run(mv_cmd, check=False)

                    try:
                        await sftp.remove(tmp_remote_path)
                    except Exception:
                        pass

                    if res.exit_status != 0:
                        err_msg = res.stderr.strip() or res.stdout.strip() or f"exit code {res.exit_status}"
                        raise PermissionError(f"Upload placement failed for '{remote_dest_path}': {err_msg}")
                else:
                    try:
                        await sftp.rename(tmp_remote_path, remote_dest_path)
                    except Exception:
                        await session.conn.run(f"mv '{tmp_remote_path}' '{remote_dest_path}'", check=True)

            if job.status == "cancelled":
                self._broadcast(job)
                return

            job.status = "completed"
            self._broadcast(job)

        except Exception as e:
            job.status = "failed"
            job.error = str(e)
            self._broadcast(job)

    async def start_download(self, connection_id: str, remote_path: str, local_path: str) -> TransferJob:
        job_id = str(uuid.uuid4())
        expanded_local_path = os.path.expanduser(local_path)
        session = connection_manager.get_session(connection_id)
        
        file_list: List[Tuple[str, str]] = []  # [(remote_file_path, local_file_path)]
        dir_list: List[str] = []               # [local_dir_path]
        total_size = 0

        if session:
            browse_as = session.profile.browse_as
            use_effective = browse_as and browse_as != session.profile.username

            # Check if remote path is directory
            is_remote_dir = False
            if use_effective:
                try:
                    res = await session.conn.run(f"test -d '{remote_path}' || sudo -n -u {browse_as} test -d '{remote_path}'", check=False)
                    if res.exit_status != 0 and session.profile.password:
                        res = await session.conn.run(f"echo '{session.profile.password}' | sudo -S -u {browse_as} test -d '{remote_path}'", check=False)
                    is_remote_dir = (res.exit_status == 0)
                except Exception:
                    pass

            if not is_remote_dir:
                try:
                    sftp = await session.get_sftp()
                    attrs = await sftp.stat(remote_path)
                    import stat
                    mode_val = getattr(attrs, 'mode', 0) or getattr(attrs, 'permissions', 0) or 0
                    is_remote_dir = (
                        (hasattr(attrs, 'type') and attrs.type == asyncssh.sftp.FILE_TYPE_DIRECTORY) or
                        stat.S_ISDIR(mode_val)
                    )
                except Exception:
                    pass

            if is_remote_dir:
                dir_name = os.path.basename(remote_path.rstrip('/'))
                if expanded_local_path.rstrip('/').endswith(dir_name):
                    local_base = expanded_local_path
                else:
                    local_base = os.path.join(expanded_local_path, dir_name)
                dir_list.append(local_base)

                visited_dirs = set()

                # Recursively list remote files and directories
                async def _walk_remote(cur_remote: str):
                    nonlocal total_size
                    if cur_remote in visited_dirs:
                        return
                    visited_dirs.add(cur_remote)

                    try:
                        if use_effective:
                            listing = await list_remote_directory_effective(session.conn, browse_as, cur_remote, session.profile.password)
                        else:
                            sftp = await session.get_sftp()
                            from backend.fs.sftp import list_remote_directory
                            listing = await list_remote_directory(sftp, cur_remote)

                        for item in listing.items:
                            if item.name in (".", ".."):
                                continue
                            rel = os.path.relpath(item.path, remote_path).replace('\\', '/')
                            loc_target = os.path.join(local_base, rel)

                            if item.type == "directory":
                                dir_list.append(loc_target)
                                await _walk_remote(item.path)
                            else:
                                total_size += item.size
                                file_list.append((item.path, loc_target))
                    except Exception as ex:
                        print(f"Error walking remote dir {cur_remote}: {ex}")

                await _walk_remote(remote_path)
            else:
                if use_effective:
                    try:
                        res = await session.conn.run(f"stat -c %s '{remote_path}' || sudo -n -u {browse_as} stat -c %s '{remote_path}'", check=False)
                        if res.exit_status == 0 and res.stdout.strip().isdigit():
                            total_size = int(res.stdout.strip())
                    except Exception:
                        pass
                if total_size == 0:
                    try:
                        sftp = await session.get_sftp()
                        attrs = await sftp.stat(remote_path)
                        total_size = attrs.size or 0
                    except Exception:
                        pass
                file_list.append((remote_path, expanded_local_path))

        job = TransferJob(
            id=job_id,
            connection_id=connection_id,
            type="download",
            source_path=remote_path,
            destination_path=expanded_local_path,
            total_bytes=total_size,
            transferred_bytes=0,
            status="queued"
        )
        self.jobs[job_id] = job
        self._broadcast(job)

        asyncio.create_task(self._run_download_batch(job, file_list, dir_list))
        return job

    async def _run_download_batch(self, job: TransferJob, file_list: List[Tuple[str, str]], dir_list: List[str]):
        session = connection_manager.get_session(job.connection_id)
        if not session:
            job.status = "failed"
            job.error = "SSH Connection not found or disconnected"
            self._broadcast(job)
            return

        job.status = "in_progress"
        self._broadcast(job)

        # 1. Create all local directories (including empty ones like 'lib')
        for loc_dir in dir_list:
            if loc_dir:
                os.makedirs(loc_dir, exist_ok=True)

        browse_as = session.profile.browse_as
        use_effective = browse_as and browse_as != session.profile.username
        chunk_size = 64 * 1024
        start_time = time.time()
        last_broadcast_time = 0.0

        try:
            sftp = await session.get_sftp()

            for remote_file_path, local_dest_path in file_list:
                if job.status == "cancelled":
                    break

                dest_dir = os.path.dirname(local_dest_path)
                if dest_dir:
                    os.makedirs(dest_dir, exist_ok=True)

                tmp_local_path = f"{local_dest_path}.tmp_{uuid.uuid4().hex[:8]}"
                tmp_remote_stage = f"/tmp/.rw_dl_{uuid.uuid4().hex[:8]}"
                remote_source_to_read = remote_file_path

                if use_effective:
                    # Tier 1: Elevated sudo su - (stdin piped, works on strict sudoers hosts)
                    su_cmd = f"printf '%s\\n%s\\n' '{session.profile.password or ''}' 'cp \"{remote_file_path}\" \"{tmp_remote_stage}\" && chmod 644 \"{tmp_remote_stage}\"' | sudo -S su - '{browse_as}'"
                    res = await session.conn.run(su_cmd, check=False)

                    # Tier 2: Direct sudo -u
                    if res.exit_status != 0:
                        cp_cmd = f"sudo -n -u {browse_as} cp '{remote_file_path}' '{tmp_remote_stage}' && sudo -n chmod 644 '{tmp_remote_stage}'"
                        res = await session.conn.run(cp_cmd, check=False)
                        if res.exit_status != 0 and session.profile.password:
                            cp_cmd = f"echo '{session.profile.password}' | sudo -S -u {browse_as} cp '{remote_file_path}' '{tmp_remote_stage}' && echo '{session.profile.password}' | sudo -S chmod 644 '{tmp_remote_stage}'"
                            res = await session.conn.run(cp_cmd, check=False)

                    # Tier 3: SSH login user / direct copy
                    if res.exit_status != 0:
                        cp_cmd = f"cp '{remote_file_path}' '{tmp_remote_stage}' && chmod 644 '{tmp_remote_stage}'"
                        res = await session.conn.run(cp_cmd, check=False)

                    if res.exit_status == 0:
                        remote_source_to_read = tmp_remote_stage

                # Download file via SFTP
                with open(tmp_local_path, "wb") as local_file:
                    async with sftp.open(remote_source_to_read, "rb") as remote_file:
                        while True:
                            if job.status == "cancelled":
                                break

                            chunk = await remote_file.read(chunk_size)
                            if not chunk:
                                break

                            local_file.write(chunk)
                            job.transferred_bytes += len(chunk)

                            now = time.time()
                            elapsed = now - start_time
                            if elapsed > 0:
                                job.speed_bps = job.transferred_bytes / elapsed

                            if now - last_broadcast_time >= 0.1 or job.transferred_bytes == job.total_bytes:
                                last_broadcast_time = now
                                self._broadcast(job)

                if use_effective:
                    try:
                        await sftp.remove(tmp_remote_stage)
                    except Exception:
                        pass

                if job.status == "cancelled":
                    if os.path.exists(tmp_local_path):
                        os.remove(tmp_local_path)
                    break

                os.rename(tmp_local_path, local_dest_path)

            if job.status == "cancelled":
                self._broadcast(job)
                return

            job.status = "completed"
            self._broadcast(job)

        except Exception as e:
            job.status = "failed"
            job.error = str(e)
            self._broadcast(job)

    def cancel_job(self, job_id: str) -> bool:
        if job_id in self.jobs:
            self.jobs[job_id].status = "cancelled"
            self._broadcast(self.jobs[job_id])
            return True
        return False

# Global instance
transfer_manager = TransferManager()
