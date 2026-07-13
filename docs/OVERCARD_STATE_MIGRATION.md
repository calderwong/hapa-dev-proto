# Dev Proto Overcard state migration

## App-private host files

Older Dev Proto releases wrote the shared host event log and snapshot beneath Electron `userData/overcard`. At desktop startup, before starting or attaching to the host, Dev Proto delegates a copy-only migration of that directory to `@hapa/overcard/host`. The canonical destination is `~/.hapa/overcard` unless the host package is explicitly given a different data root.

The migration preserves the legacy directory, records an idempotent receipt, and never replaces a populated canonical event log or snapshot. A conflict or unreadable source fails closed and is reported in startup diagnostics; it must not be hidden by starting a fresh empty host. Host discovery and the renderer-origin policy are also package-owned, so both Dev Proto and Avatar Builder can attach regardless of launch order.

On the first upgrade, launch Dev Proto before Avatar Builder or another host owner. If a live host already owns the canonical root, Dev Proto preserves both roots, pauses its host startup, and asks the operator to close the owner and relaunch. A dead owner's stale discovery record is checked and does not permanently block migration. Once the receipt exists, either app may launch first.

### Renderer fail-closed gate

The main process exposes the completed startup decision through the narrow `overcard:get-startup-status` preload bridge. The renderer configures its Overcard adapter from that decision before mounting `OvercardProvider`. While migration is `target-in-use`, otherwise fails, or host supervision fails, the guarded adapter rejects load, commit, pending retry, and subscription before any HTTP/event-stream activity. The rest of Dev Proto may render, but the Shared Hand cannot read or write the competing canonical host. The error tells the operator to close the current host owner and relaunch Dev Proto. `migrated`, `already-migrated`, and `source-missing` remain normal only after the canonical host is successfully ready.

This file migration is distinct from the record migration below. The former preserves the durable host ledger; the latter translates legacy browser and Formation records into canonical Overcard records.

On the first canonical-host-ready launch, `DevProtoOvercardMigration` reads these legacy sources without deleting or rewriting them:

- `hapa-card-hand`
- `hapa.overlayCards.v1`
- `hapa.menuStacks.v1`
- `hapa.formation-control-plane.v1`
- Electron `formations/control-plane.json` through `formation:get-state`

It saves the original browser strings and Electron control-plane value under `hapa.overcard.migration.hapa-dev-proto-overcard.v1.backup`, then uses `@hapa/overcard/core` migration planning to produce the canonical collection ledger, placement/attachment ledger, and Formations. The bundle SHA-256 and per-target checksums are kept in the receipt. Divergent canonical targets yield `review_required` and no write; a clean plan commits through the shared host and stores the receipt at `hapa.overcard.migration.hapa-dev-proto-overcard.v1.receipt`. A rerun sees that receipt and performs no duplicate work.

Overlay layout, HUD docking, compact/collapsed state, and other renderer-only preferences remain in their legacy keys. They are not shared canonical records. The legacy Hand reads canonical personal-Hand imports and mirrors them locally for one rollback release; only deliberate local Hand actions write back to the canonical ledger.

## Rollback

1. Stop Dev Proto and the canonical Overcard host.
2. Preserve both the shared and app-private host directories before changing either one. The copy migration leaves the original source in place.
3. Restore the four browser keys from the backup record's `values` object.
4. If Electron state needs restoration, write the backup's `electronControlPlane` value through the prior release's formation store. The original `control-plane.json` is otherwise untouched by migration.
5. Restore the canonical host event-log/snapshot pair from its pre-release backup and run the prior package version. Never delete individual append-only events.
6. Retain the backup, receipts, old readers, and compatibility SDK until the migration release gate is accepted.
