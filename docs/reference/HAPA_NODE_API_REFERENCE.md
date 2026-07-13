# Hapa Node API Reference (for Windsurf / Local Automation)

This repo includes a **local-only HTTP Debug API** that lets Windsurf (and other local tools/agents) inspect and drive the running Electron renderer.

This is intentionally **NOT** a public network API. It is designed for:
- Local developer automation
- Smoke-testing UI routes and debug panels
- Inspecting `window.__HAPA_DEBUG_STATE__`

---

## Enable the Debug API

The Debug API is started by Electron main **only when enabled**:

- Enable via env var:
  - `HAPA_DEBUG_API=1`
- Or enable via CLI flag:
  - `--debug-api`

Optional env vars:
- `HAPA_DEBUG_API_PORT`
  - Default: `0` (ephemeral/random port)
- `HAPA_DEBUG_API_TOKEN`
  - Default: random 32-byte hex token printed at startup

When enabled, Electron main logs:
- `baseUrl`
- `token`

Example log:
- `[DebugAPI] Listening { baseUrl: "http://127.0.0.1:46830", token: "..." }`

---

## Security model / threat model

- **Bind address:** `127.0.0.1` only
- **Remote address check:** requests not from loopback are rejected with `403`
- **Auth:** all endpoints except `/` and `/health` require a bearer token
- **Methods:** `GET` by default; only documented write routes accept `POST`
  - `POST /v1/ipc/invoke`
  - `POST /v1/overwatch/board-events`
- **Redaction:** JSON responses redact secret-like keys (`*token*`, `*apiKey*`, `*secret*`, credentials, Firebase config, private keys), bearer/API-key strings, data-URL base64, and very large payload strings.
- **Generic IPC scope:** `POST /v1/ipc/invoke` is restricted to an explicit read-only allowlist. Prefer the narrower dedicated routes below.

Auth can be provided as:
- `Authorization: Bearer <token>` (preferred)
- Or `?token=<token>` query string

This API is meant for **local dev only**. Do not enable it in production.

---

## Quickstart (Windows PowerShell)

Run dev with a fixed port+token (recommended for automation):

```powershell
$env:HAPA_DEBUG_API = "1"
$env:HAPA_DEBUG_API_PORT = "46830"
$env:HAPA_DEBUG_API_TOKEN = "local-dev"

npm run dev
```

Then (in another terminal):

```powershell
$env:HAPA_DEBUG_API_BASE_URL = "http://127.0.0.1:46830"
$env:HAPA_DEBUG_API_TOKEN = "local-dev"

node scripts/test-operator-reality-panel.mjs
```

---

## Endpoints

### Route Inventory / Security Audit

| Route | Method | Auth | Input validation | Redaction / output scope | Mutation behavior |
| --- | --- | --- | --- | --- | --- |
| `/` | GET | No | None | Health fields only | None |
| `/health` | GET | No | None | Health fields only | None |
| `/v1/info` | GET | Yes | None | Process/platform versions only | None |
| `/capabilities`, `/v1/capabilities` | GET | Yes | None | Documents available route scope and IPC allowlist | None |
| `/v1/formations/capabilities` | GET | Yes | None | Canonical `hapa.overcard-capabilities.v1`, identical to Electron and signed P2P discovery | None |
| `/v1/renderer/state` | GET | Yes | Renderer must be loaded | Response redactor applies to `debugState` | None |
| `/v1/renderer/dom` | GET | Yes | `selector` required by helper and capped at 250 chars | Structural DOM metrics only | None |
| `/v1/renderer/scroll-virtual-grid` | GET | Yes | `to`, `top`, `delta`, and `deltaY` are parsed, clamped, and mode-checked | Scroll metrics only | Renderer scroll position only |
| `/v1/renderer/navigate` | GET | Yes | `path`/`hash` required and capped at 200 chars | Before/after hash only | Renderer hash navigation only |
| `/v1/renderer/click` | GET | Yes | `selector`/`text` required; selector/text/tag/index capped | Matched text/tag/href only, redacted by response path | Renderer click only |
| `/v1/renderer/text` | GET | Yes | `selector` required and capped at 250 chars | First match `textContent`, redacted by response path | None |
| `/v1/ipc/invoke` | POST | Yes | JSON only, method name regex/cap, max 8 args, 256 KiB body, timeout cap, read-only allowlist | Response redactor applies to IPC result | None for allowlisted methods |
| `/v1/ipc/p2p-get-length` | GET | Yes | `coreName` required and capped | Core name and length only | None |
| `/v1/ipc/p2p-sync-core-by-key` | GET | Yes | `name` and `keyHex` required/capped | Sync result, redacted by response path | Starts local sync for a named remote core |
| `/v1/ipc/p2p-stop-sync-core` | GET | Yes | `name` required/capped | Stop result only | Stops local sync for a named core |
| `/v1/ipc/p2p-core-status` | GET | Yes | `name` required/capped | Core status only | None |
| `/v1/ipc/p2p-sync-card-cores-from-index` | GET | Yes | `indexCoreName` required/capped; `maxCores` bounded | Sync summary only | Starts bounded local card-core sync |
| `/v1/ipc/system-stats` | GET | Yes | None | System stats only | None |
| `/v1/ipc/persistence-stats` | GET | Yes | None | Persistence counts/stats only | None |
| `/v1/ipc/diagnostics-snapshot` | GET | Yes | None | Diagnostics snapshot, redacted by response path | None |
| `/v1/ipc/persistence-rebuild-card-library-index` | GET | Yes | None; timeout bounded | Rebuild summary only | Rebuilds local derived index from append-only source |
| `/v1/ipc/card-library-backend-status` | GET | Yes | None; Overwind probes are timeout bounded | Backend status, Overwind component health, local fallback reason | None |
| `/v1/ipc/card-library-master-ledger-import` | GET | Yes | `action`, `limit`, `batchSize`, and artifact path parsed/bounded | Dry-run/import report with counts, digest, conflicts, and projection rows | Dry-run by default; `action=import` writes projection-only SQLite rows; `action=clear` removes imported projection rows |
| `/v1/ipc/card-library-ops-snapshot` | GET | Yes | None; timeout bounded | Operator snapshot for projection, backend, import meta, performance report, runbook commands, and source-truth order | None |
| `/v1/ipc/card-library-search` | GET | Yes | Query/cursor/limit/filter params parsed and bounded | Unified Card Library page, facets, groups, backend provenance | None |
| `/v1/ipc/nexus-index-page` | GET | Yes | `coreName` required/capped; cursor/limit/direction bounded | Page of index records, redacted by response path | None |
| `/v1/ipc/card-rates-summary` | GET | Yes | `limit` bounded; `cardIds` capped | Aggregate rates summary | None |
| `/v1/ipc/card-rates-ledger` | GET | Yes | `limit` bounded; `cardIds` capped | Ledger rows, redacted by response path | None |
| `/v1/overwatch/board-status` | GET | Yes | Optional `projectId` validated by board service | Board path/writability only | None |
| `/v1/overwatch/board-events` | POST | Yes | JSON only, 128 KiB body, event type allowlist, project-id/path containment, required task/title/status/comment fields | Response redactor applies to appended event echo | Append-only board event, or no write when `dryRun=true` |
| `/v1/checks/cards-loaded` | GET | Yes | `min` parsed with default | Count/check result plus redacted renderer snapshot on missing state | None |
| `/v1/checks/operator-panel-ready` | GET | Yes | `requireSnapshot` boolean parsing | Operator panel state, redacted by response path | None |

### Public (no auth)

- `GET /health`
  - Returns `{ ok: true, service: "hapa-debug-api", time }`

### Renderer inspection / automation (auth)

- `GET /v1/renderer/state`
  - Returns a snapshot of the current renderer:
    - `href`, `pathname`, `hash`, `title`
    - `debugState`: `window.__HAPA_DEBUG_STATE__` (if present)

- `GET /v1/renderer/dom?selector=<css>`
  - Returns `{ exists, count }` for a selector

- `GET /v1/renderer/navigate?path=/operator`
  - Sets `location.hash` (HashRouter-friendly)
  - Params:
    - `path` or `hash`

- `GET /v1/renderer/click?text=Refresh`
  - Click by either:
    - `selector=<css>`
    - OR `text=<substring>` + optional `tag=<css list>` (default: `rux-button,button,a`)
  - Optional:
    - `index=<n>` (default `0`) to choose among matches

- `GET /v1/renderer/scroll-virtual-grid?to=near-bottom`
  - Scrolls the Card Library `VirtualCardGrid` scroller (`[data-virtual-grid-scroll-container="true"]`)
  - Params:
    - `to=top|bottom|near-top|near-bottom` (or provide `top=<px>` / `delta=<px>`)

- `GET /v1/renderer/text?selector=<css>`
  - Returns `.textContent` for the first match

### IPC proxies (auth)

These call the renderer’s `window.electronAPI.*` methods via `executeJavaScript`.

- `POST /v1/ipc/invoke`
  - Generic read-only invoke route for local automation.
  - Allowed methods only: `getSystemStats`, `getPersistenceStats`, `p2pGetLength`, `p2pCoreStatus`, `nexusIndexPage`, `cardRatesSummary`, `cardRatesLedger`.
  - Mutating calls such as settings saves, media generation, queue changes, and persistence rebuilds are rejected from the generic invoke path.

- `GET /v1/ipc/system-stats`
  - Calls `electronAPI.getSystemStats()`

- `GET /v1/ipc/persistence-stats`
  - Calls `electronAPI.getPersistenceStats()`

- `GET /v1/ipc/persistence-rebuild-card-library-index`
  - Calls `electronAPI.persistenceRebuildCardLibraryIndex()`
  - Timeout: up to ~60s

- `GET /v1/ipc/card-library-backend-status`
  - Calls `electronAPI.cardLibraryBackendStatus()`
  - Reports Card Library `searchBackend`, `cacheState`, `fallbackReason`, Overwind `/health`, `/capabilities`, Postgres, Elasticsearch, Redis status, and local SQLite/Hypercore readiness.
  - Overwind endpoint probes use the app's bounded per-endpoint timeout.

- `GET /v1/ipc/card-library-master-ledger-import?action=dry-run`
  - Calls `electronAPI.cardLibraryMasterLedgerImport(payload)`
  - Supports `artifactPath`, `action=dry-run|import|clear`, `limit`, `batchSize`, `clearImportedFirst`, and `includeOverlays`.
  - Dry-run reports artifact digest, card/source/grade/type/validation counts, projected row estimates, media-bearing card count, and conflict samples.
  - `action=import` writes projection-only/read-only rows into the local SQLite read model without appending to the `card-library` Hypercore.
  - `action=clear` removes projection-only rows for the artifact digest.

- `GET /v1/ipc/card-library-ops-snapshot`
  - Calls `electronAPI.cardLibraryOpsSnapshot()`
  - Reports source-truth order, runbook commands, projection checkpoint/caught-up state, Overwind/Postgres/Elasticsearch/Redis reachability, last recorded master import digest/action/items, and the latest `artifacts/card-library-performance-report.json` summary.

- `GET /v1/ipc/card-library-search?query=aurelia&limit=120&groupBy=source`
  - Calls `electronAPI.cardLibrarySearch(payload)`
  - Supports `query/search`, `cursor`, `limit`, `sortBy`, `backend`, `includeFacets`, `groupBy`, and comma-separated `filterTypes`, `types`, `mediaKinds`, `sources`, `tags`, `grades`, `schemas`, and `validationStates`.
  - Returns items, cursor metadata, facets, groups, `searchBackend`, `cacheState`, `fallbackReason`, and `latencyMs`.

- `GET /v1/ipc/p2p-get-length?coreName=card-library`
  - Calls `electronAPI.p2pGetLength(coreName)`

- `GET /v1/ipc/nexus-index-page?coreName=card-library&direction=reverse&limit=1`
  - Calls `electronAPI.nexusIndexPage(payload)`
  - Notes:
    - If `direction=reverse` you can omit `cursor` to start from end-of-core.

### Overwatch board writeback (auth)

Board writeback is allowed from the app only through a guarded append-only contract. It is intended for local agents to record status, evidence, and task movement in the app-specific Overwatch Kanban event log.

- `GET /v1/overwatch/board-status`
  - Reports the resolved Kanban root, project id, event log path, and writability.
  - Root resolution uses `HAPA_OVERWATCH_KANBAN_ROOT` first, then local Hapa defaults.

- `POST /v1/overwatch/board-events`
  - Appends one NDJSON event to `$HAPA_OVERWATCH_KANBAN_ROOT/data/hapa-app-hapa-dev-proto/events.ndjson`.
  - Accepts JSON with:
    - `type`: `task_created`, `task_status_changed`, `task_moved`, `task_comment`, `checkpoint`, or `protocol_note`
    - `taskId`: required for task events
    - `actor`, `protocol`, `links`, `payload`, optional `dryRun`
  - Validation enforces project id/path containment, max event size, required fields, and append-only writes.

Safety rules:

- This endpoint may append board events only. It must not mutate credentials, runtime DBs, Hypercore state, generated media, source assets, or arbitrary files.
- Requests remain loopback-only and bearer-token gated by the Debug API.
- The request cannot choose an arbitrary filesystem root; operators configure the root with `HAPA_OVERWATCH_KANBAN_ROOT`.

### Checks (auth)

- `GET /v1/checks/cards-loaded?min=120`
  - Reads `__HAPA_DEBUG_STATE__.cardLibrary.cardsCount` and checks it exceeds `min`

- `GET /v1/checks/operator-panel-ready?requireSnapshot=true`
  - Reads `__HAPA_DEBUG_STATE__.operatorRealityPanel`
  - `active` means the page is mounted
  - `hasSnapshot` means the panel fetched at least one snapshot

---

## Example curl calls

Health:

```bash
curl http://127.0.0.1:46830/health
```

Authenticated call:

```bash
curl -H "Authorization: Bearer ${HAPA_DEBUG_TOKEN}" http://127.0.0.1:46830/v1/renderer/state
```

Navigate to Operator panel:

```bash
curl -H "Authorization: Bearer ${HAPA_DEBUG_TOKEN}" "http://127.0.0.1:46830/v1/renderer/navigate?path=/operator"
```

Wait until Operator panel has a snapshot:

```bash
curl -H "Authorization: Bearer ${HAPA_DEBUG_TOKEN}" "http://127.0.0.1:46830/v1/checks/operator-panel-ready?requireSnapshot=true"
```

Trigger rebuild (bypasses UI confirm):

```bash
curl -H "Authorization: Bearer ${HAPA_DEBUG_TOKEN}" http://127.0.0.1:46830/v1/ipc/persistence-rebuild-card-library-index
```

Dry-run an Overwatch board event:

```bash
curl -X POST \
  -H "Authorization: Bearer ${HAPA_DEBUG_TOKEN}" \
  -H "Content-Type: application/json" \
  --data '{"type":"task_status_changed","taskId":"example-task","dryRun":true,"payload":{"status":"in_progress","note":"Local automation smoke."}}' \
  http://127.0.0.1:46830/v1/overwatch/board-events
```

---

## Source of truth (implementation)

- Debug API server: `electron/hapa-debug-api.ts`
- Board writeback contract: `electron/overwatch-board.ts`
- Card Library projection rebuild IPC handler: `electron/card-library-index-rebuild.ts`
- Enablement + logging: `electron/main.ts` (env/flag guarded)
- IPC surface area: `electron/preload.ts` (`window.electronAPI`)

---

## Known limitations

- Some UI actions (clipboard + downloads) are environment-dependent in Electron.
- The Debug API is **intentionally** loopback-only; it is not the same thing as the planned Mac↔Windows LAN API.
