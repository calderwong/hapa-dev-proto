# Card Library Performance Boundary

The Card Library page uses `src/utils/cardLibraryNormalization.ts` as its data boundary before React rendering.

## Paging And Hydration

- Default index page size: `120` records.
- Inspector hydration batch size: `120` records.
- The page maps raw `nexusIndexPage` records through `mapIndexItemsToCardEntries` before storing them in React state.
- Selected-card and page hydration use `sanitizeCardRecordForInspector` before large records reach the inspector.

## Sanitizer Guarantees

`sanitizeCardRecordForInspector` preserves display metadata such as names, media paths, set membership, contained cards, and Wormhole status fields, but redacts payload-heavy or secret-bearing fields:

- Inline payload fields: `data`, `dataUrl`, `base64`, `bytesBase64`.
- Secret fields: `apiKey`, `accessToken`, `authorization`, `password`, `refreshToken`, `secret`, `token`.
- Base64 data URL string values are replaced with `[redacted-data-url]`.

## Smoke Coverage

`tests/cardLibraryNormalization.test.mjs` runs a deterministic 2,400-record large-library normalization pass and verifies:

- Page and hydration batches remain at 120 records.
- Card selection identity survives normalization.
- Set membership and contained-card counts survive normalization.
- Wormhole processing/wiki status survives sanitization.
- Media thumbnails normalize to renderable `file://` URLs.
- Secret/base64 payloads do not survive inspector sanitization.

## Ledger-Scale Harness

Run the synthetic ledger-scale harness:

```bash
npm run card-library:perf
```

The default run covers:

- `52,350` master-ledger-like records, matching the current Hapa Master Card Library scale.
- `100,000` stress records.

The report is written to:

```text
artifacts/card-library-performance-report.json
```

The report records:

- backend/cache state (`sqlite-synthetic`, warmed local mode)
- row count
- query and viewport
- cold initial usable load
- warm query p95
- global facet-count pass
- grouped browse pass
- scroll-page stability pass
- selected-card hydration pass

Default budget gates:

- Initial usable load: `1000ms`
- Warm query p95: `250ms`
- Facet counts: `500ms`
- Grouped browse: `250ms`
- Scroll stability: `250ms`
- Selection hydration: `100ms`

This harness is pure and temp/artifact-backed so it remains runnable when the Node test runner cannot load the Electron-built `better-sqlite3` binary. Native SQLite and browser visual timing should be layered on top of this report when that ABI is available.

## Browser Visual QA

Run the deterministic browser regression suite:

```bash
npm run card-library:visual-qa
```

The Playwright suite generates a fixture Card Library route and verifies first load, search, facet toggle, group mode, provenance inspector, backend fallback, empty results, large-list scroll, keyboard focus order, layout overlap, clipped text, and thumbnail pixel checks. Results and screenshots are written under `artifacts/card-library-visual-qa/`; see `docs/CARD_LIBRARY_VISUAL_PERF_REGRESSION.md`.
