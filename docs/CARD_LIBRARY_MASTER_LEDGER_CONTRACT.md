# Card Library Master Ledger Contract

Status: first implementation slice, 2026-06-28

## Source Inputs

The current Card Library has two important inputs:

- Live dev-proto card-index records from the `card-library` Hypercore, projected into local SQLite and paged through `nexus:index-page`.
- The Hapa Master Card Library artifact from the Card Input Standard app at `/Users/calderwong/Documents/Codex/2026-06-27/can-2/outputs/hapa-card-input-standard-app/data/hapa-master-card-library.json`.

The master artifact generated on 2026-06-28 contains 52,350 master cards, 33,001 media-bearing cards, 2,500 relationship samples, 29 consolidated card types, 189 raw type labels, and 13 source surfaces.

## Envelope Fields

`src/types/masterCardLibrary.ts` defines the read envelope used by dev-proto:

- Identity: `masterCardId`, `stableKey`, `stableKeyDigest`.
- Type and schema: `typeId`, `typeName`, `rawTypeLabels`, `schemaVersions`.
- Discovery facets: `tags`, `sourceGroups`, `sourceRefs`.
- Grading: `qualityGrade`, `qualityRank`, `qualityEvaluation`.
- Validation: `validation.state`, missing fields, warnings.
- Media: image/video/audio/asset counts, weights, primary path, samples.
- Relationships: inbound/outbound counts, relation buckets, relation-class buckets, samples.
- Preservation: `overlays` and `raw` keep source-native fields append-only.

## Dev-Proto Compatibility

`CardIndexEntry` now exposes optional master-ledger facet fields while preserving legacy fields such as `cardId`, `coreName`, `mediaKind`, `thumbnail`, `cardRecord`, and `raw`.

`mapIndexItemsToCardEntries` accepts both:

- Existing card-index records with `cardId`.
- Master-ledger records with `masterCardId` and `title`.

For master records, dev-proto uses `masterCardId` as the local list identity unless a promoted/imported dev-proto `cardId` exists later. That keeps the read model browsable without appending external records to the live `card-library` Hypercore.

## Write Policy

This contract is read-only by default.

- Do not mutate master ledger JSON, external source files, Overwind state, or media paths during browse/search.
- Local edits such as notes, tags, grade overrides, hidden/archive flags, or promotion should be appended as dev-proto overlay records in a later task.
- Promotion into live dev-proto authoring must create an explicit dev-proto card/index record with `sourceRefs` back to the master card.

## Next Implementation Tasks

- Add Overwind health/config detection and backend status fields.
- Add a unified faceted search API over Overwind and local SQLite fallback.
- Extend SQLite projection tables so tags, sources, grades, schemas, and validation state are indexed instead of scanned from JSON.
- Add the sub-second performance harness for 52k and 100k record fixtures.
