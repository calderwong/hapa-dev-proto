# Card Library Elasticsearch Relevance

The Elasticsearch layer is the released Overwind search/sort/facet serving projection for Card Library. It is rebuildable and never outranks the immutable Postgres Card ledger.

## Version

Current mapping version:

```text
hapa-card-library-v1
```

Search results return IDs, scores, matched fields/highlights, backend latency, source pointers, and a ledger watermark. Normal Card detail hydration comes from Overwind Redis/Postgres. Local SQLite hydration is allowed only as explicit bounded `local-stale` fallback.

## Indexed Fields

`electron/card-library-elasticsearch.ts` defines the mapping and document projector for:

- IDs: `id`, `masterCardId`, `stableKey`
- text: `title`, `searchText`
- facets: `typeId`, `typeName`, `sourceGroups`, `tags`, `schemaVersions`, `qualityGrade`, `validationState`, `mediaKind`, `relationshipClasses`
- provenance: nested `sourceRefs`
- ranking: `qualityRank`, `updatedAt`
- media stats: `mediaCounts.*`
- relationship stats: `relationshipCounts.*`
- paths: primary/source media paths as keywords

## Query Shape

The query builder weights:

- `title^5`
- `typeName^3`
- `tags^3`
- `sourceGroups^2`
- `qualityGrade^2`
- `schemaVersions^2`
- `searchText`, paths, and source local IDs

Facet filters use keyword `terms` filters. Sort modes mirror the Card Library UI: newest, oldest, name A-Z/Z-A, quality high/low.

## Fallback

When Elasticsearch is unavailable, Overwind explicitly falls back to Postgres or Dev Proto reports a bounded `local-stale` SQLite projection. The response preserves the same envelope, names the backend, consistency, watermark, and `fallbackReason`, and never claims SQLite is acknowledged truth.

## Reindex contract

1. Build documents from the SQLite projection or Overwind Postgres projection with `projectCardLibraryElasticsearchDocument`.
2. Index into the versioned alias for `hapa-card-library-v1`.
3. Warm representative queries for Avatar, Tarot, Protocol, Media, Skill, Song, Scene, and Schema cards.
4. The search facade queries Elasticsearch only when its projection watermark is current; otherwise Overwind falls back explicitly to Postgres.
5. Hydrate result IDs from Redis/Postgres before returning UI rows; use SQLite only in labeled offline mode.
