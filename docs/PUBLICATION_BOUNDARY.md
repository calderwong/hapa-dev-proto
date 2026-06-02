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

## Companion / Vault Material

Keep these out of public Git:

- `dist/`, `dist-electron/`, `dist-renderer/`, packaged app bundles, and build caches.
- `node_modules/`, `.venv/`, logs, runtime token files, local settings stores, and debug packets.
- Generated card-rate ledgers, Hapa asset-viewer exports, skill-card sync exports, wiki-growth cards, JSONL recovery logs, and generated app data under `data/`.
- SQLite/Hypercore stores, model downloads, local media, generated images/videos/audio, and raw source exports.
- Real `.env` files, API keys, private keys, credential JSON, and live bearer tokens.

Represent companion material with a vault manifest, content hash, source citation, or rebuild command rather than committing the payload.

## Publication Position

- Current HEAD can become a source package after the generated `dist-renderer` files are removed from tracking and final archive/gitleaks checks pass.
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
