# Hapa Dev Proto Publication Boundary

`hapa-dev-proto` is the primary Hapa operator workbench. It should publish source, docs, schemas, tests, small UI assets, and node contracts while keeping local app data, generated renderer builds, raw media, databases, and provider secrets outside Git.

## Git Source Package

Git candidates after preflight:

- Electron, React, TypeScript, node-service, and test source.
- `README.md`, `AGENTS.md`, `SECURITY.md`, `docs/`, and `.mind` protocol notes that are source-facing.
- Small SVG UI assets and node icons used by the source UI.
- Small static UI images/GIFs already required by the app shell, pet portal, and bundled demo surfaces.
- Package manifests and scripts required to build/test the app.
- Small JSON fixtures that define source protocols or UI configuration.
- Source-visible bridge fixtures under `data/atlas-sync/` when tests or app startup load them by exact path.

## Companion / Vault Material

Keep these out of public Git:

- `dist/`, `dist-electron/`, `dist-renderer/`, packaged app bundles, and build caches.
- Root or nested `graphify-out/` cache trees produced by repo graph/indexing passes.
- `node_modules/`, `.venv/`, logs, runtime token files, local settings stores, and debug packets.
- Generated card-rate ledgers, Hapa asset-viewer exports, skill-card sync exports, wiki-growth cards, JSONL recovery logs, and generated app data under `data/`.
- Local visual QA screenshots under `artifacts/` and Vite dependency caches under `node_modules/.vite/`.
- SQLite/Hypercore stores, model downloads, local media, generated images/videos/audio, and raw source exports.
- Real `.env` files, API keys, private keys, credential JSON, and live bearer tokens.

Represent companion material with a vault manifest, content hash, source citation, or rebuild command rather than committing the payload.

## Publication Position

- Current HEAD is positioned as a source package once final archive/gitleaks checks pass; generated renderer files are ignored and not tracked.
- Existing public remote/history remains a separate history-hold decision; use clean import or approved history strategy before public release if old history is not cleared.
- Do not push, rewrite history, move heavy assets, copy DBs, or start Hypercore transfers without the matching operator gate.

## Verification

Fast checks for this boundary:

```bash
npm test
npm run typecheck
python3 -m compileall nodes/hapa-avatar-3d-node nodes/hapa-lore-node nodes/hapa-telemetry-node
git diff --check
gitleaks protect --staged --redact --exit-code 1
```

Then prove the HEAD archive has no private absolute paths, generated renderer payloads, runtime DBs, oversized files, or gitleaks findings.

The generated artifact/cache inventory is documented in `docs/GENERATED_ARTIFACT_POLICY.md`.
