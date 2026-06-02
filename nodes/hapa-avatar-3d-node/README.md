# Hapa Avatar 3D Node

Queue and preparation node for turning Hapa Avatar dashboard character sheets into Trellis-ready 3D asset inputs.

The node reads:

```text
$HAPA_AVATAR_DASHBOARD_ROOT/data/avatar-index.json
```

It writes clean staged inputs and manifests under:

```text
artifacts/avatar-3d/prepared/<avatar_id>/prep-*/trellis_source.png
artifacts/avatar-3d/prepared/<avatar_id>/prep-*/manifest.json
```

## Why this node exists

`hapa-trellis` already owns image-to-3D generation and queues long Trellis jobs. Avatar sheets are not always good Trellis inputs: many are dossier pages, lookbooks, or multi-panel references. This node decides whether an avatar already has a usable full-body source image, crops and normalizes it when possible, or returns a generation prompt for an agent to create a better Trellis source image first.

## Commands

```bash
cd "$HAPA_DEV_PROTO_ROOT/nodes/hapa-avatar-3d-node"
python3 -m hapa_avatar_3d_node plan Aruelia --pretty
python3 -m hapa_avatar_3d_node prepare Aruelia --pretty
python3 -m hapa_avatar_3d_node submit Aruelia --engine stub --wait --pretty
python3 -m hapa_avatar_3d_node serve
```

## API

- `POST /v1/plan` with `{ "avatar_ref": "Aruelia" }`
- `POST /v1/prepare` with `{ "avatar_ref": "Aruelia" }`
- `POST /v1/jobs` with `{ "avatar_ref": "Aruelia", "submit_trellis": true }`
- `GET /v1/jobs/{job_id}`

## Decision Contract

- `use_existing`: a sheet/reference has reliable crop labels such as `full figure`, `full body`, or `front view`.
- `use_existing_review`: a source can be staged, but a human or agent should inspect it before real Trellis.
- `needs_generation`: the best source is too text-heavy, cropped, or portrait-only. The response includes a `generationPrompt` for producing a clean full-body neutral source image.

Never submit raw dossier/lookbook collages directly to real Trellis. Submit the staged `trellis_source.png` or a newly generated clean full-body image.
