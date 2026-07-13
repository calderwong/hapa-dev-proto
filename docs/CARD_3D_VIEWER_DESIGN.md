# Card 3D Viewer - Feature Design Document

## Vision Statement
A mesmerizing 3D card visualization system that transforms the card library into an explorable universe. Cards exist as holographic entities in space, connected by neon energy lines showing their relationships. The viewer simplifies complexity through spatial organization while maximizing the "wow factor" of each card's media and metadata.

---

## Core Philosophy

### Hapa Neoblade Alignment
- **Atmospheric**: Deep space environment with nebula backgrounds and particle effects
- **Sci-Fi**: Holographic projections, energy connections, futuristic UI elements
- **Terminal-like**: Sharp geometric shapes, grid overlays, data readouts
- **Robust**: Smooth 60fps performance, graceful degradation
- **Organized**: Clear spatial hierarchy, intuitive navigation
- **Smooth**: Fluid camera transitions, eased animations

### Design Metaphor: "The Card Nexus"
Cards are not just files—they're nodes in a living network of information. The 3D viewer reveals this network, showing how knowledge flows between cards through parent-child relationships, extractions, and generated media.

---

## View Modes

### 1. Constellation View (Macro)
**Purpose**: See the big picture of card relationships

```
                    ╭─────╮
                   ╱       ╲
              ╭───●─────────●───╮
             ╱    │         │    ╲
        ╭───●     │    ◉    │     ●───╮
        │        ╱│╲   │   ╱│╲        │
        ●───────● ● ●──┼──● ● ●───────●
                      ★
                   [FOCUS]
```

- **Parent cards** appear above
- **Current card** at center (larger, glowing)
- **Children** orbit below in a ring
- **Siblings** on same horizontal plane
- **Connection lines** pulse with energy flow direction

### 2. Card Focus View (Standard)
**Purpose**: Examine a single card in detail

```
        ┌─────────────────────────────────┐
        │     ╭───────────────────╮       │
        │     │    ★ MYTHIC ★     │       │
        │     │ ═══════════════════│       │
        │     │                   │       │
        │     │   [CARD MEDIA]    │  ← Floating media panels
        │     │                   │       │
        │     │ ───────────────── │       │
        │     │ 📊 XP: 1250      │       │
        │     │ 🏷️ Tags: AI, Art │       │
        │     ╰───────────────────╯       │
        │                                 │
        │  [IMG] [IMG] [VID]  ← Media orbit
        └─────────────────────────────────┘
```

- Card floats at center, slightly tilted for 3D effect
- Media (images, videos) orbit around card
- Badges float as holographic icons
- Tier indicator glows from quality bar
- Stats displayed on floating HUD panels

### 3. Media Theatre View (Cinematic)
**Purpose**: Showcase all videos in sequence

```
        ╔═══════════════════════════════════╗
        ║                                   ║
        ║     ┌───────────────────────┐     ║
        ║     │                       │     ║
        ║     │    NOW PLAYING        │     ║
        ║     │    Loop Video #3      │     ║
        ║     │                       │     ║
        ║     └───────────────────────┘     ║
        ║                                   ║
        ║  [1] [2] [▶3] [4] [5]  ← Queue   ║
        ╚═══════════════════════════════════╝
```

- Videos arranged in a curved screen layout
- Auto-play when entering view
- Smooth transitions between videos
- Queue showing all videos in family tree
- Picture-in-picture for current vs next

### 4. Lineage Path View (Narrative)
**Purpose**: Follow the creation story of a card

```
        ORIGIN ──────────────────────────────► NOW
        
        ┌───┐      ┌───┐      ┌───┐      ┌───┐
        │ ★ │ ───► │IMG│ ───► │VID│ ───► │IMG│
        │DOC│      │ 1 │      │ 1 │      │ 2 │
        └───┘      └───┘      └───┘      └───┘
          │          │          │          │
          ▼          ▼          ▼          ▼
        Created   Generated  Loop Made  Generated
        Jan 15    Jan 16     Jan 17     Jan 18
```

- Timeline flows left to right
- Camera follows the path
- Each node expands on hover/focus
- Shows what action created each child

### 5. Badge Galaxy View (Collection)
**Purpose**: Visualize all affixes/badges across cards

```
              🔮 MYTHIC (2)
                   │
         ┌────────┼────────┐
         │        │        │
        📝       🎬       🎵
      Summary   Video    Audio
       (15)     (8)      (3)
         │
    ┌────┴────┐
    │         │
   Card1    Card2
```

- Badges as floating crystals/orbs
- Size indicates count
- Click to filter cards with that badge
- Connections show badge relationships

---

## Visual Design

### Card Rendering
```typescript
interface Card3DAppearance {
  // Base card
  geometry: 'rounded-rectangle' | 'hexagon' | 'custom';
  thickness: number; // Card depth in 3D
  
  // Tier effects
  tierGlow: {
    common: '#6b7280',      // Gray
    uncommon: '#10b981',    // Green  
    rare: '#3b82f6',        // Blue
    epic: '#a855f7',        // Purple
    legendary: '#f97316',   // Orange
    mythic: 'gradient-rainbow' // Animated gradient
  };
  
  // Surface
  holographicSheen: boolean;
  reflectivity: number;
  
  // Effects
  particleAura: boolean; // For legendary+
  floatAnimation: boolean;
  tiltOnHover: boolean;
}
```

### Connection Lines
```
Parent ══════════════════════ Child
       ↑                    ↑
   Thicker line        Thinner line
   Brighter glow       Dimmer glow
   
Types:
  ═══════  Solid: Direct parent-child
  ─ ─ ─ ─  Dashed: Extraction source
  ≈≈≈≈≈≈≈  Wave: Generated from (AI)
```

### Lighting
- **Ambient**: Deep blue space ambiance
- **Point lights**: From card tier glows
- **Spotlights**: On focused card
- **Emissive**: Connection lines, badges
- **Bloom**: Post-processing for glow effects

---

## Navigation & Controls

### Camera Modes
| Mode | Control | Description |
|------|---------|-------------|
| Orbit | Drag | Rotate around focal point |
| Pan | Shift+Drag | Move focal point |
| Zoom | Scroll | Distance to focal point |
| Fly | WASD | Free-form navigation |

### Quick Navigation (Hapa Neoblade Panel)
```
┌─────────────────────────────────────┐
│  ◉ NEXUS NAVIGATOR                  │
├─────────────────────────────────────┤
│                                     │
│  [↑] Parent    [⟲] Reset View       │
│                                     │
│  [←] Prev   [◉] Focus   [→] Next    │
│                                     │
│  [↓] Child    [⊞] Theatre           │
│                                     │
├─────────────────────────────────────┤
│  Views: [🌌] [📍] [🎬] [📈] [🏷️]    │
│         Const Focus Thtr Line Badge │
└─────────────────────────────────────┘
```

### Keyboard Shortcuts
- `1-5`: Switch view modes
- `Space`: Play/pause focused video
- `Enter`: Enter focused card
- `Backspace`: Go to parent
- `Tab`: Cycle through children
- `R`: Reset camera
- `M`: Toggle mute
- `F`: Fullscreen

---

## Performance Strategy

### Level of Detail (LOD)
```
Distance from camera:
  0-5 units:   Full detail, videos play, particles active
  5-15 units:  Medium detail, video thumbnails, no particles
  15-30 units: Low detail, card silhouette, tier color only
  30+ units:   Point/icon only
```

### Resource Management
- **Video textures**: Only 3 active at a time (focused + 2 nearest)
- **Instanced rendering**: For connection lines and particles
- **Frustum culling**: Don't render off-screen cards
- **Texture atlasing**: Combine card thumbnails
- **Web Workers**: Relationship calculations off main thread

### Theatre Video Budget

Theatre mode owns a deterministic video queue. Focused videos rank first, nearby lineage/context videos rank next, and the rest of the library is stable-sorted by distance from the focused card and card id. Active video ids are capped by the selected quality profile and never exceed 3. Leaving Theatre mode, closing the viewer, or unmounting the Nexus clears `playingVideoIds`, which is the release point for future `THREE.VideoTexture` resources. Global mute is session-persisted and shown in both the Theatre Queue and Media Deck.

### Target Performance
- 60 FPS on mid-range hardware
- Graceful degradation to 30 FPS on low-end
- Initial load < 2 seconds for 100 cards
- Memory < 500MB for large collections

### Adaptive Quality Presets

Nexus exposes manual `low`, `medium`, and `high` presets plus an `auto` mode in the Nexus Rail. Auto starts at the current effective tier, watches the live WebGL performance probe, and lowers one tier when smoothed FPS stays below 30 FPS for 1.5 seconds. It can recover one tier after 6 seconds at or above 52 FPS. Manual low/medium/high selections disable auto degradation.

Preset rules:
- `High`: bloom on, 5000 stars, edge particles on, card/component motion on, all card textures, component textures on, up to 3 active video textures, Canvas DPR up to 1.75, shadows on.
- `Medium`: lighter bloom, 2200 stars, edge particles capped by medium LOD, card motion on, component motion off, focused/nearby card textures, component textures on, up to 2 active video textures, Canvas DPR up to 1.35, shadows off.
- `Low`: bloom off, 700 static stars, edge particles off, card/component motion off, focused-card textures only, component textures off, 1 active video texture, Canvas DPR 1, shadows off, compact global cards from 48 nodes.
- `prefers-reduced-motion`: disables bloom, edge particles, star speed, card/component motion, animated camera easing, and caps active video textures at 1 while keeping the selected quality tier visible.

---

## Implementation Plan

### Phase 1: Foundation (MVP)
- [ ] Set up React Three Fiber in CardLibrary
- [ ] Basic 3D card component with texture
- [ ] Camera controls (orbit, zoom)
- [ ] Single card view mode
- [ ] Tier glow effects

### Phase 2: Relationships
- [ ] Parent-child positioning
- [ ] Connection lines with animation
- [ ] Constellation view
- [ ] Navigation between cards
- [ ] Lineage path view

### Phase 3: Media Integration
- [ ] Video textures on cards
- [ ] Auto-play when in view
- [ ] Media orbit around cards
- [ ] Theatre view mode
- [ ] Audio visualization

### Phase 4: Polish
- [ ] Particle effects
- [ ] Holographic sheen
- [ ] Badge visualization
- [ ] Hapa Neoblade control panel
- [ ] Keyboard navigation
- [ ] Performance optimization

### Phase 5: Advanced
- [ ] Badge galaxy view
- [ ] Search/filter in 3D
- [ ] Card actions (create loop, extract)
- [ ] Export/share views
- [ ] VR mode (future)

---

## Technical Architecture

### Dependencies
```json
{
  "@react-three/fiber": "^8.x",
  "@react-three/drei": "^9.x",
  "@react-three/postprocessing": "^2.x",
  "three": "^0.160.x",
  "zustand": "^4.x" // For 3D state management
}
```

### Component Structure
```
src/components/Card3DViewer/
├── Card3DViewer.tsx        # Main container
├── Card3D.tsx              # Individual card mesh
├── CardConnections.tsx     # Relationship lines
├── MediaOrbit.tsx          # Orbiting media elements
├── NexusNavigator.tsx      # Hapa Neoblade control panel
├── ViewModes/
│   ├── ConstellationView.tsx
│   ├── FocusView.tsx
│   ├── TheatreView.tsx
│   ├── LineageView.tsx
│   └── BadgeGalaxyView.tsx
├── effects/
│   ├── TierGlow.tsx
│   ├── ConnectionBeam.tsx
│   ├── ParticleAura.tsx
│   └── HolographicShader.tsx
├── hooks/
│   ├── useCardPositions.ts
│   ├── useVideoTexture.ts
│   └── useCameraAnimation.ts
└── store/
    └── viewer3DStore.ts
```

### State Management
```typescript
interface Viewer3DState {
  // View
  viewMode: 'constellation' | 'focus' | 'theatre' | 'lineage' | 'badges';
  focusedCardId: string | null;
  selectedCardIds: string[];
  
  // Camera
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  cameraTransitioning: boolean;
  
  // Media
  playingVideoIds: string[];
  globalMuted: boolean;
  
  // Performance
  lodLevel: 'high' | 'medium' | 'low';
  particlesEnabled: boolean;
  
  // Actions
  focusCard: (cardId: string) => void;
  setViewMode: (mode: ViewMode) => void;
  navigateToParent: () => void;
  navigateToChild: (index: number) => void;
  playAllVideos: () => void;
}
```

---

## Integration Points

### Entry Points
1. **Card Inspector**: "View in 3D" button
2. **Card Grid**: Right-click → "Explore in 3D"
3. **Lineage Panel**: "Visualize Lineage" button
4. **Keyboard**: `Ctrl+3` from anywhere in Card Library

### Actions Available in 3D
- View card details (opens inspector)
- Navigate to card (makes it the 2D selection too)
- Create loop video (triggers generation)
- Extract media (triggers extraction)
- Share view (export camera position URL)
- Screenshot (capture current view)

### Data Flow
```
CardLibrary.cards ──► Viewer3DStore ──► Three.js Scene
       │                    │
       └────────────────────┘
              Sync selected card
```

---

## Creative Feature Ideas 🍌

### 1. "Time Spiral" View
Cards arranged in a 3D spiral based on creation time. Newest at center, oldest at edges. Zoom to travel through time.

### 2. "Card DNA" Visualization
When viewing a generated card, show a "DNA helix" of the prompts/context that created it. Each segment is a piece of context.

### 3. "Constellation Naming"
Let users name groups of related cards as "constellations" that persist. "The Genesis Cluster", "The Loop Collection".

Saved constellation contract:
- Storage key: `hapa.nexus.savedConstellations.v1`.
- Export schema: `hapa.nexus.savedConstellations.export.v1`.
- Each map stores `id`, `name`, `focusedCardId`, `cardIds`, `pinnedNodeIds`, `viewMode`, `scopeMode`, `activeLayers`, `showComponents`, `cameraPose`, `cameraPreset`, `notes`, `createdAt`, and `updatedAt`.
- `cameraPose` is `{ target: [x, y, z], position: [x, y, z] }` and is restored before the default focus camera animation.
- `activeLayers` restores the edge-layer switches; `showComponents` restores component-node visibility; `pinnedNodeIds` carries the focused or intentionally pinned node ids for future durable map sharing.
- Persist at most 12 maps, with at most 160 card ids per map and 800 note characters per map.
- Operators can rename, delete, export, and import saved-map JSON from the Saved Maps rail.
- Invalid storage or import entries are ignored rather than breaking Nexus launch.

Navigation history contract:
- History is session-local component state only; it is not written to localStorage and is reset when the viewer remounts or the card dataset changes.
- Each entry stores `cardId`, optional `label`, `viewMode`, `scopeMode`, `relationship`, and `at`.
- `relationship` is one of `self`, `parent`, `child`, `sibling`, `search`, `saved-map`, `fallback`, or `direct`.
- Back/forward restore card focus, selected-card callback, view mode, scope mode, and camera focus.
- The bottom strip exposes `data-nexus-focus-history`, `data-nexus-history-action`, `data-nexus-history-card-id`, and root `data-nexus-history-*` attributes for browser smoke and agent operation.
- History is capped at 24 entries; pushing a new target after going back truncates the forward branch; the Clear control resets to the current focused card.

Timeline and lineage scrubber contract:
- The bottom scrubber normalizes card `createdAt`, `updatedAt`, `timestamp`, `created_at`, `updated_at`, and generated timestamp fields from card records.
- If timestamps are missing or invalid, the scrubber falls back to deterministic generation steps from the current visible card order.
- Cursor step filters visible cards and therefore edge rendering; the default cursor is the latest step so existing views remain complete until the operator scrubs or plays.
- Play/pause advances one step at a time, restart begins at step 0, and jump-focused moves the cursor to the selected card's step.
- The active lineage path shows parent, focused card, and nearby children with per-card step and visibility selectors.
- Root selectors expose `data-nexus-timeline-step`, `data-nexus-timeline-max-step`, `data-nexus-timeline-playing`, `data-nexus-timeline-filter-active`, `data-nexus-timeline-visible-count`, and `data-nexus-timeline-total-count`.

Ship mode readability contract:
- Ship mode remains optional and can be entered/exited from the right rail without changing core Nexus selection or fallback behavior.
- Ship motion is scaled by quality/reduced-motion policy: reduced motion wins over quality tier and disables high-motion effects.
- Low quality disables glow/trail/projectile lights; medium/high enable restrained effects with capped projectile counts.
- Ship hits call the same selected-card focus path as other Nexus interactions, so history and inspector state stay aligned.
- Reticle and projectiles use smaller geometry and lower opacity so they do not cover card text/actions.
- Root selectors expose `data-nexus-ship-mode`, `data-nexus-ship-policy`, `data-nexus-ship-motion-scale`, `data-nexus-ship-effects-enabled`, and `data-nexus-ship-hit-count`; rail controls expose `data-nexus-ship-action`.

### 4. "Energy Flow" Animation
Animated particles flow along connection lines showing the direction of "influence" (parent → child).

### 5. "Card Echo"
When focusing on a card, faint "echoes" of its children appear behind it, showing its legacy.

### 6. "Rarity Aurora"
Mythic cards emit aurora borealis-style effects that illuminate nearby cards.

### 7. "Media Symphony"
In Theatre view, videos play in musical sequence, with visual transitions synced to their audio.

### 8. "Badge Magnet"
Toggle to pull all cards with a specific badge toward center, revealing patterns.

### 9. "Generational Rings"
Like tree rings, show card "generations" as concentric rings around the origin.

### 10. "Ghost Cards"
Show placeholder "ghost" cards for potential children (what could be generated/extracted).

---

## Review & Critique

### Potential Issues

**Issue 1**: Performance with many cards
- **Critique**: 100+ cards with videos could crush performance
- **Solution**: Aggressive LOD, max 3 video textures, instancing

**Issue 2**: Learning curve for 3D navigation
- **Critique**: Users unfamiliar with 3D may get lost
- **Solution**: Clear Hapa Neoblade panel, "Reset View" always visible, guided mode

**Issue 3**: Mobile/touch support
- **Critique**: 3D navigation on mobile is tricky
- **Solution**: Simplified touch controls, auto-rotate mode, preset views

**Issue 4**: Accessibility
- **Critique**: 3D is inherently less accessible
- **Solution**: Keyboard navigation, screen reader descriptions, 2D fallback

**Issue 5**: Integration complexity
- **Critique**: Adding Three.js to existing React app could cause issues
- **Solution**: Lazy load 3D viewer, isolated component, error boundaries

### Overcoming Critiques

1. **Make it optional**: 3D viewer is enhancement, not replacement
2. **Progressive enhancement**: Start simple, add effects based on hardware
3. **Clear escape hatch**: Easy return to 2D view
4. **Guided tours**: First-time tutorial showing key features
5. **Preset views**: One-click to useful perspectives

---

## Bundle Loading Contract

- The Nexus route is lazy-loaded from `src/nexusRouteLoader.ts`; `App.tsx` must not statically import `src/pages/Nexus.tsx`, and the small route loader must remain outside the named 3D chunk.
- Sidebar hover/focus on the 3D Nexus nav item prefetches the Nexus route. App idle prefetch runs after the main route has had time to settle.
- Vite names the production Three.js/R3F dependency payload `nexus-3d-*` through `manualChunks`, keeps React/runtime helpers in `vendor-react-*`, and disables automatic production modulepreload so the 3D payload is not preloaded on the initial app route.
- Run `npm run analyze:nexus-bundle` after a Vite production build to record raw and gzip sizes for future dependency growth.
- Card Library should navigate to `/nexus` without importing `Card3DViewer` or Three.js during its initial route render.

Latest local measurement, 2026-06-04:
- `nexus-3d-D8rJCkUR.js`: 1,038,772 bytes raw, 284,660 bytes gzip.
- Lazy route assets: `Nexus-BgpKLLPl.js`, `Card3DViewer-DqoqSkzU.js`, `nexus-3d-D8rJCkUR.js`.
- Card Library smoke: no Nexus page, Card3DViewer, or Three.js requests before hover.
- Sidebar hover prefetch loaded `src/pages/Nexus.tsx` in about 13 ms without loading Card3DViewer or Three.js; clicking Nexus then loaded Card3DViewer/Three and rendered the Nexus shell plus one canvas.

---

## Success Metrics

Nexus OS metrics are split into product outcomes and engineering health. Product outcomes answer whether operators can understand and act on their card graph. Engineering health answers whether the 3D/Atlas system is still shippable as the library grows.

### Product Outcome Metrics

| Metric | Target | Source |
| --- | --- | --- |
| Time to find a known card | Median under 10 seconds with search or Atlas; P90 under 20 seconds for 250-card fixture. | Playwright task smoke with seeded target ids, plus manual operator review for real libraries. |
| Relationship comprehension | Operator can correctly name parent, child, sibling, generated, reference, and contains relationships from the focused view. | Manual review checklist against 50-card fixture and edge layer legend. |
| Action completion | Open in library, save map, switch mode, search, layer toggle, and return/close each complete without losing focused card context. | Browser smoke selectors and future interaction telemetry from Nexus shell actions. |
| Operator confidence | No blocking canvas failures, asset failures remain recoverable, and shell regions remain legible at desktop and mobile breakpoints. | `npm run test:nexus-visual`, screenshots, and manual design review. |
| Saved constellation usefulness | Saved maps have stable names, focused card ids, active mode, camera/bookmark context, and can be reopened. | Local persistence tests and browser smoke once the constellation persistence card lands. |

### Engineering Health Metrics

| Metric | Target | Source |
| --- | --- | --- |
| Focused 3D FPS | 50-card focused/local views should hold 60 FPS target, with warnings below 30 FPS. | Card3DViewer performance probe and browser smoke PERF samples. |
| Large graph responsiveness | 1000-card global Atlas prepares through the worker and keeps the shell responsive. | Worker status attributes, `nexusAtlasLayout` tests, and visual QA fixture route. |
| Texture and media budget | Active video textures never exceed quality preset caps; texture counts stay visible to operators. | Theatre queue tests, performance panel texture telemetry, visual QA theatre mode. |
| Initial route weight | Card Library must not load Nexus page, Card3DViewer, Three.js, or `nexus-3d-*` before explicit hover/idle/navigation. | `npm run analyze:nexus-bundle` and browser network smoke. |
| 3D dependency growth | Named `nexus-3d-*` chunk size is recorded after production builds. | `npm run analyze:nexus-bundle`. Current measurement: 1,038,772 bytes raw / 284,660 bytes gzip on 2026-06-04. |
| Regression coverage | Nexus unit tests, visual QA, and build audit stay green before a card is marked done. | `npm test`, `npm run test:nexus-visual`, `npm run typecheck`, `npx vite build`, and `npm run analyze:nexus-bundle`. |

### Phase Gates

Phase 0, stabilize:
- Pass if focused/local 50-card fixture renders without canvas failure, edge layers are understandable, search finds known cards, and the Card Library route does not load 3D payload before intent.
- Stop if FPS stays below 30 FPS in low quality, route lazy-loading regresses, or asset failures blank the canvas.

Phase 1, operator workflow:
- Pass if an operator can search, inspect, switch modes, save/reopen a constellation, use breadcrumbs/history, and open a card in the library without losing context.
- Stop if shell regions overlap, actions are not selector-addressable, or saved state cannot be explained by a plain JSON contract.

Phase 2, scale and confidence:
- Pass if 1000-card Atlas worker flow remains responsive, product outcome tasks pass on seeded fixtures, and ship/theatre/readability modes meet visual QA thresholds.
- Stop if chunk growth is untracked, worker failures do not degrade gracefully, or relationship comprehension fails manual review.

---

## Implementation Order

1. **Create component structure** - Empty shells
2. **Basic Three.js setup** - Canvas, camera, lights
3. **Single card rendering** - Card mesh with texture
4. **Tier glow shader** - Visual feedback
5. **Camera controls** - Orbit, zoom, pan
6. **Card positioning** - Parent/child layout
7. **Connection lines** - Basic lines first
8. **Focus view mode** - Complete single-card experience
9. **Constellation view** - Relationship visualization
10. **Video textures** - Media playback
11. **Theatre view** - Cinematic mode
12. **Hapa Neoblade panel** - Navigation UI
13. **Animations** - Smooth transitions
14. **Effects** - Particles, bloom, holographic
15. **Polish** - Performance, edge cases

---

*Ready to enter the Nexus? Let's build this.* 🚀
