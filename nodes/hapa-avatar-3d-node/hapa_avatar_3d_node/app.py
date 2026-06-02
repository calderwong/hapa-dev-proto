from __future__ import annotations

import os
import sys
from contextlib import asynccontextmanager
from typing import Any, Optional

from fastapi import Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel, Field

from . import __version__
from .auth import env_truthy, verify_request_token
from .config import Settings, load_settings, token_file_path, write_runtime
from .pipeline import plan_avatar, prepare_avatar
from .store import Avatar3DStore
from .worker import Avatar3DWorker

_SETTINGS: Optional[Settings] = None


def get_settings() -> Settings:
    global _SETTINGS
    if _SETTINGS is None:
        _SETTINGS = load_settings()
    return _SETTINGS


def _allow_query_token() -> bool:
    return env_truthy(os.environ.get("HAPA_AVATAR_3D_ALLOW_QUERY_TOKEN"))


def require_auth(request: Request, settings: Settings = Depends(get_settings)) -> None:
    verify_request_token(request, settings.token, allow_query_token=_allow_query_token())


class AvatarRefRequest(BaseModel):
    avatar_ref: str = Field(min_length=1)
    allow_review: bool = True


class Avatar3DJobRequest(BaseModel):
    avatar_ref: str = Field(min_length=1)
    allow_review: bool = True
    submit_trellis: bool = True
    wait_for_trellis: bool = False
    wait_timeout: float = 3600.0
    poll_interval: float = 3.0
    output_format: str = "glb"
    quality: str = "standard"
    pipeline_type: str = "1024"
    texture_size: int = 1024
    no_texture: bool = False
    engine: Optional[str] = None
    seed: Optional[int] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.artifact_root.mkdir(parents=True, exist_ok=True)
    write_runtime(settings)
    store = Avatar3DStore(settings.artifact_root / "hapa_avatar_3d_node.db")
    worker = Avatar3DWorker(settings, store)
    worker.start()
    app.state.store = store
    app.state.worker = worker
    try:
        yield
    finally:
        worker.stop()
        store.close()


app = FastAPI(title="hapa-avatar-3d-node", version=__version__, lifespan=lifespan)


def store_dep() -> Avatar3DStore:
    return app.state.store


def worker_dep() -> Avatar3DWorker:
    return app.state.worker


def _is_loopback_request(request: Request) -> bool:
    host = request.client.host if request.client else ""
    return host in {"127.0.0.1", "::1", "localhost"}


@app.get("/health")
def health(settings: Settings = Depends(get_settings), worker: Avatar3DWorker = Depends(worker_dep)) -> dict[str, Any]:
    return {
        "ok": True,
        "service": settings.service_name,
        "version": __version__,
        "api_version": settings.api_version,
        "host": settings.host,
        "port": settings.port,
        "avatar_index_path": str(settings.avatar_index_path),
        "trellis_base_url": settings.trellis_base_url,
        "worker_running": worker.running,
        "runtime": {"python_version": sys.version.split()[0], "pid": os.getpid()},
    }


@app.get("/local/session")
def local_session(request: Request, settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    if not _is_loopback_request(request):
        raise HTTPException(status_code=403, detail="local session is loopback-only")
    return {
        "ok": True,
        "service": settings.service_name,
        "base_url": f"http://{settings.host}:{settings.port}",
        "token": settings.token,
        "token_path": str(token_file_path(settings.repo_root)),
        "avatar_index_path": str(settings.avatar_index_path),
        "artifact_root": str(settings.artifact_root),
        "trellis_base_url": settings.trellis_base_url,
    }


@app.get("/capabilities", dependencies=[Depends(require_auth)])
def capabilities(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return {
        "ok": True,
        "service": settings.service_name,
        "version": __version__,
        "commands": ["avatar.plan", "avatar.prepare", "avatar3d.job.create", "jobs.list", "jobs.get"],
        "inputs": {
            "avatar_index": str(settings.avatar_index_path),
            "trellis": settings.trellis_base_url,
        },
        "outputs": {
            "prepared_source": "artifacts/avatar-3d/prepared/<avatar_id>/prep-*/trellis_source.png",
            "manifest": "artifacts/avatar-3d/prepared/<avatar_id>/prep-*/manifest.json",
        },
        "decision_actions": ["use_existing", "use_existing_review", "needs_generation"],
    }


@app.post("/v1/plan", dependencies=[Depends(require_auth)])
def plan(body: AvatarRefRequest, settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return plan_avatar(settings, body.avatar_ref)


@app.post("/v1/prepare", dependencies=[Depends(require_auth)])
def prepare(body: AvatarRefRequest, settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    return prepare_avatar(settings, body.avatar_ref, allow_review=body.allow_review)


@app.post("/v1/jobs", dependencies=[Depends(require_auth)])
def create_job(body: Avatar3DJobRequest, store: Avatar3DStore = Depends(store_dep)) -> dict[str, Any]:
    job = store.create_job(body.model_dump())
    return {"ok": True, "job": job}


@app.get("/v1/jobs", dependencies=[Depends(require_auth)])
def list_jobs(limit: int = 50, store: Avatar3DStore = Depends(store_dep)) -> dict[str, Any]:
    return {"ok": True, "jobs": store.list_jobs(limit)}


@app.get("/v1/jobs/{job_id}", dependencies=[Depends(require_auth)])
def get_job(job_id: str, store: Avatar3DStore = Depends(store_dep)) -> dict[str, Any]:
    try:
        return {"ok": True, "job": store.get_job(job_id)}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"job not found: {job_id}") from exc


@app.get("/v1/events", dependencies=[Depends(require_auth)])
def list_events(limit: int = 100, store: Avatar3DStore = Depends(store_dep)) -> dict[str, Any]:
    return {"ok": True, "events": store.list_events(limit)}
