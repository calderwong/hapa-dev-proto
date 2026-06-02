# Hapa Dev Proto Agent Guide

## Node Role

`hapa-dev-proto` is the Hapa AG operator workbench: an Electron/React desktop app for chat, cards, Wormhole processing, wiki browsing, local AI, local media flows, P2P Hypercore experiments, debug automation, and the nested Forge Studio workbench.

## Source Of Truth

- `README.md` defines the current app scope, setup, build, debug API, and trust boundaries.
- `src/`, `electron/`, `public/`, `nodes/`, and `hapa-forge-studio/` hold active source surfaces.
- `docs/`, `.mind/`, and repo-local references preserve design and handoff context.
- `package.json` and nested package manifests define build/test scripts.
- `SECURITY.md` defines publication secret checks.

## Safe Edit Boundaries

- Do not commit provider keys, Firebase config values, `.env`, local settings stores, generated cards, Hypercore storage, local media, model downloads, packaged apps, `dist*` outputs, or source data exports.
- Keep the Debug API opt-in, loopback-bound, read-only, and token-gated.
- Preserve card IDs, rates/provenance metadata, Wormhole lineage, and P2P log identity when moving data into vault manifests.
- Treat this repo as a workbench with many experiments; do not claim a subfeature is production-ready unless the current script/test proves it.
- Avoid broad cleanup of dirty generated build outputs without explicit review because the repo currently has substantial local changes.

## Hapa Connectivity

- Reads chat prompts, media attachments, card libraries, provider settings, local model paths, Hypercore core names, and wiki/card data.
- Produces card/wiki artifacts, Wormhole summaries, local settings, debug snapshots, Hypercore logs, generated media records, and operator UI state.
- Related nodes: `hapa`, `hapa_second_brain`, Hapa wiki, `hapa-anvil-node`, `hapa-lance-node`, `hapa-telemetry-node`, `hapa-keys-node`, and Overwatch operations.
- Durable app data and heavy generated media belong in `hapa-vault`; source and docs belong in the Git publication spine.

## Verification

```bash
npm install
npm run build
npm run dev
```

For targeted work, prefer the narrowest available package/script check and record any dirty generated output before publication decisions.
