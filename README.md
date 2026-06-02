# Hapa Dev Proto / Hapa AG Mac – Electron AI + P2P Sandbox

Hapa AG is a desktop Electron application that combines:

- **Multi-provider Chat** – a rich chat UI for Google Gemini, OpenAI, and local llama.cpp models with Markdown rendering, media attachments, and streaming.
- **Card Library & Wormhole** – a knowledge management system where "Cards" are processed through a "Wormhole" pipeline to generate summaries, key terms, and wiki entries.
- **Wiki Browser** – a neural archive of knowledge nodes generated from your cards.
- **Settings** – a simple place to configure and persist your Gemini and OpenAI API keys and Firebase configuration.
- **Local AI (llama.cpp)** – an in-app control panel for configuring, starting/stopping, and managing local llama.cpp models.
- **P2P Hypercore Manager** – an experimental UI for creating/joining Hypercore logs and syncing them over Hyperswarm.

The app is built with **Electron**, **React + TypeScript**, and **Vite**.

## Hapa node role and verified scope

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

- **Wiki Browser**
  - **Neural Index**: Browse a graph of terms and definitions generated from your content.
  - **Optimized Loading**: Fast, backend-aggregated loading of thousands of wiki entries.
  - **Search & Filter**: Quickly find terms or related concepts.

- **Profile Page**
  - **Identity Hub**: Manage your agent's display name, avatar, and neural persona context.
  - **System Stats**: View real-time storage usage, card/wiki counts, and P2P network status.
  - **Data Management**: (Planned) Tools to export data or clear local storage.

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
  - Backed by **hypercore** and **hyperswarm** in the Electron process.

- **3D Nexus (Card Constellation Viewer)**
  - Immersive 3D visualization of your card library and relationships.
  - **LOCAL mode**: Focused constellation with parent/child/sibling cards arranged around the selected card.
  - **GLOBAL mode**: Spiral layout of all cards with search filtering and tunable edge rendering.
  - Smooth camera navigation with focus, top, and wide presets.
  - Deep-linkable from Chat, Wiki, and Card Library (`/nexus?cardId=...`).
  - Distance-based label LOD for performance with large libraries.

- **Boot Splash (Vibes)**
  - On app launch, a lightweight splash screen plays videos from `.vibes` immediately.
  - The main window loads hidden in the background and is only shown once the renderer signals it is ready.

- **Debug API (local-only, opt-in)**
  - Optional localhost HTTP API in the Electron main process for querying safe app/renderer state during debugging.
  - Token-authenticated, **read-only**, and bound to `127.0.0.1`.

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
- `GET /v1/ipc/nexus-index-page?coreName=card-library&direction=reverse&limit=120` (auth)
- `GET /v1/ipc/card-rates-summary?limit=1000` (auth)
- `GET /v1/ipc/card-rates-ledger?limit=1000` (auth)

Export a wiki-readable legacy ledger with:

```bash
npm run card-rates:export
```

The export writes `data/card-rates/card-generation-rates.json` and `Operations/Card Generation Rates Ledger.md` in the Hapa worldbuilding wiki.

For live Hypercore cards, the Electron bridge also exposes `cardRatesAttachMissing({ dryRun: true, limit: 250 })` so operators can preview and then append inferred `rates[]` records to older generated cards that already preserve prompt/provider/model metadata.

For the full reference (including auth examples and an Operator Reality Panel smoke-test script), see:

- `docs/reference/HAPA_NODE_API_REFERENCE.md`

Auth is via `Authorization: Bearer ***` (preferred) or `?token=<token>`.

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
- Packaged Electron builds under ignored build output directories.

---

## P2P Hypercore Notes

- Hypercores are created relative to a `./storage` directory from the Electron process.
- Hyperswarm is used to discover peers and replicate log data.
- There is currently **no authentication or encryption** layer; this is an experimental sandbox only.

Use this feature only on networks and with data you are comfortable experimenting with.

---

## Project Structure (high level)

- `electron/`
  - `main.ts` – Electron app entrypoint and window creation.
  - `preload.ts` – Exposes a safe `window.electronAPI` bridge (IPC wrappers).
  - `p2p.ts` – Hypercore/Hyperswarm helpers (create/append/read).

- `src/`
  - `main.tsx` – React entrypoint.
  - `App.tsx` – Router + top-level routes.
  - `components/Layout.tsx` – Sidebar layout and navigation (Chat, P2P, Local AI, Settings, Admin).
    - Hosts global sound effect listeners (buttons + Astro dropdowns) and the audio mute toggle.
  - `pages/Chat.tsx` – Multi-provider chat UI (Gemini, OpenAI, local llama.cpp) with streaming and attachments.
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
