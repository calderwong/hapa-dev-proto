# Card Library Local Overlay Policy

Card Library edits never mutate external master-ledger files or Overwind canonical records. User edits are append-only dev-proto records that can be replayed after a projection rebuild or source reimport.

## Overlay Records

`card-library:local-overlay-save` appends a `card-library-local-overlay` record to the `card-library` Hypercore.

Overlay records can contain:

- tag additions and removals
- local notes
- hidden/archive flags
- grade overrides with original grade, original quality evaluation, actor, time, and reason
- source refs back to the master/source record

Every overlay includes this write boundary:

- `mutatesDevProtoOverlay: true`
- `mutatesMasterLedger: false`
- `mutatesOverwindCanonical: false`
- `replayableFromAppendLog: true`

## Batch Edits

`card-library:local-overlay-plan` creates a batch plan without hydrating the entire library.

- ID selections are chunked, defaulting to 250 cards per chunk.
- Query selections keep the original search payload and use a paged search-facade cursor strategy.
- Batch plans report `hydratesFullLibrary: false`.

## Promotion

`card-library:promote-master-card` appends a dev-proto `card-index` record. Promotion preserves:

- `masterCardId`
- `stableKey`
- source groups and source refs
- tags, schema versions, quality grade/rank, and original quality evaluation
- a `hapa-master-card-library` source ref back to the promoted master card

The promotion record creates a local authoring surface only. It does not alter master-ledger artifacts, Postgres, Elasticsearch, or Redis canonical state.

## Renderer Behavior

The Card Library inspector exposes:

- `Edit Tags / Notes` for editable local/promoted cards, saving a local overlay.
- `Promote / Import` for read-only external master-ledger cards, with a confirmation step.
- `Queue Follow-up`, which copies a follow-up summary and stores it as a local note when the card is editable.
