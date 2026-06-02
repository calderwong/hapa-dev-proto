export type UiMode = 'browse' | 'inspect' | 'navigate' | 'forge' | 'compose'

export type AnimationSpeed = 'slow' | 'medium' | 'sharp'
export type PanelLocking = 'none' | 'partial' | 'full'
export type InputDensity = 'low' | 'medium' | 'high'
export type DataDensity = 'low' | 'medium' | 'high' | 'ritual'

export interface UiModeState {
  panelOpacity: number
  backgroundBlurPx: number
  animationSpeed: AnimationSpeed
  panelLocking: PanelLocking
  inputDensity: InputDensity
  dataDensity: DataDensity
}

export const MODE_CONFIG: Record<UiMode, UiModeState> = {
  browse: {
    panelOpacity: 1.0,
    backgroundBlurPx: 0,
    animationSpeed: 'medium',
    panelLocking: 'none',
    inputDensity: 'medium',
    dataDensity: 'medium',
  },
  inspect: {
    panelOpacity: 0.85,
    backgroundBlurPx: 10,
    animationSpeed: 'slow',
    panelLocking: 'partial',
    inputDensity: 'low',
    dataDensity: 'high',
  },
  navigate: {
    panelOpacity: 0.7,
    backgroundBlurPx: 16,
    animationSpeed: 'sharp',
    panelLocking: 'none',
    inputDensity: 'low',
    dataDensity: 'low',
  },
  forge: {
    panelOpacity: 0.9,
    backgroundBlurPx: 12,
    animationSpeed: 'sharp',
    panelLocking: 'full',
    inputDensity: 'high',
    dataDensity: 'ritual',
  },
  compose: {
    panelOpacity: 0.95,
    backgroundBlurPx: 6,
    animationSpeed: 'medium',
    panelLocking: 'partial',
    inputDensity: 'high',
    dataDensity: 'high',
  },
}

export const MODE_META: Record<UiMode, { label: string; icon: string }> = {
  browse: { label: 'Browse', icon: 'photo-library' },
  inspect: { label: 'Inspect', icon: 'search' },
  navigate: { label: 'Navigate', icon: 'device-hub' },
  forge: { label: 'Forge', icon: 'whatshot' },
  compose: { label: 'Compose', icon: 'chat' },
}

export function animationSpeedToMs(speed: AnimationSpeed): number {
  if (speed === 'slow') return 420
  if (speed === 'sharp') return 180
  return 280
}

export function getRouteDefaultMode(pathname: string): UiMode {
  const p = String(pathname || '')

  if (p === '/' || p === '') return 'compose'
  if (p.startsWith('/cards')) return 'browse'
  if (p.startsWith('/nexus')) return 'navigate'
  if (p.startsWith('/forge')) return 'forge'

  return 'browse'
}
