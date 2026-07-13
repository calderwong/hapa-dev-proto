import React from 'react'
import { Hammer, Library, MessageSquare, Network, Search, type LucideIcon } from 'lucide-react'

import { MODE_META, type UiMode } from './uiModes'
import { useUiModeStore } from './useUiModeStore'

const MODES: UiMode[] = ['browse', 'inspect', 'navigate', 'forge', 'compose']

const MODE_ICONS: Record<UiMode, LucideIcon> = {
  browse: Library,
  inspect: Search,
  navigate: Network,
  forge: Hammer,
  compose: MessageSquare,
}

type UiModeSwitcherProps = {
  compact?: boolean
}

export const UiModeSwitcher: React.FC<UiModeSwitcherProps> = ({ compact = false }) => {
  const mode = useUiModeStore((s) => s.mode)
  const setMode = useUiModeStore((s) => s.setMode)

  return (
    <div className="hapa-segmented" role="radiogroup" aria-label="Operator mode">
      {MODES.map((m) => {
        const active = m === mode
        const meta = MODE_META[m]
        const ModeIcon = MODE_ICONS[m]

        return (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`relative flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.16em] transition-all bg-transparent ${
              active
                ? 'text-cyan-100 border-cyan-300/40 bg-cyan-500/10'
                : 'text-gray-400 border-transparent hover:border-cyan-500/25 hover:bg-gray-900/30 hover:text-gray-200'
            }`}
            role="radio"
            aria-checked={active}
            aria-label={`${meta.label} mode`}
            title={`${meta.label} mode`}
          >
            <ModeIcon size={14} className={active ? 'text-cyan-200' : 'text-gray-500'} aria-hidden="true" />
            {!compact ? <span data-mode-label data-active={active ? 'true' : undefined}>{m}</span> : null}
            {active ? (
              <span className="absolute left-2 right-2 -bottom-0.5 h-px bg-cyan-300/70" />
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
