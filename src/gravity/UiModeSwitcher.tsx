import React from 'react'

import { MODE_META, type UiMode } from './uiModes'
import { useUiModeStore } from './useUiModeStore'

const MODES: UiMode[] = ['browse', 'inspect', 'navigate', 'forge', 'compose']

type UiModeSwitcherProps = {
  compact?: boolean
}

export const UiModeSwitcher: React.FC<UiModeSwitcherProps> = ({ compact = false }) => {
  const mode = useUiModeStore((s) => s.mode)
  const setMode = useUiModeStore((s) => s.setMode)

  return (
    <div className="flex items-center gap-1 rounded-full border border-cyan-500/25 bg-gray-950/35 px-2 py-1 backdrop-blur-md shadow-[0_0_18px_rgba(34,211,238,0.10)]">
      {MODES.map((m) => {
        const active = m === mode
        const meta = MODE_META[m]

        return (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`relative flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-mono uppercase tracking-[0.22em] transition-all bg-transparent ${
              active
                ? 'text-cyan-100 border-cyan-300/40 bg-cyan-500/10'
                : 'text-gray-400 border-transparent hover:border-cyan-500/25 hover:bg-gray-900/30 hover:text-gray-200'
            }`}
            aria-pressed={active}
            title={`${meta.label} mode`}
          >
            <rux-icon
              icon={meta.icon}
              size="extra-small"
              className={active ? 'text-cyan-200' : 'text-gray-500'}
            ></rux-icon>
            {!compact ? <span>{m}</span> : null}
            {active ? (
              <span className="absolute left-2 right-2 -bottom-0.5 h-px bg-cyan-300/70" />
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
