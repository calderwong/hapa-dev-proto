# Hapa Formation Control Plane

The Formation Control Plane makes Hand, Deck, card/avatar placement, semantic roles, and process responsibility portable across Hapa surfaces. The operator workspace is `/formations`; Hell Week exposes its Manager binding on `/pipeline`; Nexus exposes capability-driven actions and one-way saved-map promotion.

## Safety invariant

Visual placement never grants execution authority. A process binding is staged, previewed, explicitly activated, pausable, replaceable, revocable, revision-linked, and least-privilege. Missing runtime identity, personality, capability, provider, model, or node availability produces a degraded preview. It never silently impersonates the visual avatar.

## Storage and interoperability

- Renderer compatibility cache: `localStorage["hapa.formation-control-plane.v1"]`.
- Canonical desktop state: Electron user-data `formations/control-plane.json`.
- Append-only mutation evidence: Electron user-data `formations/events.ndjson`.
- Execution provenance: Electron user-data `telemetry/execution/events.ndjson`.
- Canonical package: `@hapa/overcard`; `packages/hapa-placement-sdk` is a temporary compatibility facade only.
- Token-gated loopback API: `GET/POST /v1/formations/state`; `GET /v1/formations/capabilities` returns the canonical capability envelope directly.
- Desktop IPC: `formation:get-state`, `formation:put-state`, `formation:get-capabilities`, `formation:list-execution-events`.
- Authenticated next-run bridge: `GET/POST /v1/hell-week/run-context`, `POST /v1/hell-week/binding-control`.

Formation semantic state is shared. Viewport, camera, HUD, and personal layout preferences remain renderer-local unless an operator explicitly includes them. Secrets are references only and are rejected from Formation, board, sync, and execution telemetry payloads.

Renderer and Electron execution use the same canonical `hapa.runtime-context.v1`; append-only provenance uses `hapa.execution-event.v1`. See `OVERCARD_RUNTIME_BOUNDARIES.md` for field ownership and compatibility retirement gates.

## Process adapters

Hell Week declares Manager, Context, Card Author, Media, Reviewer, Policy, and Output sockets. Chat declares a Responder socket and migrates the active Phamiliar into the same runtime resolver while preserving its provider, model, system prompt, and append prompt.

## P2P

Formation sync uses signed addressed envelopes and signed receipts. Modes are copy, move, and read-only subscription. A move permits sender deletion only after an accepted receipt. The protocol handles partial dependency availability with resume tokens, revision conflicts, tampering, trust, expiry, and private-layout stripping. Discovery never equals authorization.

## Recovery and accessibility

Internal cards use the pointer placement protocol; native drag is reserved for external files. Snap commits are accepted/rejected transactions. Full targets, exceptions, and incompatible slots preserve the source. Cards support keyboard selection/movement/return, Escape cancellation, undo, Recover All, viewport clamping, touch targets, screen-reader status announcements, and reduced-motion placement.

## Verification

Run `npm run typecheck`, `npx tsc -p electron/tsconfig.json`, and `npm test`. Human review paths cover Deck/Formation authoring, lasso/group/roles, Red-on-Hell-Week staged activation, Nexus actions and saved-map promotion, cross-app deep links, and Responsibility I/O provenance.
