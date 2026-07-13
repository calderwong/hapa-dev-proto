# Dev Proto and Atlas Overwind subscriber cutover

Normal Card Library search now calls the authenticated Overwind `/v1/cards/search` surface and preserves global facets, stable pages, Card revision, as-of/origin/projection watermarks, consistency state, and serving backend. Redis and Elasticsearch remain accelerators; their outage does not silently make SQLite authoritative because Overwind can explicitly fall back to Postgres.

Canonical Card hydration and the new history, comments, and lineage IPC surfaces read Overwind. Hypercore/SQLite remains an offline snapshot only. Every fallback response is labeled `local-stale` and `bounded_stale_local_fallback`, records a stale timestamp and reason, applies a one-day maximum-staleness policy, and is reversible by retrying Overwind.

Atlas registers as `hapa-dev-proto-atlas`, rebuilds from a fixed Overwind snapshot, persists its acknowledged cursor, resumes ordered deltas, and acknowledges checkpoints. Startup sync/rebuild is deliberately opt-in with `HAPA_STARTUP_ATLAS_OVERWIND_SYNC=1`; local Hypercore reconciliation is separate and opt-in. An interrupted unacknowledged rebuild is discarded and labeled `local-stale` on the next normal startup. Atlas search reports its Overwind projection status instead of implying that page-local entities are global truth.

The Card Library UI shows `overwind-acknowledged` versus `local-stale`, the active backend, cache state, latency, and authoritative watermark. Whole-result facets come from Overwind aggregations rather than the current page.

Verification:

- `tests/cardLibraryOverwind.test.mjs`
- `tests/cardLibrarySearch.test.mjs`
- `tests/atlasOverwindProjection.test.mjs`
- `scripts/atlas-overwind-live-smoke.cjs` (temporary Atlas database against live Overwind)
