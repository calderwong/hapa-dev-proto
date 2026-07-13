# Theme Token Sweep

June 28, 2026 pass.

## Current Token Sources

- `src/astro/tokens.ts` defines the Astro UXDS compatibility bridge and maps Astro semantic colors to Tailwind keys.
- `src/styles/hapa-neon.css` and `src/styles/hapa-transitions.css` are vendored from `hapa-design-system` and should be re-vendored from that source rather than edited locally.
- `tailwind.config.js` maps the app's legacy cyan and purple ramps to Hapa neon cyan/violet anchors and defines Astro semantic colors.

## High-Frequency Color Inventory

Top hard-coded utility families from `src/**/*.{ts,tsx,css}`:

| Pattern | Count | Sweep decision |
| --- | ---: | --- |
| `text-gray-500` | 548 | Candidate for neutral muted/off tokens in dense panels. |
| `bg-gray-900` | 360 | Candidate for `astro.dark` / Hapa raised surface tokens. |
| `text-gray-400` | 314 | Candidate for muted/secondary text tokens. |
| `border-gray-800` | 291 | Candidate for `astro.border` or `--hapa-line`. |
| `border-gray-700` | 280 | Candidate for `astro.border`; keep stronger borders where contrast is functional. |
| `text-gray-300` | 242 | Candidate for primary/secondary text split. |
| `bg-gray-800` | 228 | Candidate for `astro.surface` / raised controls. |
| `border-cyan-500` | 168 | Keep when it means primary/live operator accent; otherwise map to `astro.primary`. |
| `border-purple-500` | 144 | Keep when it means media/avatar/magic identity; otherwise map to semantic type tokens. |
| `text-purple-400` | 112 | Keep for media/avatar/rare identity; avoid generic purple for neutral emphasis. |
| `text-red-400` / `border-red-500` / `bg-red-900` | 55 / 32 / 31 | Keep as danger/error semantics; can map to `astro.critical`. |
| `text-emerald-400` / `border-emerald-500` | 40 / 32 | Keep as success/healthy semantics; can map to `astro.normal`. |
| `border-amber-500` / `text-amber-400` | 40 / 23 | Keep as warning/manual-review semantics; can map to `astro.caution`. |

## Practical Mapping

- Neutral surfaces: prefer Astro/Hapa surface tokens for new work (`bg-astro-dark`, `bg-astro-surface`, `border-astro-border`, `text-astro-off`) instead of adding more gray utilities.
- Primary operator actions: prefer `astro.primary` or `--hapa-neon-cyan`.
- Status semantics: use Astro status colors: critical, caution, normal, standby, off.
- Domain identity exceptions remain valid for cards/Nexus/queues: cyan for live/operator, purple/violet for media/avatar/magic, amber/gold for quest/resource/reward, red for danger, emerald/green for healthy/success.
- Do not collapse the app into one hue. The existing palette needs distinct status, navigation, card-type, and queue semantics.

## Sweep Scope Decision

This pass does not mass-rewrite Tailwind class strings. Large components such as `Admin.tsx`, `Chat.tsx`, `FormationHud.tsx`, and card/Nexus surfaces use color as domain language, and broad replacement would risk regressions without a visual review pass.

Future token work should happen component-by-component:

1. Start with shared shell and small controls.
2. Replace repeated gray surface/text/border utilities with Astro/Hapa tokens.
3. Preserve explicit status colors and card/Nexus identity colors.
4. Run `tests/astroUxdsBaseline.test.mjs`, `npm run typecheck`, and at least one browser/visual smoke for the changed surface.

## Verification

- `node --test tests/astroUxdsBaseline.test.mjs`: token bridge tests pass.
- `npm test`: 77 total, 75 pass, 2 skipped for the known better-sqlite3 ABI mismatch in this runner.
- `npm run typecheck`: passed.
- `npx vite build`: passed with existing non-stale gif/grid-pattern/large-chunk warnings.

Recent Nexus visual QA coverage is documented in `docs/NEXUS_PERFORMANCE_BUDGET.md`; no UI classes were changed in this sweep pass.
