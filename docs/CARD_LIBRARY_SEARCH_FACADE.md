# Card Library Search Facade

Status: Overwind subscriber cutover implemented, 2026-07-11

## Purpose

`card-library:search` is the new Card Library query facade. It sits above the older `nexus:index-page` paging call so the renderer can ask for one Card Library search contract while the backend chooses the active search path.

Current behavior:

- Uses authenticated Overwind `/v1/cards/search` for normal results, stable pages, and whole-result facets.
- Hydrates canonical Cards, history, comments, and lineage through Overwind with explicit revision and watermarks.
- Keeps SQLite/Hypercore only as bounded `local-stale` compatibility/offline projection.

Overwind Elasticsearch serves search/sort/facets at a fixed ledger watermark; Redis/Postgres serves hot point hydration. A backend outage never silently promotes SQLite to acknowledged truth.

## Request Shape

Renderer IPC:

```ts
window.electronAPI.cardLibrarySearch({
  coreName: 'card-library',
  query: 'aurelia',
  cursor: 0,
  limit: 120,
  sortBy: 'newest',
  backend: 'auto', // auto | overwind | sqlite | local
  includeFacets: true,
  groupBy: 'source', // none | type | source | tag | grade | schema | validation | mediaKind
  filters: {
    filterTypes: ['image'],
    types: ['Avatar Card'],
    mediaKinds: ['image'],
    sources: ['avatar-builder'],
    tags: ['tarot'],
    grades: ['Legendary'],
    schemas: ['hapa.avatar-card.v1'],
    validationStates: ['valid-foundation'],
    contentProfile: 'complete',
  },
});
```

## Response Shape

The response always includes:

- `items`
- `nextCursor`
- `hasMore`
- `totalLength`
- `facets`
- `groups`
- `groupBy`
- `backend`
- `searchBackend`
- `cacheState`
- `fallbackReason`
- `latencyMs`

`searchBackend=overwind-elasticsearch` is expected while healthy. Offline responses use `searchBackend=sqlite`, `consistency=local-stale`, a stale timestamp/reason, and the bounded fallback policy.

## Debug API

When the opt-in Debug API is running:

```text
GET /v1/ipc/card-library-search?query=aurelia&limit=120&groupBy=source&sources=avatar-builder
```

The route is token-gated and invokes `window.electronAPI.cardLibrarySearch()`.

## Renderer Migration

`src/utils/cardLibrarySearchClient.ts` is the renderer helper. It prefers `cardLibrarySearch` and falls back to `nexusIndexPage` when running against an older preload bridge.

`src/pages/CardLibrary.tsx` now uses that helper for paged load, initial progressive load, head refresh, and request-more paging.
