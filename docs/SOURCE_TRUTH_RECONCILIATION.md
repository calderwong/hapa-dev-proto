# Source Truth Reconciliation

Reconciled during the June 28, 2026 board-drain pass.

## Current Source-Truth Order

For current app behavior, prefer these files in order:

1. `README.md`
2. `AGENTS.md`
3. `hapa-node.json`
4. `docs/HAPA_APP_STATE_SNAPSHOT.md`
5. Focused implementation docs linked from those files
6. Older plans, journals, and design docs

Older plans and journals remain useful design history, but they should be read as planned, inferred, or historical unless they link to current code and passing verification.

## Shipped Behavior With Evidence

| Surface | Current evidence |
| --- | --- |
| Debug API and Overwatch board writeback | `tests/overwatchBoard.test.mjs`, `docs/reference/HAPA_NODE_API_REFERENCE.md`, `electron/overwatch-board.ts` |
| Card Library projection rebuild | `tests/cardLibraryIndexRebuild.test.mjs`, `electron/card-library-index-rebuild.ts`, `docs/PERSISTENCE_PROJECTION_PARITY.md` |
| Wiki append projection parity | `tests/persistenceAppendProjection.test.mjs`, `tests/wikiProjection.test.mjs`, `electron/persistence-append-projection.ts` |
| P2P transfer validation/cancellation | `tests/p2pTransfer.test.mjs`, `docs/P2P_TRANSFER_HARDENING.md`, `electron/p2p-transfer-policy.ts` |
| Nexus performance budget/component split | `tests/nexusViewModes.test.mjs`, `tests/nexusBadges.test.mjs`, `scripts/nexus-bundle-audit.mjs`, `docs/NEXUS_PERFORMANCE_BUDGET.md` |
| Card Library normalization boundary | `tests/cardLibraryNormalization.test.mjs`, `src/utils/cardLibraryNormalization.ts`, `docs/CARD_LIBRARY_PERFORMANCE.md` |
| Browser data and module-format tooling | `docs/BROWSER_DATA_REFRESH.md`, `docs/NODE_TEST_MODULE_FORMAT.md` |
| Dependency and generated-artifact policy | `docs/DEPENDENCY_MAP_HYGIENE.md`, `docs/GENERATED_ARTIFACT_POLICY.md`, `docs/PUBLICATION_BOUNDARY.md` |

## Current Verification Snapshot

- `npm test`: 77 total, 75 pass, 2 skipped for the known better-sqlite3 ABI mismatch in this runner.
- `npm run typecheck`: passed.
- `npx tsc -p electron/tsconfig.json --noEmit`: passed.
- `npx vite build`: passed with existing non-stale gif/grid-pattern/large-chunk warnings.
- `npm audit --omit=dev --json`: 0 production vulnerabilities.
- Filtered depcheck command from `docs/DEPENDENCY_MAP_HYGIENE.md`: no unused dependencies, no unused devDependencies, no missing dependencies, no invalid files.

## Design History Policy

Broad design files such as `CHAT_UI_PLAN.md`, `PET_CREATOR_PLAN.md`, `WORMHOLE_REDESIGN_PLAN.md`, `docs/*_DESIGN.md`, and `dev_journal*.md` are not automatically source truth for shipped behavior. When they describe aspirational work, leave them as design history or convert concrete work into Kanban tasks. When they claim shipped behavior, add a link to code/tests or relabel the claim as planned/inferred in the next touch.

## Contract Agreement

`README.md`, `AGENTS.md`, and `hapa-node.json` agree on:

- App role: local-first Electron/React Hapa operator workbench.
- Main scripts: `npm run dev`, `npm run build`, `npm run typecheck`, `npm test`, `npm run lint`.
- Debug API: opt-in, loopback-bound, bearer-token authenticated, scoped GET/POST routes, append-only board writeback.
- Board: `hapa-app-hapa-dev-proto` with append-only evidence in `$HAPA_OVERWATCH_KANBAN_ROOT/data/hapa-app-hapa-dev-proto/events.ndjson`.
- Safety boundary: do not publish provider keys, local settings, generated cards/media, Hypercore storage, model downloads, packaged apps, or `dist*` outputs as normal source.
