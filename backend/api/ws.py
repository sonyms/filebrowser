import json
import asyncio
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from backend.core.terminal_manager import terminal_manager
from backend.core.transfer_manager import transfer_manager
from backend.models.dto import TransferJob

router = APIRouter(tags=["websockets"])

@router.websocket("/ws/terminal/{session_id}")
async def terminal_websocket(websocket: WebSocket, session_id: str):
    await websocket.accept()
    term_session = terminal_manager.get_session(session_id)
    if not term_session:
        await websocket.close(code=4000, reason="Session not found")
        return

    process = term_session.process

    async def read_pty_stdout():
        try:
            while not process.stdout.at_eof():
                data = await process.stdout.read(4096)
                if not data:
                    break
                await websocket.send_text(data)
        except Exception:
            pass

    read_task = asyncio.create_task(read_pty_stdout())

    try:
        while True:
            msg = await websocket.receive_text()
            if not msg:
                continue

            # Check if JSON resize message or plain stdin text
            if msg.startswith("{") and "type" in msg and "resize" in msg:
                try:
                    payload = json.loads(msg)
                    if payload.get("type") == "resize":
                        term_session.resize(payload.get("cols", 80), payload.get("rows", 24))
                        continue
                except Exception:
                    pass

            process.stdin.write(msg)

    except WebSocketDisconnect:
        pass
    finally:
        read_task.cancel()
        terminal_manager.remove_session(session_id)

@router.websocket("/ws/transfers")
async def transfers_websocket(websocket: WebSocket):
    await websocket.accept()

    def on_transfer_update(job: TransferJob):
        try:
            asyncio.create_task(websocket.send_json(job.dict()))
        except Exception:
            pass

    transfer_manager.subscribe(on_transfer_update)

    try:
        while True:
            # Keep connection alive
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        transfer_manager.unsubscribe(on_transfer_update)
