# P2P Transfer Hardening

The P2P manager uses Hypercore/Hyperswarm through Electron IPC. Transfer import/export is intentionally split so the policy can be tested without opening real peers or writing runtime storage.

## Transfer Validation

`electron/p2p-transfer.ts` validates transfer payloads before opening cores:

- payload schema must be `hapa.p2p.transfer.v1`
- items must be `card`, `set`, or `library`
- `coreName` is required
- `coreKey` must be a 64-character hex Hypercore key
- optional discovery keys must also be 64-character hex strings

Invalid items are reported in the import result instead of forcing a partial transfer to fail opaquely.

## Duplicate Handling

Imports dedupe items by type, id, core name, and core key by default. Duplicate items are reported under `skippedDuplicates` and counted in `summary.skippedDuplicates`; the runtime opens/syncs and appends the Card Library index entry only once.

## Cancellation And Cleanup

`importP2PSelectionWithDeps` accepts an optional `signal` and `onProgress` callback for deterministic cancellation tests and future IPC job orchestration. When cancellation is observed:

- the import stops before opening the next core
- already-started syncs are stopped through `stopSyncCore`
- cleanup results are returned under `cleanup.stoppedSyncCores` and `cleanup.errors`

The underlying P2P close paths are:

- `stopSyncCore(name)` destroys the active download range and clears the active flag when available
- `readCore` and `appendToCore` track busy core use and call prune logic after the operation
- open-core pruning skips pinned cores, active downloads, and busy cores

## Operator Feedback

The P2P page shows structured transfer status for export/import:

- phase and status (`running`, `ready`, `partial`, `complete`, `cancelled`, or `error`)
- imported/error/duplicate counts
- top item errors with provider-style runtime guidance for thrown errors
- cleanup details when cancellation stops syncs

Tests use injected runtime dependencies and do not create Hypercore stores, local media, or user data.
