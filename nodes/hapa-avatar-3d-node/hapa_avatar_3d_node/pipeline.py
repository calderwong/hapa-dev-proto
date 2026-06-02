from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from PIL import Image, ImageChops, ImageStat

from .config import Settings


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def timestamp_id(prefix: str) -> str:
    return f"{prefix}-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}"


def slugify(value: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", str(value or "untitled")).strip("-").lower() or "untitled"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_avatar_index(index_path: Path) -> dict[str, Any]:
    if not index_path.exists():
        raise FileNotFoundError(f"avatar index not found: {index_path}")
    return json.loads(index_path.read_text(encoding="utf-8"))


def find_avatar(index: dict[str, Any], avatar_ref: str) -> dict[str, Any]:
    needle = slugify(avatar_ref)
    for avatar in index.get("avatars", []):
        if slugify(avatar.get("id", "")) == needle or slugify(avatar.get("name", "")) == needle:
            return avatar
    names = ", ".join(str(a.get("name")) for a in index.get("avatars", [])[:12])
    raise KeyError(f"avatar not found: {avatar_ref}. Known examples: {names}")


def _load_ocr_texts(image_record: dict[str, Any]) -> list[dict[str, Any]]:
    direct = image_record.get("imageText") or {}
    ocr_file = direct.get("ocrFile") or image_record.get("ocrFile")
    if ocr_file:
        try:
            data = json.loads(Path(ocr_file).read_text(encoding="utf-8"))
            if isinstance(data.get("texts"), list):
                return [t for t in data["texts"] if isinstance(t, dict)]
        except Exception:
            pass
    return []


def _plain_text(image_record: dict[str, Any]) -> str:
    direct = image_record.get("imageText") or {}
    text = direct.get("plainText") or image_record.get("plainText") or ""
    return str(text)


def _label_matches(texts: list[dict[str, Any]], patterns: list[str]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in texts:
        text = str(item.get("text") or "").strip().lower()
        if not text:
            continue
        if any(re.search(pattern, text, re.I) for pattern in patterns):
            out.append(item)
    return out


def _bbox_center(item: dict[str, Any]) -> tuple[float, float]:
    x, y, w, h = [float(v) for v in item.get("bbox", [0, 0, 0, 0])]
    return x + w / 2, y + h / 2


def _clip_bbox(x0: float, y0: float, x1: float, y1: float) -> tuple[float, float, float, float]:
    x0 = max(0.0, min(0.98, x0))
    x1 = max(0.02, min(1.0, x1))
    y0 = max(0.0, min(0.98, y0))
    y1 = max(0.02, min(1.0, y1))
    if x1 - x0 < 0.08:
        mid = (x0 + x1) / 2
        x0, x1 = mid - 0.04, mid + 0.04
    if y1 - y0 < 0.08:
        mid = (y0 + y1) / 2
        y0, y1 = mid - 0.04, mid + 0.04
    return max(0.0, x0), max(0.0, y0), min(1.0, x1), min(1.0, y1)


def _select_crop_bbox(image_record: dict[str, Any], texts: list[dict[str, Any]]) -> tuple[str, tuple[float, float, float, float], list[str]]:
    reasons: list[str] = []
    full_labels = _label_matches(texts, [r"\bfull\s+figure\b", r"\bfull\s+body\b", r"\bstudio\s+pose\b"])
    if full_labels:
        label = sorted(full_labels, key=lambda item: _bbox_center(item)[1])[0]
        x, y, w, h = [float(v) for v in label.get("bbox", [0, 0, 0, 0])]
        cx = x + w / 2
        if y < 0.45:
            bbox = _clip_bbox(cx - 0.12, y + h + 0.015, cx + 0.18, 0.93)
            reasons.append(f"cropped above OCR label '{label.get('text')}'")
            return "ocr-full-figure-label", bbox, reasons
        bbox = _clip_bbox(cx - 0.12, 0.42, cx + 0.18, y - 0.015)
        reasons.append(f"cropped below OCR label '{label.get('text')}'")
        return "ocr-full-figure-label", bbox, reasons

    front_labels = _label_matches(texts, [r"\bfront\s+view\b"])
    view_labels = _label_matches(texts, [r"\bfront\s+view\b", r"\bside\s+view\b", r"\bback\s+view\b"])
    if front_labels:
        front = sorted(front_labels, key=lambda item: _bbox_center(item)[0])[0]
        labels_sorted = sorted(view_labels, key=lambda item: _bbox_center(item)[0])
        centers = [_bbox_center(item)[0] for item in labels_sorted]
        cx, cy = _bbox_center(front)
        idx = min(range(len(labels_sorted)), key=lambda i: abs(centers[i] - cx)) if labels_sorted else 0
        if len(centers) > 1:
            left = cx - 0.5 * abs(centers[min(idx + 1, len(centers) - 1)] - cx) if idx == 0 else (centers[idx - 1] + cx) / 2
            right = (cx + centers[idx + 1]) / 2 if idx + 1 < len(centers) else cx + (cx - left)
        else:
            left, right = cx - 0.2, cx + 0.2
        if cy > 0.55:
            bbox = _clip_bbox(left, 0.55, right, cy - 0.02)
        else:
            bbox = _clip_bbox(left, cy + 0.03, right, 0.92)
        reasons.append("cropped the front orthographic panel from a multi-view sheet")
        return "ocr-front-view-panel", bbox, reasons

    kind = str(image_record.get("imageKind") or "")
    if kind in {"reference", "portrait"}:
        reasons.append(f"using whole {kind} image; no reliable view label was found")
        return "whole-image-reference", (0.0, 0.0, 1.0, 1.0), reasons

    reasons.append("using whole image as a low-confidence fallback")
    return "whole-image-low-confidence", (0.0, 0.0, 1.0, 1.0), reasons


def _score_image(image_record: dict[str, Any]) -> dict[str, Any]:
    text = _plain_text(image_record)
    lower = text.lower()
    kind = str(image_record.get("imageKind") or "")
    texts = _load_ocr_texts(image_record)
    labels = [str(t.get("text") or "") for t in texts]
    score = 0
    reasons: list[str] = []

    if re.search(r"\b(full figure|full body|studio pose)\b", lower, re.I):
        score += 95
        reasons.append("OCR mentions a full-body or full-figure view")
    if re.search(r"\bfront view\b", lower, re.I) and re.search(r"\b(side view|back view)\b", lower, re.I):
        score += 90
        reasons.append("OCR has front/side/back view labels")
    if re.search(r"\bportrait reference\b", lower, re.I):
        score += 45
        reasons.append("OCR identifies a portrait reference sheet")
    if kind == "reference":
        score += 45
        reasons.append("avatar dashboard marks the image as reference")
    elif kind == "portrait":
        score += 25
        reasons.append("avatar dashboard marks the image as portrait")
    elif kind == "dossier":
        score += 8
    elif kind == "card-art":
        score -= 10
    if image_record.get("size", 0) and int(image_record.get("size", 0)) > 1_000_000:
        score += 8
    if len(text) > 1800 and score < 80:
        score -= 14
        reasons.append("heavy dossier text without strong crop labels")

    crop_method, crop_bbox, crop_reasons = _select_crop_bbox(image_record, texts)
    if crop_method.startswith("ocr-"):
        score += 25
    if crop_method == "whole-image-low-confidence":
        score -= 20
    reasons.extend(crop_reasons)
    confidence = max(0.15, min(0.98, score / 145))
    return {
        "score": score,
        "confidence": round(confidence, 3),
        "imageKind": kind,
        "path": image_record.get("path"),
        "relativePath": image_record.get("relativePath"),
        "title": image_record.get("title") or image_record.get("name"),
        "labels": labels[:12],
        "cropMethod": crop_method,
        "cropBbox": [round(v, 4) for v in crop_bbox],
        "reasons": reasons,
    }


def build_generation_prompt(avatar: dict[str, Any]) -> str:
    visual = avatar.get("visualExtraction") or {}
    card_profile = avatar.get("cardProfile") or {}
    parts = [
        f"Create a single full-body neutral-pose 3D asset source image for {avatar.get('name')}.",
        str(avatar.get("summary") or visual.get("visualSummary") or "").strip(),
    ]
    for label, values in [
        ("wardrobe", visual.get("wardrobe")),
        ("accessories", visual.get("accessories")),
        ("motifs", visual.get("motifs")),
        ("roles", card_profile.get("roles")),
    ]:
        if isinstance(values, list) and values:
            parts.append(f"{label}: {', '.join(str(v) for v in values[:8])}.")
    parts.append(
        "Use a clean white or transparent studio background, front-facing orthographic composition, head-to-toe framing, "
        "arms relaxed slightly away from the torso, visible hands and feet, simple readable silhouette, and consistent outfit details. "
        "No text, labels, collage panels, UI, dramatic perspective, cropped limbs, extra characters, or heavy environmental background."
    )
    return " ".join(p for p in parts if p).replace("  ", " ").strip()


def plan_avatar(settings: Settings, avatar_ref: str) -> dict[str, Any]:
    index = load_avatar_index(settings.avatar_index_path)
    avatar = find_avatar(index, avatar_ref)
    candidates = [_score_image(image) for image in avatar.get("images", []) if image.get("path")]
    candidates = sorted(candidates, key=lambda c: c["score"], reverse=True)
    selected = candidates[0] if candidates else None
    existing_models = avatar.get("models") or []

    if not selected:
        action = "needs_generation"
        confidence = 0.0
        reasons = ["no source images found in avatar dashboard index"]
    elif selected["score"] >= 85:
        action = "use_existing"
        confidence = selected["confidence"]
        reasons = selected["reasons"]
    elif selected["score"] >= 65:
        action = "use_existing_review"
        confidence = selected["confidence"]
        reasons = selected["reasons"] + ["operator review recommended before real Trellis"]
    else:
        action = "needs_generation"
        confidence = selected["confidence"]
        reasons = selected["reasons"] + ["best available image is not clean enough for automatic Trellis submission"]

    return {
        "ok": True,
        "api_version": settings.api_version,
        "generatedAt": utc_now(),
        "avatar": {
            "id": avatar.get("id"),
            "name": avatar.get("name"),
            "sourceFolder": avatar.get("sourceFolder"),
            "summary": avatar.get("summary"),
        },
        "source": {
            "avatarIndexPath": str(settings.avatar_index_path),
            "sourceRoot": index.get("sourceRoot"),
        },
        "decision": {
            "action": action,
            "confidence": confidence,
            "selectedImage": selected,
            "existingModels": existing_models,
            "reasons": reasons,
            "generationPrompt": build_generation_prompt(avatar),
        },
        "candidates": candidates,
    }


def _norm_bbox_to_pixels(bbox: list[float] | tuple[float, float, float, float], width: int, height: int) -> tuple[int, int, int, int]:
    x0, y0, x1, y1 = [float(v) for v in bbox]
    left = int(round(x0 * width))
    right = int(round(x1 * width))
    top = int(round((1.0 - y1) * height))
    bottom = int(round((1.0 - y0) * height))
    return max(0, left), max(0, top), min(width, right), min(height, bottom)


def _trim_near_background(image: Image.Image) -> Image.Image:
    rgb = image.convert("RGB")
    bg_color = _estimate_background_color(rgb)
    bg = Image.new("RGB", rgb.size, bg_color)
    diff = ImageChops.difference(rgb, bg).convert("L")
    threshold = diff.point(lambda p: 255 if p > 28 else 0)
    box = _largest_mask_component_box(threshold) or threshold.getbbox()
    if not box:
        return rgb
    left, top, right, bottom = box
    w, h = rgb.size
    mx = int((right - left) * 0.08)
    my = int((bottom - top) * 0.08)
    box = (max(0, left - mx), max(0, top - my), min(w, right + mx), min(h, bottom + my))
    cropped = rgb.crop(box)
    stat = ImageStat.Stat(cropped.resize((1, 1)))
    if max(stat.mean) < 8:
        return rgb
    return cropped


def _estimate_background_color(image: Image.Image) -> tuple[int, int, int]:
    width, height = image.size
    sample = max(8, min(width, height) // 24)
    boxes = [
        (0, 0, sample, sample),
        (max(0, width - sample), 0, width, sample),
        (0, max(0, height - sample), sample, height),
        (max(0, width - sample), max(0, height - sample), width, height),
    ]
    colors: list[tuple[int, int, int]] = []
    for box in boxes:
        stat = ImageStat.Stat(image.crop(box))
        colors.append(tuple(int(round(v)) for v in stat.mean[:3]))
    return max(colors, key=lambda c: c[0] + c[1] + c[2])


def _largest_mask_component_box(mask: Image.Image) -> Optional[tuple[int, int, int, int]]:
    width, height = mask.size
    scale = max(1, int(max(width, height) / 240))
    small_w = max(1, width // scale)
    small_h = max(1, height // scale)
    small = mask.resize((small_w, small_h), Image.Resampling.NEAREST)
    pix = small.load()
    visited = bytearray(small_w * small_h)
    best: tuple[int, int, int, int, int] | None = None

    for y in range(small_h):
        for x in range(small_w):
            idx = y * small_w + x
            if visited[idx] or pix[x, y] == 0:
                continue
            stack = [(x, y)]
            visited[idx] = 1
            min_x = max_x = x
            min_y = max_y = y
            area = 0
            while stack:
                cx, cy = stack.pop()
                area += 1
                min_x = min(min_x, cx)
                max_x = max(max_x, cx)
                min_y = min(min_y, cy)
                max_y = max(max_y, cy)
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if nx < 0 or ny < 0 or nx >= small_w or ny >= small_h:
                        continue
                    nidx = ny * small_w + nx
                    if visited[nidx] or pix[nx, ny] == 0:
                        continue
                    visited[nidx] = 1
                    stack.append((nx, ny))
            if best is None or area > best[0]:
                best = (area, min_x, min_y, max_x, max_y)

    if best is None or best[0] < max(12, (small_w * small_h) // 400):
        return None
    _, min_x, min_y, max_x, max_y = best
    return (
        max(0, min_x * scale),
        max(0, min_y * scale),
        min(width, (max_x + 1) * scale),
        min(height, (max_y + 1) * scale),
    )


def _stage_trellis_source(source_path: Path, crop_bbox: list[float], output_path: Path, size: int = 1024) -> dict[str, Any]:
    with Image.open(source_path) as image:
        rgb = image.convert("RGB")
        px_box = _norm_bbox_to_pixels(crop_bbox, rgb.width, rgb.height)
        cropped = rgb.crop(px_box)
        trimmed = _trim_near_background(cropped)
        canvas = Image.new("RGB", (size, size), (255, 255, 255))
        max_w = int(size * 0.78)
        max_h = int(size * 0.86)
        work = trimmed.copy()
        work.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
        x = (size - work.width) // 2
        y = max(24, size - work.height - 56)
        canvas.paste(work, (x, y))
        output_path.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(output_path)

    return {
        "inputPixelBox": list(px_box),
        "outputSize": [size, size],
        "sourceSha256": sha256_file(source_path),
        "outputSha256": sha256_file(output_path),
        "outputBytes": output_path.stat().st_size,
    }


def prepare_avatar(settings: Settings, avatar_ref: str, *, allow_review: bool = True) -> dict[str, Any]:
    plan = plan_avatar(settings, avatar_ref)
    action = plan["decision"]["action"]
    if action == "needs_generation":
        return {
            "ok": False,
            "status": "blocked",
            "plan": plan,
            "error": "avatar needs a generated full-body Trellis source image before preparation",
        }
    if action == "use_existing_review" and not allow_review:
        return {
            "ok": False,
            "status": "blocked",
            "plan": plan,
            "error": "best source requires operator review",
        }

    selected = plan["decision"]["selectedImage"]
    source_path = Path(selected["path"]).expanduser().resolve()
    avatar_id = slugify(plan["avatar"]["id"] or plan["avatar"]["name"])
    run_dir = settings.artifact_root / "prepared" / avatar_id / timestamp_id("prep")
    trellis_source = run_dir / "trellis_source.png"
    stage = _stage_trellis_source(source_path, selected["cropBbox"], trellis_source)
    manifest = {
        "ok": True,
        "api_version": settings.api_version,
        "createdAt": utc_now(),
        "avatar": plan["avatar"],
        "plan": plan,
        "prepared": {
            "runDir": str(run_dir),
            "trellisSourcePath": str(trellis_source),
            "trellisSourceSha256": stage["outputSha256"],
            "sourceImagePath": str(source_path),
            "sourceImageSha256": stage["sourceSha256"],
            "cropMethod": selected["cropMethod"],
            "cropBbox": selected["cropBbox"],
            "inputPixelBox": stage["inputPixelBox"],
            "outputSize": stage["outputSize"],
        },
        "trellisRecommendedPayload": {
            "image_path": str(trellis_source),
            "output_format": "glb",
            "quality": "standard",
            "pipeline_type": "1024",
            "texture_size": 1024,
            "no_texture": False,
            "mint_card": True,
        },
    }
    manifest_path = run_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    manifest["manifestPath"] = str(manifest_path)
    return manifest
