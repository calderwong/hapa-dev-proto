# Nexus Atlas Spike

Date: 2026-06-04

## Summary

This spike adds a contained 2D Atlas surface for large global Nexus graphs. It is intentionally behind a scale threshold: when Nexus is in global scope with at least 800 rendered cards, the main graph surface switches from the rich 3D card scene to a 2D canvas atlas.

The spike exists to validate the product behavior before committing to a production graph renderer dependency.

## Implemented Spike

- `NexusAtlas2D` renders the global graph on a single HTML canvas with pan, wheel zoom, click selection, and search highlighting.
- `nexusAtlasLayout.ts` builds a deterministic atlas layout from the normalized `NexusGraph` model.
- `/nexus?fixture=1000&cardId=nexus-fixture-0001` forces the deterministic 1000-card fixture for repeatable browser smoke tests.
- Selection sync goes through the same `focusCard` / `onCardSelect` path as the 3D viewer, so selecting an atlas node updates the focused card state and URL.
- Search uses the existing Nexus search input and highlights matched atlas nodes instead of inventing a separate query model.

## Acceptance Notes

- 1000-card fixture: covered by `tests/nexusAtlasLayout.test.mjs`.
- Pan and zoom: implemented directly on the atlas canvas pointer/wheel handlers.
- Search highlight: `getNexusAtlasSearchMatches()` marks matching nodes and the canvas draws highlight rings.
- Selection sync: canvas click hit-testing calls `onSelectCard(cardId)`, routed back into the existing Nexus selection flow.
- Normalized graph model: the atlas uses `buildNexusGraphFromCards()` and only then projects renderable card nodes.

## Renderer Recommendation

The spike proves the UX shape, but the production renderer should be hybrid:

- Keep R3F 3D for local/focused cinematic views.
- Use a dedicated 2D Atlas renderer for global views over roughly 800 cards.
- Prefer `sigma.js + graphology` for the production Atlas implementation once lasso, minimap, clustering, and richer hover interactions become required.

Current npm metadata checked on 2026-06-04:

| Package | Version | Unpacked Size | Notes |
| --- | ---: | ---: | --- |
| `sigma` | 3.0.3 | 970,733 bytes | WebGL graph rendering, depends on `events` and `graphology-utils`. |
| `graphology` | 0.26.0 | 2,729,833 bytes | Graph data model/algorithms, depends on `events`. |
| current spike | n/a | 0 new package bytes | Uses existing React/Canvas/NexusGraph code; good for validation, not a final large-graph engine. |

## Tradeoffs

Canvas spike:

- Pros: no new dependencies, fast to integrate, deterministic, easy to test.
- Cons: custom hit-testing, no built-in lasso/minimap/clustering, limited styling pipeline, likely insufficient for 5000-card production use.

Sigma + graphology:

- Pros: proven WebGL graph renderer, graph data model ecosystem, better fit for large pan/zoom/search work.
- Cons: adds dependency surface, needs styling and state-bridge work, still requires Hapa-specific inspector/selection integration.

## Decision

Adopt a hybrid product direction:

- 3D-only is not recommended for global scale.
- 2D-only would lose the rich Hapa/Nexus materiality already working in focused contexts.
- Hybrid is the right path: 2D Atlas for global navigation and search precision, 3D Nexus for local presence, inspection, media, and relationship comprehension.
