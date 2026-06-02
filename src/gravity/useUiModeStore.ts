import { create } from 'zustand'

import { getRouteDefaultMode, type UiMode } from './uiModes'

type UiModeSource = 'route' | 'user'

const UI_MODE_STORAGE_KEY = 'hapa_ui_mode_v1'

function isUiMode(value: unknown): value is UiMode {
  return value === 'browse' || value === 'inspect' || value === 'navigate' || value === 'forge' || value === 'compose'
}

function readStoredMode(): UiMode | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.localStorage?.getItem(UI_MODE_STORAGE_KEY)
    if (!raw) return null
    if (isUiMode(raw)) return raw

    const parsed = JSON.parse(raw) as unknown
    if (isUiMode(parsed)) return parsed
    if (typeof parsed === 'object' && parsed !== null) {
      const record = parsed as Record<string, unknown>
      const maybeMode = record.mode
      if (isUiMode(maybeMode)) return maybeMode
    }
  } catch {
    return null
  }
  return null
}

function writeStoredMode(mode: UiMode) {
  try {
    if (typeof window === 'undefined') return
    window.localStorage?.setItem(UI_MODE_STORAGE_KEY, JSON.stringify(mode))
  } catch {
    return
  }
}

interface UiModeStoreState {
  mode: UiMode
  source: UiModeSource
  setMode: (mode: UiMode) => void
  setModeForRoute: (pathname: string) => void
}

export const useUiModeStore = create<UiModeStoreState>((set, get) => {
  const persistedMode = readStoredMode()

  return {
    mode: persistedMode ?? 'compose',
    source: persistedMode ? 'user' : 'route',
    setMode: (mode) => {
      writeStoredMode(mode)
      set({ mode, source: 'user' })
    },
    setModeForRoute: (pathname) => {
      const current = get()
      if (current.source === 'user') return
      const next = getRouteDefaultMode(pathname)
      if (current.mode === next && current.source === 'route') return
      set({ mode: next, source: 'route' })
    },
  }
})
