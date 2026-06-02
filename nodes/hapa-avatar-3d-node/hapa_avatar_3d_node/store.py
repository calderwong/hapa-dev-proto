from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path
from uuid import uuid4

from .pipeline import utc_now


class Avatar3DStore:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def _init_schema(self) -> None:
        with self._lock:
            self._conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS jobs (
                    job_id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    stage TEXT NOT NULL,
                    progress REAL NOT NULL,
                    request_json TEXT NOT NULL,
                    result_json TEXT,
                    error TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    started_at TEXT,
                    completed_at TEXT
                );
                CREATE TABLE IF NOT EXISTS events (
                    event_id TEXT PRIMARY KEY,
                    job_id TEXT,
                    type TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_avatar3d_jobs_status_created ON jobs(status, created_at);
                CREATE INDEX IF NOT EXISTS idx_avatar3d_events_created ON events(created_at);
                """
            )
            self._conn.commit()

    def create_job(self, request: dict) -> dict:
        now = utc_now()
        job_id = str(uuid4())
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO jobs (job_id, status, stage, progress, request_json, created_at, updated_at)
                VALUES (?, 'queued', 'queued', 0.0, ?, ?, ?)
                """,
                (job_id, json.dumps(request, sort_keys=True), now, now),
            )
            self._conn.commit()
        self.log_event("job.queued", {"job_id": job_id, "avatar_ref": request.get("avatar_ref")}, job_id)
        return self.get_job(job_id)

    def claim_next_job(self) -> dict | None:
        now = utc_now()
        with self._lock:
            row = self._conn.execute(
                "SELECT job_id FROM jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1"
            ).fetchone()
            if not row:
                return None
            job_id = row["job_id"]
            self._conn.execute(
                """
                UPDATE jobs
                SET status = 'running', stage = 'starting', progress = 0.02, updated_at = ?, started_at = COALESCE(started_at, ?)
                WHERE job_id = ? AND status = 'queued'
                """,
                (now, now, job_id),
            )
            self._conn.commit()
        self.log_event("job.claimed", {"job_id": job_id}, job_id)
        return self.get_job(job_id)

    def update_job(
        self,
        job_id: str,
        *,
        status: str | None = None,
        stage: str | None = None,
        progress: float | None = None,
        result: dict | None = None,
        error: str | None = None,
        completed: bool = False,
    ) -> dict:
        current = self.get_job(job_id)
        now = utc_now()
        next_status = status if status is not None else current["status"]
        next_stage = stage if stage is not None else current["stage"]
        next_progress = progress if progress is not None else current["progress"]
        completed_at = now if completed else current.get("completed_at")
        result_json = json.dumps(result, sort_keys=True) if result is not None else None
        with self._lock:
            self._conn.execute(
                """
                UPDATE jobs
                SET status = ?, stage = ?, progress = ?, result_json = COALESCE(?, result_json),
                    error = ?, updated_at = ?, completed_at = ?
                WHERE job_id = ?
                """,
                (next_status, next_stage, float(next_progress), result_json, error, now, completed_at, job_id),
            )
            self._conn.commit()
        self.log_event("job.updated", {"status": next_status, "stage": next_stage, "progress": next_progress}, job_id)
        return self.get_job(job_id)

    def get_job(self, job_id: str) -> dict:
        with self._lock:
            row = self._conn.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
        if not row:
            raise KeyError(job_id)
        return self._job_from_row(row)

    def list_jobs(self, limit: int = 50) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?", (max(1, min(int(limit), 500)),)
            ).fetchall()
        return [self._job_from_row(row) for row in rows]

    def log_event(self, type: str, payload: dict, job_id: str | None = None) -> dict:
        event_id = str(uuid4())
        now = utc_now()
        with self._lock:
            self._conn.execute(
                "INSERT INTO events (event_id, job_id, type, payload_json, created_at) VALUES (?, ?, ?, ?, ?)",
                (event_id, job_id, type, json.dumps(payload, sort_keys=True), now),
            )
            self._conn.commit()
        return {"event_id": event_id, "job_id": job_id, "type": type, "payload": payload, "created_at": now}

    def list_events(self, limit: int = 100) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM events ORDER BY created_at DESC LIMIT ?", (max(1, min(int(limit), 1000)),)
            ).fetchall()
        return [
            {
                "event_id": row["event_id"],
                "job_id": row["job_id"],
                "type": row["type"],
                "payload": json.loads(row["payload_json"]),
                "created_at": row["created_at"],
            }
            for row in rows
        ]

    def _job_from_row(self, row: sqlite3.Row) -> dict:
        return {
            "job_id": row["job_id"],
            "status": row["status"],
            "stage": row["stage"],
            "progress": float(row["progress"]),
            "request": json.loads(row["request_json"]),
            "result": json.loads(row["result_json"]) if row["result_json"] else None,
            "error": row["error"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
            "started_at": row["started_at"],
            "completed_at": row["completed_at"],
        }
