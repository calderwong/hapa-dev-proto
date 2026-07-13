# Canonical Overcard runtime boundaries

Hapa Dev Proto uses `@hapa/overcard` as the schema and validation owner at every renderer, Electron, HTTP, and P2P boundary. Consumer files may adapt native records and process behavior, but they must not define competing portable contracts.

## RuntimeContext

`src/placement/runtime.ts` resolves native v1 avatar, binding, Deck, and formation inputs into one immutable `hapa.runtime-context.v1` value. `electron/pipeline-execution-context.ts` validates that same value with `validateRuntimeContext` before Hell Week sees it. There is no Electron-only execution-context schema.

The snapshot pins the process/version, Formation and binding revisions, principal, role, context and collection references, memory scopes, provider/model, tool references, effective permissions, source revisions, budget, fallback, resolution time, and trace ID. Personality guidance is a run-scoped JSON setting; it is never copied into telemetry. Credential-shaped settings fail closed and credentials remain opaque `secretRefs`.

Without an active binding, Hell Week keeps its existing Leo/Thor/provider defaults. A missing, unavailable, revoked, or invalid principal does not silently become executable authority.

Builder may stage an authenticated next-run snapshot through `POST /v1/hell-week/run-context`. Dev Proto stores it under Electron user-data `overcard/hell-week/run-inbox.json`, appends reference-only lifecycle evidence, and consumes it exactly once when a pipeline begins without an explicit context. `POST /v1/hell-week/binding-control` makes pause/revoke/remove restore defaults for the next run; a consumed current-run snapshot stays immutable, with pause interpreted as `pause-at-checkpoint`.

## ExecutionEvent

`hapa.execution-event.v1` is owned and exported by `@hapa/overcard/core`. Pipeline events are validated with `validateExecutionEvent`, written append-only to `telemetry/execution/events.ndjson`, and contain references and bounded metadata only. Raw prompts, content, paths, credentials, and unknown fields are rejected. Every event links `runId`, `bindingId`, `contextSnapshotId`, and `traceId`.

## Capability negotiation

`electron/formation-capabilities.ts` defines one canonical `hapa.overcard-capabilities.v1` envelope. Exactly that envelope is returned by:

- Electron `formation:get-capabilities`;
- authenticated loopback `GET /v1/formations/capabilities`;
- signed `hapa.p2p.presence.v2` as `overcardCapabilities`.

Discovery reports installed/running/compatible separately from trusted/authorized. The static local envelope intentionally reports `trusted:false` and `authorized:false`; explicit node-matched grants remain mandatory.

## Process, deep-link, and P2P adapters

Hell Week and Chat retain small native adapter labels for compatibility, but each exposes a canonical `ProcessDefinition` as `adapter.definition`. Formation surface projections accept canonical `Formation` records while the documented v1 reader remains during migration. Signed Formation transfers validate canonical v2 Formations and Decks when received, preserve v1 transfer compatibility for the rollback window, strip private layout by default, reject secret material, and permit sender deletion for move only after an accepted signed receipt.

## Verification and retirement

Run the canonical package suite, Dev Proto renderer and Electron typechecks, the focused runtime/capability/P2P tests, and the full Dev Proto test suite. Do not delete `src/placement/contracts.ts` or the v1 state readers until persisted-record migration, cross-host parity, and one rollback-capable release are recorded Done on the Overwatch board.
