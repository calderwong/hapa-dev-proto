# Card Library Operations Runbook

This runbook covers the ledger-scale Card Library path in hapa-dev-proto.

## Source Truth Order

1. Hypercore `card-library` append log: local dev-proto write source for card-index, overlay, and promotion records.
2. SQLite projection and facet side tables: rebuildable local read model for fast UI paging/search.
3. Dev-proto local overlay records: user tags, notes, grade overrides, hidden/archive flags, and promotion records.
4. Hapa master card ledger artifact: read-only ecosystem ledger imported as projection rows.
5. Overwind Postgres relational layer: external relational over-layer.
6. Overwind Elasticsearch search index: external search subscriber.
7. Overwind Redis hot cache: external cache/realtime acceleration layer.

## Operator Surface

Open `/operator` in the app. The Card Library Operations section reports:

- backend/search route, cache state, and fallback reason
- SQLite projection checkpoint, Hypercore length, paging mode, and caught-up state
- Overwind/Postgres/Elasticsearch/Redis reachability
- last recorded master import artifact path, digest, action, and item count
- latest `artifacts/card-library-performance-report.json` scenario results
- source-truth order and runbook commands

The same data is available from `window.electronAPI.cardLibraryOpsSnapshot()`.

## Commands

Preview the master ledger import without writing projection rows:

```bash
npm run card-library:master-import:dry-run -- --json
```

Rebuild the local Card Library SQLite projection from the Hypercore index:

```js
await window.electronAPI.persistenceRebuildCardLibraryIndex()
```

Force browsing through the local fallback:

```text
Card Library -> backend banner -> Use Local
```

Run the 52k/100k performance budget harness:

```bash
npm run card-library:perf
```

Run browser visual/performance regression coverage:

```bash
npm run card-library:visual-qa
```

Check backend health:

```js
await window.electronAPI.cardLibraryBackendStatus()
```

Get the operator snapshot:

```js
await window.electronAPI.cardLibraryOpsSnapshot()
```

## Failure Recovery

- Overwind unavailable: use local fallback, then check `cardLibraryBackendStatus()` for token, Postgres, Elasticsearch, and Redis status.
- Projection behind Hypercore: run `persistenceRebuildCardLibraryIndex()` from `/operator`.
- Empty filtered results: clear search/facets before treating the library as empty.
- Slow loads: run `npm run card-library:perf` and compare first usable load, warm p95, facets, grouped browse, scroll, and selection hydration budgets.
- Visual regressions: run `npm run card-library:visual-qa` and inspect `artifacts/card-library-visual-qa/report.json` plus screenshots.
- Master import uncertainty: run the dry-run command, confirm artifact digest/conflicts, then use the explicit import path only after review.

## Artifacts

- `artifacts/card-library-performance-report.json`: latest synthetic ledger-scale performance report.
- `artifacts/card-library-visual-qa/report.json`: latest deterministic browser visual/performance report.
- `docs/CARD_LIBRARY_MASTER_IMPORT.md`: import and rollback details.
- `docs/CARD_LIBRARY_SQL_PROJECTION.md`: SQLite projection schema.
- `docs/CARD_LIBRARY_OVERWIND_BACKEND.md`: backend health/fallback contract.
- `docs/CARD_LIBRARY_LOCAL_OVERLAY_POLICY.md`: local write policy.
- `docs/CARD_LIBRARY_VISUAL_PERF_REGRESSION.md`: browser visual/performance regression details.
