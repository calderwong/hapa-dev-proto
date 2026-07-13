# Hapa Dev Proto State Snapshot

Captured: 2026-06-28

This snapshot records the current verified app facts separately from ecosystem inferences. It is intended as a quick source-truth checkpoint for Quest Keeper, Overwatch, and future agents working on `hapa-dev-proto`.

## Verified From Local Source

- Repository/node id: `hapa-dev-proto`.
- Package name: `hapa-ag`.
- Product name: `Hapa AG`.
- Version: `0.0.0`.
- Electron app id: `com.paramation.hapa-ag`.
- Runtime shape: Electron shell with React/Vite/TypeScript renderer.
- Main entrypoint: `dist-electron/main.js`.
- Active source surfaces: `src/`, `electron/`, `public/`, `nodes/`, `hapa-forge-studio/`, `docs/`, and repo-local references.
- Machine-readable manifest: `hapa-node.json`.
- Board project id: `hapa-app-hapa-dev-proto`.
- Board event log: `$HAPA_OVERWATCH_KANBAN_ROOT/data/hapa-app-hapa-dev-proto/events.ndjson`.

## Verified Runtime Interfaces

- Desktop app interface: Electron main process at `electron/main.ts`, preload bridge at `electron/preload.ts`, renderer entry at `src/main.tsx`.
- Debug API interface: opt-in loopback HTTP API, enabled by `HAPA_DEBUG_API=1` or `--debug-api`, bound to `127.0.0.1`, bearer-token authenticated, documented in `docs/reference/HAPA_NODE_API_REFERENCE.md`. GET routes inspect/drive local renderer state; documented POST routes are narrowly scoped and validated, including append-only Overwatch board writeback.
- P2P interface: Hypercore/Hyperswarm experiments, documented in `docs/Hypercore_Storage_and_DB_Reference.md`.

## Verified Commands

- `npm run dev`: starts the Electron development flow through `scripts/dev-electron.mjs`.
- `npm run build`: runs TypeScript, Vite build, Electron TypeScript build, and `electron-builder`.
- `npm run typecheck`: runs `tsc -b`.
- `npm test`: runs `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test "tests/**/*.test.mjs"`.
- `npm run lint`: runs `eslint .`.
- `npm run atlas`: runs `scripts/hapa-atlas.mjs`.
- `npm run rebuild:native`: runs `electron-builder install-app-deps`.

## Verified Tests

Current local test files:

- `tests/atlasStore.test.mjs`
- `tests/avatarSync.test.mjs`
- `tests/dataManagement.test.mjs`
- `tests/hapaCardQuest.test.mjs`
- `tests/nexusAtlasLayout.test.mjs`
- `tests/nexusFixtureDatasets.test.mjs`
- `tests/nexusGraph.test.mjs`
- `tests/nexusQuality.test.mjs`
- `tests/nexusSearch.test.mjs`
- `tests/nexusTheatre.test.mjs`
- `tests/overwatchBoard.test.mjs`
- `tests/overwatchFlows.test.mjs`
- `tests/phamiliarChat.test.mjs`
- `tests/wikiProjection.test.mjs`

Latest verification in this board-drain pass:

- `npm run typecheck`: passed.
- `npx tsc -p electron/tsconfig.json --noEmit`: passed.
- `npm test`: 77 tests, 75 pass, 0 fail, 2 skipped.
- The 2 skips are from the known `better-sqlite3` native module ABI mismatch in this runner.
- `npx vite build`: passed with existing non-stale gif script, unresolved `/grid-pattern.png`, and large-chunk warnings.
- `npm audit --omit=dev --json`: 0 production vulnerabilities.
- Filtered depcheck command in `docs/DEPENDENCY_MAP_HYGIENE.md`: no unused dependencies, no unused devDependencies, no missing dependencies, and no invalid files.
- `npm run lint`: still exits nonzero on broad legacy lint debt, but the June 28 lint-burndown card reduced root lint errors by 665 / 25.1% and documented remaining top-risk files.

## Verified Safety Boundary

`SECURITY.md`, `AGENTS.md`, and `hapa-node.json` agree that the app is local-first and that the following must not be committed or published as normal source:

- Provider keys and access tokens.
- Firebase config values and credential JSON.
- Local settings stores and runtime tokens.
- Generated cards, Hypercore storage, SQLite sidecars, and source data exports.
- Local media, model downloads, app bundles, and `dist*` outputs.

The Debug API must remain opt-in, loopback-bound, token-gated, and narrowly scoped. POST routes must be documented, validated, and append-only or confirmation-gated.

## Verified Working-Tree Note

The repo currently has substantial uncommitted local changes from multiple board-drain cards and pre-existing user/workbench edits. Treat the worktree as active and do not revert unrelated changes without explicit user approval.

## Inferred Ecosystem Role

`hapa-dev-proto` functions as the Hapa operator workbench: a user-facing desktop orchestration surface for chat, cards, Wormhole processing, wiki browsing, local AI, local media flows, P2P experiments, 3D Nexus visualization, and debug automation.

This is an ecosystem inference from the README, AGENTS guide, Hapa connectivity doc, and manifest. It should not be treated as a claim that every subfeature is production-ready.

## Current Board Interpretation

The Overwatch board is the current operational backlog for this repo. Quest Keeper seeded the app-specific board and this snapshot card; Overwatch events provide the append-only audit trail for implementation evidence, task movements, and follow-up backlog.

Current source-truth reconciliation is recorded in `docs/SOURCE_TRUTH_RECONCILIATION.md`.
