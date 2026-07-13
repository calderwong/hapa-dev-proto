# Dev Proto and Atlas Overwind Card Producer

Dev Proto remains the authoring origin: the `card-library` Hypercore is append-only source truth and local SQLite/Atlas remain projections. Every successful Card Library append is automatically normalized into the SQLite/WAL Overwind origin outbox at `overwind-origin-outbox.sqlite3` beneath the active Hypercore storage directory.

Queued or exported does not mean replicated. Only an authenticated durable response from Overwind `/v1/cards/events/batch` changes an event to acknowledged. Offline attempts remain pending and resume after restart from their origin sequence.

The canonical envelope preserves the complete native record plus `masterCardId`, `stableKey`, `stableKeyDigest`, `cardId`, `coreName`, optional `coreKey`, core position, production lineage, aliases, and source reference. Records without `coreKey` remain valid. Embedded Atlas records use source schema `hapa.atlas.entity.v2` and the same origin sequence/checkpoint contract.

Create, revise, comment, relationship, tombstone, and Atlas-create fixtures validate against Overwind's executable event contract and replay identically through Postgres. If Hypercore commits but spooling fails, the append hook writes `hypercore_append_without_overwind_outbox` into `origin_repairs`; producer health remains failing until backfill resolves it.

This replaces destination-specific Card pushes as the normal replication path. Native identity and custody stay with Dev Proto; Overwind becomes subscriber read truth after durable acknowledgement.

Local overlay records are classified separately from Card creates. They remain replayable local view state and never enter the canonical producer outbox. Live projection and clean replay use the same sequence-aware reducer, so overlay-only, repeated, and out-of-order records cannot erase Card facets, media, relationships, or native fields.
