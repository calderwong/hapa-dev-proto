# Overcard compatibility shims

Hapa Dev Proto consumes the built `@hapa/overcard` package as the source of truth for shared schemas, reducers, validation, React state, Electron channels, and styles. The following local modules are temporary migration boundaries; they must not acquire new product behavior.

Dev Proto is a reference consumer, not the Universal Overcard source owner. See `UNIVERSAL_OVERCARD_CONSUMER.md` for ownership, migration keys, runtime boundaries, real-consumer E2E, and removal gates.

| Shim | Current purpose | Removal criterion |
| --- | --- | --- |
| `packages/hapa-placement-sdk` | Preserves the legacy `hapa.placement-sdk.v1` import surface while delegating validation and negotiation to `@hapa/overcard/core`. | No external or in-repository consumer imports the legacy package; canonical conformance tests pass in Dev Proto and Avatar Builder; one rollback-capable release has shipped. |
| `src/placement/contracts.ts` | Keeps the existing Dev Proto v1 placement types readable during record migration. | All stored v1 records have an idempotent canonical migration receipt and all production imports use `@hapa/overcard/core`. |
| `src/placement/services.ts` and `src/placement/runtime.ts` | Adapts native v1 records to canonical `ProcessDefinition`, `RuntimeContext`, and `ExecutionEvent` contracts while canonical ledgers and policy decisions replace remaining local mutations. | Persisted v1 records are migrated, placement/responsibility operations go through the canonical host, authorization tests pass, and no production import remains. |
| `src/contexts/HandContext.tsx` | Rollback mirror and adapter for legacy DragCanvas/snap-zone records. It is not allowed to present, collapse, float, or lay out the visible Hand. | DragCanvas consumes canonical pickup/placement directly and the one-release rollback mirror is retired. |
| `src/components/cards/CardHand.tsx` | Quarantined legacy presenter retained temporarily as rollback evidence; it has no production import or mount. | The Header/floating visual regression and rollback drill pass, then this unused file and its presentation-only tests are deleted. |

## Presentation convergence status (2026-07-11)

The visible runtime Header now mounts `src/overcard/DevProtoHeaderHand.tsx`, which is a thin adapter around package-owned `OvercardHand` and `OvercardConnectionStatus`. Dock/minify/manager/float/geometry/recovery behavior therefore ships from the same `/Users/calderwong/Desktop/hapa-overcard` build used by Hapa Avatar Builder. Dev Proto retains only native entity rendering and route callbacks. Forge navigation locking no longer disables Hand access.

## Guardrails

- Add shared behavior only in `/Users/calderwong/Desktop/hapa-overcard`.
- Electron host startup may retain a thin Dev Proto configuration facade, but server, repository, CORS/origin policy, discovery, probing, and legacy host-file migration must come from `@hapa/overcard/host`.
- Build the canonical package before Dev Proto typechecking or bundling (`npm run overcard:build`). Place the canonical Overcard checkout at `../hapa-overcard`, which is also the npm source dependency path. Install that checkout’s dependencies before building. Packaged releases use the separately pinned artifact in `overcard-release.lock.json`.
- Import browser code from `@hapa/overcard/core`, `@hapa/overcard/react`, or `@hapa/overcard/host/client`; never import the Node host server into the renderer.
- Keep discovery separate from authorization. A compatible node or advertised slot is not automatically trusted or authorized.
- Remove a shim only after the listed criteria are recorded on the implementation board with verification evidence.
