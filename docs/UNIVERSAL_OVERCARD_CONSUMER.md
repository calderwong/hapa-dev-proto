# Dev Proto as Universal Overcard reference consumer

Hapa Dev Proto is the reference consumer and process host for Universal Overcard; it is not the universal source owner. Shared schemas, reducers, policy, persistence, sync, Hand/slot/spatial React behavior, host transport, testing, and install/release tooling belong to `/Users/calderwong/Desktop/hapa-overcard` and ship as `@hapa/overcard`. Hapa Avatar Builder is the first independent consumer.

Dev Proto owns native CSS/Three/Nexus projections, process definitions/adapters, signed P2P transport, Hell Week execution, and app-specific resolvers. New shared behavior must never enter legacy placement or Hand modules.

## Canonical consumption

- `src/main.tsx` mounts the package provider, migration, shared telemetry badge, and app.
- Electron delegates host supervision, loopback-origin admission, discovery, and durable storage to `@hapa/overcard/host`; it does not run a Dev-Proto-specific server implementation.
- `src/overcard/canonicalAdapter.ts` is a thin host client factory.
- `src/overcard/DevProtoHeaderHand.tsx` mounts the package-owned dock, manager, floating widget, and compact connection presenter; its only local behavior is route mapping.
- `src/overcard/renderers.tsx` preserves Dev Proto native card/avatar faces without owning Hand layout or mutation.
- `src/overcard/devProtoMigration.tsx` performs one idempotent browser/Electron conversion with backup and receipt.
- `electron/formation-capabilities.ts` projects one capability envelope across IPC, HTTP, and signed P2P.
- `electron/hell-week-run-context.ts` consumes a reference-only frozen RuntimeContext for the next run.
- `electron/execution-telemetry.ts` emits canonical redacted ExecutionEvents.

Cross-app adoption is proven by `/Users/calderwong/Desktop/hapa-overcard/test/two-app-consumers.test.mjs`, importing the real Builder and Dev Proto factories against one file-backed host. In-memory adapters prove component contracts only; they do not prove cross-app adoption.

## Legacy state and receipts

Migration reads without deleting: `hapa-card-hand`, `hapa.overlayCards.v1`, `hapa.menuStacks.v1`, `hapa.formation-control-plane.v1`, and Electron `formations/control-plane.json`.

It writes backup `hapa.overcard.migration.hapa-dev-proto-overcard.v1.backup` and receipt `hapa.overcard.migration.hapa-dev-proto-overcard.v1.receipt`. Invalid, lossy, or conflicting records require review. Rollback restores legacy values and retains readers for one release.

## Compatibility shims and removal

Temporary shims are `packages/hapa-placement-sdk`, `src/placement/contracts.ts`, `src/placement/services.ts`, `src/placement/runtime.ts`, `src/contexts/HandContext.tsx`, and the legacy bridge/rollback files listed in `OVERCARD_COMPATIBILITY_SHIMS.md`. They receive no new behavior. `src/components/cards/CardHand.tsx` has no production import: the visible Header presenter now comes only from `@hapa/overcard` and remains usable while Forge navigation is locked.

Remove one only after all stored v1 records have immutable receipts; production imports use package subpaths; operations use the canonical host; real Builder+Dev E2E, accessibility, security, and rollback canaries pass; no external importer remains; and one rollback-capable release has shipped. Removal is a separately recorded board event.

## Runtime and authority

Formation/Attachment placement is visual/context state. Authority compiles at run start from binding, operator, process, runtime, trusted-card constraints, leases, budgets, secret-ref schemes, and human gates. Red on Hell Week uses bounded Red references while executable runtime stays explicit; missing/revoked/degraded context falls back to process defaults. Discovery and signed P2P presence never imply trust or authorization.

## Shared desktop host startup

After the one-time private-ledger cutover, the first Hapa desktop app to launch owns the loopback host; later apps attach to that same compatible process. The canonical supervisor owns the supported local-renderer origin policy, so normal launch order does not decide whether Dev Proto or Avatar Builder can read the shared Hand. Dev Proto supplies only its current renderer origin and never carries a second allowlist or server implementation.

Before host supervision, Dev Proto asks the canonical package to copy any legacy app-private host data from Electron `userData/overcard` into the shared `~/.hapa/overcard` root. The source is retained, a receipt makes the copy idempotent, and an existing shared target is never overwritten. For the first upgrade only, launch Dev Proto before another Hapa app creates or owns the canonical host. If another live owner wins, Dev Proto pauses host startup with an actionable error; close that owner and retry. Stale discovery from a dead owner does not block the copy. This host-file cutover is separate from the browser/Electron state conversion described above.

“Paused” is enforced across the process boundary: Electron exposes a narrow startup-status IPC value, and the renderer's guarded adapter rejects reads, writes, retries, and subscriptions without touching the network until migration and canonical host startup both succeed. This prevents the renderer from bypassing the migration decision by connecting directly to another app's host on port 8794.

## Verification

```sh
cd /Users/calderwong/Desktop/hapa-overcard && npm test
cd /Users/calderwong/Desktop/hapa-dev-proto && npx tsc -b
cd /Users/calderwong/Desktop/hapa-dev-proto && node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/canonicalOvercardConsumption.test.mjs tests/devProtoOvercardStartupGuard.test.mjs tests/overcardHostLifecycle.test.mjs tests/formationCapabilities.test.mjs tests/hellWeekRunContext.test.mjs tests/placementAccessibility.test.mjs
npm --prefix /Users/calderwong/Desktop/hapa-overcard exec -- tsx --test /Users/calderwong/Desktop/hapa-dev-proto/tests/devProtoOvercardMigration.test.ts
```

For presentation convergence specifically, run `npx tsc -b` and `node --test tests/runtimeHeaderRestoration.test.mjs tests/overcardPresentationParity.test.mjs`. Builder and Dev Proto must pin the same promoted artifact/checksum before release. Dock/float preference is local to each surface/operator, while semantic Hand, held entity, CollectionLedger, pending/conflict, and host state remain canonical.
