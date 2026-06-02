from __future__ import annotations

import threading
import time
from typing import Any

from .config import Settings
from .pipeline import prepare_avatar
from .store import Avatar3DStore
from .trellis_client import submit_trellis_generation


def run_avatar3d_job(settings: Settings, store: Avatar3DStore, job: dict[str, Any]) -> dict[str, Any]:
    request = job["request"]
    job_id = job["job_id"]
    store.update_job(job_id, stage="avatar.planning", progress=0.12)
    prepared = prepare_avatar(settings, request["avatar_ref"], allow_review=bool(request.get("allow_review", True)))
    if not prepared.get("ok"):
        result = {"prepared": prepared}
        return store.update_job(
            job_id,
            status="blocked",
            stage="needs.source_image",
            progress=1.0,
            result=result,
            error=prepared.get("error"),
            completed=True,
        )

    result: dict[str, Any] = {"prepared": prepared}
    if request.get("submit_trellis", True):
        store.update_job(job_id, stage="trellis.submitting", progress=0.62)
        rec = prepared["trellisRecommendedPayload"]
        trellis = submit_trellis_generation(
            settings,
            image_path=rec["image_path"],
            avatar=prepared["avatar"],
            manifest_path=prepared["manifestPath"],
            output_format=str(request.get("output_format") or rec["output_format"]),
            quality=str(request.get("quality") or rec["quality"]),
            pipeline_type=str(request.get("pipeline_type") or rec["pipeline_type"]),
            texture_size=int(request.get("texture_size") or rec["texture_size"]),
            no_texture=bool(request.get("no_texture", rec.get("no_texture", False))),
            engine=request.get("engine"),
            seed=request.get("seed"),
            wait=bool(request.get("wait_for_trellis", False)),
            wait_timeout=float(request.get("wait_timeout", 3600)),
            poll_interval=float(request.get("poll_interval", 3)),
        )
        result["trellis"] = trellis
        if request.get("wait_for_trellis", False) and not trellis.get("ok", True):
            task = trellis.get("task") or {}
            return store.update_job(
                job_id,
                status="failed",
                stage="trellis.failed",
                progress=1.0,
                result=result,
                error=str(task.get("error") or "Trellis task failed"),
                completed=True,
            )
    return store.update_job(
        job_id,
        status="succeeded",
        stage="complete",
        progress=1.0,
        result=result,
        completed=True,
    )


class Avatar3DWorker:
    def __init__(self, settings: Settings, store: Avatar3DStore, poll_seconds: float = 1.0):
        self.settings = settings
        self.store = store
        self.poll_seconds = poll_seconds
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    @property
    def running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def start(self) -> None:
        if self.running:
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, name="hapa-avatar-3d-worker", daemon=True)
        self._thread.start()
        self.store.log_event("worker.started", {"poll_seconds": self.poll_seconds})

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=5)
        self.store.log_event("worker.stopped", {})

    def _loop(self) -> None:
        while not self._stop.is_set():
            job = self.store.claim_next_job()
            if job is None:
                time.sleep(self.poll_seconds)
                continue
            try:
                run_avatar3d_job(self.settings, self.store, job)
            except Exception as exc:
                self.store.update_job(
                    job["job_id"],
                    status="failed",
                    stage="failed",
                    progress=1.0,
                    error=str(exc),
                    completed=True,
                )
                self.store.log_event("job.failed", {"error": str(exc)}, job["job_id"])
