// Legacy AstroUXDS compatibility tokens. New Hapa UI work routes to
// Hapa Neoblade / NeonBlade Operator (`hapa-design-system` tokens/components/transitions).
export const ASTRO_UXDS_PACKAGE = {
  name: '@astrouxds/astro-web-components',
  versionRange: '^7.27.0',
  installedVersion: '7.27.0',
  license: 'MIT',
} as const;

export const ASTRO_UXDS_COMPONENTS = [
  'rux-button',
  'rux-checkbox',
  'rux-global-status-bar',
  'rux-icon',
  'rux-input',
  'rux-notification',
  'rux-option',
  'rux-progress',
  'rux-select',
  'rux-slider',
  'rux-status',
  'rux-switch',
  'rux-tab',
  'rux-tabs',
  'rux-textarea',
] as const;

export type AstroUxdsComponentTag = (typeof ASTRO_UXDS_COMPONENTS)[number];

export const ASTRO_UXDS_STATUS_VALUES = [
  'normal',
  'caution',
  'serious',
  'critical',
  'standby',
  'off',
] as const;

export type AstroUxdsStatus = (typeof ASTRO_UXDS_STATUS_VALUES)[number];

export interface AstroUxdsColorToken {
  cssVar: string;
  tailwindKey: string;
  value: string;
  intent: string;
}

export const ASTRO_UXDS_TOKEN_BRIDGE = {
  fontFamily: {
    cssVar: '--hapa-astro-font-sans',
    tailwindKey: 'font-sans',
    value: 'Roboto, system-ui, sans-serif',
    intent: 'Use Roboto as the Astro-aligned UI family while keeping system fallbacks.',
  },
  colors: {
    background: {
      cssVar: '--hapa-astro-bg',
      tailwindKey: 'astro.dark',
      value: '#0B1221',
      intent: 'Primary app background for dense operator surfaces.',
    },
    surface: {
      cssVar: '--hapa-astro-surface',
      tailwindKey: 'astro.surface',
      value: '#161E2E',
      intent: 'Panel and toolbar surfaces that sit above the app background.',
    },
    border: {
      cssVar: '--hapa-astro-border',
      tailwindKey: 'astro.border',
      value: '#2D3B55',
      intent: 'Low-glare separators and component outlines.',
    },
    primary: {
      cssVar: '--hapa-astro-primary',
      tailwindKey: 'astro.primary',
      value: '#4FACFE',
      intent: 'Live system accent, selected navigation, and primary operator action.',
    },
    hover: {
      cssVar: '--hapa-astro-hover',
      tailwindKey: 'astro.hover',
      value: '#3A8DDE',
      intent: 'Hover/focus accent that stays cooler than Hapa media highlights.',
    },
    critical: {
      cssVar: '--hapa-astro-critical',
      tailwindKey: 'astro.critical',
      value: '#FF3D3D',
      intent: 'Danger, destructive, and provider failure states.',
    },
    caution: {
      cssVar: '--hapa-astro-caution',
      tailwindKey: 'astro.caution',
      value: '#FFC800',
      intent: 'Warnings, cost attention, throttling, or manual review states.',
    },
    normal: {
      cssVar: '--hapa-astro-normal',
      tailwindKey: 'astro.normal',
      value: '#00D68F',
      intent: 'Healthy, saved, connected, or completed states.',
    },
    standby: {
      cssVar: '--hapa-astro-standby',
      tailwindKey: 'astro.standby',
      value: '#2DCCFF',
      intent: 'Idle but available states.',
    },
    off: {
      cssVar: '--hapa-astro-off',
      tailwindKey: 'astro.off',
      value: '#8B9BB4',
      intent: 'Unknown, disabled, offline, or unavailable states.',
    },
  } satisfies Record<string, AstroUxdsColorToken>,
} as const;

export function normalizeAstroUxdsStatus(status: string | null | undefined): AstroUxdsStatus {
  const maybeStatus = String(status || '').toLowerCase();
  return ASTRO_UXDS_STATUS_VALUES.includes(maybeStatus as AstroUxdsStatus)
    ? (maybeStatus as AstroUxdsStatus)
    : 'off';
}
