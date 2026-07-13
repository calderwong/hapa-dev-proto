export type FormationVisualState = 'empty' | 'compatible' | 'staged' | 'active' | 'paused' | 'degraded' | 'conflict' | 'rejected';
export interface FormationVisualToken {
  state: FormationVisualState;
  label: string;
  glyph: string;
  pattern: 'dashed' | 'solid' | 'double' | 'crosshatched';
  tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
  motion: 'none' | 'pulse' | 'flow-in' | 'flow-out';
}

const TOKENS: Record<FormationVisualState, Omit<FormationVisualToken, 'state'>> = {
  empty: { label: 'Empty', glyph: '○', pattern: 'dashed', tone: 'neutral', motion: 'none' },
  compatible: { label: 'Compatible', glyph: '+', pattern: 'dashed', tone: 'info', motion: 'none' },
  staged: { label: 'Staged — not active', glyph: '◇', pattern: 'double', tone: 'warning', motion: 'none' },
  active: { label: 'Active responsibility', glyph: '●', pattern: 'solid', tone: 'success', motion: 'pulse' },
  paused: { label: 'Paused', glyph: 'Ⅱ', pattern: 'double', tone: 'warning', motion: 'none' },
  degraded: { label: 'Degraded', glyph: '△', pattern: 'crosshatched', tone: 'warning', motion: 'pulse' },
  conflict: { label: 'Conflict', glyph: '⚠', pattern: 'crosshatched', tone: 'danger', motion: 'pulse' },
  rejected: { label: 'Rejected', glyph: '×', pattern: 'solid', tone: 'danger', motion: 'none' },
};

export function formationVisualToken(state: FormationVisualState, reducedMotion = false): FormationVisualToken {
  const token = TOKENS[state];
  return { state, ...token, motion: reducedMotion ? 'none' : token.motion };
}

export function responsibilityVisualState(input: { bindingStatus?: string; runtimeStatus?: string; conflicts?: number; rejected?: boolean }): FormationVisualState {
  if (input.rejected) return 'rejected';
  if ((input.conflicts ?? 0) > 0) return 'conflict';
  if (input.runtimeStatus === 'degraded') return 'degraded';
  if (input.bindingStatus === 'active') return 'active';
  if (input.bindingStatus === 'paused') return 'paused';
  if (input.bindingStatus === 'staged') return 'staged';
  return 'empty';
}
