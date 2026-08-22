from fastapi import APIRouter, HTTPException
from backend.models.dto import ConnectionProfile, ConnectionStatus
from backend.core.connection_manager import connection_manager
from backend.core.editor_bridge import editor_bridge

router = APIRouter(prefix="/api/connections", tags=["connections"])

@router.get("/active", response_model=ConnectionStatus)
async def get_active_connection():
    status = connection_manager.get_active_status()
    if not status:
        raise HTTPException(status_code=404, detail="No active SSH connection")
    return status

@router.get("/profiles")
async def get_saved_profiles():
    return connection_manager.get_profiles()

@router.post("/profiles", response_model=ConnectionProfile)
async def save_profile(profile: ConnectionProfile):
    return connection_manager.save_profile(profile)

@router.delete("/profiles/{profile_id}")
async def delete_profile(profile_id: str):
    success = connection_manager.delete_profile(profile_id)
    return {"status": "deleted", "id": profile_id}

@router.post("", response_model=ConnectionStatus)
async def connect(profile: ConnectionProfile):
    status = await connection_manager.connect(profile)
    if not status.connected:
        raise HTTPException(status_code=400, detail=status.error or "Failed to connect to SSH host")
    return status

@router.delete("/{connection_id}")
async def disconnect(connection_id: str):
    editor_bridge.close_connection_sessions(connection_id)
    success = await connection_manager.disconnect(connection_id)
    if not success:
        raise HTTPException(status_code=404, detail="Connection not found")
    return {"status": "disconnected", "id": connection_id}
