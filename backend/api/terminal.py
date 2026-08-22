from typing import List
from fastapi import APIRouter, HTTPException
from backend.models.dto import TerminalSessionCreate, TerminalSessionInfo, PodListRequest, PodInfo
from backend.core.terminal_manager import terminal_manager
from backend.core.connection_manager import connection_manager

router = APIRouter(prefix="/api/terminal", tags=["terminal"])

@router.post("", response_model=TerminalSessionInfo)
async def create_terminal_session(req: TerminalSessionCreate):
    try:
        session = await terminal_manager.create_session(
            req.connection_id, req.initial_path, req.cols, req.rows
        )
        return TerminalSessionInfo(
            session_id=session.session_id,
            connection_id=req.connection_id,
            rows=req.rows,
            cols=req.cols
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

async def _find_remote_kubectl(session, sudo_user: str = "") -> str:
    return "kubectl"

@router.post("/list-pods", response_model=List[PodInfo])
async def list_k8s_pods(req: PodListRequest):
    session = connection_manager.get_session(req.connection_id)
    if not session:
        raise HTTPException(status_code=404, detail="SSH Connection not found")

    ns = req.namespace.strip() if req.namespace else ""
    if not ns or ns in ["*", "all", "ALL"]:
        ns_flag = "-A"
    else:
        ns_flag = f"-n '{ns}'"

    sudo_usr = req.sudo_user.strip() if req.sudo_user else ""
    pwd = session.profile.password or ""

    k8s_subcmd = f"kubectl get pods {ns_flag} --no-headers"
    path_k8s_subcmd = f"export PATH=$PATH:/usr/local/bin:/usr/bin:/bin:/snap/bin:/home/{sudo_usr or 'appuser'}/bin; kubectl get pods {ns_flag} --no-headers"

    cmds_to_try = []
    if sudo_usr:
        # 1. Piped stdin to `sudo -S su - <user>` (Matches exact `sudo su - <user>` in sudoers!)
        if pwd:
            cmds_to_try.append((
                "stdin su - (pwd)",
                f"printf '%s\\n%s\\n' '{pwd}' '{k8s_subcmd}' | sudo -S su - '{sudo_usr}' 2>/dev/null"
            ))
            cmds_to_try.append((
                "stdin su - path (pwd)",
                f"printf '%s\\n%s\\n' '{pwd}' '{path_k8s_subcmd}' | sudo -S su - '{sudo_usr}' 2>/dev/null"
            ))
            cmds_to_try.append((
                "stdin sudo -u sh (pwd)",
                f"printf '%s\\n%s\\n' '{pwd}' '{path_k8s_subcmd}' | sudo -S -u '{sudo_usr}' sh 2>/dev/null"
            ))

        # 2. Piped stdin without password (`sudo -n su - <user>`)
        cmds_to_try.append((
            "stdin su - (nopwd)",
            f"printf '%s\\n' '{k8s_subcmd}' | sudo -n su - '{sudo_usr}' 2>/dev/null"
        ))

        # 3. Direct binary fallbacks
        if pwd:
            cmds_to_try.append(("sudo -S binary", f"echo '{pwd}' | sudo -S -u '{sudo_usr}' kubectl get pods {ns_flag} --no-headers"))

        cmds_to_try.append(("direct path", f"bash -l -c \"{path_k8s_subcmd}\""))
        cmds_to_try.append(("direct simple", k8s_subcmd))
    else:
        cmds_to_try.append(("direct path", f"bash -l -c \"{path_k8s_subcmd}\""))
        cmds_to_try.append(("direct simple", k8s_subcmd))

    stdout = ""
    attempts = []
    success = False

    for label, cmd in cmds_to_try:
        try:
            res = await session.conn.run(cmd, check=False)
            err_text = (res.stderr or "").strip()
            lines = (res.stdout or "").strip().splitlines()
            # Filter out any leftover shell banners or prompts
            pod_lines = [l for l in lines if len(l.split()) >= 5 and "password for" not in l.lower()]
            
            print(f"[K8S POD FETCH] label={label} exit={res.exit_status} total_lines={len(lines)} pod_lines={len(pod_lines)} stderr='{err_text}'")
            if res.exit_status == 0 or len(pod_lines) > 0:
                stdout = "\n".join(pod_lines) if pod_lines else res.stdout or ""
                success = True
                break
            else:
                attempts.append(f"{label} failed (exit {res.exit_status}: {err_text or res.stdout or 'unknown error'})")
        except Exception as e:
            attempts.append(f"{label} exception ({str(e)})")

    if not success:
        err_msg = " | ".join(attempts)
        print(f"[K8S POD FETCH ERROR] {err_msg}")
        raise HTTPException(
            status_code=400,
            detail=f"Failed to query pods: {err_msg}"
        )

    pods: List[PodInfo] = []
    for line in stdout.strip().splitlines():
        parts = line.split()
        if not parts:
            continue

        # If -A (All Namespaces) was used, format is: NAMESPACE NAME READY STATUS RESTARTS AGE
        if ns_flag == "-A" and len(parts) >= 6:
            pods.append(PodInfo(
                name=f"{parts[0]}/{parts[1]}",
                ready=parts[2],
                status=parts[3],
                restarts=parts[4],
                age=" ".join(parts[5:])
            ))
        elif len(parts) >= 5:
            pods.append(PodInfo(
                name=parts[0],
                ready=parts[1],
                status=parts[2],
                restarts=parts[3],
                age=" ".join(parts[4:]) if len(parts) > 4 else parts[4]
            ))
    return pods
