# Persistence Projection Parity

This note records the current write-path parity between append-only Hypercore records, the local SQLite projection, and operator/board evidence. Hypercore remains the durable source of truth; SQLite is a derived local index.

## Top Write Paths

| Write path | Hypercore append | SQLite projection event | Board/provenance evidence |
| --- | --- | --- | --- |
| Card Library index entry | `appendToCore('card-library', card-index)` from pipeline, P2P import, repair, and media flows | `CARD_CREATED` or `CARD_DELETED` from `electron/p2p.ts`; `electron/card-library-index-rebuild.ts` can replay the append log | Board evidence is recorded by the owning maintenance task, not by ordinary user card writes. Card metadata keeps run/source fields where the writer provides them. |
| Card Library rebuild | Reads `card-library`; does not append by default | Replays `CARD_CREATED` / `CARD_DELETED` into SQLite with a checkpoint | Debug API/preload calls return summary counts; board evidence is appended only by operators when this is part of a board task. |
| Wiki entry generation | `appendToCore('wormhole-wiki-entries', wiki-entry)` from `wormhole-run-wiki-update` | `WIKI_NODE_CREATED` via `normalizeWikiAppendProjectionEvent` at the append layer | Source card id and creation timestamp are preserved in the wiki node payload. |
| Wiki term metadata | `p2pAppend({ name: 'wormhole-wiki-entries', data: wiki-term-meta })` from the Wiki page | `WIKI_NODE_CREATED` with summary, related nodes, and `replaceRelatedEdges` via the append layer | Updated timestamp, slug, and related terms remain in the source Hypercore record; board evidence remains task-scoped. |
| Card delete/tombstone | Card core and `card-library` tombstone records where the caller writes both | `CARD_DELETED` when the card-library tombstone reaches `appendToCore` | Asset deletion is explicit and separate; board/provenance is recorded by maintenance tasks when run. |
| Generated pipeline/card finalization | Card-specific core records plus `card-library` index entries | Existing pipeline fast-path emits card events; append-layer card-library projection provides the recovery path and is idempotent at the SQLite card id | Run id, parent id, media fields, and metadata travel with card/index records when present. |
| P2P transfer import | Validated transfer records append card-library index entries and open remote card cores | Card-library appends project into SQLite; transfer policy tests use injected deps only | Transfer UI surfaces counts, duplicate skips, cancellation cleanup, and validation errors. |

## Current Fix

`electron/persistence-append-projection.ts` now owns the pure wiki append projection router. `electron/p2p.ts` calls it after a successful append, then applies the resulting `WIKI_NODE_CREATED` event only when the local SQLite adapter is ready. Projection failures are intentionally non-fatal so a Hypercore append cannot be rolled back by a derived-index failure.

Regression coverage lives in `tests/persistenceAppendProjection.test.mjs`. It verifies JSON/object parsing, wrong-core rejection, `wiki-entry` projection, and `wiki-term-meta` projection with related nodes. The test imports only pure modules and does not create card libraries, model paths, media, Hypercore stores, peers, or user data.

## Migration And Backfill Strategy

No existing records are migrated automatically. Backfills must be explicit, operator-invoked, and dry-run friendly.

1. Use the existing Card Library rebuild handler for `card-library`: `persistence:rebuild-card-library-index` resets or advances its checkpoint and replays the append log into SQLite.
2. For existing wiki records, add a future rebuild command that reads `wormhole-wiki-entries`, passes each block through `normalizeWikiAppendProjectionEvent`, reports planned `WIKI_NODE_CREATED` counts, and only applies events after an explicit operator action.
3. Keep source Hypercore blocks immutable. Rebuilds should only update SQLite projection tables and checkpoint metadata.
4. Capture before/after persistence stats and append board evidence when a rebuild is part of a Kanban task.
5. Tests for rebuilds should use temp fixtures or injected readers/adapters only.
