import type { ViewMode } from './viewer3DStore';

export type NexusScopeMode = 'local' | 'global';

export type NexusCameraPose = {
    target: [number, number, number];
    position: [number, number, number];
};

export type SavedConstellation = {
    id: string;
    name: string;
    focusedCardId?: string;
    cardIds: string[];
    pinnedNodeIds?: string[];
    viewMode: ViewMode;
    scopeMode: NexusScopeMode;
    activeLayers?: string[];
    showComponents?: boolean;
    cameraPose?: NexusCameraPose;
    cameraPreset?: 'focus' | 'top' | 'wide';
    notes?: string;
    createdAt: string;
    updatedAt?: string;
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export const NEXUS_SAVED_CONSTELLATIONS_KEY = 'hapa.nexus.savedConstellations.v1';
export const NEXUS_SAVED_CONSTELLATION_EXPORT_SCHEMA = 'hapa.nexus.savedConstellations.export.v1';
export const NEXUS_SAVED_CONSTELLATION_LIMIT = 12;
export const NEXUS_SAVED_CONSTELLATION_CARD_LIMIT = 160;
export const NEXUS_SAVED_CONSTELLATION_NOTE_LIMIT = 800;

export type SavedConstellationExport = {
    schema: typeof NEXUS_SAVED_CONSTELLATION_EXPORT_SCHEMA;
    exportedAt: string;
    constellations: SavedConstellation[];
};

const isFiniteTuple3 = (value: unknown): value is [number, number, number] => (
    Array.isArray(value)
    && value.length === 3
    && value.every((item) => typeof item === 'number' && Number.isFinite(item))
);

export const isNexusCameraPose = (value: unknown): value is NexusCameraPose => {
    if (!value || typeof value !== 'object') return false;
    const pose = value as NexusCameraPose;
    return isFiniteTuple3(pose.target) && isFiniteTuple3(pose.position);
};

export const sanitizeSavedConstellation = (value: unknown): SavedConstellation | null => {
    if (!value || typeof value !== 'object') return null;
    const item = value as Partial<SavedConstellation>;
    if (!item.id || !item.name || !Array.isArray(item.cardIds) || !item.createdAt) return null;

    const viewMode: ViewMode = ['constellation', 'focus', 'theatre', 'lineage', 'badges'].includes(item.viewMode as ViewMode)
        ? item.viewMode as ViewMode
        : 'constellation';
    const scopeMode: NexusScopeMode = item.scopeMode === 'global' ? 'global' : 'local';
    const cameraPose = isNexusCameraPose(item.cameraPose) ? item.cameraPose : undefined;
    const cameraPreset = item.cameraPreset === 'top' || item.cameraPreset === 'wide' || item.cameraPreset === 'focus'
        ? item.cameraPreset
        : undefined;
    const activeLayers = Array.isArray(item.activeLayers)
        ? Array.from(new Set(item.activeLayers.map(String).filter(Boolean))).slice(0, 24)
        : undefined;
    const pinnedNodeIds = Array.isArray(item.pinnedNodeIds)
        ? Array.from(new Set(item.pinnedNodeIds.map(String).filter(Boolean))).slice(0, NEXUS_SAVED_CONSTELLATION_CARD_LIMIT)
        : undefined;
    const notes = typeof item.notes === 'string'
        ? item.notes.slice(0, NEXUS_SAVED_CONSTELLATION_NOTE_LIMIT)
        : undefined;

    return {
        id: String(item.id),
        name: String(item.name).slice(0, 96),
        focusedCardId: item.focusedCardId ? String(item.focusedCardId) : undefined,
        cardIds: Array.from(new Set(item.cardIds.map(String).filter(Boolean))).slice(0, NEXUS_SAVED_CONSTELLATION_CARD_LIMIT),
        pinnedNodeIds,
        viewMode,
        scopeMode,
        activeLayers,
        showComponents: typeof item.showComponents === 'boolean' ? item.showComponents : undefined,
        cameraPose,
        cameraPreset,
        notes,
        createdAt: String(item.createdAt),
        updatedAt: item.updatedAt ? String(item.updatedAt) : undefined,
    };
};

const getDefaultStorage = (): StorageLike | null => {
    if (typeof window === 'undefined') return null;
    try {
        return window.localStorage;
    } catch {
        return null;
    }
};

export const readSavedConstellations = (storage: StorageLike | null = getDefaultStorage()): SavedConstellation[] => {
    if (!storage) return [];
    try {
        const raw = storage.getItem(NEXUS_SAVED_CONSTELLATIONS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed)) return [];
        return parsed
            .map(sanitizeSavedConstellation)
            .filter((item): item is SavedConstellation => Boolean(item))
            .slice(0, NEXUS_SAVED_CONSTELLATION_LIMIT);
    } catch {
        return [];
    }
};

export const writeSavedConstellations = (
    items: SavedConstellation[],
    storage: StorageLike | null = getDefaultStorage(),
): boolean => {
    if (!storage) return false;
    try {
        const sanitized = items
            .map(sanitizeSavedConstellation)
            .filter((item): item is SavedConstellation => Boolean(item))
            .slice(0, NEXUS_SAVED_CONSTELLATION_LIMIT);
        storage.setItem(NEXUS_SAVED_CONSTELLATIONS_KEY, JSON.stringify(sanitized));
        return true;
    } catch {
        return false;
    }
};

export const createSavedConstellation = (input: {
    activeModeLabel: string;
    name?: string;
    focusedCardId?: string;
    focusedCardName?: string;
    cardIds: string[];
    pinnedNodeIds?: string[];
    viewMode: ViewMode;
    scopeMode: NexusScopeMode;
    activeLayers?: string[];
    showComponents?: boolean;
    cameraPose?: NexusCameraPose | null;
    cameraPreset?: 'focus' | 'top' | 'wide';
    notes?: string;
    now?: string;
}): SavedConstellation => {
    const now = input.now || new Date().toISOString();
    const focusedLabel = input.focusedCardName || input.focusedCardId || 'Untitled';
    const name = input.name?.trim() || `${input.activeModeLabel}: ${String(focusedLabel).slice(0, 32)}`;
    const idBasis = `${input.focusedCardId || 'global'}-${input.viewMode}-${input.scopeMode}-${now}`;

    return {
        id: `constellation-${idBasis.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')}`,
        name,
        focusedCardId: input.focusedCardId,
        cardIds: Array.from(new Set(input.cardIds.map(String).filter(Boolean))).slice(0, NEXUS_SAVED_CONSTELLATION_CARD_LIMIT),
        pinnedNodeIds: input.pinnedNodeIds
            ? Array.from(new Set(input.pinnedNodeIds.map(String).filter(Boolean))).slice(0, NEXUS_SAVED_CONSTELLATION_CARD_LIMIT)
            : undefined,
        viewMode: input.viewMode,
        scopeMode: input.scopeMode,
        activeLayers: input.activeLayers
            ? Array.from(new Set(input.activeLayers.map(String).filter(Boolean))).slice(0, 24)
            : undefined,
        showComponents: input.showComponents,
        cameraPose: input.cameraPose || undefined,
        cameraPreset: input.cameraPreset,
        notes: input.notes?.slice(0, NEXUS_SAVED_CONSTELLATION_NOTE_LIMIT) || undefined,
        createdAt: now,
        updatedAt: now,
    };
};

export const upsertSavedConstellation = (
    items: SavedConstellation[],
    next: SavedConstellation,
): SavedConstellation[] => {
    const remaining = items.filter((item) => item.id !== next.id);
    return [next, ...remaining]
        .map(sanitizeSavedConstellation)
        .filter((item): item is SavedConstellation => Boolean(item))
        .slice(0, NEXUS_SAVED_CONSTELLATION_LIMIT);
};

export const renameSavedConstellation = (
    items: SavedConstellation[],
    id: string,
    name: string,
    notes: string | undefined,
    now: string = new Date().toISOString(),
): SavedConstellation[] => {
    return items
        .map((item) => item.id === id
            ? {
                ...item,
                name: name.trim() || item.name,
                notes: notes?.slice(0, NEXUS_SAVED_CONSTELLATION_NOTE_LIMIT) || undefined,
                updatedAt: now,
            }
            : item)
        .map(sanitizeSavedConstellation)
        .filter((item): item is SavedConstellation => Boolean(item))
        .slice(0, NEXUS_SAVED_CONSTELLATION_LIMIT);
};

export const deleteSavedConstellation = (
    items: SavedConstellation[],
    id: string,
): SavedConstellation[] => items.filter((item) => item.id !== id);

export const createSavedConstellationExport = (
    items: SavedConstellation[],
    now: string = new Date().toISOString(),
): SavedConstellationExport => ({
    schema: NEXUS_SAVED_CONSTELLATION_EXPORT_SCHEMA,
    exportedAt: now,
    constellations: items
        .map(sanitizeSavedConstellation)
        .filter((item): item is SavedConstellation => Boolean(item))
        .slice(0, NEXUS_SAVED_CONSTELLATION_LIMIT),
});

export const parseSavedConstellationImport = (input: string | unknown): SavedConstellation[] => {
    try {
        const parsed = typeof input === 'string' ? JSON.parse(input) : input;
        const candidates: unknown[] = Array.isArray(parsed)
            ? parsed
            : (parsed && typeof parsed === 'object' && Array.isArray((parsed as Partial<SavedConstellationExport>).constellations)
                ? (parsed as Partial<SavedConstellationExport>).constellations || []
                : []);

        return candidates
            .map(sanitizeSavedConstellation)
            .filter((item): item is SavedConstellation => Boolean(item))
            .slice(0, NEXUS_SAVED_CONSTELLATION_LIMIT);
    } catch {
        return [];
    }
};
