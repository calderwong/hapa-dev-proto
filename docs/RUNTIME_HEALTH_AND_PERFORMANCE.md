# Runtime Health and Performance

Hapa Dev Proto reports two distinct local services in its top status strip:

- **Telemetry Node** — ecosystem discovery and monitoring at `http://127.0.0.1:8730`.
- **Overcard Host** — shared Hand, Placement, Formation, and responsibility state at `http://127.0.0.1:8794`.

Do not interpret an Overcard transport failure as a Telemetry Node outage. The renderer asks Electron for one targeted health probe per service every 15 seconds while the window is visible; it does not poll the full Master snapshot.

## Runtime header contract

The operator header is native React/HTML and is identified by the exact selector `[data-hapa-app-header="true"]`. It deliberately does not use `rux-global-status-bar`. A legacy Stencil host can be registered and marked hydrated in Electron while its shadow root is empty, which previously collapsed the Hand, live-card controls, mode controls, runtime readouts, and account ingress to zero-size content.

The header has two lanes:

- The primary lane owns navigation, the Phamiliar, the active Hand, CAM/PHONE live-card ingress, and the `/profile` account ingress.
- The secondary lane owns operator mode, truth-safe NET/WH/SYS/MEM readouts, sound, developer tools, and the local clock.

Keep header controls native and preserve the selector unless every consumer and its contract test is migrated in the same change. Legacy AstroUXDS components may still exist on other surfaces; their registration is not a dependency of this header.

The 28px system status strip and the application are separate rows of `data-hapa-runtime-shell="true"`. The application subtree must fill the second row with parent-relative height (`h-full min-h-0`), not viewport height (`h-screen`). Otherwise the 28px strip is added on top of a full viewport and causes overflow, scrolling, and apparent header displacement.

Live cards anchor below the measured bottom edge of `[data-hapa-app-header="true"]`. `LiveCardsContext` is the owner of that placement calculation. A change to header height or composition must retain measurable header geometry and verify that webcam and phone overlays open below it rather than overlapping operator controls.

## Overcard lifecycle

Dev Proto starts or reuses the loopback Overcard Host before creating the renderer window. Embedded state is kept under Electron `userData/overcard` as an append-only event log plus verified snapshot. The host remains loopback-only and its CORS allowlist is limited to the active renderer origin and packaged Electron's null origin.

If port `8794` already exposes a compatible `hapa.overcard.v1` host, Dev Proto reuses it. A different or unhealthy listener is an explicit startup error rather than an excuse to bind another port silently.

## Dev-process lifecycle

`npm run dev` supervises Vite and Electron as one unit. A second launch focuses the existing window. Electron must not call `app.relaunch()` from the `second-instance` event: doing so detaches the replacement from the supervisor, then the supervisor stops Vite when the original Electron exits.

If a terminal disappears unexpectedly, stdout/stderr `EIO`, `EBADF`, and `EPIPE` errors are consumed and console output is silenced. Non-stdio fatal diagnostics use the bounded local file `userData/hapa-main-process-errors.ndjson`; the fatal handler never logs back into a failed terminal stream.

## Startup performance policy

Expensive full projections are opt-in:

- `HAPA_STARTUP_ATLAS_OVERWIND_SYNC=1` enables startup Atlas Overwind sync/rebuild.
- `HAPA_STARTUP_ATLAS_RECONCILE=1` enables startup local Atlas reconciliation.
- `HAPA_STARTUP_CARD_LIBRARY_RECONCILE=1` enables startup Card Library projection reconciliation.

Without these flags, operators run the explicit Atlas/Card Library actions after the app becomes interactive. If a previous Atlas Overwind rebuild stopped midway, startup discards the unacknowledged partial projection and labels it `local-stale`; it never presents partial rows as acknowledged truth.

## Skill Forge review surface

Completed all-card runs can contain 412 cards and 1,648 images. The review surface keeps the canonical totals but filters and pages previews at 36 cards per page. Thumbnail images are lazy-loaded and asynchronously decoded. Only the active card's four visual roles are shown in the inspector.

## Quick verification

1. `GET http://127.0.0.1:8730/health` should report the Telemetry Node healthy.
2. `GET http://127.0.0.1:8794/health` should report protocol `hapa.overcard.v1`.
3. The 28px status strip should label the two services separately, and the native operator header immediately below it should remain visible.
4. `[data-hapa-app-header="true"]`, `[data-header-zone="hand"]`, `[data-live-card-header-controls="true"]`, and `[data-profile-ingress="true"]` should all have non-zero geometry.
5. Webcam and phone overlays should open below the operator header.
6. The Electron main process should settle near idle after startup; it must not remain near one full CPU core.
7. Skill Forge should mount no more than 36 preview cards at once.
