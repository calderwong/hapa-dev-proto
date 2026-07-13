# Legacy AstroUXDS Compatibility Notes — Hapa Dev Proto

**Status (2026-06-14): compatibility reference only.**

The canonical Hapa UI/design system is now **Hapa Neoblade / NeonBlade Operator**, owned by:

- `$HAPA_DESKTOP_ROOT/hapa-design-system/docs/HAPA_DESIGN_SYSTEM.md`
- `$HAPA_DESKTOP_ROOT/hapa-design-system/docs/DESIGN_AUDIT_CHECKLIST.md`
- `$HAPA_DESKTOP_ROOT/hapa-design-system/tokens/hapa-neon.css`
- `$HAPA_DESKTOP_ROOT/hapa-design-system/components/`
- `$HAPA_DESKTOP_ROOT/hapa-design-system/transitions/hapa-transitions.css`
- Agent skill: `$hapa-neoblade-design`

This file is retained only because this repo still has a legacy runtime adapter for `@astrouxds/astro-web-components`. Do not use this note as a source for new design work. New or restyled surfaces must use Hapa Neoblade tokens/components/transitions and the Design Guild audit checklist.

## Current compatibility facts

- `package.json` still includes `@astrouxds/astro-web-components` for older `rux-*` surfaces.
- `src/astro/setupAstro.ts`, `src/astro/tokens.ts`, and `src/components/astro/AstroStatusChip.tsx` are compatibility files.
- Future migration should replace remaining `rux-*` usage with Hapa Neoblade component grammar (`hapa-card`, `hapa-panel`, `hapa-readout`, `hapa-btn`, `hapa-input`, `hapa-badge`, etc.) when it is safe to do so.

## Routing rule for agents

If an older plan says "Astro UXDS", "Astros", or "rux-* first", translate the design intent to Hapa Neoblade first. Only touch the legacy adapter when maintaining existing behavior or debugging already-shipped legacy components.
