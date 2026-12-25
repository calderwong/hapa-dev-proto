# Hapa Dev Proto / Hapa AG Mac – Electron AI + P2P Sandbox

<!-- HAPA_ECOSYSTEM_CONTEXT_START -->
## Hapa ecosystem context

Unless this repository explicitly declares a narrower, evidence-backed maturity for a particular capability, treat its Hapa-facing work as **First Pass / Prototype Stage**. Interfaces and workflows may change. There is no general promise of stability, compatibility, uptime, production support, or fitness for a particular use. A label such as **Core** describes current ecosystem importance, not production readiness; a declared release, verified state, MVP, scaffold, or archive status applies only to the named surface and supporting evidence.

Use Hapa as an artist kit. Apps and nodes are work surfaces or specialized paints; Cards and Decks are reusable swatches, recipes, constraints, and remembered techniques; agents are paintbrushes that apply and combine them; Hapa protocols keep the canvas attributable, bounded, and reversible. Start from the closest existing app, Card, agent pattern, or protocol as a **jump-off point**, adapt that pre-existing wisdom to the new problem, verify the result, and preserve source ownership, custody, licenses, attribution, and lineage.

Calder welcomes **for-profit and nonprofit teams and organizations** to suggest a clearly attributed ecosystem presence, service integration, public-interest pilot, connector, Card/Deck, agent route, or future decentralized-commerce experiment. This is an open invitation to explore, not a promise of partnership, acceptance, compatibility, decentralization, funding, commerce capability, or commercial outcome. Canonical guidance: `$HAPA_FRONT_DOOR_ROOT/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md` ([public copy](https://github.com/calderwong/hapa/blob/main/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md)).
<!-- HAPA_ECOSYSTEM_CONTEXT_END -->

Universal Hapa Card Plane v1 is released. Dev Proto and Atlas are first-class Card origins and acknowledged subscribers: normal search, sort, facets, hydration, history, comments, and lineage use Overwind at `127.0.0.1:8788`; Hypercore/SQLite is a bounded, visibly `local-stale` offline projection. See [`docs/DEV_PROTO_OVERWIND_CARD_PRODUCER.md`](docs/DEV_PROTO_OVERWIND_CARD_PRODUCER.md) and [`docs/DEV_PROTO_OVERWIND_SUBSCRIBER_CUTOVER.md`](docs/DEV_PROTO_OVERWIND_SUBSCRIBER_CUTOVER.md).

Universal Overcard: this app is the reference consumer/process host, not the shared source owner. Start with [`docs/UNIVERSAL_OVERCARD_CONSUMER.md`](docs/UNIVERSAL_OVERCARD_CONSUMER.md); shared behavior lives in `/Users/calderwong/Desktop/hapa-overcard`.

Desktop startup uses the package-owned canonical host supervisor and shared `~/.hapa/overcard` data root. A copy-only, receipt-backed migration preserves any older Electron `userData/overcard` ledger before the host starts. Launch Dev Proto first for that one-time cutover; after its receipt exists, the canonical origin registry keeps Dev Proto and Avatar Builder usable regardless of which app launches first.

If the one-time cutover is blocked by a live competing host or conflicting canonical data, Electron passes a fail-closed startup decision to the renderer before the Overcard provider mounts. Dev Proto remains usable, but Shared Hand reads, writes, retries, and subscriptions stay disabled until the operator closes the host owner and relaunches Dev Proto.

Hapa AG is a desktop Electron application that combines:

- **Multi-provider Chat** – a rich chat UI for Google Gemini, OpenAI, and local llama.cpp models with Markdown rendering, media attachments, and streaming.
- **Hermes Work Surface** – a local `/hermes` surface for talking to Hermes Agent profiles from Hapa-dev-proto with boot context, profile selection, and image/file handoff.
- **Card Library & Wormhole** – a knowledge management system where "Cards" are processed through a "Wormhole" pipeline to generate summaries, key terms, and wiki entries.
- **Skill Card Forge** – a review-gated `/skill-card-forge` workflow that turns Second Brain Skill clusters into technical-rooted Hapa Cards, portable mechanics/Dao, future-game runs, and four image-prompt variations.
- **Wiki Browser** – a neural archive of knowledge nodes generated from your cards.
- **Settings** – a simple place to configure and persist your Gemini and OpenAI API keys and Firebase configuration.
- **Local AI (llama.cpp)** – an in-app control panel for configuring, starting/stopping, and managing local llama.cpp models.
- **P2P Hypercore Manager** – an experimental UI for creating/joining Hypercore logs and syncing them over Hyperswarm.
- **Formation Control Plane** – shared Hand/Decks, recoverable Overcard placement, semantic Formations, explicit process responsibility, Nexus promotion, cross-app adapters, and signed P2P Formation sync. See [`docs/FORMATION_CONTROL_PLANE.md`](docs/FORMATION_CONTROL_PLANE.md).

The app is built with **Electron**, **React + TypeScript**, and **Vite**.

## Hapa node role and verified scope

**If you arrived at the main app first (very common):** This is the primary operator workbench. For the complete ecosystem overview, node inventory, practical quickstart for services + the fleet view, architecture, glossary, and how dev-proto fits the larger picture, go to the **Hapa front door**:

- `$HAPA_DESKTOP_ROOT/hapa/README.md`
- `docs/NEW_AGENT_QUICKSTART.md` (recommended entry)
- `docs/ECOSYSTEM_ARCHITECTURE.md`, `docs/GLOSSARY.md`, `docs/BLACK_HORIZON_FLEET_OPERATOR_GUIDE.md`

Verified from this repository on 2026-05-21: this repo is the Mac-side Hapa AG / Hapa Dev Proto workbench. It is the user-facing Electron shell for chat, cards, local media/AI workflows, Hypercore experiments, the 3D Nexus, and local debug automation. It also contains a `nodes/` directory with several local node-service prototypes and references to the wider Hapa node ecosystem.

Inferred ecosystem role: this repo acts as the Hapa operator workbench and orchestration surface rather than a single headless service. It links UI work, local storage, provider credentials, local inference, P2P logs, and node-service experiments into one desktop development station.

Global wiki links:

- `$HAPA_WIKI_ROOT/Nodes/Existing/hapa-dev-proto.md`
- `[[Nodes/Existing/hapa-dev-proto|hapa-dev-proto]]`
- `[[Cards/Hapa Dev Proto Cards/Index|Hapa Dev Proto Card Vector Index]]`

---

## Features

- **Multi-provider Chat (Gemini, OpenAI, Local llama.cpp)**
  - Choose from available models per provider (queried via the Electron backend for Gemini/OpenAI and a local llama.cpp server).
  - Toggle between providers in the chat header while keeping a unified message history UI.
  - Send text messages with streaming-style UI feedback.
  - Render responses as GitHub-flavored Markdown (code blocks, lists, links, images).
  - Attach image / video / audio files via file picker or drag-and-drop (converted to Base64 for the backend).
  - Global neon-inspired UX polish with hover/click tones, dropdown audio feedback, and a mute toggle persisted to local storage.

- **Card Library & Wormhole**
  - **Drag & Drop Import**: Easily import text, images, and videos as cards.
  - **Wormhole Pipeline**: Process cards to automatically generate summaries, extract key terms, and create wiki entries.
  - **Rates Ledger**: Generated cards and Wormhole derivatives carry `rates[]` metadata with prompt, generated time, provider/model, and estimated or reported cost.
  - **Status Badges**: Visual indicators on cards show which artifacts have been generated.
  - **Video Playback**: Native support for playing local video files directly within the workspace.
  - **Run Stats**: Inspect the generation counts for any card.
  - **Incremental Loading**: The Card Library loads the index in pages and hydrates card records in batches to stay responsive with large libraries.
  - **Overwind producer**: successful Card Library Hypercore appends spool canonical events for acknowledged fleet replication; see `docs/DEV_PROTO_OVERWIND_CARD_PRODUCER.md`.
  - **Overwind subscriber truth**: normal Card search, global facets, hydration, history, comments, and lineage use Overwind; Atlas rebuilds from fixed snapshots and cursor deltas. SQLite/Hypercore is a visibly stale bounded offline fallback. See `docs/DEV_PROTO_OVERWIND_SUBSCRIBER_CUTOVER.md`.

- **Skill Card Forge**
  - Reads current turn-skill clusters through a configurable, identity-verified local Hapa Second Brain API; it never refreshes or writes the source.
  - Preserves exact cluster/root Skill identities beneath deterministic Hapa display names.
  - Produces implementation teaching, a universal mechanic kernel, framework-neutral Dao, four future game runs, and four role-specific image prompts per Skill.
  - Imports completed local media runs through file/hash/dimension/lineage verification and shows all four rendered roles lazily in the review UI.
  - Keeps drafts under Electron `userData`; human approval and Card Library publication are separate explicit actions.
  - See `docs/SKILL_CARD_FORGE_WORKFLOW.md` for the source contract, schema, runbook, and extension points.

- **Media Healing & Generation Templates**
  - A top-level **Media Healing** workspace scans for cards with missing images or loop videos and runs the existing backfill queues.
  - CMS generation templates expose editable prompt, capability, node/provider, model, and media-type fields.
  - Per-workflow defaults select the image and video capability used by CMS, Healing, Hell Week, Wormhole, and Forge when a call does not explicitly override it.

- **Wiki Browser**
  - **Neural Index**: Browse a graph of terms and definitions generated from your content.
  - **Optimized Loading**: Fast, backend-aggregated loading of thousands of wiki entries.
  - **Search & Filter**: Quickly find terms or related concepts.

- **Profile Page**
  - **Identity Hub**: Manage your agent's display name, avatar, and neural persona context.
  - **System Stats**: View real-time storage usage, card/wiki counts, and P2P network status.
  - **Data Management**: Export browser localStorage/sessionStorage to JSON and clear browser storage with an exact confirmation phrase. Secret-like browser keys are preserved by default; Electron provider settings, runtime DBs, Hypercore storage, generated media, profile images, model weights, and cache folders are not deleted by this control.

- **Settings**
  - Store a Gemini API key.
  - Store an OpenAI API key.
  - Store Firebase configuration JSON.
  - Persist settings locally via the Electron backend.
  - Automatically initialize Firebase on app startup when a config is present.

- **Local AI (llama.cpp)**
  - Configure the path to a local `llama-server` binary and a models directory.
  - Download GGUF models from URLs (e.g., Hugging Face file links) directly into the models directory.
  - View and manage local models (.gguf files) from the UI (set default model, delete).
  - Start/stop the local llama.cpp server and view its status (port, PID, last error).

- **P2P Hypercore Manager**
  - Create or join a Hypercore by name.
  - Append new log entries.
  - View all entries for a core in a scrollable log.
  - Export/import card and set transfer payloads with validation, duplicate reporting, and structured operator feedback.
  - Backed by **hypercore** and **hyperswarm** in the Electron process.

- **3D Nexus (Card Constellation Viewer)**
  - Immersive 3D visualization of your card library and relationships.
  - **LOCAL mode**: Focused constellation with parent/child/sibling cards arranged around the selected card.
  - **GLOBAL mode**: Spiral layout of all cards with search filtering and tunable edge rendering.
  - Smooth camera navigation with focus, top, and wide presets.
  - Deep-linkable from Chat, Wiki, and Card Library (`/nexus?cardId=...`).
  - Distance-based label LOD for performance with large libraries.

- **Tarot Draw**
  - A 3D card table for drawing, focusing, and projecting cards into the existing 2D overlay manager.
  - Includes Webcam Card and Phone Card controls ported from Hapa Avatar Builder, including an Electron LAN bridge for mobile camera/pose pairing.
  - See `docs/TAROT_DRAW_INTEGRATION.md` for the source review, bridge contract, trust notes, and remaining FPV/QR polish.

- **Boot Splash (Vibes)**
  - On app launch, a lightweight splash screen plays videos from `.vibes` immediately.
  - The main window loads hidden in the background and is only shown once the renderer signals it is ready.

- **Debug API (local-only, opt-in)**
  - Optional localhost HTTP API in the Electron main process for querying safe app/renderer state during debugging.
  - Token-authenticated and bound to `127.0.0.1`; documented POST routes are narrowly scoped and validated.

- **Runtime health and performance guardrails**
  - The global status strip distinguishes the ecosystem Telemetry Node (`8730`) from the shared Overcard Host (`8794`).
  - Dev Proto starts or reuses the loopback Overcard Host before renderer startup.
  - Atlas/Overwind and local projection rebuilds are explicit opt-in startup work so the Electron main thread becomes interactive first.
  - Skill Forge pages large review runs at 36 cards per page.
  - See `docs/RUNTIME_HEALTH_AND_PERFORMANCE.md` for diagnosis and verification.

---

## Tech Stack

- **Shell / Runtime**: Electron 39, electron-builder.
- **Frontend**: React 19, React Router 6 (HashRouter), Tailwind CSS, React Markdown + remark-gfm.
- **AI / Backend**: @google/generative-ai, @google-cloud/vertexai, OpenAI Chat Completions API (via HTTPS from Electron), and a local llama.cpp server exposing an OpenAI-compatible API.
- **P2P**: hypercore, hyperswarm, b4a.
- **Config / Storage**: electron-store (for settings), Firebase JS SDK.
- **Tooling**: Vite 7, TypeScript 5.9, ESLint flat config.

---

## Getting Started

### Prerequisites

- Node.js 18+ recommended.
- npm (or a compatible package manager).

### Install dependencies

```bash
npm install
```

### Run in Electron (recommended)

```bash
npm run dev
```

This will:

- Start the Vite dev server on port 5173.
- Compile the Electron TypeScript files.
- Launch the Electron app pointing at `http://localhost:5173`.

### Run in browser-only mode (for quick UI work)

```bash
npm run dev -- --host
```

Then open the shown URL in your browser. In this mode, the app will:

- Render the UI via Vite/React.
- Fall back to mock behavior when `window.electronAPI` is not available
  (e.g., mock responses in Chat, settings not persisted).

### Build and package

```bash
npm run build
```

This will:

- Build the renderer with Vite into `dist/`.
- Compile Electron TypeScript into `dist-electron/`.
- Run `electron-builder` to create a packaged desktop app.

---

## Hapa Forge Studio (Astro Forge)

The `hapa-forge-studio/` subapp is a standalone Vite/React project for the Astro Forge experience.

### Setup
```bash
cd hapa-forge-studio
npm install
```

### Run dev
```bash
npm run dev -- --host
```
Then open the shown URL (defaults to port 5173). This runs browser-only; no Electron bridge required.

### Build
```bash
npm run build
```
Output will be written to `hapa-forge-studio/dist/`.

Key entry points:
- `src/pages/LandingPage.tsx` – main entry surface.
- `src/features/ships/AstraForgeApp.tsx` – ship/forge UI.
- `src/features/character/CharacterStudioPage.tsx` – character generation surface.
- `src/features/media/MediaStudioPage.tsx` – media/Veo tools.
- `src/features/port/PortToHapaPage.tsx` – export/porting helpers.

---

## Configuration

All runtime configuration is done inside the **Settings** page in the app:

- **Gemini API key**: used by the Electron backend to call Gemini / Vertex AI APIs.
- **Firebase configuration (JSON)**: passed to the renderer and used by `initFirebase` to initialize Firebase.

Keys and configs are stored locally via Electron (no keys are committed to the repo).

> Security note: Avoid hard-coding API keys or secrets in source files. Use the Settings UI and local storage instead.

### Debug API (optional)

Enable the local debug API by setting an environment flag (recommended for local dev only):

- `HAPA_DEBUG_API=1` (or pass `--debug-api`)
- Optional: `HAPA_DEBUG_API_PORT=<port>` (default: random available port)
- Optional: `HAPA_DEBUG_API_TOKEN=<token>` (default: random token generated at start)

When enabled, Electron will print the URL + token in the main-process console:

- `GET /health` (no auth)
- `GET /v1/info` (auth)
- `GET /v1/renderer/state` (auth)
- `GET /v1/renderer/dom?selector=...` (auth)
- `GET /v1/renderer/navigate?path=/operator` (auth)
- `GET /v1/renderer/click?text=Refresh` (auth)
- `GET /v1/renderer/text?selector=...` (auth)
- `GET /v1/checks/cards-loaded?min=120` (auth)
- `GET /v1/checks/operator-panel-ready?requireSnapshot=true` (auth)
- `GET /v1/ipc/p2p-get-length?coreName=card-library` (auth)
- `GET /v1/ipc/system-stats` (auth)
- `GET /v1/ipc/persistence-stats` (auth)
- `GET /v1/ipc/persistence-rebuild-card-library-index` (auth)
- `GET /v1/ipc/card-library-backend-status` (auth)
- `GET /v1/ipc/card-library-master-ledger-import?action=dry-run` (auth; dry-run by default)
- `GET /v1/ipc/card-library-ops-snapshot` (auth)
- `GET /v1/ipc/card-library-search?query=...&limit=120` (auth)
- `GET /v1/ipc/nexus-index-page?coreName=card-library&direction=reverse&limit=120` (auth)
- `GET /v1/ipc/card-rates-summary?limit=1000` (auth)
- `GET /v1/ipc/card-rates-ledger?limit=1000` (auth)
- `POST /v1/ipc/invoke` (auth, explicit read-only allowlist)
- `GET /v1/overwatch/board-status` (auth)
- `POST /v1/overwatch/board-events` (auth, append-only board events)

Export a wiki-readable legacy ledger with:

```bash
npm run card-rates:export
```

Preview the Hapa Master Card Library import plan without writing projection rows:

```bash
npm run card-library:master-import:dry-run -- --json
```

Run the Card Library ledger-scale performance budget harness:

```bash
npm run card-library:perf
```

Run the deterministic Card Library browser visual/performance regression suite:

```bash
npm run card-library:visual-qa
```

The export writes `data/card-rates/card-generation-rates.json` and `Operations/Card Generation Rates Ledger.md` in the Hapa worldbuilding wiki.

For live Hypercore cards, the Electron bridge also exposes `cardRatesAttachMissing({ dryRun: true, limit: 250 })` so operators can preview and then append inferred `rates[]` records to older generated cards that already preserve prompt/provider/model metadata.

For the full reference (including auth examples and an Operator Reality Panel smoke-test script), see:

- `docs/reference/HAPA_NODE_API_REFERENCE.md`

Auth is via `Authorization: Bearer ***` (preferred) or `?token=<token>`.
Debug API JSON responses redact secret-like keys, bearer/API-key strings, data-URL base64, and very large payload strings before returning to callers.

### Data inputs and outputs

Primary inputs:

- User chat messages and local media attachments handled through the renderer and Electron IPC bridge.
- API keys and provider configuration entered through Settings and persisted locally with Electron storage.
- Imported files/cards processed by Card Library, Wormhole, Pipeline, and media extraction flows.
- Local GGUF model files and `llama-server` paths for llama.cpp workflows.
- Optional P2P Hypercore names and log entries in the P2P manager.

Primary outputs:

- Local card-library state, generated summaries, key terms, wiki entries, media derivatives, and pipeline outputs.
- Local Hypercore/Hyperswarm append-only storage under ignored runtime storage paths.
- Renderer state and diagnostic snapshots exposed only through the opt-in loopback Debug API.
- Append-only Overwatch Kanban status/evidence events through the guarded Debug API board writeback route.
- Packaged Electron builds under ignored build output directories.

---

## P2P Hypercore Notes

- Hypercores use the effective Electron `userData/storage` directory unless `HAPA_STORAGE_DIR` explicitly overrides it or legacy-store selection applies.
- P2P v2 adds stable signed node identity, explicit trust and compatibility, LAN/DHT/custom/explicit connectivity profiles, durable addressed transfer jobs, signed item receipts/acknowledgements, bounded redacted observability, and low-friction **Send to node** actions.
- Start with `docs/P2P_V2_OPERATOR_RUNBOOK.md`. Protocol/threat boundaries, transfer details, observability, connectivity profiles, and live acceptance evidence are linked from that runbook.
- Raw core-key/JSON import and export remain recovery tools; the normal card, set, and library path is destination selection plus acknowledged transfer.
- There is currently **no authentication or encryption** layer; this is an experimental sandbox only.

Use this feature only on networks and with data you are comfortable experimenting with.

---

## Project Structure (high level)

- `electron/`
  - `main.ts` – Electron app entrypoint and window creation.
  - `preload.ts` – Exposes a safe `window.electronAPI` bridge (IPC wrappers).
  - `p2p.ts` – Hypercore/Hyperswarm helpers (create/append/read).
  - `persistence-append-projection.ts` – Pure append-layer projection routing for Hypercore records that derive SQLite events.
  - `card-library-index-rebuild.ts` – Typed Card Library projection rebuild/reconcile IPC service.
  - `card-library-elasticsearch.ts` – Versioned Elasticsearch mapping, document projection, and query DSL for released Overwind search.
  - `card-library-master-import.ts` – Dry-run-capable Hapa Master Card Library projection import and rollback service.
  - `card-library-overwind.ts` – Overwind availability plus authoritative Card search/global-facet client with explicit bounded offline metadata.
  - `card-library-performance.ts` – Synthetic 52k/100k Card Library performance budget harness.
  - `hermes-harness.ts` – Non-Pinokio Hermes Agent IPC bridge for profile listing, boot context, chat, and image attachment persistence.
  - `card-library-redis-cache.ts` – Deterministic Redis key, TTL, invalidation, and compact media-manifest policy helpers.
  - `card-library-search.ts` – Unified Card Library search/facet facade using Overwind normally and visibly stale SQLite only when offline.
  - `card-library-sql-projection.ts` – Pure Card Library SQL projection helpers for scalar facet fields and side-table rows.

Node test module-format strategy is documented in `docs/NODE_TEST_MODULE_FORMAT.md`.
Browser compatibility data refresh notes are documented in `docs/BROWSER_DATA_REFRESH.md`.
Dependency-map hygiene notes are documented in `docs/DEPENDENCY_MAP_HYGIENE.md`.
Generated artifact/cache policy is documented in `docs/GENERATED_ARTIFACT_POLICY.md`.
Current source-truth reconciliation is documented in `docs/SOURCE_TRUTH_RECONCILIATION.md`.
Card Library master-ledger, SQL projection, import, Elasticsearch, Redis cache, Overwind backend, search facade, local overlay policy, inspector, degraded UX, visual/performance regression, and operations runbook contracts are documented in `docs/CARD_LIBRARY_MASTER_LEDGER_CONTRACT.md`, `docs/CARD_LIBRARY_SQL_PROJECTION.md`, `docs/CARD_LIBRARY_MASTER_IMPORT.md`, `docs/CARD_LIBRARY_ELASTICSEARCH.md`, `docs/CARD_LIBRARY_REDIS_CACHE.md`, `docs/CARD_LIBRARY_OVERWIND_BACKEND.md`, `docs/CARD_LIBRARY_SEARCH_FACADE.md`, `docs/CARD_LIBRARY_LOCAL_OVERLAY_POLICY.md`, `docs/CARD_LIBRARY_INSPECTOR.md`, `docs/CARD_LIBRARY_DEGRADED_UX.md`, `docs/CARD_LIBRARY_VISUAL_PERF_REGRESSION.md`, and `docs/CARD_LIBRARY_OPERATIONS_RUNBOOK.md`.
Hermes Work Surface contracts are documented in `docs/HERMES_WORK_SURFACE.md`.
Theme token sweep notes are documented in `docs/THEME_TOKEN_SWEEP.md`.

- `src/`
  - `main.tsx` – React entrypoint.
  - `App.tsx` – Router + top-level routes.
  - `components/Layout.tsx` – Sidebar layout and navigation (Chat, P2P, Local AI, Settings, Admin).
    - Hosts global sound effect listeners (buttons + Astro dropdowns) and the audio mute toggle.
  - `pages/Chat.tsx` – Multi-provider chat UI (Gemini, OpenAI, local llama.cpp) with streaming and attachments.
  - `pages/HermesWorkSurface.tsx` – Hermes Agent profile work surface for human chat and image handoff.
  - `pages/CardLibrary.tsx` – Card management, drag & drop, and Wormhole status.
  - `pages/Wiki.tsx` – Wiki browser with optimized backend loading.
  - `pages/Settings.tsx` – Settings UI for Gemini/OpenAI keys and Firebase config.
  - `pages/LocalLlama.tsx` – Local AI (llama.cpp) runtime and model management UI.
  - `pages/P2P.tsx` – P2P Hypercore Manager UI.
  - `pages/Admin.tsx` – Admin tools (Gemini request log and audio mode).
  - `firebase.ts` – Firebase initialization helper.

- Docs & meta
  - `dev_journal.md` – Development journal with prompts and actions.
  - `Product_Requirements_Document.md` – Product requirements and scope.
  - `APPLES/BANANAS.md` – Banana rewards log.
  - `APPLES/ROSES.md` – Roses log for significant user help.
  - `LICENSE` – Project-level MIT license for this project.

---

## Development

- **Lint**

```bash
npm run lint
```

- **Testing**

Unit tests are intentionally lightweight and use Node's built-in test runner.

```bash
npm test
```

Notes:

- The `test` script runs `node --test tests`.
- Keep tests pure (no network, no Electron runtime) unless explicitly writing an integration smoke test.
- Use `npm run card-library:visual-qa` when Card Library UI, search/filter/grouping, inspector, or performance surfaces change.

---

## License and Bananas attribution

Project-level license: MIT under **Hapa.ai / Calder Wong**. See `LICENSE`.

Bananas attribution option: contributors may opt into Bananas work-contribution tracking for attribution in Hapa logs such as `APPLES/BANANAS.md`. Bananas are an attribution and contribution-recording ritual, not an additional license restriction and not a substitute for preserving third-party license notices.

---

## Git & Workflow

- Initialize a git repository in this directory if you have not already:

```bash
git init
git add .
git commit -m "chore: initial hapa-ag setup"
```

- This repo uses **Git LFS** for large binary assets under `docs/` (e.g. videos, zips, images) so other contributors can pull full context without bloating git history.

```bash
git lfs install
git lfs pull
```

- Track work in `dev_journal.md` and keep the PRD updated as features evolve.


<!-- HAPA-README-QUALITY-PASS-2026-05-22 -->

## Hapa ecosystem context

### Purpose

Main local-first Electron/React Hapa operator app for cards, chat/workspace flows, local persistence, Hypercore/P2P experiments, and UI integration.

### Current status

- Status: **active primary app**.
- Local source root: `$HAPA_DEV_PROTO_ROOT`.
- This README is intended to be useful to both human operators and future agents: it should explain what the node is for, what it consumes, what it emits, how it connects to other Hapa nodes, and what should stay out of git.

### Inputs

- Operator actions in the desktop UI
- Local SQLite/Hypercore app data
- Cards, assets, conversations, and node API responses

### Outputs

- Card/library state, workspace records, local projections, and app UI surfaces
- Debug/API signals consumed by Overwatch and adjacent nodes
- Artifacts that seed wiki, lore, and registry workflows

### Interfaces

- Electron desktop app
- React/Vite renderer
- SQLite/Hypercore persistence
- Node/debug APIs

### Related Hapa nodes

- `$HAPA_WIKI_ROOT` — Canonical Markdown graph for lore, nodes, names, cards, systems, and provenance.
- `$HAPA_OVERWATCH_ROOT` — Operations map: inventory, source index, task inbox, protocols, and runbooks.
- `$HAPA_TELEMETRY_NODE_ROOT` — Discovery/monitoring hub for node health, capabilities, launchers, and relationships.
- `$HAPA_KEYS_NODE_ROOT` — Local key vault used by authenticated nodes and tools.
- `$HAPA_LORE_NODE_ROOT` — Chronicle/canon service for daily progress, lore, and searchable wisdom.
- `$HAPA_ANVIL_NODE_ROOT` — Card standardization/evaluation/forge node for turning raw card ideas into usable artifacts.
- `$HAPA_JANUS_WORLD_NODE_ROOT` — World-state truth kernel and event tape for Janus/desktop simulation work.
- `$HAPA_MLX_STATION_ROOT` — Apple Silicon media-generation station that produces visual/audio assets for cards, wiki, and production runs.
- `$HAPA_LANCE_NODE_ROOT` — Local indexing/projection layer for cards, wiki chunks, embeddings, and multimodal records.

### Operating contract

- Treat generated media, local databases, model weights, dependency folders, build outputs, app bundles, and secrets as runtime artifacts unless this README explicitly says otherwise.
- Prefer loopback/local operation first; expose network services only with explicit auth and operator intent.
- When this node produces artifacts for another node, record enough provenance for the receiving node or wiki page to recover the source path, command, prompt, or API request.
- Keep `README.md`, `LICENSE`, `NOTICE.md` where applicable, and repo-local screenshots current as the node evolves.

### Silicon Nexus capability audit

Open `#/nexus/capabilities` for the partial source-backed Capabilities Map. Run `npm --prefix ../hapa-capability-explorer run capabilities:audit` to refresh the private projection; see [ownership, rule coverage and safe maintenance](docs/HAPA_CAPABILITIES_MAP.md). Declared operations do not imply runtime availability.

See the [source documentation index](docs/INDEX.md) for custody, connectivity and the Capability Explorer handoff.

<!-- HAPA_NODE_ATLAS_DEMO:START -->
## See It In Action

<a href="https://calderwong.github.io/hapa-node-atlas/">
  <img src="https://calderwong.github.io/hapa-node-atlas/assets/atalas-hero-loop-poster.jpg" alt="Hapa Node Atlas live demo" width="360">
</a>

[Open the Hapa Node Atlas demo](https://calderwong.github.io/hapa-node-atlas/)
<!-- HAPA_NODE_ATLAS_DEMO:END -->


## Maintainer checks

See the [agent guide](AGENTS.md) for verification steps and data boundaries. The [manifest](hapa-node.json) identifies this project. A checkout alone does not start a service.

## Interface coverage

| Capability | UI | API | CLI | Data source | Authorization | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Review the public Electron and React Hapa AG workbench | Electron workbench | Provider calls require configuration | Type checking only for this check | Isolated profile | Public examples only | [Scoped check](AGENTS.md#verification) | Public prototype |
