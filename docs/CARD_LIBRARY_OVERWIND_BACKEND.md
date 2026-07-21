# Card Library Overwind Backend Status

Status: first backend-detection slice, 2026-06-28

## Purpose

Card Library detects Overwind availability and uses its authoritative Card search, stable paging, and global facets as the normal path.

The existing browse path remains intact:

```text
Hypercore card-library append log
  -> local SQLite projection / card_fts
  -> nexus:index-page
  -> Card Library virtual grid
```

The status path is read-only. Atlas separately registers a subscriber and acknowledges snapshot/delta cursors; it never writes source Cards.

## Configuration

Environment variables:

- `HAPA_CARD_LIBRARY_OVERWIND_MODE`: `auto`, `overwind`, `local`, or `off`.
- `HAPA_CARD_LIBRARY_OVERWIND_URL`: defaults to `http://127.0.0.1:8788`.
- `HAPA_CARD_LIBRARY_OVERWIND_TOKEN`: bearer token for authenticated Overwind routes.
- `HAPA_CARD_LIBRARY_OVERWIND_TIMEOUT_MS`: per-endpoint timeout, clamped to 50-1000ms and defaulting to 250ms.

Aliases:

- `HAPA_OVERWIND_MODE`
- `HAPA_OVERWIND_URL`
- `HAPA_OVERWIND_TOKEN`
- `OVERWIND_TOKEN`
- `HAPA_OVERWIND_TIMEOUT_MS`

## Probe Contract

The backend status check probes:

- `GET /health` without auth.
- `GET /capabilities` with bearer auth when a token is configured.
- `GET /v1/postgres/status` with bearer auth when a token is configured.
- `GET /v1/elasticsearch/status` with bearer auth when a token is configured.
- `GET /v1/redis/status` with bearer auth when a token is configured.

The probe runs fast service checks in parallel after config resolution so it stays below the Card Library load budget. When no token is configured, Hapa AG still probes the loopback Overwind endpoints without an `Authorization` header so authless local-dev Overwind can connect. If those endpoints reject with `401` or `403`, the app reports `overwind_token_missing` and uses local fallback.

`/health` is deferred telemetry rather than the availability gate because the current Overwind health payload includes projection summary work. Capabilities plus the native service endpoints determine whether Hapa AG reports Overwind as available.

## Renderer Fields

`window.electronAPI.cardLibraryBackendStatus()` returns:

- `searchBackend`: `overwind`, `sqlite`, or `hypercore`.
- `cacheState`: `hot`, `warm`, `cold`, `local`, `disabled`, or `unknown`.
- `fallbackReason`: for example `overwind_token_missing`, `overwind_elasticsearch_unavailable`, `local_backend_forced`, or `overwind_disabled`.
- `latencyMs`: total probe time.
- `overwind.services.postgres/elasticsearch/redis`: endpoint-level status.
- `local.sqliteReady` and `local.hypercoreAvailable`.

`nexus:index-page` responses also include lightweight backend metadata today:

- `searchBackend`
- `cacheState`
- `fallbackReason`
- `latencyMs`

`card-library:search` now calls `/v1/cards/search`. It preserves Overwind Card IDs, revisions, watermarks, consistency state, serving backend, stable cursors, and whole-result Elasticsearch facets. Redis/Elasticsearch outages remain inside Overwind's explicit Postgres fallback rather than silently switching app truth.

When Overwind cannot be reached, the response is labeled `local-stale` / `bounded_stale_local_fallback`, includes the failure reason and stale timestamp, and advertises a reversible one-day bounded fallback policy.

Dev Proto is the local operator workbench and uses a scoped `read_all_cards` identity claim for Card Library reads. This exposes every acknowledged Card without granting relay authority or expanding Dev Proto writes beyond its own origin. An authorization-filtered zero page at a nonzero Overwind watermark is treated as a backend failure and falls back to SQLite. **Rebuild** reopens the rebuilt local projection explicitly, and the empty state always exposes **Use Local**.

## Debug API

When the opt-in Debug API is running, the token-gated status wrapper is:

```text
GET /v1/ipc/card-library-backend-status
```

The generic debug IPC allowlist also permits `cardLibraryBackendStatus`.

## Next Work

- Use this status in the Card Library header/toolbar.
- Monitor the acknowledged Atlas subscriber cursor and use the documented rebuild action if drift is detected.
- Extend SQLite projection v2 so local fallback can answer the same filters and facets.
