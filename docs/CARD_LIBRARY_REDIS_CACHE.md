# Card Library Redis Hot Cache

Redis is an Overwind hot-cache layer for Card Library pages, facets, grouped browse buckets, and compact media manifests. It is not a source of truth.

## Key Shape

`electron/card-library-redis-cache.ts` builds deterministic keys:

```text
hapa:card-library:<backendVersion>:<scope>:<invalidationToken>:<queryHash>
```

Scopes:

- `page`
- `facets`
- `groups`
- `media-manifest`

The invalidation token includes:

- backend/index version
- source artifact digest
- user overlay version
- Overwind outbox sequence

## TTL Policy

Default TTLs:

- Hot page: `120s`
- Hot facets: `300s`
- Hot groups: `180s`
- Hot media manifest: `900s`
- Fallback state: `15s`

## Media Manifest Rule

Cache compact manifests only:

- IDs and title
- media kind
- thumbnail/path pointers
- up to eight source refs
- media counts

Do not cache video/image/audio bytes in Redis. Secret-like paths are redacted before manifest caching.

## Invalidation

Invalidate page/facet/group/media-manifest keys when any of these change:

- projection import source digest
- local overlay version
- Overwind outbox sequence
- backend mapping/cache version

The UI should continue to show `cacheState` as hot/warm/cold/fallback from the search response.
