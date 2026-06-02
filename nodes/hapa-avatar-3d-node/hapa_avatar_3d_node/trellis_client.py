from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
from typing import Any, Optional
from uuid import uuid4

from .config import Settings


def _request_json(method: str, url: str, *, token: str, body: Optional[dict[str, Any]] = None, timeout: float = 30.0) -> dict[str, Any]:
    headers = {"Authorization": f"Bearer {token}"}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"trellis HTTP {exc.code}: {raw}") from exc
    return json.loads(raw) if raw else {}


def submit_trellis_generation(
    settings: Settings,
    *,
    image_path: str,
    avatar: dict[str, Any],
    manifest_path: str,
    output_format: str = "glb",
    quality: str = "standard",
    pipeline_type: str = "1024",
    texture_size: int = 1024,
    no_texture: bool = False,
    engine: Optional[str] = None,
    seed: Optional[int] = None,
    wait: bool = False,
    wait_timeout: float = 3600.0,
    poll_interval: float = 3.0,
) -> dict[str, Any]:
    if not settings.trellis_token:
        raise RuntimeError("Missing Trellis token. Set HAPA_AVATAR_3D_TRELLIS_TOKEN or HAPA_TRELLIS_TOKEN, or point HAPA_TRELLIS_ROOT at a local Trellis node token.")
    payload: dict[str, Any] = {
        "image_path": image_path,
        "output_format": output_format,
        "quality": quality,
        "queue": True,
        "mint_card": True,
        "pipeline_type": pipeline_type,
        "texture_size": texture_size,
        "no_texture": no_texture,
    }
    if engine:
        payload["engine"] = engine
    if seed is not None:
        payload["seed"] = seed
    envelope = {
        "api_version": "v1",
        "command_id": str(uuid4()),
        "actor": "hapa-avatar-3d-node",
        "kind": "generate.3d_asset",
        "mode": "forge",
        "payload": payload,
        "provenance": {
            "surface": "hapa-avatar-3d-node",
            "avatar": avatar,
            "manifest_path": manifest_path,
        },
        "options": {},
    }
    response = _request_json(
        "POST",
        f"{settings.trellis_base_url}/v1/commands",
        token=settings.trellis_token,
        body=envelope,
        timeout=30,
    )
    if not wait or not response.get("task"):
        return {"ok": True, "submitted": response}

    task_id = response["task"]["task_id"]
    deadline = time.time() + wait_timeout
    latest: dict[str, Any] = response
    while time.time() < deadline:
        latest = _request_json(
            "GET",
            f"{settings.trellis_base_url}/v1/tasks/{task_id}",
            token=settings.trellis_token,
            timeout=30,
        )
        status = str((latest.get("task") or {}).get("status") or "")
        if status in {"succeeded", "failed"}:
            return {"ok": status == "succeeded", "submitted": response, "task": latest.get("task")}
        time.sleep(poll_interval)
    raise TimeoutError(f"timed out waiting for Trellis task {task_id}")
