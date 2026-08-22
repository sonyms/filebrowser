from fastapi import APIRouter, HTTPException
from backend.models.dto import TransferRequest, TransferJob
from backend.core.transfer_manager import transfer_manager

router = APIRouter(prefix="/api/transfers", tags=["transfers"])

@router.post("/upload", response_model=TransferJob)
async def create_upload(req: TransferRequest):
    try:
        return await transfer_manager.start_upload(req.connection_id, req.source_path, req.destination_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/download", response_model=TransferJob)
async def create_download(req: TransferRequest):
    try:
        return await transfer_manager.start_download(req.connection_id, req.source_path, req.destination_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/cancel/{job_id}")
async def cancel_transfer(job_id: str):
    success = transfer_manager.cancel_job(job_id)
    if not success:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"status": "cancelled", "job_id": job_id}
