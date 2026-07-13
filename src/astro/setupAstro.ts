// Legacy AstroUXDS compatibility adapter. New Hapa UI work must use
// Hapa Neoblade / NeonBlade Operator modules from hapa-design-system
// (`tokens/hapa-neon.css`, `components/`, `transitions/`) and the
// `$hapa-neoblade-design` skill. Keep this file only for existing rux-* behavior.
import { ASTRO_UXDS_COMPONENTS, ASTRO_UXDS_PACKAGE } from './tokens.ts';

let astroInitialized = false;
let astroPromise: Promise<AstroUxdsRegistrationSnapshot> | null = null;

const ASTRO_ICON_PATH = '/icons/';

declare global {
  interface Window {
    RUX_ICONS_PATH?: string;
    __ASTRO_READY__?: boolean;
    __HAPA_ASTRO_UXDS__?: AstroUxdsRegistrationSnapshot;
  }
}

export interface AstroUxdsRegistrationSnapshot {
  packageName: string;
  packageVersionRange: string;
  iconPath: string;
  ready: boolean;
  registeredElements: string[];
  missingElements: string[];
}

function getRegisteredElements(): string[] {
  if (typeof window === 'undefined') return [];
  return ASTRO_UXDS_COMPONENTS.filter((tagName) => !!customElements.get(tagName));
}

function createSnapshot(): AstroUxdsRegistrationSnapshot {
  const registeredElements = getRegisteredElements();
  const registered = new Set(registeredElements);
  return {
    packageName: ASTRO_UXDS_PACKAGE.name,
    packageVersionRange: ASTRO_UXDS_PACKAGE.versionRange,
    iconPath: ASTRO_ICON_PATH,
    ready: registeredElements.length === ASTRO_UXDS_COMPONENTS.length,
    registeredElements,
    missingElements: ASTRO_UXDS_COMPONENTS.filter((tagName) => !registered.has(tagName)),
  };
}

export function getAstroUxdsRegistrationSnapshot(): AstroUxdsRegistrationSnapshot {
  return createSnapshot();
}

export async function setupAstro(): Promise<AstroUxdsRegistrationSnapshot> {
  if (astroPromise) {
    return astroPromise;
  }

  if (typeof window === 'undefined') {
    return Promise.resolve(createSnapshot());
  }

  window.RUX_ICONS_PATH = ASTRO_ICON_PATH;

  astroPromise = (async () => {
    try {
      if (!astroInitialized || !customElements.get('rux-icon')) {
        const { defineCustomElements } = await import('@astrouxds/astro-web-components/loader');
        await defineCustomElements(window);
      }

      await new Promise<void>((resolve) => {
        let attempts = 0;
        const maxAttempts = 50;

        const checkReady = () => {
          attempts++;
          const snapshot = createSnapshot();

          if (snapshot.ready || attempts >= maxAttempts) {
            resolve();
            return;
          }

          requestAnimationFrame(checkReady);
        };

        setTimeout(checkReady, 100);
      });

      astroInitialized = true;
      window.__ASTRO_READY__ = true;
      window.__HAPA_ASTRO_UXDS__ = createSnapshot();
      return window.__HAPA_ASTRO_UXDS__;
    } catch (err) {
      console.error('[setupAstro] Failed:', err);
      throw err;
    }
  })();

  return astroPromise;
}
