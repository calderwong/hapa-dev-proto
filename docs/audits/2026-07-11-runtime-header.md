# Runtime Header Restoration Audit

**Date:** July 11, 2026  
**Surface:** Hapa Dev Proto Electron operator shell  
**Implementation status:** Restored and verified in the live Electron renderer

## Outcome

The missing operator header was a rendering failure, not deleted product behavior. Its React children were nested inside a legacy `rux-global-status-bar` host that existed in Electron but had an empty shadow tree. The slotted Hand, live-card controls, account ingress, modes, and readouts consequently measured at zero size.

The source now uses a native React/HTML header with the stable selector `[data-hapa-app-header="true"]`. It restores the operator controls without making their visibility depend on Stencil hydration.

## Pre-fix assessment

**Recorded score: 3/10 — Grade D.**

The visual intent was recognizable, but the most important operator affordances were unavailable in the target Electron runtime. The header also competed with a new 28px system strip because its application subtree still requested a full viewport height. Runtime resilience and verified evidence were the decisive gaps.

Observed pre-fix evidence:

- `rux-global-status-bar` was present, but its shadow root was empty in Electron.
- Header children measured `0 × 0` and were not operable.
- Renderer errors referenced missing Stencil internals including `$hostElement$` and `$instanceValues$`.
- The 28px system strip plus an inner `h-screen` shell created an avoidable overflow condition.
- The Hand, CAM/PHONE ingress, operator mode, runtime readouts, and profile ingress appeared missing together.

## Implemented corrections

- Replaced the header-level Stencil host with native semantic markup at `[data-hapa-app-header="true"]`.
- Restored a two-lane composition: navigation/Phamiliar/Hand/live ingress/profile above; mode/readouts/audio/developer tools/clock below.
- Replaced header-local RUX icons with native React icon components.
- Restored an explicit `/profile` account ingress with avatar, initials, or operator fallback.
- Added named header zones for the Hand, live cards, mode, telemetry, and account ingress.
- Added native button/link semantics, accessible names, switch state, and 38px minimum header controls.
- Reports unavailable NET/SYS/MEM inputs as `N/A` instead of presenting unverified healthy state; Wormhole retains its actual activity state.
- Changed the application shell beneath the 28px status strip to parent-relative `h-full min-h-0` sizing.
- Changed live-card placement to measure `[data-hapa-app-header="true"]` before choosing its top boundary.
- Added responsive overflow handling, reduced-motion behavior, and Hapa Neoblade token-based styling.

## Source-contract evidence

| Contract | Source evidence | Verification state |
| --- | --- | --- |
| Native operator header | `src/components/Layout.tsx` contains `<header data-hapa-app-header="true">` and no `rux-global-status-bar` host | Source inspected |
| Parent-height shell | `src/main.tsx` uses a 28px + `minmax(0,1fr)` grid; `Layout.tsx` uses `h-full min-h-0` | Source inspected |
| Overlay anchoring | `src/contexts/LiveCardsContext.tsx` queries the exact native header selector | Source inspected |
| Header visual contract | `src/styles/hapa-runtime-header.css` defines native two-lane, responsive, focus, and reduced-motion behavior | Source inspected |
| Regression coverage | `tests/runtimeHeaderRestoration.test.mjs` records the static ownership and selector contracts | 3/3 passing; focused related suite 31/31 passing |

## Live Electron evidence

The measurements below were captured after a clean Electron renderer reload at `#/skill-card-forge`.

| Measurement | Acceptance condition | Observed value |
| --- | --- | --- |
| Window viewport | Recorded width × height | `1354 × 830` |
| 28px system strip rect | Visible at the top; approximately 28px high | `x 0, y 0, 1354 × 28`; visible |
| `[data-hapa-app-header="true"]` rect | Non-zero width and height; directly below the strip | `x 256, y 28, 1098 × 146`; bottom `174` |
| `[data-header-zone="hand"]` rect | Non-zero and visible | `563 × 86`; visible |
| `[data-live-card-header-controls="true"]` rect | Non-zero; CAM and PHONE operable | `155 × 38`; CAM `67 × 38`, PHONE `81 × 38` |
| `[data-header-zone="telemetry"]` rect | Non-zero; readouts legible | `327 × 32`; visible |
| `[data-profile-ingress="true"]` rect | Non-zero; opens `/profile` | `42 × 42`; `#/profile` opened and header persisted |
| Application shell overflow | No 28px viewport-height overshoot | Body and viewport both `1354 × 830`; secondary lane `scrollWidth === clientWidth === 1098` |
| Live-card placement | Overlay top is below header bottom | Webcam overlay top `387`; header bottom `174` |
| Renderer console | No header-owned Stencil lifecycle errors | Header contains `0` RUX icons and `0` `rux-global-status-bar` elements; legacy non-header RUX errors remain outside this migration scope |

**Post-fix score and grade:** **9/10 — Grade A.** The header is distinctive, coherent, responsive, operable, and resilient in the target runtime. One point remains for migrating or repairing legacy Stencil surfaces elsewhere in the application; those errors are no longer able to hide the app header.

## Acceptance checklist

- [x] Reload the Electron renderer from a clean app state.
- [x] Confirm the operator header remains visible while navigating from Skill Forge to Operator Profile and back.
- [x] Confirm the Hand, CAM, PHONE, mode switcher, readouts, sound control, developer control, clock, and profile ingress retain native, named interaction semantics.
- [x] Confirm compact-width behavior keeps the active mode label and all readouts/clock visible without secondary-lane overflow.
- [x] Confirm the existing webcam overlay begins below the measured header boundary.
- [ ] Exercise a fresh phone-card summon; placement uses the same verified boundary calculation but was not re-triggered during this audit.
- [x] Run the focused runtime-header regression test and record its result here.

## Residual scope

Legacy AstroUXDS components remain on other Dev Proto surfaces and still use `src/astro/setupAstro.ts`. This restoration isolates the app header from that lifecycle; it is not a whole-application Stencil migration. The NET/SYS/MEM readouts also remain explicitly unavailable until real telemetry wiring exists.

See `docs/RUNTIME_HEALTH_AND_PERFORMANCE.md` for the lasting shell and live-card placement contracts, and `docs/TROUBLESHOOT_STENCIL_REACT.md` for the legacy Stencil failure mode.
