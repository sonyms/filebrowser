import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.api.connections import router as connections_router
from backend.api.local_files import router as local_router
from backend.api.remote_files import router as remote_router
from backend.api.transfers import router as transfers_router
from backend.api.terminal import router as terminal_router
from backend.api.diff import router as diff_router
from backend.api.ws import router as ws_router

app = FastAPI(title="CyberDeck Workspace API", version="1.0.0")

# CORS setup for local browser access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Localhost dev app
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(connections_router)
app.include_router(local_router)
app.include_router(remote_router)
app.include_router(transfers_router)
app.include_router(terminal_router)
app.include_router(diff_router)
app.include_router(ws_router)

@app.get("/api/health")
async def health_check():
    return {"status": "ok", "app": "Remote Workspace Local API"}

if __name__ == "__main__":
    uvicorn.run("backend.app:app", host="127.0.0.1", port=8765, reload=True)
