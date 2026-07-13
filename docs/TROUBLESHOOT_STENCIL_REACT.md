# Stencil + React Initialization Problem (Legacy Surfaces)

## Date: 2025-12-03

## The Problem
legacy AstroUXDS compatibility components (new work: Hapa Neoblade) (built with Stencil.js) fail with:
```
TypeError: Cannot read properties of undefined (reading '$instanceValues$')
```

This happens when React renders components that contain `<rux-icon>`, `<rux-global-status-bar>`, etc.

## Key Observations

1. **The error happens AFTER components render** - We can see `class="hydrated"` on elements in the console, meaning Stencil thinks they rendered successfully
2. **It's a getter access error** - `RuxIcon.get [as icon]` suggests it's triggered when accessing a prop
3. **Multiple components affected** - rux-icon, rux-option, rux-button all fail
4. **The icons path IS set correctly** - `/icons/` is configured in index.html

## What We've Tried (Unsuccessfully)

1. **Waiting for defineCustomElements()** - Didn't help
2. **Adding delays (50ms, 100ms)** - Didn't help  
3. **Waiting for customElements.get()** - Element is registered but still fails
4. **Checking for Stencil internals ($hostElement$)** - Didn't help
5. **Setting RUX_ICONS_PATH in index.html** - Icons path is fine, rendering is the issue

## Root Cause Hypothesis

The Stencil lazy-loader registers the custom element immediately, but the actual component implementation is loaded asynchronously. When React renders immediately after registration:

1. Custom element is in registry ✓
2. Element is created in DOM ✓
3. Stencil's "hydration" starts ✓
4. But internal state (`$instanceValues$`) isn't initialized yet ✗
5. A getter/setter access triggers before initialization ✗

## Potential Solutions to Explore

### 1. Use the ESM Bundle Instead of Lazy Loader
Instead of:
```js
import { defineCustomElements } from '@astrouxds/astro-web-components/loader';
```
Try:
```js
// Direct ESM import that includes all components
import '@astrouxds/astro-web-components';
```

### 2. Disable React StrictMode (Temporary Test)
StrictMode intentionally double-renders - this might trigger the race condition:
```jsx
// Test without StrictMode
createRoot(document.getElementById('root')!).render(<App />);
```

### 3. Create a Wrapper Component
Delay rendering children until Stencil is truly ready:
```jsx
function StencilReady({ children }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Check on next tick after mount
    requestIdleCallback(() => setReady(true));
  }, []);
  return ready ? children : <LoadingScreen />;
}
```

### 4. Use @stencil/react-output-target
Stencil has an official React wrapper generator:
https://stenciljs.com/docs/react

This creates proper React components that handle the lifecycle correctly.

### 5. Pre-render a Hidden Instance
Force Stencil to fully load by rendering hidden components first:
```jsx
// In App.tsx, render hidden instances to "warm up" Stencil
<div style={{ display: 'none' }}>
  <rux-icon icon="check"></rux-icon>
</div>
```

### 6. Use Vite's optimizeDeps.include
Force Vite to pre-bundle the entire Stencil package:
```js
optimizeDeps: {
  include: [
    '@astrouxds/astro-web-components',
    '@astrouxds/astro-web-components/loader'
  ]
}
```

### 7. Check for Existing Solutions
- Look at astro-uxds GitHub issues
- Check Stencil + Vite + React combinations
- See if there's a known workaround

## Current Baseline (June 5, 2026)

Astro registration is now centralized in `src/astro/setupAstro.ts` and called from `src/main.tsx` before React mounts:

```ts
await setupAstro();
createRoot(document.getElementById('root')!).render(...);
```

`index.html` only seeds `window.RUX_ICONS_PATH = '/icons/'`; it no longer imports directly from `/node_modules`.

This establishes:
1. defineCustomElements runs BEFORE any React code
2. The loader is bundled through Vite rather than an HTML `/node_modules` path
3. `window.__HAPA_ASTRO_UXDS__` records expected registered elements and missing elements for smoke tests
4. React starts only after the registration result is recorded

Registration is necessary for remaining legacy surfaces, but it is not proof that a custom element rendered correctly. In Electron, a registered or `hydrated` host can still have an empty shadow root and zero-size slotted children.

## Runtime Header Containment (July 11, 2026)

The app header exposed the failure mode directly: Electron created the `rux-global-status-bar` host, but its shadow content was empty and the controls placed inside it measured `0 × 0`. The renderer also reported Stencil internal-state errors involving `$hostElement$` and `$instanceValues$`. The header therefore appeared to have been removed even though its React children were still present in source.

The runtime header is now native React/HTML at `[data-hapa-app-header="true"]`. It no longer depends on `rux-global-status-bar` or header-local `rux-icon` elements. This keeps the active Hand, CAM/PHONE ingress, operator mode, readouts, clock, and `/profile` ingress available even when a legacy Stencil component elsewhere fails to hydrate.

Do not replace this header with a Stencil global-status host as a styling shortcut. If the header contract changes:

1. Preserve or deliberately migrate `[data-hapa-app-header="true"]`.
2. Update the live-card anchor query in `src/contexts/LiveCardsContext.tsx` in the same change.
3. Keep the shell beneath the 28px system strip parent-sized with `h-full min-h-0`; do not restore `h-screen` inside that row.
4. Verify the Hand, live-card controls, telemetry/readouts, and profile ingress all have non-zero geometry in Electron.

When diagnosing a remaining AstroUXDS surface, check custom-element registration, shadow-root content, and rendered geometry separately. `customElements.get(...)` or a `hydrated` class confirms registration/lifecycle progress only; neither proves usable pixels are on screen.

## Next Steps

1. ✅ Solution #1 attempted - ESM bundle via loader
2. ✅ Solution #2 attempted - disabled StrictMode  
3. ✅ Solution #5 attempted - hidden warmup elements
4. ✅ Solution #8 replaced - app now uses the Vite-bundled `setupAstro()` path instead of an `index.html` loader import
5. ✅ The runtime header is contained as native React/HTML and no longer relies on Stencil hydration
6. Long-term: consider official React wrappers if Astro publishes a maintained wrapper package compatible with this app

## Notes for Future Reference

This problem occurs when combining:
- Stencil.js web components (lazy-loaded)
- React 18 with StrictMode (double-renders)
- Vite dev server (HMR might also trigger)

The timing between "custom element registered" and "component fully initialized" is the critical gap.

For the current runtime-header ownership, shell-height, and overlay-placement contracts, see `docs/RUNTIME_HEALTH_AND_PERFORMANCE.md`.
