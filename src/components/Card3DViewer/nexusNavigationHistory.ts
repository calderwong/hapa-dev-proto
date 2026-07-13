import type { ViewMode } from './viewer3DStore';
import type { NexusScopeMode } from './nexusConstellations';

export type NexusHistoryRelationship = 'self' | 'parent' | 'child' | 'sibling' | 'search' | 'saved-map' | 'fallback' | 'direct';

export type NexusHistoryEntry = {
    cardId: string;
    label?: string;
    viewMode: ViewMode;
    scopeMode: NexusScopeMode;
    relationship: NexusHistoryRelationship;
    at: string;
};

export type NexusNavigationHistoryState = {
    entries: NexusHistoryEntry[];
    index: number;
};

export const NEXUS_NAVIGATION_HISTORY_LIMIT = 24;

export const createNexusHistoryEntry = (input: {
    cardId?: string;
    label?: string;
    viewMode: ViewMode;
    scopeMode: NexusScopeMode;
    relationship?: NexusHistoryRelationship;
    now?: string;
}): NexusHistoryEntry | null => {
    if (!input.cardId) return null;
    return {
        cardId: String(input.cardId),
        label: input.label ? String(input.label).slice(0, 80) : undefined,
        viewMode: input.viewMode,
        scopeMode: input.scopeMode,
        relationship: input.relationship || 'direct',
        at: input.now || new Date().toISOString(),
    };
};

export const createNexusNavigationHistory = (entry: NexusHistoryEntry | null): NexusNavigationHistoryState => ({
    entries: entry ? [entry] : [],
    index: entry ? 0 : -1,
});

const sameHistoryTarget = (a: NexusHistoryEntry | undefined, b: NexusHistoryEntry): boolean => (
    Boolean(a)
    && a?.cardId === b.cardId
    && a?.viewMode === b.viewMode
    && a?.scopeMode === b.scopeMode
);

export const pushNexusNavigationHistory = (
    state: NexusNavigationHistoryState,
    entry: NexusHistoryEntry | null,
): NexusNavigationHistoryState => {
    if (!entry) return state;
    const current = state.entries[state.index];
    if (sameHistoryTarget(current, entry)) return state;

    const branch = state.index >= 0 ? state.entries.slice(0, state.index + 1) : [];
    const entries = [...branch, entry].slice(-NEXUS_NAVIGATION_HISTORY_LIMIT);
    return {
        entries,
        index: entries.length - 1,
    };
};

export const canNavigateNexusHistoryBack = (state: NexusNavigationHistoryState): boolean => state.index > 0;

export const canNavigateNexusHistoryForward = (state: NexusNavigationHistoryState): boolean => (
    state.index >= 0 && state.index < state.entries.length - 1
);

export const moveNexusNavigationHistory = (
    state: NexusNavigationHistoryState,
    direction: 'back' | 'forward',
): { state: NexusNavigationHistoryState; entry: NexusHistoryEntry | null } => {
    const nextIndex = direction === 'back' ? state.index - 1 : state.index + 1;
    if (nextIndex < 0 || nextIndex >= state.entries.length) {
        return { state, entry: null };
    }
    const nextState = { ...state, index: nextIndex };
    return { state: nextState, entry: nextState.entries[nextIndex] || null };
};

export const resetNexusNavigationHistory = (entry: NexusHistoryEntry | null): NexusNavigationHistoryState => (
    createNexusNavigationHistory(entry)
);
