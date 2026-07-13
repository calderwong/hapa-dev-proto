# Nexus Performance Budget

The Nexus route owns the heavy 3D viewer chunk and should stay outside the initial app load graph.

## Bundle Budget

`npm run analyze:nexus-bundle` checks the production `dist-renderer` output after `npx vite build`.

- `nexus-3d` raw total must stay at or below `1,250,000` bytes.
- `nexus-3d` gzip total must stay at or below `340,000` bytes.
- The audit fails if `index.html` preloads `nexus-3d` or if the entry script statically imports it.

Budget overrides are available with `NEXUS_3D_RAW_BUDGET_BYTES` and `NEXUS_3D_GZIP_BUDGET_BYTES`, but a board card should approve a new envelope before those values move.

## Visual QA Coverage

`npm run test:nexus-visual` expects a Vite dev server and captures screenshots under `artifacts/nexus-visual-qa`.

- Fixture 50 covers constellation, focus, theatre, and recoverable asset-failure modes.
- Fixture 1000 runs with `prefers-reduced-motion: reduce` to catch route-load and canvas regressions under a larger card set.
- Every route asserts a nonblank canvas and no overlap among the mode controls.

## Component Boundaries

The viewer keeps performance-sensitive policy in small testable modules:

- `nexusViewModes.ts` owns mode labels, keyboard bindings, render scope, camera presets, and edge caps.
- `nexusBadges.ts` owns badge signals and badge tier calculation.
- `nexusTimeline.ts`, `nexusTheatre.ts`, and `nexusShipMode.ts` own timeline, video texture budget, and ship-mode policy respectively.
