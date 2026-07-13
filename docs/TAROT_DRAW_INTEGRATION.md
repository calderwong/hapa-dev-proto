# Tarot Draw Integration

## Source Review

Reviewed Hapa Avatar Builder Tarot Draw on 2026-06-28:

- `/Users/calderwong/Desktop/hapa-avatar-builder/src/components/TarotDraw3DView.jsx`
- `/Users/calderwong/Desktop/hapa-avatar-builder/src/components/PhoneCardMobileView.jsx`
- `/Users/calderwong/Desktop/hapa-avatar-builder/server/api.mjs`
- `/Users/calderwong/Desktop/hapa-avatar-builder/scripts/tarot-smoke.cjs`
- `/Users/calderwong/Desktop/hapa-avatar-builder/scripts/phone-card-smoke.cjs`

The source app treats Tarot Draw as a 3D card table with ordinary cards plus two live surfaces:

- Webcam Card: local camera media texture, optional mic waveform, Hapa grade shader, cleanup of streams and render resources.
- Phone Card: QR/session bridge, mobile camera/controller route, pose/tool telemetry, WebRTC stream/data channel, and scene snapshots from desktop back to phone.

## Dev Proto Implementation

This repo now exposes `/tarot-draw` in the existing HashRouter and sidebar. The route adds:

- A Three.js 3D card table under the 2D React UI.
- Tarot card draw, reset, focus, and selected-card overlay spawn controls.
- Webcam Card media lifecycle using `navigator.mediaDevices.getUserMedia`.
- Mic waveform analysis feeding the Webcam Card texture.
- Hapa grade surface toggle for generated card textures and webcam tone.
- Phone Card local controller with clamped 3D pose, laser tag, and tractor toggles.
- Electron Phone Bridge service with Avatar Builder-style `/api/phone-bridge/info`, `/api/phone-bridge/events`, and `/api/phone-bridge/ca.crt` endpoints.
- Standalone mobile `/phone-card` page served by the bridge for phone camera, WebRTC offer/candidate signaling, pose sliders, phone orientation, laser tag, and tractor commands.
- Desktop WebRTC answer path that receives the phone camera stream and maps it onto the 3D Phone Card face.
- Webcam and Phone Cards are owned by the app shell through `LiveCardsProvider`, not by the Tarot route. Their streams, bridge session, overlay snapshots, and hand cards survive navigation away from `/tarot-draw`.
- The global header exposes always-available `CAM` and `PHONE` controls. `CAM` starts or re-summons the Webcam Card, while `PHONE` starts or re-summons the Avatar Builder-style phone bridge when Electron exposes it and falls back to the local Phone Card in browser-only mode.
- Webcam and Phone Cards publish lightweight live-card snapshots into the global DragCanvas layer. Header controls and Tarot route controls can float them into the upper perspective space, `Hand` stores them in the global hand, and ordinary FloatingCard controls can dock them left/right.
- Runtime diagnostics at `window.__HAPA_TAROT_DRAW_DIAGNOSTICS__` and `window.__HAPA_DEBUG_STATE__.tarotDraw`.

The 3D layer is implemented in `src/components/tarot-draw/TarotDraw3DManager.tsx`, DragCanvas live-card rendering is implemented in `src/components/tarot-draw/TarotDrawOverlayLiveCard.tsx`, pure state math lives in `src/utils/tarotDraw.ts`, live-card snapshot state lives in `src/utils/tarotLiveCards.ts`, and the Electron bridge is implemented in `electron/phone-bridge.ts`.

## Phone Bridge Notes

The bridge starts lazily from the Tarot Draw `Bridge` button and uses in-memory, TTL-pruned signaling sessions. It does not persist SDP, ICE candidates, media, or telemetry.

- Desktop API base is loopback HTTP for the renderer.
- Mobile URL prefers a LAN HTTPS origin when OpenSSL certificate generation succeeds.
- The bridge also exposes an HTTP CA download URL so a phone can install/trust the local Hapa CA certificate.
- If HTTPS certificate generation fails or is disabled with `HAPA_PHONE_BRIDGE_HTTPS=0`, the bridge falls back to HTTP. Most mobile browsers block camera/mic on LAN HTTP.
- Override host/ports with `HAPA_PHONE_BRIDGE_HOST`, `HAPA_PHONE_BRIDGE_PUBLIC_HOST`, `HAPA_PHONE_BRIDGE_PORT`, and `HAPA_PHONE_BRIDGE_HTTPS_PORT`.

## Remaining Follow-Ups

- QR rendering in the desktop panel; the current UI shows and copies the mobile URL.
- Desktop-to-phone FPV scene video stream. The current bridge sends scene/tool state over the data channel, but does not stream a desktop camera view back to the phone.
- Optional Hapa transcription endpoint parity for Webcam Card recordings.

## Verification

```bash
npm run typecheck
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/phoneBridge.test.mjs tests/tarotDraw.test.mjs
npx vite --host 127.0.0.1 --port 5174
```

Then open:

```text
http://127.0.0.1:5174/#/tarot-draw
```

The visual smoke can use the diagnostics object to add demo live cards without requesting camera or microphone permissions.
It should also verify that a floated live card appears in `[data-overlay-card-id="tarot-draw-webcam-card"]` or `[data-overlay-card-id="tarot-draw-phone-card"]` above the HUD, and that `hapa-card-hand` can store a live card with `source: "tarot-draw-live"`.
