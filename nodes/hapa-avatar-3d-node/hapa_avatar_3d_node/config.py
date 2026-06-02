from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from pathlib import Path
from typing import Optional


DEFAULT_AVATAR_INDEX = Path(os.environ.get("HAPA_AVATAR_3D_INDEX_PATH", "data/avatar-index.json"))
DEFAULT_TRELLIS_ROOT = Path(os.environ.get("HAPA_TRELLIS_ROOT", "artifacts/hapa-trellis"))


@dataclass(frozen=True)
class Settings:
    api_version: str
    service_name: str
    host: str
    port: int
    token: str
    token_is_generated: bool
    repo_root: Path
    avatar_index_path: Path
    artifact_root: Path
    runtime_path: Path
    trellis_base_url: str
    trellis_token: str


def repo_root() -> Path:
    return Path(__file__).resolve().parents[1]


def token_file_path(root: Optional[Path] = None) -> Path:
    return (root or repo_root()) / ".node_token"


def runtime_file_path(root: Optional[Path] = None) -> Path:
    return (root or repo_root()) / "artifacts" / "runtime" / "hapa_avatar_3d_node_runtime.json"


def _read_text_if_exists(path: Path) -> Optional[str]:
    try:
        if path.exists():
            return path.read_text(encoding="utf-8").strip() or None
    except Exception:
        return None
    return None


def resolve_token(root: Path, token: Optional[str] = None) -> tuple[str, bool]:
    tok = (token or os.environ.get("HAPA_AVATAR_3D_NODE_TOKEN") or "").strip()
    if not tok:
        tok = _read_text_if_exists(token_file_path(root)) or ""
    generated = False
    if not tok:
        tok = secrets.token_hex(16)
        generated = True
    token_file_path(root).write_text(tok + "\n", encoding="utf-8")
    return tok, generated


def resolve_trellis_token() -> str:
    tok = (os.environ.get("HAPA_AVATAR_3D_TRELLIS_TOKEN") or os.environ.get("HAPA_TRELLIS_TOKEN") or "").strip()
    if tok:
        return tok
    return _read_text_if_exists(DEFAULT_TRELLIS_ROOT / ".node_token") or ""


def load_settings() -> Settings:
    root = repo_root()
    token, token_is_generated = resolve_token(root)
    avatar_index_path = DEFAULT_AVATAR_INDEX.expanduser().resolve()
    artifact_root = Path(
        os.environ.get("HAPA_AVATAR_3D_ARTIFACT_ROOT")
        or str(root / "artifacts" / "avatar-3d")
    ).expanduser().resolve()

    return Settings(
        api_version="v1",
        service_name="hapa-avatar-3d-node",
        host=os.environ.get("HAPA_AVATAR_3D_NODE_HOST", "127.0.0.1"),
        port=int(os.environ.get("HAPA_AVATAR_3D_NODE_PORT", "8754")),
        token=token,
        token_is_generated=token_is_generated,
        repo_root=root,
        avatar_index_path=avatar_index_path,
        artifact_root=artifact_root,
        runtime_path=runtime_file_path(root),
        trellis_base_url=str(os.environ.get("HAPA_AVATAR_3D_TRELLIS_BASE_URL") or "http://127.0.0.1:8750").rstrip("/"),
        trellis_token=resolve_trellis_token(),
    )


def write_runtime(settings: Settings) -> None:
    settings.runtime_path.parent.mkdir(parents=True, exist_ok=True)
    settings.runtime_path.write_text(
        "{\n"
        f'  "service": "{settings.service_name}",\n'
        f'  "api_version": "{settings.api_version}",\n'
        f'  "base_url": "http://{settings.host}:{settings.port}",\n'
        f'  "token_path": "{token_file_path(settings.repo_root)}",\n'
        f'  "avatar_index_path": "{settings.avatar_index_path}",\n'
        f'  "artifact_root": "{settings.artifact_root}",\n'
        f'  "trellis_base_url": "{settings.trellis_base_url}"\n'
        "}\n",
        encoding="utf-8",
    )
