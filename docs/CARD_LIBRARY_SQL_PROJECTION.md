# Card Library SQL Projection

The Card Library SQLite projection is a rebuildable local read model. Hypercore/card-index records remain Dev Proto's native authoring records, but after durable acknowledgement Overwind Postgres is subscriber truth for Universal Hapa Cards. Elasticsearch and Redis are rebuildable serving projections; SQLite is a bounded `local-stale` fallback when disconnected, never current acknowledged truth.

## Projection V2

`electron/SqliteAdapter.ts` now stores master-ledger browse fields directly on `cards`:

- `master_card_id`, `stable_key`
- `type_id`, `type_name`
- `quality_grade`, `quality_rank`
- `validation_state`, `schema_primary`
- `image_count`, `video_count`, `audio_count`, `asset_count`
- `inbound_count`, `outbound_count`, `source_ref_count`
- `search_text`

Many-to-many browse values live in side tables:

- `card_facet_values(card_id, facet, value, value_norm)` for type, raw type labels, source groups, source refs, tags, schemas, media kinds, grades, and validation states.
- `card_source_refs(card_id, source_id, local_id, raw_type, path, uri, observed_at)` for source-native provenance pointers.

All structures are created with `IF NOT EXISTS` and are safe to rebuild by replaying Card Library index events.

## Query Behavior

`listIndexPage` uses indexed scalar columns and `EXISTS` checks for:

- card type
- media kind
- source group
- tag
- quality grade
- schema version
- validation state

Legacy feature filters such as sprite-sheet and extracted media markers still read metadata JSON because they are pattern flags rather than stable master-ledger facets.

## Rebuild Path

`reconcileCardLibraryIndexProjection` continues to emit `CARD_CREATED` / `CARD_DELETED` events. During `CARD_CREATED`, the adapter extracts projection fields from payload metadata, upserts the scalar columns, deletes old facet/source-ref rows for that card, and inserts the normalized side-table rows.

Existing databases get the schema migration on startup, but they are not scanned synchronously on launch. Run the Card Library rebuild/import workflow to populate V2 fields for older rows.
