import { create } from 'zustand';
import {
    isNexusQualityMode,
    type NexusQualityLevel,
    type NexusQualityMode,
} from './nexusQuality';

export type ViewMode = 'constellation' | 'focus' | 'theatre' | 'lineage' | 'badges';

const VIEW_MODES: ViewMode[] = ['constellation', 'focus', 'theatre', 'lineage', 'badges'];
const VIEW_MODE_SESSION_KEY = 'hapa.nexus.viewMode';
const QUALITY_MODE_STORAGE_KEY = 'hapa.nexus.qualityMode';
const GLOBAL_MUTED_STORAGE_KEY = 'globalMuted';

const readSessionViewMode = (): ViewMode => {
    if (typeof window === 'undefined') return 'focus';
    try {
        const stored = window.sessionStorage.getItem(VIEW_MODE_SESSION_KEY);
        return VIEW_MODES.includes(stored as ViewMode) ? (stored as ViewMode) : 'focus';
    } catch {
        return 'focus';
    }
};

const writeSessionViewMode = (mode: ViewMode) => {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(VIEW_MODE_SESSION_KEY, mode);
    } catch {
        // Session persistence is a convenience; mode switching should still work.
    }
};

const readStoredQualityMode = (): NexusQualityMode => {
    if (typeof window === 'undefined') return 'auto';
    try {
        const stored = window.localStorage?.getItem(QUALITY_MODE_STORAGE_KEY);
        return isNexusQualityMode(stored) ? stored : 'auto';
    } catch {
        return 'auto';
    }
};

const writeStoredQualityMode = (mode: NexusQualityMode) => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage?.setItem(QUALITY_MODE_STORAGE_KEY, mode);
    } catch {
        // Quality persistence is optional; runtime controls should keep working.
    }
};

const readStoredGlobalMuted = (): boolean => {
    if (typeof window === 'undefined') return true;
    try {
        const stored = window.localStorage?.getItem(GLOBAL_MUTED_STORAGE_KEY);
        return stored === null ? true : stored === 'true';
    } catch {
        return true;
    }
};

export interface CardPosition {
    cardId: string;
    position: [number, number, number];
    rotation: [number, number, number];
    scale: number;
}

interface Viewer3DState {
    // View
    viewMode: ViewMode;
    focusedCardId: string | null;
    selectedCardIds: string[];
    isOpen: boolean;
    
    // Camera
    cameraPosition: [number, number, number];
    cameraTarget: [number, number, number];
    cameraTransitioning: boolean;
    
    // Media
    playingVideoIds: string[];
    globalMuted: boolean;
    
    // Performance
    qualityMode: NexusQualityMode;
    lodLevel: NexusQualityLevel;
    particlesEnabled: boolean;
    qualityAutoMessage: string | null;
    
    // Card positions (calculated)
    cardPositions: Map<string, CardPosition>;
    
    // Actions
    setOpen: (open: boolean) => void;
    focusCard: (cardId: string) => void;
    setViewMode: (mode: ViewMode) => void;
    setCameraPosition: (position: [number, number, number]) => void;
    setCameraTarget: (target: [number, number, number]) => void;
    setGlobalMuted: (muted: boolean) => void;
    setQualityMode: (mode: NexusQualityMode) => void;
    setAutoQualityLevel: (level: NexusQualityLevel, message?: string | null) => void;
    setCardPositions: (positions: Map<string, CardPosition>) => void;
    playVideo: (videoId: string) => void;
    stopVideo: (videoId: string) => void;
    setPlayingVideoIds: (videoIds: string[]) => void;
    stopAllVideos: () => void;
    resetView: () => void;
}

const DEFAULT_CAMERA_POSITION: [number, number, number] = [0, 0, 8];
const DEFAULT_CAMERA_TARGET: [number, number, number] = [0, 0, 0];
const initialQualityMode = readStoredQualityMode();
const initialLodLevel: NexusQualityLevel = initialQualityMode === 'auto' ? 'high' : initialQualityMode;

export const useViewer3DStore = create<Viewer3DState>((set) => ({
    // Initial state
    viewMode: readSessionViewMode(),
    focusedCardId: null,
    selectedCardIds: [],
    isOpen: false,
    
    cameraPosition: DEFAULT_CAMERA_POSITION,
    cameraTarget: DEFAULT_CAMERA_TARGET,
    cameraTransitioning: false,
    
    playingVideoIds: [],
    globalMuted: readStoredGlobalMuted(),
    
    qualityMode: initialQualityMode,
    lodLevel: initialLodLevel,
    particlesEnabled: initialLodLevel !== 'low',
    qualityAutoMessage: initialQualityMode === 'auto' ? 'Auto quality starts at high and downgrades on sustained low FPS.' : null,
    
    cardPositions: new Map(),
    
    // Actions
    setOpen: (open) => set({ isOpen: open }),
    
    focusCard: (cardId) => set({ 
        focusedCardId: cardId,
        cameraTransitioning: true,
    }),
    
    setViewMode: (mode) => {
        writeSessionViewMode(mode);
        set({ 
            viewMode: mode,
            cameraTransitioning: true,
        });
    },
    
    setCameraPosition: (position) => set({ cameraPosition: position }),
    setCameraTarget: (target) => set({ cameraTarget: target }),
    
    setGlobalMuted: (muted) => {
        set({ globalMuted: muted });
        try {
            window.localStorage?.setItem(GLOBAL_MUTED_STORAGE_KEY, String(muted));
        } catch {
            // Muting still works for the current session when storage is unavailable.
        }
    },

    setQualityMode: (mode) => {
        writeStoredQualityMode(mode);
        set((state) => {
            const nextLevel = mode === 'auto'
                ? state.lodLevel
                : mode;

            return {
                qualityMode: mode,
                lodLevel: nextLevel,
                particlesEnabled: nextLevel !== 'low',
                qualityAutoMessage: mode === 'auto'
                    ? 'Auto quality is watching sustained FPS and can step down to protect navigation.'
                    : null,
            };
        });
    },

    setAutoQualityLevel: (level, message = null) => set((state) => {
        if (state.qualityMode !== 'auto') return state;
        return {
            lodLevel: level,
            particlesEnabled: level !== 'low',
            qualityAutoMessage: message,
        };
    }),
    
    setCardPositions: (positions) => set({ cardPositions: positions }),
    
    playVideo: (videoId) => set((state) => ({
        playingVideoIds: Array.from(new Set([...state.playingVideoIds, videoId])),
    })),

    stopVideo: (videoId) => set((state) => ({
        playingVideoIds: state.playingVideoIds.filter(id => id !== videoId),
    })),

    setPlayingVideoIds: (videoIds) => set({
        playingVideoIds: Array.from(new Set(videoIds.filter(Boolean))).slice(0, 3),
    }),

    stopAllVideos: () => set({ playingVideoIds: [] }),

    resetView: () => {
        writeSessionViewMode('focus');
        set({
            cameraPosition: DEFAULT_CAMERA_POSITION,
            cameraTarget: DEFAULT_CAMERA_TARGET,
            viewMode: 'focus',
            cameraTransitioning: true,
        });
    },
}));
