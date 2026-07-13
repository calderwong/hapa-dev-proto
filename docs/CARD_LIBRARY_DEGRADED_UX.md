# Card Library Degraded UX

The Card Library can browse while Overwind, Redis, Elasticsearch, or the local SQLite projection are catching up. The renderer derives a compact operator state from the current backend response through `getCardLibraryUxState`.

## States

- `ready`: cards are available and the backend provenance badge shows backend, cache state, and latency.
- `loading`: a sync is running without intentionally clearing the current card selection.
- `degraded`: the app is using local search or a projection catch-up path while cards remain browsable.
- `offline`: the backend reported a fallback reason that is not known to be a local/SQLite route.
- `empty`: no cards came back. If filters are active, the UI suggests clearing filters instead of treating it as data loss.
- `error`: the last search failed and the UI shows recovery controls.

## Recovery Actions

- `Retry` returns the backend preference to `auto` and reloads the current page.
- `Use Local` asks the search facade for the local backend path so browsing can continue while Overwind is unavailable.
- `Rebuild` runs `persistenceRebuildCardLibraryIndex` and reloads the library.
- `Clear Filters` resets search, card-type filters, master-ledger facets, group mode, and content profile.
- `Diagnostics` opens the filter/provenance surface and logs the current backend metadata to the dev console.

## UX Rules

- Degraded and offline states render as a small banner when cards are already visible.
- Error and empty states show explicit next actions instead of a dead-end message.
- Rebuild/retry paths preserve the selected card when a selected card id is available.
- The debug surface publishes `window.__HAPA_DEBUG_STATE__.cardLibrary.uxState`, `backendMeta`, and `backendPreference`.
