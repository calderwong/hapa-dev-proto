# Notes (Cascade) — 2026-01-03

## Session Status (2026-01-03)
- Working on:
  - UI/CLI/API parity audit for Hapa AG (main node)
  - Expand the local Debug API so CLI tools can invoke `window.electronAPI.*` methods with JSON payloads
  - Add a CLI wrapper script for the Debug API (auto-discovers auth)
  - Produce a feature/workflow matrix: complete vs stubbed, and interface coverage
- Claim:
  - Status: Active
  - Timebox: 2026-01-03 (keep changes additive)
  - Files:
    - `electron/hapa-debug-api.ts`
    - `docs/reference/HAPA_NODE_API_REFERENCE.md`
    - `scripts/hapa-debug-cli.mjs` (new)
    - `scripts/test-debug-api-invoke.mjs` (new)
    - `docs/reference/HAPA_NODE_INTERFACE_MATRIX.md` (new)
  - Non-goals:
    - No edits to hot files unless explicitly required:
      - `electron/main.ts`
      - `electron/p2p.ts`
      - `electron/persistence.ts`
      - `electron/SqliteAdapter.ts`
      - `src/pages/CardLibrary.tsx`
      - `src/components/cards/VirtualCardGrid.tsx`

## Verification (planned)
- `npm run typecheck`
- `npm test`
- Manual/integration (requires running Electron with Debug API enabled):
  - `HAPA_DEBUG_API=1 npm run dev`
  - `node scripts/test-operator-reality-panel.mjs`
  - `node scripts/test-debug-api-invoke.mjs`

## Notes / rationale
- The Debug API is loopback-only + token-authenticated, so it can safely serve as the “API surface” for automation and CLI parity.
- Existing scripts already support token/baseUrl self-discovery via `hapa-debug-api.json`; the new CLI will follow the same pattern.
