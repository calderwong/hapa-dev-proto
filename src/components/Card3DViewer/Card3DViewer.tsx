import React, { Suspense, useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Environment, PerspectiveCamera } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import { ChevronLeft, ChevronRight, Copy, Crosshair, Download, ExternalLink, Film, Link2, LocateFixed, Pause, Pencil, Play, Repeat2, Trash2, Upload } from 'lucide-react';
import { Card3D, CompactCard3D } from './Card3D';
import { ComponentNode3D } from './ComponentNode3D';
import { CardConnections } from './CardConnections';
import { NexusAtlas2D } from './NexusAtlas2D';
import { NexusNavigator } from './NexusNavigator';
import { Spaceship } from './Spaceship';
import { useViewer3DStore } from './viewer3DStore';
import { useNexusAtlasWorker } from './useNexusAtlasWorker';
import {
    getNextHigherQualityLevel,
    getNextLowerQualityLevel,
    getNexusQualityProfile,
    NEXUS_QUALITY_DEGRADE_FPS,
    NEXUS_QUALITY_DEGRADE_SECONDS,
    NEXUS_QUALITY_RECOVER_FPS,
    NEXUS_QUALITY_RECOVER_SECONDS,
    NEXUS_QUALITY_TARGET_FPS,
    type NexusQualityMode,
} from './nexusQuality';
import {
    cardMatchesNexusMediaFilter,
    getNexusSearchNeighborhoodIds,
    getNexusSearchResults,
    tokenizeNexusSearchQuery,
    type NexusMediaKindFilter,
} from './nexusSearch';
import {
    buildNexusTimelineModel,
    clampNexusTimelineStep,
    getNexusTimelineStepLabel,
    selectNexusTimelineVisibleIds,
} from './nexusTimeline';
import {
    buildNexusTheatreQueue,
    clampNexusTheatreVideoBudget,
    selectActiveNexusTheatreVideos,
} from './nexusTheatre';
import { getNexusShipModePolicy } from './nexusShipMode';
import {
    createSavedConstellationExport,
    createSavedConstellation,
    deleteSavedConstellation,
    parseSavedConstellationImport,
    readSavedConstellations,
    renameSavedConstellation,
    upsertSavedConstellation,
    writeSavedConstellations,
    type NexusCameraPose,
    type SavedConstellation,
} from './nexusConstellations';
import {
    canNavigateNexusHistoryBack,
    canNavigateNexusHistoryForward,
    createNexusHistoryEntry,
    createNexusNavigationHistory,
    moveNexusNavigationHistory,
    pushNexusNavigationHistory,
    resetNexusNavigationHistory,
    type NexusHistoryEntry,
    type NexusHistoryRelationship,
    type NexusNavigationHistoryState,
} from './nexusNavigationHistory';
import { MODE_CONFIG, animationSpeedToMs } from '../../gravity/uiModes';
import { useUiModeStore } from '../../gravity/useUiModeStore';
import {
    extractGraphFromCard,
    addCardRelationships,
    type GraphNode
} from './graphTypes';
import { calculateNexusBadgeTier } from './nexusBadges';
import {
    getNexusViewModeFromKey,
    NEXUS_VIEW_MODE_BEHAVIOR,
    NEXUS_VIEW_MODE_LABELS,
    type NexusFormationType,
} from './nexusViewModes';

const PERF_SAMPLE_INTERVAL_MS = 500;
const PERF_WARNING_FPS = NEXUS_QUALITY_DEGRADE_FPS;
const PERF_WARNING_SECONDS = NEXUS_QUALITY_DEGRADE_SECONDS;
const CONSTELLATION_LAYOUT_SEED = 'nexus-constellation-v1';
const NEXUS_FOCUS_RING_CLASS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950';

const QUALITY_MODE_OPTIONS: Array<{ mode: NexusQualityMode; label: string; title: string }> = [
    { mode: 'auto', label: 'AUTO', title: 'Let Nexus lower quality after sustained low FPS' },
    { mode: 'low', label: 'LOW', title: 'Low quality: minimal motion, no bloom, focused textures only' },
    { mode: 'medium', label: 'MED', title: 'Medium quality: balanced effects and nearby textures' },
    { mode: 'high', label: 'HIGH', title: 'High quality: full stars, bloom, motion, and textures' },
];

const NEXUS_SEARCH_DEBOUNCE_MS = 180;
const MEDIA_KIND_FILTERS: Array<{ id: NexusMediaKindFilter; label: string }> = [
    { id: 'all', label: 'ALL' },
    { id: 'document', label: 'DOC' },
    { id: 'image', label: 'IMG' },
    { id: 'video', label: 'VID' },
    { id: 'audio', label: 'AUD' },
    { id: 'text', label: 'TXT' },
    { id: 'wiki', label: 'WIKI' },
];

const toFileUrl = (p?: string): string | undefined => {
    if (!p) return undefined;
    const raw = String(p);
    if (raw.startsWith('file://')) {
        if (!raw.startsWith('file:///')) {
            const after = raw.slice('file://'.length).replace(/\\/g, '/');
            if (/^[A-Za-z]:\//.test(after)) return `file:///${encodeURI(after)}`;
        }
        return raw;
    }
    if (raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('http://') || raw.startsWith('https://')) {
        return raw;
    }
    const normalized = raw.replace(/\\/g, '/');
    return `file:///${encodeURI(normalized)}`;
};

// Get thumbnail URL from card
const getCardThumbnail = (card: CardData): string | undefined => {
    if (card.thumbnail) return toFileUrl(card.thumbnail);
    const rec = card.cardRecord || {};
    if (rec.video?.thumbnailDataUrl) {
        return String(rec.video.thumbnailDataUrl);
    }
    if (rec.video?.thumbnail) {
        return toFileUrl(rec.video.thumbnail);
    }
    const heroIdx = rec.imageSet?.heroIndex || 0;
    if (rec.imageSet?.images?.[heroIdx]?.localPath) {
        return toFileUrl(rec.imageSet.images[heroIdx].localPath);
    }
    if (rec.image?.localPath) {
        return toFileUrl(rec.image.localPath);
    }
    if (card.mediaLocalPath && card.mediaKind === 'image') {
        return toFileUrl(card.mediaLocalPath);
    }
    return undefined;
};

// Get video URL from card
const getCardVideo = (card: CardData): string | undefined => {
    if (card.mediaKind === 'video' && card.mediaLocalPath) {
        return toFileUrl(card.mediaLocalPath);
    }
    return undefined;
};

const getCardMediaPath = (card: CardData | undefined): string | undefined => {
    if (!card) return undefined;
    const rec = (card.cardRecord || {}) as any;
    const heroIdx = rec.imageSet?.heroIndex || 0;
    return card.mediaLocalPath
        || rec.mediaLocalPath
        || rec.video?.localPath
        || rec.audio?.localPath
        || rec.image?.localPath
        || rec.imageSet?.images?.[heroIdx]?.localPath
        || rec.mediaPrompts?.generated_image_local
        || undefined;
};

const isVideoCard = (card: CardData | undefined): boolean => {
    if (!card) return false;
    const rec = (card.cardRecord || {}) as any;
    return card.mediaKind === 'video'
        || String(rec.video?.mimeType || '').startsWith('video/')
        || !!rec.video?.localPath;
};

const hasCardBodyContent = (card: CardData | undefined): boolean => {
    if (!card) return false;
    const rec = (card.cardRecord || {}) as any;
    return Boolean(
        rec.text
        || rec.content
        || rec.transcripts?.length
        || rec.summaries?.length
        || rec.wormhole?.transcripts?.length
        || rec.wormhole?.summaries?.length
    );
};

export interface CardData {
    cardId: string;
    name?: string;
    mediaKind?: string;
    thumbnail?: string;
    mediaLocalPath?: string;
    parentCardId?: string;
    createdAt?: string;
    cardRecord?: {
        parentCardId?: string;
        parentId?: string;
        childCardIds?: string[];
        children?: Array<{ cardId: string; type?: string; label?: string; imageUrl?: string; createdAt?: string }>;
        summaries?: any[];
        keyTerms?: any[];
        transcripts?: any[];
        imageSet?: {
            images?: { localPath: string; mimeType?: string; generatedAt?: string; craftedPrompt?: string }[];
            heroIndex?: number;
            displayOrder?: number[];
        };
        image?: { localPath: string; mimeType?: string };
        video?: { localPath: string; mimeType?: string; thumbnail?: string; thumbnailDataUrl?: string };
        audio?: { localPath: string; mimeType?: string };
        text?: string;
        content?: string;
        wormhole?: {
            transcripts?: any[];
            summaries?: any[];
            keyTerms?: any[];
        };

        // Hell Week / Thor-derived cards (common variants)
        truthAnalysis?: { facts?: string[]; desires?: string[] };
        truth_analysis?: { facts?: string[]; desires?: string[] };
        cardData?: { name?: string; lore?: string; skills?: Array<{ name?: string; description?: string; type?: string }> };
        card_data?: { name?: string; lore?: string; skills?: Array<{ name?: string; description?: string; type?: string }> };
    };
}

function getCardParentId(card: CardData | undefined): string | undefined {
    if (!card) return undefined;
    return card.cardRecord?.parentCardId || card.parentCardId || card.cardRecord?.parentId;
}

function getCardChildIds(card: CardData | undefined): string[] {
    if (!card) return [];
    const ids = new Set<string>();

    (card.cardRecord?.childCardIds || []).forEach((id) => {
        if (id) ids.add(id);
    });

    (card.cardRecord?.children || []).forEach((c) => {
        if (c?.cardId) ids.add(c.cardId);
    });

    return Array.from(ids);
}

const stableUnitInterval = (value: string): number => {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0) / 0xffffffff;
};

const stableJitter = (id: string, salt: string, amplitude: number): number => {
    return (stableUnitInterval(`${CONSTELLATION_LAYOUT_SEED}:${salt}:${id}`) - 0.5) * amplitude;
};

interface Card3DViewerProps {
    cards: CardData[];
    focusedCardId?: string;
    onCardSelect?: (cardId: string) => void;
    onClose?: () => void;
    onOpenCardInLibrary?: (cardId: string) => void;
    onAddCardToHand?: (card: CardData) => void;
    onAddCardToDeck?: (card: CardData) => void;
    onStageCardInFormation?: (card: CardData) => void;
    onSendCardToNode?: (card: CardData) => void;
    onRunCardBehavior?: (card: CardData) => void;
    onOpenCardAction?: (card: CardData, action: 'export-media' | 'create-loop' | 'extract-frame' | 'wormhole') => void;
    onDetachCardFromFormation?: (card: CardData) => void;
    onPromoteSavedConstellation?: (item: SavedConstellation) => void;
    onSearchQueryChange?: (q: string) => void;
    isSearching?: boolean;
    onRequestMoreGlobal?: () => void;
}

type InspectorActionStatus = {
    kind: 'ok' | 'warn';
    message: string;
};

type InspectorAction = {
    id: string;
    label: string;
    description: string;
    enabled: boolean;
    disabledReason?: string;
    icon: React.ComponentType<{ className?: string }>;
    onClick?: () => void | Promise<void>;
    confirmation?: string;
};

type NexusFallbackReason = {
    kind: 'feature-flag' | 'webgl-unavailable' | 'context-lost' | 'canvas-error';
    message: string;
};

type NexusAssetIssue = {
    id: string;
    targetId: string;
    source: string;
    message: string;
    at: string;
};

const NEXUS_FORCE_2D_FLAG = 'hapa.nexus.force2d';

const isNexusForce2DEnabled = (): boolean => {
    if (typeof window === 'undefined') return false;
    const hash = window.location.hash || '';
    const forcedByRoute = /(?:[?&](?:force2d|nexus2d)=1)(?:&|$)/i.test(hash);
    if (forcedByRoute) return true;

    try {
        return window.localStorage.getItem(NEXUS_FORCE_2D_FLAG) === '1'
            || window.sessionStorage.getItem(NEXUS_FORCE_2D_FLAG) === '1';
    } catch {
        return false;
    }
};

const canCreateWebGLContext = (): boolean => {
    if (typeof document === 'undefined') return true;
    try {
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        return !!context;
    } catch {
        return false;
    }
};

const getInitialFallbackReason = (): NexusFallbackReason | null => {
    if (isNexusForce2DEnabled()) {
        return {
            kind: 'feature-flag',
            message: '3D Nexus is disabled by the local 2D fallback flag.',
        };
    }

    if (!canCreateWebGLContext()) {
        return {
            kind: 'webgl-unavailable',
            message: 'WebGL is unavailable in this browser session.',
        };
    }

    return null;
};

const clearNexusForce2DFlag = () => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.removeItem(NEXUS_FORCE_2D_FLAG);
        window.sessionStorage.removeItem(NEXUS_FORCE_2D_FLAG);
    } catch {
        // Ignore storage failures; retry can still remount the 3D path.
    }

    const hash = window.location.hash || '';
    if (!/[?&](?:force2d|nexus2d)=1(?:&|$)/i.test(hash)) return;

    const [pathPart, queryPart = ''] = hash.split('?');
    const params = new URLSearchParams(queryPart);
    params.delete('force2d');
    params.delete('nexus2d');
    const nextQuery = params.toString();
    const nextHash = nextQuery ? `${pathPart}?${nextQuery}` : pathPart;
    const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;

    if (window.history?.replaceState) {
        window.history.replaceState(null, document.title, nextUrl);
    } else {
        window.location.hash = nextHash;
    }
};

// Calculate positions for cards in constellation view
const calculateConstellationPositions = (
    focusedCard: CardData,
    parentCard: CardData | undefined,
    childCards: CardData[],
    siblingCards: CardData[],
    contextCards: CardData[] = [] // Nearby cards for context
): Map<string, [number, number, number]> => {
    const positions = new Map<string, [number, number, number]>();

    // Focused card at center
    positions.set(focusedCard.cardId, [0, 0, 0]);

    // Parent above
    if (parentCard) {
        positions.set(parentCard.cardId, [0, 2.5, -1.5]);
    }

    // Children in arc below
    childCards.forEach((child, i) => {
        const angle = (i - (childCards.length - 1) / 2) * 0.6;
        const x = Math.sin(angle) * 3;
        const z = Math.cos(angle) * 1.5 - 1;
        positions.set(child.cardId, [x, -2.5, z]);
    });

    // Siblings on sides (closer to center)
    siblingCards.forEach((sibling, i) => {
        const side = i % 2 === 0 ? 1 : -1;
        const offset = Math.floor(i / 2) + 1;
        positions.set(sibling.cardId, [side * 3 * offset, 0, -1]);
    });

    // Context cards - arrange in a ring around the constellation
    contextCards.forEach((card, i) => {
        if (positions.has(card.cardId)) return; // Skip if already positioned

        const angle = (i / contextCards.length) * Math.PI * 2 + Math.PI / 4;
        const radius = 5;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius - 2;
        const y = stableJitter(card.cardId, 'context-y', 1); // Stable vertical variation.
        positions.set(card.cardId, [x, y, z]);
    });

    return positions;
};

type CameraPose = NexusCameraPose;

type NexusPerformanceSnapshot = {
    fps: number;
    frameMs: number;
    activeTextures: number;
    renderCalls: number;
    triangles: number;
    visibleCards: number;
    visibleEdges: number;
    componentNodes: number;
    qualityTier: string;
    lowFpsSeconds: number;
    warning: string | null;
};

type NexusSceneCounts = {
    visibleCards: number;
    visibleEdges: number;
    componentNodes: number;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const makeInitialPerformanceSnapshot = (): NexusPerformanceSnapshot => ({
    fps: 0,
    frameMs: 0,
    activeTextures: 0,
    renderCalls: 0,
    triangles: 0,
    visibleCards: 0,
    visibleEdges: 0,
    componentNodes: 0,
    qualityTier: 'high',
    lowFpsSeconds: 0,
    warning: null,
});

const CanvasPerformanceProbe: React.FC<{
    counts: NexusSceneCounts;
    qualityTier: string;
    onSample: (sample: NexusPerformanceSnapshot) => void;
}> = ({ counts, qualityTier, onSample }) => {
    const { gl } = useThree();
    const elapsedMsRef = useRef(0);
    const smoothedFpsRef = useRef(0);
    const smoothedFrameMsRef = useRef(0);
    const lowFpsSecondsRef = useRef(0);

    useEffect(() => {
        lowFpsSecondsRef.current = 0;
        elapsedMsRef.current = 0;
    }, [qualityTier]);

    useFrame((_state, delta) => {
        const frameMs = delta * 1000;
        const instantaneousFps = delta > 0 ? 1 / delta : 0;
        const previousFps = smoothedFpsRef.current || instantaneousFps;
        const previousFrameMs = smoothedFrameMsRef.current || frameMs;

        smoothedFpsRef.current = lerp(previousFps, instantaneousFps, 0.12);
        smoothedFrameMsRef.current = lerp(previousFrameMs, frameMs, 0.12);

        if (smoothedFpsRef.current < PERF_WARNING_FPS) {
            lowFpsSecondsRef.current += delta;
        } else {
            lowFpsSecondsRef.current = 0;
        }

        elapsedMsRef.current += frameMs;
        if (elapsedMsRef.current < PERF_SAMPLE_INTERVAL_MS) return;
        elapsedMsRef.current = 0;

        const warning = lowFpsSecondsRef.current >= PERF_WARNING_SECONDS
            ? `FPS below ${PERF_WARNING_FPS} for ${Math.round(lowFpsSecondsRef.current)}s`
            : null;

        onSample({
            fps: Math.round(smoothedFpsRef.current),
            frameMs: Number(smoothedFrameMsRef.current.toFixed(1)),
            activeTextures: gl.info.memory.textures || 0,
            renderCalls: gl.info.render.calls || 0,
            triangles: gl.info.render.triangles || 0,
            visibleCards: counts.visibleCards,
            visibleEdges: counts.visibleEdges,
            componentNodes: counts.componentNodes,
            qualityTier,
            lowFpsSeconds: Number(lowFpsSecondsRef.current.toFixed(1)),
            warning,
        });
    });

    return null;
};

const CameraRig: React.FC<{
    pose: CameraPose | null;
    orbitRef: React.MutableRefObject<any | null>;
    onArrive?: () => void;
    lerpT: number;
    reduceMotion: boolean;
}> = ({ pose, orbitRef, onArrive, lerpT, reduceMotion }) => {
    const { camera } = useThree();
    const poseRef = useRef<CameraPose | null>(null);
    const settledFramesRef = useRef(0);
    const hasArrivedRef = useRef(false);

    useEffect(() => {
        poseRef.current = pose;
        settledFramesRef.current = 0;
        hasArrivedRef.current = false;
    }, [pose]);

    useFrame((_state, delta) => {
        const currentPose = poseRef.current;
        const controls = orbitRef.current;
        if (!currentPose || !controls) return;

        const [tx, ty, tz] = currentPose.target;
        const [px, py, pz] = currentPose.position;

        if (reduceMotion) {
            controls.target.set(tx, ty, tz);
            camera.position.set(px, py, pz);
            controls.update();

            if (!hasArrivedRef.current) {
                hasArrivedRef.current = true;
                poseRef.current = null;
                onArrive?.();
            }
            return;
        }

        const baseT = Math.max(0, Math.min(1, lerpT));
        const t = 1 - Math.pow(1 - baseT, delta * 60);

        controls.target.set(
            lerp(controls.target.x, tx, t),
            lerp(controls.target.y, ty, t),
            lerp(controls.target.z, tz, t),
        );

        camera.position.set(
            lerp(camera.position.x, px, t),
            lerp(camera.position.y, py, t),
            lerp(camera.position.z, pz, t),
        );

        controls.update();

        const dx = camera.position.x - px;
        const dy = camera.position.y - py;
        const dz = camera.position.z - pz;
        const posDist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        const txd = controls.target.x - tx;
        const tyd = controls.target.y - ty;
        const tzd = controls.target.z - tz;
        const targetDist = Math.sqrt(txd * txd + tyd * tyd + tzd * tzd);

        if (posDist < 0.03 && targetDist < 0.03) {
            settledFramesRef.current += 1;
        } else {
            settledFramesRef.current = 0;
        }

        if (!hasArrivedRef.current && settledFramesRef.current >= 8) {
            hasArrivedRef.current = true;
            poseRef.current = null;
            onArrive?.();
        }
    });

    return null;
};

class NexusCanvasErrorBoundary extends React.Component<
    {
        children: React.ReactNode;
        resetKey: number;
        onError: (error: Error, errorInfo: React.ErrorInfo) => void;
    },
    { error: Error | null }
> {
    state = { error: null };

    static getDerivedStateFromError(error: Error) {
        return { error };
    }

    componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
        this.props.onError(error, errorInfo);
    }

    componentDidUpdate(prevProps: { resetKey: number }) {
        if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
            this.setState({ error: null });
        }
    }

    render() {
        if (this.state.error) return null;
        return this.props.children;
    }
}

const WebGLContextMonitor: React.FC<{
    onContextLost: () => void;
}> = ({ onContextLost }) => {
    const { gl } = useThree();

    useEffect(() => {
        const canvas = gl.domElement;
        const handleContextLost = (event: Event) => {
            event.preventDefault();
            onContextLost();
        };

        canvas.addEventListener('webglcontextlost', handleContextLost, false);
        return () => {
            canvas.removeEventListener('webglcontextlost', handleContextLost, false);
        };
    }, [gl, onContextLost]);

    return null;
};

const copyText = async (value: string): Promise<void> => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
    }
    await navigator.clipboard.writeText(value);
};

const InspectorActionButton: React.FC<{ action: InspectorAction }> = ({ action }) => {
    const Icon = action.icon;
    const handleClick = () => {
        if (!action.enabled || !action.onClick) return;
        if (action.confirmation && typeof window !== 'undefined' && !window.confirm(action.confirmation)) {
            return;
        }
        void action.onClick();
    };

    return (
        <div>
            <button
                type="button"
                disabled={!action.enabled}
                data-nexus-inspector-action={action.id}
                onClick={handleClick}
                title={action.enabled ? action.description : action.disabledReason || action.description}
                className={`${NEXUS_FOCUS_RING_CLASS} w-full rounded-lg border px-2 py-2 text-left transition-all ${
                    action.enabled
                        ? 'border-cyan-500/25 bg-gray-900/45 text-cyan-100 hover:border-cyan-400/45 hover:bg-cyan-950/20'
                        : 'cursor-not-allowed border-gray-800 bg-gray-900/20 text-gray-600'
                }`}
            >
                <div className="flex items-start gap-2">
                    <Icon className={`mt-0.5 h-3.5 w-3.5 flex-shrink-0 ${action.enabled ? 'text-cyan-300' : 'text-gray-700'}`} />
                    <div className="min-w-0">
                        <div className="text-[10px] font-mono uppercase tracking-widest">{action.label}</div>
                        <div className={`mt-0.5 text-[9px] leading-snug ${action.enabled ? 'text-gray-400' : 'text-gray-600'}`}>
                            {action.description}
                        </div>
                    </div>
                </div>
            </button>
            {!action.enabled && action.disabledReason && (
                <div className="mt-1 px-1 text-[9px] leading-snug text-gray-600">{action.disabledReason}</div>
            )}
        </div>
    );
};

const NexusFallback2D: React.FC<{
    cards: CardData[];
    focusedCard: CardData | undefined;
    parentCard: CardData | undefined;
    childCards: CardData[];
    siblingCards: CardData[];
    assetIssues: NexusAssetIssue[];
    reason: NexusFallbackReason;
    onSelectCard: (cardId: string) => void;
    onRetry3D: () => void;
    onClose?: () => void;
    onOpenCardInLibrary?: (cardId: string) => void;
}> = ({
    cards,
    focusedCard,
    parentCard,
    childCards,
    siblingCards,
    assetIssues,
    reason,
    onSelectCard,
    onRetry3D,
    onClose,
    onOpenCardInLibrary,
}) => {
    const focusedId = focusedCard?.cardId;
    const keep2D = () => {
        try {
            window.localStorage.setItem(NEXUS_FORCE_2D_FLAG, '1');
        } catch {
            // Best-effort local preference.
        }
    };

    return (
        <div
            className="fixed inset-0 z-[70] bg-black text-gray-100"
            data-nexus-fallback="2d"
            data-nexus-fallback-kind={reason.kind}
            role="region"
            aria-label="2D Nexus fallback relationship map"
        >
            <button
                onClick={onClose}
                aria-label="Close Nexus"
                className={`${NEXUS_FOCUS_RING_CLASS} absolute top-4 right-4 z-50 p-3 bg-gray-900/80 hover:bg-red-500/30 border border-gray-700 hover:border-red-500/50 rounded-lg text-gray-400 hover:text-red-400 transition-all`}
                title="Close"
            >
                <span className="text-xl">x</span>
            </button>

            <div className="h-full overflow-hidden grid grid-cols-[minmax(260px,340px)_1fr]">
                <aside className="border-r border-cyan-500/20 bg-gray-950/95 p-4 overflow-auto">
                    <div className="text-[10px] uppercase tracking-widest text-cyan-300 font-bold">Nexus Fallback</div>
                    <div className="mt-2 rounded-lg border border-amber-500/25 bg-amber-950/20 p-3">
                        <div className="text-xs font-mono text-amber-200">{reason.message}</div>
                        <div className="mt-2 flex gap-2">
                            <button
                                onPointerDown={(event) => {
                                    event.preventDefault();
                                    onRetry3D();
                                }}
                                onClick={onRetry3D}
                                className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded text-[10px] font-mono bg-cyan-900/30 border border-cyan-500/35 text-cyan-100 hover:border-cyan-400`}
                            >
                                RETRY 3D
                            </button>
                            <button
                                onClick={keep2D}
                                className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded text-[10px] font-mono bg-gray-900/50 border border-gray-800 text-gray-300 hover:border-gray-600`}
                            >
                                KEEP 2D
                            </button>
                        </div>
                    </div>

                    <div className="mt-4 text-[10px] uppercase tracking-widest text-gray-500 font-bold">Cards</div>
                    <div className="mt-2 space-y-1">
                        {cards.slice(0, 120).map((card) => {
                            const active = card.cardId === focusedId;
                            return (
                                <button
                                    key={card.cardId}
                                    onClick={() => onSelectCard(card.cardId)}
                                    aria-current={active ? 'true' : undefined}
                                    className={`${NEXUS_FOCUS_RING_CLASS} w-full text-left px-2 py-2 rounded-lg border text-xs transition-all ${
                                        active
                                            ? 'bg-cyan-900/30 border-cyan-500/45 text-cyan-100'
                                            : 'bg-gray-900/45 border-gray-800 text-gray-300 hover:border-cyan-500/20 hover:text-white'
                                    }`}
                                >
                                    <div className="truncate font-mono">{card.name || card.cardId}</div>
                                    <div className="mt-0.5 truncate text-[10px] font-mono text-gray-500">{card.cardId}</div>
                                </button>
                            );
                        })}
                    </div>
                </aside>

                <main className="min-w-0 overflow-auto p-6">
                    <div className="max-w-5xl space-y-4">
                        <div className="rounded-xl border border-purple-500/20 bg-gray-950/80 p-4">
                            <div className="text-[10px] uppercase tracking-widest text-purple-300 font-bold">Selected Card</div>
                            <div className="mt-2 text-xl font-mono text-white">{focusedCard?.name || 'No card selected'}</div>
                            <div className="mt-1 text-xs font-mono text-gray-500">{focusedCard?.cardId}</div>
                            <button
                                type="button"
                                disabled={!focusedCard || !onOpenCardInLibrary}
                                onClick={() => focusedCard && onOpenCardInLibrary?.(focusedCard.cardId)}
                                data-nexus-inspector-action="open-library"
                                className={`${NEXUS_FOCUS_RING_CLASS} mt-3 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-[10px] font-mono uppercase tracking-widest transition-all ${
                                    focusedCard && onOpenCardInLibrary
                                        ? 'border-cyan-500/30 bg-cyan-950/20 text-cyan-100 hover:border-cyan-300/60'
                                        : 'cursor-not-allowed border-gray-800 bg-gray-900/25 text-gray-600'
                                }`}
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Open Library
                            </button>
                            <div className="mt-3 grid grid-cols-3 gap-2">
                                <div className="rounded-lg bg-gray-900/50 border border-gray-800 p-3">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Parent</div>
                                    <button
                                        disabled={!parentCard}
                                        onClick={() => parentCard && onSelectCard(parentCard.cardId)}
                                        className={`${NEXUS_FOCUS_RING_CLASS} mt-1 rounded text-left text-xs font-mono ${parentCard ? 'text-cyan-200 hover:text-cyan-100' : 'text-gray-600'}`}
                                    >
                                        {parentCard?.name || 'None'}
                                    </button>
                                </div>
                                <div className="rounded-lg bg-gray-900/50 border border-gray-800 p-3">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Children</div>
                                    <div className="mt-1 text-xs font-mono text-purple-200">{childCards.length}</div>
                                </div>
                                <div className="rounded-lg bg-gray-900/50 border border-gray-800 p-3">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Siblings</div>
                                    <div className="mt-1 text-xs font-mono text-emerald-200">{siblingCards.length}</div>
                                </div>
                            </div>
                        </div>

                        <div className="grid md:grid-cols-3 gap-4">
                            <section className="rounded-xl border border-purple-500/20 bg-gray-950/70 p-4">
                                <div className="text-[10px] uppercase tracking-widest text-purple-300 font-bold">Children</div>
                                <div className="mt-3 space-y-2">
                                    {childCards.length === 0 && <div className="text-xs text-gray-500">No children recorded.</div>}
                                    {childCards.map((card) => (
                                        <button
                                            key={card.cardId}
                                            onClick={() => onSelectCard(card.cardId)}
                                            className={`${NEXUS_FOCUS_RING_CLASS} w-full text-left rounded-lg border border-purple-500/15 bg-gray-900/45 px-3 py-2 text-xs font-mono text-purple-100 hover:border-purple-500/35`}
                                        >
                                            {card.name || card.cardId}
                                        </button>
                                    ))}
                                </div>
                            </section>

                            <section className="rounded-xl border border-emerald-500/20 bg-gray-950/70 p-4">
                                <div className="text-[10px] uppercase tracking-widest text-emerald-300 font-bold">Siblings</div>
                                <div className="mt-3 space-y-2">
                                    {siblingCards.length === 0 && <div className="text-xs text-gray-500">No siblings recorded.</div>}
                                    {siblingCards.map((card) => (
                                        <button
                                            key={card.cardId}
                                            onClick={() => onSelectCard(card.cardId)}
                                            className={`${NEXUS_FOCUS_RING_CLASS} w-full text-left rounded-lg border border-emerald-500/15 bg-gray-900/45 px-3 py-2 text-xs font-mono text-emerald-100 hover:border-emerald-500/35`}
                                        >
                                            {card.name || card.cardId}
                                        </button>
                                    ))}
                                </div>
                            </section>

                            <section className="rounded-xl border border-cyan-500/20 bg-gray-950/70 p-4">
                                <div className="text-[10px] uppercase tracking-widest text-cyan-300 font-bold">Actions</div>
                                <div className="mt-3 space-y-2">
                                    <button
                                        type="button"
                                        disabled={!focusedCard || !onOpenCardInLibrary}
                                        onClick={() => focusedCard && onOpenCardInLibrary?.(focusedCard.cardId)}
                                        data-nexus-fallback-action="open-library"
                                        className={`${NEXUS_FOCUS_RING_CLASS} w-full rounded-lg border px-3 py-2 text-left text-xs font-mono transition-all ${
                                            focusedCard && onOpenCardInLibrary
                                                ? 'border-cyan-500/25 bg-cyan-950/20 text-cyan-100 hover:border-cyan-400/45'
                                                : 'cursor-not-allowed border-gray-800 bg-gray-900/20 text-gray-600'
                                        }`}
                                    >
                                        Open Library
                                    </button>
                                    <button
                                        type="button"
                                        onClick={onRetry3D}
                                        data-nexus-fallback-action="retry-3d"
                                        className={`${NEXUS_FOCUS_RING_CLASS} w-full rounded-lg border border-cyan-500/20 bg-gray-900/45 px-3 py-2 text-left text-xs font-mono text-cyan-100 hover:border-cyan-400/45`}
                                    >
                                        Retry 3D
                                    </button>
                                    <button
                                        type="button"
                                        onClick={keep2D}
                                        data-nexus-fallback-action="keep-2d"
                                        className={`${NEXUS_FOCUS_RING_CLASS} w-full rounded-lg border border-gray-800 bg-gray-900/45 px-3 py-2 text-left text-xs font-mono text-gray-300 hover:border-gray-600`}
                                    >
                                        Keep 2D
                                    </button>
                                </div>
                            </section>

                            <section className="rounded-xl border border-cyan-500/20 bg-gray-950/70 p-4">
                                <div className="text-[10px] uppercase tracking-widest text-cyan-300 font-bold">Asset Issues</div>
                                <div className="mt-3 space-y-2">
                                    {assetIssues.length === 0 && <div className="text-xs text-gray-500">No asset load failures reported.</div>}
                                    {assetIssues.slice(0, 8).map((issue) => (
                                        <div key={issue.id} className="rounded-lg border border-amber-500/20 bg-amber-950/15 px-3 py-2">
                                            <div className="text-xs font-mono text-amber-200 truncate">{issue.targetId}</div>
                                            <div className="mt-0.5 text-[10px] text-gray-400 truncate">{issue.source}</div>
                                            <div className="mt-1 text-[10px] text-gray-500">{issue.message}</div>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        </div>
                    </div>
                </main>
            </div>
        </div>
    );
};

type FormationType = NexusFormationType;

const FORMATION_LABELS: Record<FormationType, string> = {
    spiral: 'SPIRAL',
    helix: 'HELIX',
    sphere: 'SPHERE',
    grid: 'GRID',
    cylinder: 'CYLINDER',
    wave: 'WAVE',
    dna: 'DNA',
};

const MEDIA_COMPONENT_TYPES = new Set(['image', 'video', 'audio']);

type EdgeLayerId = 'lineage' | 'sibling' | 'contains' | 'derived' | 'generated' | 'reference';

type EdgeLayerState = Record<EdgeLayerId, boolean>;

const EDGE_LAYER_DEFAULTS: EdgeLayerState = {
    lineage: true,
    sibling: true,
    contains: true,
    derived: true,
    generated: true,
    reference: true,
};

const EDGE_LAYER_DEFS: Array<{
    id: EdgeLayerId;
    label: string;
    shortLabel: string;
    lineClass: string;
    textClass: string;
}> = [
    { id: 'lineage', label: 'Lineage', shortLabel: 'LINE', lineClass: 'border-t-4 border-solid border-cyan-400', textClass: 'text-cyan-200' },
    { id: 'sibling', label: 'Sibling', shortLabel: 'SIB', lineClass: 'border-t-2 border-solid border-emerald-400', textClass: 'text-emerald-200' },
    { id: 'contains', label: 'Contains', shortLabel: 'PART', lineClass: 'border-t border-solid border-gray-400/70', textClass: 'text-gray-200' },
    { id: 'derived', label: 'Derived', shortLabel: 'DRV', lineClass: 'border-t-2 border-dashed border-purple-400', textClass: 'text-purple-200' },
    { id: 'generated', label: 'Generated', shortLabel: 'GEN', lineClass: 'border-t-2 border-dashed border-amber-400', textClass: 'text-amber-200' },
    { id: 'reference', label: 'Reference', shortLabel: 'REF', lineClass: 'border-t-2 border-dashed border-blue-400', textClass: 'text-blue-200' },
];

type SavedViewerState = {
    scopeMode: 'local' | 'global';
    showComponents?: boolean;
    edgeLayerFilters?: EdgeLayerState;
};

const getActiveEdgeLayerIds = (state: EdgeLayerState): string[] => (
    EDGE_LAYER_DEFS
        .filter((def) => state[def.id])
        .map((def) => def.id)
);

const edgeLayerStateFromIds = (ids: string[] | undefined): EdgeLayerState | undefined => {
    if (!Array.isArray(ids)) return undefined;
    const active = new Set(ids);
    return EDGE_LAYER_DEFS.reduce<EdgeLayerState>((next, def) => {
        next[def.id] = active.has(def.id);
        return next;
    }, { ...EDGE_LAYER_DEFAULTS });
};

const getEdgeLayerId = (type: string): EdgeLayerId => {
    if (type === 'parent-child') return 'lineage';
    if (type === 'sibling') return 'sibling';
    if (type === 'card-component') return 'contains';
    if (type === 'generated') return 'generated';
    if (type === 'reference') return 'reference';
    return 'derived';
};

const calculateFormationPositions = (
    orderedCards: CardData[],
    formation: FormationType,
): Map<string, [number, number, number]> => {
    const positions = new Map<string, [number, number, number]>();
    const n = orderedCards.length;
    if (n === 0) return positions;

    switch (formation) {
        case 'spiral': {
            // Flat golden-angle spiral (original)
            const goldenAngle = Math.PI * (3 - Math.sqrt(5));
            const spacing = 0.55;
            orderedCards.forEach((card, i) => {
                const r = spacing * Math.sqrt(i);
                const theta = i * goldenAngle;
                const x = r * Math.cos(theta);
                const z = r * Math.sin(theta);
                const y = ((i % 31) - 15) * 0.012;
                positions.set(card.cardId, [x, y, z]);
            });
            break;
        }
        case 'helix': {
            // Vertical helix / corkscrew
            const radius = 4;
            const pitch = 0.6; // vertical rise per revolution
            const turnsPerCard = 0.15;
            orderedCards.forEach((card, i) => {
                const theta = i * turnsPerCard * Math.PI * 2;
                const x = radius * Math.cos(theta);
                const z = radius * Math.sin(theta);
                const y = i * pitch - (n * pitch) / 2;
                positions.set(card.cardId, [x, y, z]);
            });
            break;
        }
        case 'sphere': {
            // Fibonacci sphere distribution
            const radius = Math.max(4, Math.sqrt(n) * 0.8);
            const goldenRatio = (1 + Math.sqrt(5)) / 2;
            orderedCards.forEach((card, i) => {
                const theta = 2 * Math.PI * i / goldenRatio;
                const phi = Math.acos(1 - 2 * (i + 0.5) / n);
                const x = radius * Math.sin(phi) * Math.cos(theta);
                const y = radius * Math.cos(phi);
                const z = radius * Math.sin(phi) * Math.sin(theta);
                positions.set(card.cardId, [x, y, z]);
            });
            break;
        }
        case 'grid': {
            // 3D grid with layers
            const cols = Math.ceil(Math.cbrt(n) * 1.5);
            const rows = Math.ceil(Math.sqrt(n / cols));
            const spacing = 3.5;
            orderedCards.forEach((card, i) => {
                const layer = Math.floor(i / (cols * rows));
                const inLayer = i % (cols * rows);
                const col = inLayer % cols;
                const row = Math.floor(inLayer / cols);
                const x = (col - cols / 2) * spacing;
                const y = (layer - Math.floor(n / (cols * rows)) / 2) * spacing * 1.2;
                const z = (row - rows / 2) * spacing;
                positions.set(card.cardId, [x, y, z]);
            });
            break;
        }
        case 'cylinder': {
            // Vertical cylinder with cards on surface
            const radius = 5;
            const cardsPerRing = Math.max(6, Math.ceil(Math.sqrt(n)));
            const ringSpacing = 2.5;
            orderedCards.forEach((card, i) => {
                const ring = Math.floor(i / cardsPerRing);
                const inRing = i % cardsPerRing;
                const theta = (inRing / cardsPerRing) * Math.PI * 2 + ring * 0.3;
                const x = radius * Math.cos(theta);
                const z = radius * Math.sin(theta);
                const y = ring * ringSpacing - (Math.floor(n / cardsPerRing) * ringSpacing) / 2;
                positions.set(card.cardId, [x, y, z]);
            });
            break;
        }
        case 'wave': {
            // Sinusoidal wave grid
            const cols = Math.ceil(Math.sqrt(n * 2));
            const spacing = 3;
            const amplitude = 3;
            const frequency = 0.4;
            orderedCards.forEach((card, i) => {
                const col = i % cols;
                const row = Math.floor(i / cols);
                const x = (col - cols / 2) * spacing;
                const z = (row - Math.floor(n / cols) / 2) * spacing;
                const y = Math.sin(col * frequency) * Math.cos(row * frequency) * amplitude;
                positions.set(card.cardId, [x, y, z]);
            });
            break;
        }
        case 'dna': {
            // Double helix (DNA structure)
            const radius = 3;
            const pitch = 0.5;
            const turnsPerCard = 0.2;
            orderedCards.forEach((card, i) => {
                const strand = i % 2; // alternate between two strands
                const pairIndex = Math.floor(i / 2);
                const theta = pairIndex * turnsPerCard * Math.PI * 2 + strand * Math.PI;
                const x = radius * Math.cos(theta);
                const z = radius * Math.sin(theta);
                const y = pairIndex * pitch - (Math.floor(n / 2) * pitch) / 2;
                positions.set(card.cardId, [x, y, z]);
            });
            break;
        }
    }

    return positions;
};

export const Card3DViewer: React.FC<Card3DViewerProps> = ({
    cards,
    focusedCardId,
    onCardSelect,
    onClose,
    onOpenCardInLibrary,
    onAddCardToHand,
    onAddCardToDeck,
    onStageCardInFormation,
    onSendCardToNode,
    onRunCardBehavior,
    onOpenCardAction,
    onDetachCardFromFormation,
    onPromoteSavedConstellation,
    onSearchQueryChange,
    isSearching = false,
    onRequestMoreGlobal,
}) => {
    const {
        viewMode,
        globalMuted,
        playingVideoIds,
        qualityMode,
        lodLevel,
        qualityAutoMessage,
        focusCard,
        setViewMode,
        setGlobalMuted,
        setQualityMode,
        setAutoQualityLevel,
        setPlayingVideoIds,
        stopAllVideos,
    } = useViewer3DStore();
    const activeMode = NEXUS_VIEW_MODE_BEHAVIOR[viewMode];

    const uiMode = useUiModeStore((s) => s.mode);
    const uiModeState = MODE_CONFIG[uiMode];
    const uiAnimMs = animationSpeedToMs(uiModeState.animationSpeed);
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;
        const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

        const handleChange = () => setPrefersReducedMotion(mediaQuery.matches);
        handleChange();

        if (typeof mediaQuery.addEventListener === 'function') {
            mediaQuery.addEventListener('change', handleChange);
            return () => mediaQuery.removeEventListener('change', handleChange);
        }

        mediaQuery.addListener(handleChange);
        return () => mediaQuery.removeListener(handleChange);
    }, []);

    const cameraLerpT = useMemo(() => {
        if (prefersReducedMotion) return 1;
        const baselineMs = 280;
        const baseT = 0.12;
        const raw = baseT * (baselineMs / Math.max(1, uiAnimMs));
        return Math.max(0.06, Math.min(0.22, raw));
    }, [prefersReducedMotion, uiAnimMs]);
    const qualityProfile = useMemo(
        () => getNexusQualityProfile(lodLevel, { reducedMotion: prefersReducedMotion }),
        [lodLevel, prefersReducedMotion],
    );
    const shipModePolicy = useMemo(
        () => getNexusShipModePolicy({
            qualityLevel: qualityProfile.level,
            reducedMotion: qualityProfile.reducedMotionApplied,
        }),
        [qualityProfile.level, qualityProfile.reducedMotionApplied],
    );
    const connectionQualityTier = qualityProfile.edgeParticlesEnabled ? qualityProfile.level : 'low';
    const displayQualityTier = `${qualityMode === 'auto' ? 'auto/' : ''}${qualityProfile.level}${qualityProfile.reducedMotionApplied ? '+rm' : ''}`;

    // Find focused card and its relationships
    const focusedCard = useMemo(() =>
        cards.find(c => c.cardId === focusedCardId) || cards[0],
        [cards, focusedCardId]
    );

    const parentCard = useMemo(() => {
        const parentId = getCardParentId(focusedCard);
        return parentId ? cards.find(c => c.cardId === parentId) : undefined;
    }, [focusedCard, cards]);

    const childCards = useMemo(() => {
        const focusedId = focusedCard?.cardId;
        if (!focusedId) return [];

        const childIds = new Set<string>();

        cards.forEach((c) => {
            const pid = getCardParentId(c);
            if (pid === focusedId) childIds.add(c.cardId);
        });

        getCardChildIds(focusedCard).forEach((id) => childIds.add(id));

        return Array.from(childIds)
            .map((id) => cards.find((c) => c.cardId === id))
            .filter(Boolean) as CardData[];
    }, [cards, focusedCard]);

    const siblingCards = useMemo(() => {
        if (!parentCard) return [];
        const parentId = parentCard.cardId;
        return cards.filter(c =>
            getCardParentId(c) === parentId &&
            c.cardId !== focusedCard?.cardId
        ).slice(0, 4); // Limit siblings shown
    }, [cards, parentCard, focusedCard]);

    // Context cards - nearby cards that aren't directly related
    const contextCards = useMemo(() => {
        if (!focusedCard) return [];

        const relatedIds = new Set<string>([focusedCard.cardId]);
        if (parentCard) relatedIds.add(parentCard.cardId);
        childCards.forEach(c => relatedIds.add(c.cardId));
        siblingCards.forEach(c => relatedIds.add(c.cardId));

        // If we have few related cards, add some context
        if (relatedIds.size < 5 && cards.length > 1) {
            const focusedIndex = cards.findIndex(c => c.cardId === focusedCard.cardId);
            const nearby: CardData[] = [];

            for (let i = 1; i <= 6 && nearby.length < 8; i++) {
                const prevIndex = focusedIndex - i;
                const nextIndex = focusedIndex + i;

                if (prevIndex >= 0 && !relatedIds.has(cards[prevIndex].cardId)) {
                    nearby.push(cards[prevIndex]);
                }
                if (nextIndex < cards.length && !relatedIds.has(cards[nextIndex].cardId)) {
                    nearby.push(cards[nextIndex]);
                }
            }
            return nearby;
        }
        return [];
    }, [focusedCard, parentCard, childCards, siblingCards, cards]);

    const [showComponents, setShowComponents] = useState(true);
    const [scopeMode, setScopeMode] = useState<'local' | 'global'>('local');
    const [formation, setFormation] = useState<FormationType>('spiral');
    const [leftOpen, setLeftOpen] = useState(true);
    const [rightOpen, setRightOpen] = useState(true);
    const [searchDraft, setSearchDraft] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResultIndex, setSearchResultIndex] = useState(0);
    const [mediaKindFilter, setMediaKindFilter] = useState<NexusMediaKindFilter>('all');
    const [timelineCursorStep, setTimelineCursorStep] = useState<number | null>(null);
    const [timelinePlaying, setTimelinePlaying] = useState(false);
    const [isScopeSwitching, setIsScopeSwitching] = useState(false);
    const [globalEdgeCap, setGlobalEdgeCap] = useState<0 | 150 | 450>(450);
    const [edgeLayerFilters, setEdgeLayerFilters] = useState<EdgeLayerState>(() => ({ ...EDGE_LAYER_DEFAULTS }));
    const [shipMode, setShipMode] = useState(false);
    const [shipInvertY, setShipInvertY] = useState(false);
    const [hitCards, setHitCards] = useState<Set<string>>(new Set());
    const [showPerformanceTelemetry, setShowPerformanceTelemetry] = useState(false);
    const [performanceSnapshot, setPerformanceSnapshot] = useState<NexusPerformanceSnapshot>(() => makeInitialPerformanceSnapshot());
    const [fallbackReason, setFallbackReason] = useState<NexusFallbackReason | null>(() => getInitialFallbackReason());
    const [canvasResetKey, setCanvasResetKey] = useState(0);
    const [assetIssues, setAssetIssues] = useState<NexusAssetIssue[]>([]);
    const [inspectorActionStatus, setInspectorActionStatus] = useState<InspectorActionStatus | null>(null);
    const [savedConstellations, setSavedConstellations] = useState<SavedConstellation[]>(() => readSavedConstellations());
    const [savedConstellationNameDraft, setSavedConstellationNameDraft] = useState('');
    const [savedConstellationNotesDraft, setSavedConstellationNotesDraft] = useState('');
    const [navigationHistory, setNavigationHistory] = useState<NexusNavigationHistoryState>(() => createNexusNavigationHistory(createNexusHistoryEntry({
        cardId: focusedCard?.cardId,
        label: focusedCard?.name,
        viewMode,
        scopeMode: 'local',
        relationship: 'self',
    })));

    const orbitRef = useRef<any | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const savedMapImportInputRef = useRef<HTMLInputElement | null>(null);
    const pendingSavedCameraPoseRef = useRef<CameraPose | null>(null);
    const pendingSavedViewerStateRef = useRef<SavedViewerState | null>(null);
    const [cameraPose, setCameraPose] = useState<CameraPose | null>(null);
    const lastAutoFocusedCardIdRef = useRef<string | null>(null);

    useEffect(() => {
        const timeout = window.setTimeout(() => {
            setSearchQuery(searchDraft);
        }, NEXUS_SEARCH_DEBOUNCE_MS);

        return () => window.clearTimeout(timeout);
    }, [searchDraft]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const syncFallbackFlag = () => {
            const initialFallback = getInitialFallbackReason();
            if (initialFallback) {
                setFallbackReason(initialFallback);
                return;
            }

            setFallbackReason((current) => current?.kind === 'feature-flag' ? null : current);
        };

        syncFallbackFlag();
        window.addEventListener('hashchange', syncFallbackFlag);
        return () => window.removeEventListener('hashchange', syncFallbackFlag);
    }, []);

    useEffect(() => {
        const pendingSavedViewerState = pendingSavedViewerStateRef.current;
        pendingSavedViewerStateRef.current = null;

        setScopeMode(pendingSavedViewerState?.scopeMode ?? activeMode.scopeMode);
        setShowComponents(pendingSavedViewerState?.showComponents ?? activeMode.showComponents);
        setFormation(activeMode.formation);
        setGlobalEdgeCap(activeMode.globalEdgeCap);
        setEdgeLayerFilters(pendingSavedViewerState?.edgeLayerFilters ?? {
            lineage: activeMode.edgeStructural,
            sibling: activeMode.edgeStructural,
            contains: activeMode.edgeParts,
            derived: activeMode.edgeFlow,
            generated: activeMode.edgeFlow,
            reference: activeMode.edgeFlow,
        });

        if (activeMode.scopeMode === 'local') {
            lastAutoFocusedCardIdRef.current = null;
        }
    }, [activeMode]);

    const navigationSessionKey = useMemo(() => (
        `${cards.length}:${cards[0]?.cardId || ''}:${cards[cards.length - 1]?.cardId || ''}`
    ), [cards]);

    const makeHistoryEntryForCard = useCallback((cardId: string | undefined, relationship: NexusHistoryRelationship) => {
        const card = cardId ? cards.find((item) => item.cardId === cardId) : undefined;
        return createNexusHistoryEntry({
            cardId,
            label: card?.name,
            viewMode,
            scopeMode,
            relationship,
        });
    }, [cards, scopeMode, viewMode]);

    useEffect(() => {
        setNavigationHistory(resetNexusNavigationHistory(createNexusHistoryEntry({
            cardId: focusedCard?.cardId,
            label: focusedCard?.name,
            viewMode,
            scopeMode,
            relationship: 'self',
        })));
    }, [navigationSessionKey]);

    useEffect(() => {
        setNavigationHistory((current) => pushNexusNavigationHistory(current, createNexusHistoryEntry({
            cardId: focusedCard?.cardId,
            label: focusedCard?.name,
            viewMode,
            scopeMode,
            relationship: 'self',
        })));
    }, [focusedCard?.cardId, focusedCard?.name, scopeMode, viewMode]);

    // Extract graph nodes from focused card (components: images, videos, summaries, etc.)
    const graphData = useMemo(() => {
        if (!focusedCard) return { nodes: [], edges: [] };

        // Extract nodes from focused card
        let { nodes, edges } = extractGraphFromCard(focusedCard);

        // Add card relationships
        const withRelationships = addCardRelationships(cards, focusedCard.cardId, nodes, edges);

        return withRelationships;
    }, [focusedCard, cards]);

    const componentNodes = useMemo(() => {
        if (activeMode.componentVisibility === 'none') return [];

        const nodes = graphData.nodes.filter(n => n.type !== 'card');
        if (activeMode.componentVisibility === 'media') {
            return nodes.filter(n => MEDIA_COMPONENT_TYPES.has(n.type));
        }

        return nodes;
    }, [activeMode.componentVisibility, graphData.nodes]);

    const componentNodeIds = useMemo(() => new Set(componentNodes.map((node) => node.id)), [componentNodes]);
    const mediaComponentCount = useMemo(
        () => graphData.nodes.filter(n => MEDIA_COMPONENT_TYPES.has(n.type)).length,
        [graphData.nodes],
    );
    const badgeTierCounts = useMemo(() => {
        return cards.reduce<Record<string, number>>((acc, card) => {
            const tier = calculateNexusBadgeTier(card);
            acc[tier] = (acc[tier] || 0) + 1;
            return acc;
        }, {});
    }, [cards]);
    const cardChildCounts = useMemo(() => {
        const counts = new Map<string, number>();
        cards.forEach((card) => {
            const parentId = getCardParentId(card);
            if (parentId) counts.set(parentId, (counts.get(parentId) || 0) + 1);
        });
        cards.forEach((card) => {
            getCardChildIds(card).forEach((childId) => {
                if (childId) counts.set(card.cardId, (counts.get(card.cardId) || 0) + 1);
            });
        });
        return counts;
    }, [cards]);
    const theatrePriorityByCardId = useMemo(() => {
        const priorities = new Map<string, number>();
        if (focusedCard?.cardId) priorities.set(focusedCard.cardId, 0);
        childCards.forEach((card) => priorities.set(card.cardId, 1));
        if (parentCard?.cardId) priorities.set(parentCard.cardId, 2);
        siblingCards.forEach((card) => priorities.set(card.cardId, 3));
        contextCards.forEach((card) => priorities.set(card.cardId, 4));
        return priorities;
    }, [childCards, contextCards, focusedCard?.cardId, parentCard?.cardId, siblingCards]);
    const theatreQueue = useMemo(
        () => buildNexusTheatreQueue(cards, {
            focusedCardId: focusedCard?.cardId,
            priorityByCardId: theatrePriorityByCardId,
        }),
        [cards, focusedCard?.cardId, theatrePriorityByCardId],
    );
    const theatreVideoBudget = clampNexusTheatreVideoBudget(qualityProfile.maxActiveVideoTextures);
    const activeTheatreVideos = useMemo(
        () => viewMode === 'theatre'
            ? selectActiveNexusTheatreVideos(theatreQueue, theatreVideoBudget)
            : [],
        [theatreQueue, theatreVideoBudget, viewMode],
    );
    const activeTheatreVideoIdList = useMemo(
        () => activeTheatreVideos.map((item) => item.cardId),
        [activeTheatreVideos],
    );
    const activeTheatreVideoIds = useMemo(
        () => new Set(activeTheatreVideoIdList),
        [activeTheatreVideoIdList],
    );
    const queuedTheatreVideoIds = useMemo(
        () => new Set(theatreQueue.map((item) => item.cardId)),
        [theatreQueue],
    );
    const activeTheatreVideoIdsKey = activeTheatreVideoIdList.join('|');

    useEffect(() => {
        if (viewMode !== 'theatre') {
            stopAllVideos();
            return;
        }

        setPlayingVideoIds(activeTheatreVideoIdList);
    }, [activeTheatreVideoIdList, activeTheatreVideoIdsKey, setPlayingVideoIds, stopAllVideos, viewMode]);

    useEffect(() => () => {
        stopAllVideos();
    }, [stopAllVideos]);

    // Calculate positions for component nodes (radiating from focused card)
    const componentPositions = useMemo(() => {
        const positions = new Map<string, [number, number, number]>();

        // Group by type for organized layout
        const byType: Record<string, GraphNode[]> = {};
        componentNodes.forEach(node => {
            if (!byType[node.type]) byType[node.type] = [];
            byType[node.type].push(node);
        });

        // Position each type group in a sector
        const typeOrder = ['image', 'video', 'audio', 'transcript', 'summary', 'keyterm', 'text', 'wiki'];
        let typeIndex = 0;

        typeOrder.forEach(type => {
            const nodesOfType = byType[type] || [];
            if (nodesOfType.length === 0) return;

            // Each type gets a sector of the circle around the focused card
            const sectorAngle = (typeIndex / typeOrder.length) * Math.PI * 2;
            const baseRadius = 2.5;

            nodesOfType.forEach((node, i) => {
                const angle = sectorAngle + (i * 0.25) - (nodesOfType.length * 0.125);
                const radius = baseRadius + (i % 2) * 0.5;
                const x = Math.cos(angle) * radius;
                const z = Math.sin(angle) * radius;
                const y = (i % 3 - 1) * 0.4;

                positions.set(node.id, [x, y, z]);
            });

            typeIndex++;
        });

        return positions;
    }, [componentNodes]);

    // Build component connections
    const componentConnections = useMemo(() => {
        if (!showComponents || scopeMode === 'global') return [];

        return graphData.edges
            .filter(edge => edge.type === 'card-component' || edge.type === 'derived-from')
            .filter((edge) => {
                const fromIsFocusedCard = edge.fromId === focusedCard?.cardId;
                const toIsFocusedCard = edge.toId === focusedCard?.cardId;
                const fromVisible = fromIsFocusedCard || componentNodeIds.has(edge.fromId);
                const toVisible = toIsFocusedCard || componentNodeIds.has(edge.toId);
                return fromVisible && toVisible && (componentNodeIds.has(edge.fromId) || componentNodeIds.has(edge.toId));
            })
            .map(edge => {
                const fromPos = edge.fromId === focusedCard?.cardId
                    ? [0, 0, 0] as [number, number, number]
                    : componentPositions.get(edge.fromId) || [0, 0, 0];
                const toPos = componentPositions.get(edge.toId) || [0, 0, 0];

                return {
                    fromCardId: edge.fromId,
                    toCardId: edge.toId,
                    fromPosition: fromPos,
                    toPosition: toPos,
                    type: edge.type,
                };
            });
    }, [componentNodeIds, graphData.edges, focusedCard, componentPositions, showComponents, scopeMode]);

    const cardsToRender = useMemo(() => {
        if (scopeMode === 'global') {
            return cards;
        }

        const cardSet = new Set<CardData>();
        if (focusedCard) cardSet.add(focusedCard);
        if (activeMode.includeParent && parentCard) cardSet.add(parentCard);
        if (activeMode.includeChildren) childCards.forEach(c => cardSet.add(c));
        if (activeMode.includeSiblings) siblingCards.forEach(c => cardSet.add(c));
        if (activeMode.includeContext) contextCards.forEach(c => cardSet.add(c));
        return Array.from(cardSet);
    }, [scopeMode, cards, focusedCard, activeMode.includeParent, activeMode.includeChildren, activeMode.includeSiblings, activeMode.includeContext, parentCard, childCards, siblingCards, contextCards]);

    const timelineModel = useMemo(
        () => buildNexusTimelineModel(cardsToRender, focusedCard?.cardId),
        [cardsToRender, focusedCard?.cardId],
    );
    const effectiveTimelineStep = timelineCursorStep === null
        ? timelineModel.maxStep
        : clampNexusTimelineStep(timelineModel, timelineCursorStep);
    const timelineVisibleCardIds = useMemo(
        () => selectNexusTimelineVisibleIds(timelineModel, effectiveTimelineStep),
        [effectiveTimelineStep, timelineModel],
    );
    const timelineStepByCardId = useMemo(
        () => new Map(timelineModel.points.map((point) => [point.cardId, point.step])),
        [timelineModel],
    );
    const timelineFilterActive = timelineModel.points.length > 0 && effectiveTimelineStep < timelineModel.maxStep;
    const timelineStats = useMemo(() => ({
        label: getNexusTimelineStepLabel(timelineModel, effectiveTimelineStep),
        pct: timelineModel.maxStep === 0 ? 100 : (effectiveTimelineStep / timelineModel.maxStep) * 100,
        visibleCount: timelineVisibleCardIds.size,
        totalCount: timelineModel.points.length,
    }), [effectiveTimelineStep, timelineModel, timelineVisibleCardIds.size]);
    const activeLineagePath = useMemo(() => {
        const path: Array<{ card: CardData; relationship: NexusHistoryRelationship; visible: boolean }> = [];
        const push = (card: CardData | undefined, relationship: NexusHistoryRelationship) => {
            if (!card) return;
            path.push({
                card,
                relationship,
                visible: !timelineFilterActive || timelineVisibleCardIds.has(card.cardId),
            });
        };

        push(parentCard, 'parent');
        push(focusedCard, 'self');
        childCards.slice(0, 4).forEach((card) => push(card, 'child'));
        return path;
    }, [childCards, focusedCard, parentCard, timelineFilterActive, timelineVisibleCardIds]);

    const mediaFilteredCards = useMemo(
        () => cardsToRender.filter((card) => cardMatchesNexusMediaFilter(card, mediaKindFilter)),
        [cardsToRender, mediaKindFilter],
    );
    const timelineMediaFilteredCards = useMemo(
        () => timelineFilterActive
            ? mediaFilteredCards.filter((card) => timelineVisibleCardIds.has(card.cardId))
            : mediaFilteredCards,
        [mediaFilteredCards, timelineFilterActive, timelineVisibleCardIds],
    );
    const searchHasQuery = useMemo(
        () => tokenizeNexusSearchQuery(searchQuery).length > 0,
        [searchQuery],
    );
    const searchResults = useMemo(
        () => getNexusSearchResults(timelineMediaFilteredCards, searchQuery, mediaKindFilter) as CardData[],
        [mediaKindFilter, searchQuery, timelineMediaFilteredCards],
    );
    const searchResultIds = useMemo(
        () => new Set(searchHasQuery ? searchResults.map((card) => card.cardId) : []),
        [searchHasQuery, searchResults],
    );
    const searchNeighborhoodIds = useMemo(
        () => searchHasQuery ? getNexusSearchNeighborhoodIds(timelineMediaFilteredCards, searchResultIds) : new Set<string>(),
        [searchHasQuery, searchResultIds, timelineMediaFilteredCards],
    );
    const activeSearchResult = searchResults.length > 0
        ? searchResults[Math.min(searchResultIndex, searchResults.length - 1)]
        : undefined;

    const filteredCards = useMemo(() => {
        if (!searchHasQuery) return timelineMediaFilteredCards;

        // Large global graphs remain fully visible so Atlas can highlight results without destructive filtering.
        if (scopeMode === 'global' && timelineMediaFilteredCards.length >= 800) return timelineMediaFilteredCards;

        const matches = searchResults;

        // Never lose focus context during text search when the focused card still passes node filters.
        if (
            focusedCard
            && cardMatchesNexusMediaFilter(focusedCard, mediaKindFilter)
            && (!timelineFilterActive || timelineVisibleCardIds.has(focusedCard.cardId))
            && !matches.some((c) => c.cardId === focusedCard.cardId)
        ) {
            return [focusedCard, ...matches];
        }

        return matches;
    }, [focusedCard, mediaKindFilter, scopeMode, searchHasQuery, searchResults, timelineFilterActive, timelineMediaFilteredCards, timelineVisibleCardIds]);

    useEffect(() => {
        onSearchQueryChange?.(searchQuery);
    }, [onSearchQueryChange, searchQuery]);

    useEffect(() => {
        setSearchResultIndex(0);
    }, [mediaKindFilter, searchQuery, scopeMode]);

    useEffect(() => {
        if (searchResultIndex < searchResults.length) return;
        setSearchResultIndex(Math.max(0, searchResults.length - 1));
    }, [searchResultIndex, searchResults.length]);

    useEffect(() => {
        setTimelineCursorStep((current) => current === null ? null : clampNexusTimelineStep(timelineModel, current));
    }, [timelineModel]);

    useEffect(() => {
        if (!timelinePlaying) return;
        if (timelineModel.points.length <= 1) {
            setTimelinePlaying(false);
            return;
        }

        const timer = window.setInterval(() => {
            setTimelineCursorStep((current) => {
                const base = current === null ? -1 : current;
                const next = clampNexusTimelineStep(timelineModel, base + 1);
                if (next >= timelineModel.maxStep) {
                    window.setTimeout(() => setTimelinePlaying(false), 0);
                }
                return next;
            });
        }, prefersReducedMotion ? 1200 : 850);

        return () => window.clearInterval(timer);
    }, [prefersReducedMotion, timelineModel, timelinePlaying]);

    const restartTimelinePlayback = useCallback(() => {
        setTimelineCursorStep(0);
        setTimelinePlaying(timelineModel.points.length > 1);
    }, [timelineModel.points.length]);

    const jumpTimelineToFocusedCard = useCallback(() => {
        setTimelineCursorStep(timelineModel.focusedStep);
        setTimelinePlaying(false);
    }, [timelineModel.focusedStep]);

    const orderedGlobalCards = useMemo(() => {
        if (!focusedCard) return filteredCards;
        const rest = filteredCards.filter((c) => c.cardId !== focusedCard.cardId);
        return [focusedCard, ...rest];
    }, [filteredCards, focusedCard]);

    const buildCameraPose = useCallback((target: [number, number, number], preset: 'focus' | 'top' | 'wide') => {
        const controls = orbitRef.current;

        const offset = (() => {
            if (preset === 'top') return [0, 12, 0.01] as [number, number, number];
            if (preset === 'wide') return [0, 0, 18] as [number, number, number];

            if (controls?.object?.position && controls?.target) {
                const cx = controls.object.position.x;
                const cy = controls.object.position.y;
                const cz = controls.object.position.z;
                const ox = cx - controls.target.x;
                const oy = cy - controls.target.y;
                const oz = cz - controls.target.z;
                return [ox, oy, oz] as [number, number, number];
            }
            return [0, 0, 8] as [number, number, number];
        })();

        return {
            target,
            position: [
                target[0] + offset[0],
                target[1] + offset[1],
                target[2] + offset[2],
            ] as [number, number, number],
        };
    }, []);

    const captureCurrentCameraPose = useCallback((): CameraPose | null => {
        const controls = orbitRef.current;
        const object = controls?.object;
        const target = controls?.target;
        if (!object?.position || !target) return null;

        const position = [object.position.x, object.position.y, object.position.z] as [number, number, number];
        const poseTarget = [target.x, target.y, target.z] as [number, number, number];
        if (![...position, ...poseTarget].every((value) => Number.isFinite(value))) return null;

        return {
            position,
            target: poseTarget,
        };
    }, []);

    // Calculate card positions
    const cardPositions = useMemo(() => {
        if (!focusedCard) return new Map();
        if (scopeMode === 'global') {
            return calculateFormationPositions(orderedGlobalCards, formation);
        }
        return calculateConstellationPositions(
            focusedCard,
            activeMode.includeParent ? parentCard : undefined,
            activeMode.includeChildren ? childCards : [],
            activeMode.includeSiblings ? siblingCards : [],
            activeMode.includeContext ? contextCards : [],
        );
    }, [focusedCard, scopeMode, orderedGlobalCards, formation, activeMode.includeParent, activeMode.includeChildren, activeMode.includeSiblings, activeMode.includeContext, parentCard, childCards, siblingCards, contextCards]);

    const focusCameraOnCard = useCallback((cardId: string, preset: 'focus' | 'top' | 'wide' = 'focus') => {
        const pos = cardPositions.get(cardId) || [0, 0, 0];
        setCameraPose(buildCameraPose(pos as [number, number, number], preset));
    }, [buildCameraPose, cardPositions]);

    const focusNexusCard = useCallback((cardId: string, relationship: NexusHistoryRelationship = 'direct', options: { camera?: boolean } = {}) => {
        focusCard(cardId);
        onCardSelect?.(cardId);
        if (options.camera !== false) {
            focusCameraOnCard(cardId, 'focus');
        }
        setNavigationHistory((current) => pushNexusNavigationHistory(current, makeHistoryEntryForCard(cardId, relationship)));
    }, [focusCameraOnCard, focusCard, makeHistoryEntryForCard, onCardSelect]);

    const applyNavigationHistoryEntry = useCallback((entry: NexusHistoryEntry) => {
        const restoredState: SavedViewerState = { scopeMode: entry.scopeMode };
        pendingSavedViewerStateRef.current = entry.viewMode === viewMode ? null : restoredState;
        setViewMode(entry.viewMode);
        setScopeMode(entry.scopeMode);
        focusCard(entry.cardId);
        onCardSelect?.(entry.cardId);
        focusCameraOnCard(entry.cardId, entry.scopeMode === 'global' ? 'wide' : 'focus');
        setInspectorActionStatus({ kind: 'ok', message: `History ${entry.relationship}: ${entry.label || entry.cardId}.` });
    }, [focusCameraOnCard, focusNexusCard, setViewMode, viewMode]);

    const navigateHistoryBack = useCallback(() => {
        setNavigationHistory((current) => {
            const result = moveNexusNavigationHistory(current, 'back');
            if (result.entry) applyNavigationHistoryEntry(result.entry);
            return result.state;
        });
    }, [applyNavigationHistoryEntry]);

    const navigateHistoryForward = useCallback(() => {
        setNavigationHistory((current) => {
            const result = moveNexusNavigationHistory(current, 'forward');
            if (result.entry) applyNavigationHistoryEntry(result.entry);
            return result.state;
        });
    }, [applyNavigationHistoryEntry]);

    const jumpToNavigationHistoryIndex = useCallback((index: number) => {
        const entry = navigationHistory.entries[index];
        if (!entry) return;
        setNavigationHistory((current) => ({
            ...current,
            index: Math.max(0, Math.min(index, current.entries.length - 1)),
        }));
        applyNavigationHistoryEntry(entry);
    }, [applyNavigationHistoryEntry, navigationHistory.entries]);

    const clearNavigationHistory = useCallback(() => {
        setNavigationHistory(resetNexusNavigationHistory(createNexusHistoryEntry({
            cardId: focusedCard?.cardId,
            label: focusedCard?.name,
            viewMode,
            scopeMode,
            relationship: 'self',
        })));
        setInspectorActionStatus({ kind: 'ok', message: 'Cleared Nexus navigation history.' });
    }, [focusedCard?.cardId, focusedCard?.name, scopeMode, viewMode]);

    const navigationHistoryCanBack = canNavigateNexusHistoryBack(navigationHistory);
    const navigationHistoryCanForward = canNavigateNexusHistoryForward(navigationHistory);
    const activeNavigationHistoryEntry = navigationHistory.entries[navigationHistory.index] || null;
    const recentNavigationTrailStart = Math.max(0, navigationHistory.index - 4);
    const recentNavigationTrail = navigationHistory.entries.slice(recentNavigationTrailStart, navigationHistory.index + 1);

    const saveCurrentConstellation = useCallback(() => {
        const fallbackPose = focusedCard?.cardId
            ? buildCameraPose((cardPositions.get(focusedCard.cardId) || [0, 0, 0]) as [number, number, number], activeMode.cameraPreset)
            : null;
        const trimmedName = savedConstellationNameDraft.trim();
        const trimmedNotes = savedConstellationNotesDraft.trim();
        const next = createSavedConstellation({
            activeModeLabel: activeMode.label,
            name: trimmedName || undefined,
            focusedCardName: focusedCard?.name,
            focusedCardId: focusedCard?.cardId,
            cardIds: filteredCards.map((card) => card.cardId),
            pinnedNodeIds: focusedCard?.cardId ? [focusedCard.cardId] : [],
            viewMode,
            scopeMode,
            activeLayers: getActiveEdgeLayerIds(edgeLayerFilters),
            showComponents,
            cameraPose: captureCurrentCameraPose() || fallbackPose,
            cameraPreset: activeMode.cameraPreset,
            notes: trimmedNotes || undefined,
        });
        const updated = upsertSavedConstellation(savedConstellations, next);
        const persisted = writeSavedConstellations(updated);
        setSavedConstellations(updated);
        setSavedConstellationNameDraft('');
        setSavedConstellationNotesDraft('');
        setInspectorActionStatus({
            kind: persisted ? 'ok' : 'warn',
            message: persisted ? 'Saved current constellation.' : 'Saved for this session; local storage was unavailable.',
        });
    }, [
        activeMode.cameraPreset,
        activeMode.label,
        buildCameraPose,
        captureCurrentCameraPose,
        cardPositions,
        edgeLayerFilters,
        filteredCards,
        focusedCard,
        savedConstellationNameDraft,
        savedConstellationNotesDraft,
        savedConstellations,
        scopeMode,
        showComponents,
        viewMode,
    ]);

    const openSavedConstellation = useCallback((item: SavedConstellation) => {
        const restoredState: SavedViewerState = {
            scopeMode: item.scopeMode || 'local',
            showComponents: item.showComponents,
            edgeLayerFilters: edgeLayerStateFromIds(item.activeLayers),
        };
        pendingSavedViewerStateRef.current = item.viewMode === viewMode ? null : restoredState;
        setViewMode(item.viewMode || 'constellation');
        setScopeMode(restoredState.scopeMode);
        if (typeof restoredState.showComponents === 'boolean') setShowComponents(restoredState.showComponents);
        if (restoredState.edgeLayerFilters) setEdgeLayerFilters(restoredState.edgeLayerFilters);
        setSearchDraft('');
        setSearchQuery('');
        if (item.focusedCardId) {
            focusNexusCard(item.focusedCardId, 'saved-map', { camera: false });
            if (item.cameraPose) {
                pendingSavedCameraPoseRef.current = item.cameraPose;
                setCameraPose(item.cameraPose);
            } else {
                focusCameraOnCard(item.focusedCardId, item.cameraPreset || (item.scopeMode === 'global' ? 'wide' : 'focus'));
            }
        }
        setInspectorActionStatus({ kind: 'ok', message: `Opened ${item.name}.` });
    }, [focusCameraOnCard, focusCard, onCardSelect, setViewMode, viewMode]);

    const editSavedConstellation = useCallback((item: SavedConstellation) => {
        if (typeof window === 'undefined') return;
        const nextName = window.prompt('Saved map name', item.name);
        if (nextName === null) return;
        const nextNotes = window.prompt('Saved map notes', item.notes || '');
        if (nextNotes === null) return;

        const updated = renameSavedConstellation(savedConstellations, item.id, nextName, nextNotes);
        const persisted = writeSavedConstellations(updated);
        setSavedConstellations(updated);
        setInspectorActionStatus({
            kind: persisted ? 'ok' : 'warn',
            message: persisted ? 'Updated saved map.' : 'Updated for this session; local storage was unavailable.',
        });
    }, [savedConstellations]);

    const removeSavedConstellation = useCallback((item: SavedConstellation) => {
        if (typeof window !== 'undefined' && !window.confirm(`Delete saved map "${item.name}"?`)) return;
        const updated = deleteSavedConstellation(savedConstellations, item.id);
        const persisted = writeSavedConstellations(updated);
        setSavedConstellations(updated);
        setInspectorActionStatus({
            kind: persisted ? 'ok' : 'warn',
            message: persisted ? 'Deleted saved map.' : 'Deleted for this session; local storage was unavailable.',
        });
    }, [savedConstellations]);

    const exportSavedConstellations = useCallback(() => {
        if (typeof document === 'undefined' || typeof URL === 'undefined') return;
        const payload = createSavedConstellationExport(savedConstellations);
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const timestamp = payload.exportedAt.replace(/[:.]/g, '-');
        link.href = url;
        link.download = `hapa-nexus-saved-constellations-${timestamp}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        setInspectorActionStatus({ kind: 'ok', message: `Exported ${payload.constellations.length} saved maps.` });
    }, [savedConstellations]);

    const importSavedConstellations = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        try {
            const text = await file.text();
            const imported = parseSavedConstellationImport(text);
            if (imported.length === 0) {
                setInspectorActionStatus({ kind: 'warn', message: 'No saved maps found in that JSON file.' });
                return;
            }

            const merged = imported.reduce(
                (items, item) => upsertSavedConstellation(items, item),
                savedConstellations,
            );
            const persisted = writeSavedConstellations(merged);
            setSavedConstellations(merged);
            setInspectorActionStatus({
                kind: persisted ? 'ok' : 'warn',
                message: persisted ? `Imported ${imported.length} saved maps.` : `Imported ${imported.length} maps for this session; local storage was unavailable.`,
            });
        } catch {
            setInspectorActionStatus({ kind: 'warn', message: 'Saved map import failed.' });
        }
    }, [savedConstellations]);

    const focusedMediaPath = useMemo(() => getCardMediaPath(focusedCard), [focusedCard]);
    const focusedIsVideo = useMemo(() => isVideoCard(focusedCard), [focusedCard]);
    const focusedHasBodyContent = useMemo(() => hasCardBodyContent(focusedCard), [focusedCard]);

    useEffect(() => {
        setInspectorActionStatus(null);
    }, [focusedCard?.cardId]);

    const openFocusedCardInLibrary = useCallback(() => {
        if (!focusedCard?.cardId || !onOpenCardInLibrary) return;
        setInspectorActionStatus({ kind: 'ok', message: 'Opening card in Library.' });
        onOpenCardInLibrary(focusedCard.cardId);
    }, [focusedCard?.cardId, onOpenCardInLibrary]);

    const copyFocusedCardId = useCallback(async () => {
        if (!focusedCard?.cardId) return;
        try {
            await copyText(focusedCard.cardId);
            setInspectorActionStatus({ kind: 'ok', message: 'Card id copied.' });
        } catch {
            setInspectorActionStatus({ kind: 'warn', message: 'Clipboard unavailable; card id is visible above.' });
        }
    }, [focusedCard?.cardId]);

    const copyFocusedMediaPath = useCallback(async () => {
        if (!focusedMediaPath) return;
        try {
            await copyText(focusedMediaPath);
            setInspectorActionStatus({ kind: 'ok', message: 'Media path copied.' });
        } catch {
            setInspectorActionStatus({ kind: 'warn', message: 'Clipboard unavailable; media path remains in source data.' });
        }
    }, [focusedMediaPath]);

    const centerFocusedCard = useCallback(() => {
        if (!focusedCard?.cardId) return;
        focusCameraOnCard(focusedCard.cardId, 'focus');
        setInspectorActionStatus({ kind: 'ok', message: 'Centered selected card.' });
    }, [focusCameraOnCard, focusedCard?.cardId]);

    const focusSearchResultAtIndex = useCallback((index: number, resultSet = searchResults) => {
        if (resultSet.length === 0) return;
        const normalizedIndex = ((index % resultSet.length) + resultSet.length) % resultSet.length;
        const nextCard = resultSet[normalizedIndex];
        if (!nextCard) return;
        setSearchResultIndex(normalizedIndex);
        focusNexusCard(nextCard.cardId, 'search');
        setInspectorActionStatus({ kind: 'ok', message: `Focused ${nextCard.name || nextCard.cardId}.` });
    }, [focusNexusCard, searchResults]);

    const focusSearchMatch = useCallback(() => {
        if (searchDraft !== searchQuery) {
            const immediateResults = getNexusSearchResults(cardsToRender, searchDraft, mediaKindFilter) as CardData[];
            setSearchQuery(searchDraft);
            focusSearchResultAtIndex(searchResultIndex, immediateResults);
            return;
        }

        focusSearchResultAtIndex(searchResultIndex);
    }, [cardsToRender, focusSearchResultAtIndex, mediaKindFilter, searchDraft, searchQuery, searchResultIndex]);

    const focusPreviousSearchResult = useCallback(() => {
        focusSearchResultAtIndex(searchResultIndex - 1);
    }, [focusSearchResultAtIndex, searchResultIndex]);

    const focusNextSearchResult = useCallback(() => {
        focusSearchResultAtIndex(searchResultIndex + 1);
    }, [focusSearchResultAtIndex, searchResultIndex]);

    const clearSearch = useCallback(() => {
        setSearchDraft('');
        setSearchQuery('');
        setSearchResultIndex(0);
    }, []);

    const inspectorActions = useMemo<InspectorAction[]>(() => {
        const hasCard = Boolean(focusedCard?.cardId);
        const behaviorAdapterId = String((focusedCard as any)?.cardRecord?.behavior?.adapterId || (focusedCard as any)?.cardRecord?.behaviorAdapterId || '');
        const behaviorRunnable = ['inspect-lineage', 'open-library'].includes(behaviorAdapterId);
        const actions: InspectorAction[] = [
            {
                id: 'open-library',
                label: 'Open Library',
                description: 'Open this selection in Card Library.',
                enabled: hasCard && Boolean(onOpenCardInLibrary),
                disabledReason: hasCard ? 'Nexus route did not provide a Card Library opener.' : 'Select a card first.',
                icon: ExternalLink,
                onClick: openFocusedCardInLibrary,
            },
            {
                id: 'add-hand', label: 'Add to Hand', description: 'Add this card to the shared Hand.', enabled: hasCard && Boolean(onAddCardToHand), disabledReason: hasCard ? 'The owning surface did not provide a Hand adapter.' : 'Select a card first.', icon: Link2,
                onClick: () => focusedCard && onAddCardToHand?.(focusedCard),
            },
            {
                id: 'add-deck', label: 'Add to Deck', description: 'Add this card to the active shared Deck.', enabled: hasCard && Boolean(onAddCardToDeck), disabledReason: hasCard ? 'Activate a Deck in Formations first.' : 'Select a card first.', icon: Link2,
                onClick: () => focusedCard && onAddCardToDeck?.(focusedCard),
            },
            {
                id: 'stage-formation', label: 'Stage Formation', description: 'Add this card as an unassigned Formation member; this grants no authority.', enabled: hasCard && Boolean(onStageCardInFormation), disabledReason: hasCard ? 'Activate a Formation first.' : 'Select a card first.', icon: Link2,
                onClick: () => focusedCard && onStageCardInFormation?.(focusedCard),
            },
            {
                id: 'run-behavior', label: 'Run Behavior', description: 'Preview and run a registered trusted card behavior.', enabled: hasCard && behaviorRunnable && Boolean(onRunCardBehavior), disabledReason: hasCard ? `No trusted behavior adapter is registered${behaviorAdapterId ? ` for ${behaviorAdapterId}` : ''}; this card remains inert.` : 'Select a card first.', icon: Play,
                onClick: () => focusedCard && onRunCardBehavior?.(focusedCard),
                confirmation: 'Run the registered behavior for this card?',
            },
            {
                id: 'center-view',
                label: 'Center View',
                description: 'Move the camera to the selected node.',
                enabled: hasCard,
                disabledReason: 'Select a card first.',
                icon: Crosshair,
                onClick: centerFocusedCard,
            },
            {
                id: 'copy-card-id',
                label: 'Copy ID',
                description: 'Copy the selected card id for agent handoff.',
                enabled: hasCard,
                disabledReason: 'Select a card first.',
                icon: Copy,
                onClick: copyFocusedCardId,
            },
        ];

        if (focusedMediaPath) {
            actions.push(
                {
                    id: 'copy-media-path',
                    label: 'Copy Media',
                    description: 'Copy the local media path attached to this card.',
                    enabled: true,
                    icon: Copy,
                    onClick: copyFocusedMediaPath,
                },
                {
                    id: 'export-media',
                    label: 'Export Media',
                    description: 'Open this card in its owning Library export workflow.',
                    enabled: Boolean(onOpenCardAction),
                    disabledReason: 'Card Library did not provide an export workflow adapter.',
                    icon: Download,
                    onClick: () => focusedCard && onOpenCardAction?.(focusedCard, 'export-media'),
                    confirmation: 'Export this media to a chosen destination?',
                },
            );
        }

        if (focusedIsVideo) {
            actions.push(
                {
                    id: 'create-loop',
                    label: 'Create Loop',
                    description: 'Queue this video for a loop or clip workflow.',
                    enabled: Boolean(onOpenCardAction),
                    disabledReason: 'The owning Card Library loop workflow is unavailable.',
                    icon: Repeat2,
                    onClick: () => focusedCard && onOpenCardAction?.(focusedCard, 'create-loop'),
                },
                {
                    id: 'extract-frame',
                    label: 'Extract Frame',
                    description: 'Extract frame or audio artifacts from this video.',
                    enabled: Boolean(onOpenCardAction),
                    disabledReason: 'The owning Card Library extraction workflow is unavailable.',
                    icon: Film,
                    onClick: () => focusedCard && onOpenCardAction?.(focusedCard, 'extract-frame'),
                },
            );
        }

        if (focusedHasBodyContent || focusedMediaPath) {
            actions.push({
                id: 'run-wormhole',
                label: 'Run Wormhole',
                description: 'Use selected text or media as a wormhole source.',
                enabled: Boolean(onOpenCardAction),
                disabledReason: 'The owning Wormhole workflow is unavailable.',
                icon: Link2,
                onClick: () => focusedCard && onOpenCardAction?.(focusedCard, 'wormhole'),
                confirmation: 'Run a Wormhole action on the selected card?',
            });
        }

        actions.push({
            id: 'send-node',
            label: 'Send Node',
            description: 'Transfer this card/set to another Hapa node.',
            enabled: hasCard && Boolean(onSendCardToNode),
            disabledReason: hasCard ? 'The owning surface did not provide the trusted-node transfer dialog.' : 'Select a card first.',
            icon: ExternalLink,
            onClick: () => focusedCard && onSendCardToNode?.(focusedCard),
            confirmation: 'Send this card to another node?',
        });

        actions.push({
            id: 'detach-formation', label: 'Detach Formation', description: 'Remove this card from the active Formation and revoke any responsibility it owned.', enabled: hasCard && Boolean(onDetachCardFromFormation), disabledReason: hasCard ? 'This card is not a member of the active Formation.' : 'Select a card first.', icon: Trash2,
            onClick: () => focusedCard && onDetachCardFromFormation?.(focusedCard), confirmation: 'Detach this card from the active Formation?',
        });

        return actions;
    }, [
        centerFocusedCard,
        copyFocusedCardId,
        copyFocusedMediaPath,
        focusedCard?.cardId,
        focusedHasBodyContent,
        focusedIsVideo,
        focusedMediaPath,
        onAddCardToDeck,
        onAddCardToHand,
        onOpenCardInLibrary,
        onOpenCardAction,
        onDetachCardFromFormation,
        onRunCardBehavior,
        onSendCardToNode,
        onStageCardInFormation,
        openFocusedCardInLibrary,
    ]);

    useEffect(() => {
        if (!focusedCard) return;
        if (pendingSavedCameraPoseRef.current) {
            setCameraPose(pendingSavedCameraPoseRef.current);
            pendingSavedCameraPoseRef.current = null;
            return;
        }
        focusCameraOnCard(focusedCard.cardId, activeMode.cameraPreset);
    }, [activeMode.cameraPreset, focusCameraOnCard, focusedCard?.cardId, viewMode]);

    const enterLocalConstellation = useCallback(() => {
        if (!focusedCard) return;
        setViewMode('constellation');
        setScopeMode('local');
        setSearchDraft('');
        setSearchQuery('');
        setShowComponents(true);
        // In local mode, the focused card is always at origin.
        setCameraPose(buildCameraPose([0, 0, 0], 'focus'));
    }, [buildCameraPose, focusedCard, setViewMode]);

    const toggleScopeMode = useCallback(() => {
        setIsScopeSwitching(true);
        // Allow the overlay to paint before we do the heavy recompute/mount.
        requestAnimationFrame(() => {
            setViewMode(scopeMode === 'global' ? 'constellation' : 'badges');

            // Prevent flicker.
            setTimeout(() => setIsScopeSwitching(false), 250);
        });
    }, [scopeMode, setViewMode]);

    useEffect(() => {
        if (scopeMode !== 'global') return;
        const id = focusedCard?.cardId;
        if (!id) return;
        if (lastAutoFocusedCardIdRef.current === id) return;
        lastAutoFocusedCardIdRef.current = id;
        focusCameraOnCard(id, 'focus');
    }, [focusedCard?.cardId, focusCameraOnCard, scopeMode]);

    // Build connections
    const connections = useMemo(() => {
        const conns: any[] = [];
        const includedIds = new Set(filteredCards.map((c) => c.cardId));

        const edgeKeys = new Set<string>();
        const pushEdge = (edge: any) => {
            const key = `${edge.fromCardId}→${edge.toCardId}:${edge.type}`;
            if (edgeKeys.has(key)) return;
            edgeKeys.add(key);
            conns.push(edge);
        };

        if (scopeMode === 'global') {
            let count = 0;
            const maxEdges = globalEdgeCap;
            for (const card of filteredCards) {
                if (maxEdges === 0) break;
                if (count >= maxEdges) break;
                const parentId = getCardParentId(card);
                if (parentId && includedIds.has(parentId)) {
                    const fromPos = cardPositions.get(parentId);
                    const toPos = cardPositions.get(card.cardId);
                    if (fromPos && toPos) {
                        pushEdge({
                            fromCardId: parentId,
                            toCardId: card.cardId,
                            fromPosition: fromPos,
                            toPosition: toPos,
                            type: 'parent-child',
                        });
                        count++;
                    }
                }

                const childIds = getCardChildIds(card);
                for (const childId of childIds) {
                    if (count >= maxEdges) break;
                    if (!childId) continue;
                    if (!includedIds.has(childId)) continue;
                    const fromPos = cardPositions.get(card.cardId);
                    const toPos = cardPositions.get(childId);
                    if (!fromPos || !toPos) continue;
                    pushEdge({
                        fromCardId: card.cardId,
                        toCardId: childId,
                        fromPosition: fromPos,
                        toPosition: toPos,
                        type: 'parent-child',
                    });
                    count++;
                }
            }
            return conns;
        }

        if (activeMode.includeParent && parentCard && focusedCard) {
            const parentPos = cardPositions.get(parentCard.cardId) || [0, 3, -2];
            const focusedPos = cardPositions.get(focusedCard.cardId) || [0, 0, 0];
            pushEdge({
                fromCardId: parentCard.cardId,
                toCardId: focusedCard.cardId,
                fromPosition: parentPos,
                toPosition: focusedPos,
                type: 'parent-child',
            });
        }

        if (activeMode.includeChildren) childCards.forEach(child => {
            const childPos = cardPositions.get(child.cardId) || [0, -3, 0];
            const fromId = focusedCard?.cardId;
            if (!fromId) return;
            const focusedPos = cardPositions.get(fromId) || [0, 0, 0];
            pushEdge({
                fromCardId: fromId,
                toCardId: child.cardId,
                fromPosition: focusedPos,
                toPosition: childPos,
                type: 'parent-child',
            });
        });

        if (activeMode.includeSiblings) siblingCards.forEach(sibling => {
            const siblingPos = cardPositions.get(sibling.cardId);
            const fromId = focusedCard?.cardId;
            if (!fromId) return;
            const focusedPos = cardPositions.get(fromId) || [0, 0, 0];
            if (!siblingPos) return;
            pushEdge({
                fromCardId: fromId,
                toCardId: sibling.cardId,
                fromPosition: focusedPos,
                toPosition: siblingPos,
                type: 'sibling',
            });
        });

        return conns;
    }, [scopeMode, filteredCards, cardPositions, parentCard, focusedCard, childCards, siblingCards, globalEdgeCap, activeMode.includeParent, activeMode.includeChildren, activeMode.includeSiblings]);

    const filteredConnections = useMemo(() => {
        return connections.filter((c: { type: string }) => {
            return edgeLayerFilters[getEdgeLayerId(c.type)];
        });
    }, [connections, edgeLayerFilters]);

    const filteredComponentConnections = useMemo(() => {
        return componentConnections.filter((c: { type: string }) => {
            return edgeLayerFilters[getEdgeLayerId(c.type)];
        });
    }, [componentConnections, edgeLayerFilters]);

    const edgeLayerCounts = useMemo(() => {
        const counts = EDGE_LAYER_DEFS.reduce<Record<EdgeLayerId, { total: number; visible: number }>>((acc, def) => {
            acc[def.id] = { total: 0, visible: 0 };
            return acc;
        }, {} as Record<EdgeLayerId, { total: number; visible: number }>);

        const track = (items: Array<{ type: string }>, key: 'total' | 'visible') => {
            items.forEach((edge) => {
                counts[getEdgeLayerId(edge.type)][key] += 1;
            });
        };

        track(connections, 'total');
        track(showComponents ? componentConnections : [], 'total');
        track(filteredConnections, 'visible');
        track(showComponents ? filteredComponentConnections : [], 'visible');

        return counts;
    }, [componentConnections, connections, filteredComponentConnections, filteredConnections, showComponents]);

    const activeEdgeLayerCount = useMemo(
        () => EDGE_LAYER_DEFS.filter((def) => edgeLayerFilters[def.id]).length,
        [edgeLayerFilters],
    );

    const sceneCounts = useMemo<NexusSceneCounts>(() => ({
        visibleCards: filteredCards.length,
        visibleEdges: filteredConnections.length + (showComponents ? filteredComponentConnections.length : 0),
        componentNodes: showComponents && scopeMode !== 'global'
            ? componentNodes.length
            : 0,
    }), [filteredCards.length, filteredConnections.length, filteredComponentConnections.length, componentNodes.length, scopeMode, showComponents]);
    const useAtlas2D = scopeMode === 'global' && filteredCards.length >= 800;
    const atlasWorker = useNexusAtlasWorker({
        enabled: useAtlas2D,
        cards: filteredCards,
        focusedCardId: focusedCard?.cardId,
        searchQuery,
    });
    const healthyFpsSecondsRef = useRef(0);
    const lastAutoQualityActionAtRef = useRef(0);

    const handlePerformanceSample = useCallback((sample: NexusPerformanceSnapshot) => {
        setPerformanceSnapshot(sample);
        if (qualityMode !== 'auto' || useAtlas2D || sample.fps <= 0) {
            healthyFpsSecondsRef.current = 0;
            return;
        }

        const now = Date.now();

        if (
            sample.warning
            && sample.lowFpsSeconds >= NEXUS_QUALITY_DEGRADE_SECONDS
            && sample.fps < NEXUS_QUALITY_DEGRADE_FPS
            && lodLevel !== 'low'
        ) {
            if (now - lastAutoQualityActionAtRef.current < NEXUS_QUALITY_DEGRADE_SECONDS * 1000) {
                return;
            }
            const nextLevel = getNextLowerQualityLevel(lodLevel);
            lastAutoQualityActionAtRef.current = now;
            setAutoQualityLevel(
                nextLevel,
                `Auto lowered to ${nextLevel} after ${sample.lowFpsSeconds.toFixed(1)}s below ${NEXUS_QUALITY_DEGRADE_FPS} FPS.`,
            );
            healthyFpsSecondsRef.current = 0;
            return;
        }

        if (!sample.warning && sample.fps >= NEXUS_QUALITY_RECOVER_FPS && lodLevel !== 'high') {
            if (now - lastAutoQualityActionAtRef.current < NEXUS_QUALITY_RECOVER_SECONDS * 1000) {
                healthyFpsSecondsRef.current = 0;
                return;
            }
            healthyFpsSecondsRef.current += PERF_SAMPLE_INTERVAL_MS / 1000;
            if (healthyFpsSecondsRef.current >= NEXUS_QUALITY_RECOVER_SECONDS) {
                const nextLevel = getNextHigherQualityLevel(lodLevel);
                lastAutoQualityActionAtRef.current = now;
                setAutoQualityLevel(
                    nextLevel,
                    `Auto raised to ${nextLevel} after ${NEXUS_QUALITY_RECOVER_SECONDS}s above ${NEXUS_QUALITY_RECOVER_FPS} FPS.`,
                );
                healthyFpsSecondsRef.current = 0;
            }
            return;
        }

        healthyFpsSecondsRef.current = 0;
    }, [lodLevel, qualityMode, setAutoQualityLevel, useAtlas2D]);

    useEffect(() => {
        if (!useAtlas2D) return;
        setPerformanceSnapshot((current) => ({
            ...current,
            fps: Math.max(current.fps || 0, 60),
            frameMs: current.frameMs || 16.7,
            visibleCards: sceneCounts.visibleCards,
            visibleEdges: sceneCounts.visibleEdges,
            componentNodes: sceneCounts.componentNodes,
            qualityTier: 'atlas',
            lowFpsSeconds: 0,
            warning: null,
        }));
    }, [sceneCounts.componentNodes, sceneCounts.visibleCards, sceneCounts.visibleEdges, useAtlas2D]);

    const reportAssetIssue = useCallback((issue: { cardId?: string; nodeId?: string; source: string; message: string }) => {
        const targetId = issue.cardId || issue.nodeId || 'unknown';
        const id = `${targetId}:${issue.source}`;
        const nextIssue: NexusAssetIssue = {
            id,
            targetId,
            source: issue.source,
            message: issue.message,
            at: new Date().toISOString(),
        };

        console.warn('[3D Nexus] Recoverable asset load failure', nextIssue);
        setAssetIssues((prev) => {
            if (prev.some((existing) => existing.id === id)) return prev;
            return [nextIssue, ...prev].slice(0, 12);
        });
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (!/[?&]assetfail=1(?:&|$)/i.test(window.location.hash || '')) return;
        if (!focusedCard?.cardId) return;
        reportAssetIssue({
            cardId: focusedCard.cardId,
            source: 'fixture:assetfail=1',
            message: 'Forced fixture thumbnail failure for Nexus visual QA.',
        });
    }, [focusedCard?.cardId, reportAssetIssue]);

    const handleCanvasError = useCallback((error: Error, errorInfo: React.ErrorInfo) => {
        console.error('[3D Nexus] Canvas error; switching to fallback', error, errorInfo.componentStack);
        setFallbackReason({
            kind: 'canvas-error',
            message: error.message || 'The 3D canvas failed to render.',
        });
    }, []);

    const handleContextLost = useCallback(() => {
        console.warn('[3D Nexus] WebGL context lost; switching to fallback');
        setFallbackReason({
            kind: 'context-lost',
            message: 'The WebGL context was lost while rendering the 3D Nexus.',
        });
    }, []);

    const retry3D = useCallback(() => {
        clearNexusForce2DFlag();
        const initialFallback = getInitialFallbackReason();
        if (initialFallback?.kind === 'webgl-unavailable') {
            setFallbackReason(initialFallback);
            return;
        }

        setFallbackReason(null);
        setCanvasResetKey((key) => key + 1);
    }, []);

    const selectFallbackCard = useCallback((cardId: string) => {
        focusNexusCard(cardId, 'fallback', { camera: false });
    }, [focusNexusCard]);

    // Navigation handlers
    const handleNavigateParent = useCallback(() => {
        if (parentCard) {
            focusNexusCard(parentCard.cardId, 'parent');
        }
    }, [focusNexusCard, parentCard]);

    const handleNavigateChild = useCallback((index: number) => {
        if (childCards[index]) {
            focusNexusCard(childCards[index].cardId, 'child');
        }
    }, [childCards, focusNexusCard]);

    const handleNavigateNext = useCallback(() => {
        if (siblingCards.length > 0) {
            focusNexusCard(siblingCards[0].cardId, 'sibling');
        }
    }, [focusNexusCard, siblingCards]);

    const handleNavigatePrev = useCallback(() => {
        if (siblingCards.length > 1) {
            focusNexusCard(siblingCards[siblingCards.length - 1].cardId, 'sibling');
        }
    }, [focusNexusCard, siblingCards]);

    // Keyboard shortcuts
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            const tag = target?.tagName ? String(target.tagName).toLowerCase() : '';
            const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || !!target?.isContentEditable;
            if (isTyping) return;
            if (shipMode && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
                return;
            }
            const isButtonLike = tag === 'button' || tag === 'a';

            switch (e.key) {
                case '1': case '2': case '3': case '4': case '5':
                    {
                        const nextMode = getNexusViewModeFromKey(e.key);
                        if (nextMode) setViewMode(nextMode);
                    }
                    break;
                case '/':
                    e.preventDefault();
                    setLeftOpen(true);
                    requestAnimationFrame(() => {
                        searchInputRef.current?.focus();
                        searchInputRef.current?.select();
                    });
                    break;
                case 'Enter':
                    if (isButtonLike) return;
                    e.preventDefault();
                    centerFocusedCard();
                    break;
                case 'r': case 'R':
                    useViewer3DStore.getState().resetView();
                    break;
                case 'm': case 'M':
                    setGlobalMuted(!globalMuted);
                    break;
                case 'Escape':
                    onClose?.();
                    break;
                case 'ArrowUp':
                    handleNavigateParent();
                    break;
                case 'ArrowDown':
                    handleNavigateChild(0);
                    break;
                case 'ArrowLeft':
                    handleNavigatePrev();
                    break;
                case 'ArrowRight':
                    handleNavigateNext();
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [centerFocusedCard, globalMuted, setGlobalMuted, setViewMode, onClose, handleNavigateParent, handleNavigateChild, handleNavigatePrev, handleNavigateNext, shipMode]);

    if (fallbackReason) {
        return (
            <NexusFallback2D
                cards={cards}
                focusedCard={focusedCard}
                parentCard={parentCard}
                childCards={childCards}
                siblingCards={siblingCards}
                assetIssues={assetIssues}
                reason={fallbackReason}
                onSelectCard={selectFallbackCard}
                onRetry3D={retry3D}
                onClose={onClose}
                onOpenCardInLibrary={onOpenCardInLibrary}
            />
        );
    }

    return (
        <div
            className="fixed inset-0 z-[70] bg-black"
            role="application"
            aria-label="3D Card Nexus"
            data-nexus-os-shell="true"
            data-nexus-view-mode={viewMode}
            data-nexus-scope-mode={scopeMode}
            data-nexus-total-cards={cards.length}
            data-nexus-visible-cards={filteredCards.length}
            data-nexus-visible-components={componentNodes.length}
            data-nexus-visible-edges={sceneCounts.visibleEdges}
            data-nexus-focused-card-id={focusedCard?.cardId || ''}
            data-nexus-reduced-motion={prefersReducedMotion ? 'true' : 'false'}
            data-nexus-quality-mode={qualityMode}
            data-nexus-quality-level={qualityProfile.level}
            data-nexus-quality-auto-message={qualityAutoMessage || ''}
            data-nexus-quality-reduced-motion-applied={qualityProfile.reducedMotionApplied ? 'true' : 'false'}
            data-nexus-search-query={searchQuery}
            data-nexus-search-result-count={searchResults.length}
            data-nexus-search-result-index={searchResults.length > 0 ? searchResultIndex + 1 : 0}
            data-nexus-search-active-card-id={activeSearchResult?.cardId || ''}
            data-nexus-media-kind-filter={mediaKindFilter}
            data-nexus-active-edge-layers={activeEdgeLayerCount}
            data-nexus-global-muted={globalMuted ? 'true' : 'false'}
            data-nexus-theatre-video-budget={theatreVideoBudget}
            data-nexus-theatre-active-video-count={playingVideoIds.length}
            data-nexus-theatre-active-video-ids={playingVideoIds.join('|')}
            data-nexus-theatre-queue-count={theatreQueue.length}
            data-nexus-history-count={navigationHistory.entries.length}
            data-nexus-history-index={navigationHistory.index >= 0 ? navigationHistory.index + 1 : 0}
            data-nexus-history-current-card-id={activeNavigationHistoryEntry?.cardId || ''}
            data-nexus-history-can-back={navigationHistoryCanBack ? 'true' : 'false'}
            data-nexus-history-can-forward={navigationHistoryCanForward ? 'true' : 'false'}
            data-nexus-timeline-step={effectiveTimelineStep}
            data-nexus-timeline-max-step={timelineModel.maxStep}
            data-nexus-timeline-playing={timelinePlaying ? 'true' : 'false'}
            data-nexus-timeline-filter-active={timelineFilterActive ? 'true' : 'false'}
            data-nexus-timeline-visible-count={timelineStats.visibleCount}
            data-nexus-timeline-total-count={timelineStats.totalCount}
            data-nexus-timeline-label={timelineStats.label}
            data-nexus-ship-mode={shipMode ? 'true' : 'false'}
            data-nexus-ship-policy={shipModePolicy.label}
            data-nexus-ship-motion-scale={shipModePolicy.motionScale}
            data-nexus-ship-effects-enabled={shipModePolicy.effectsEnabled ? 'true' : 'false'}
            data-nexus-ship-hit-count={hitCards.size}
            data-nexus-ship-invert-y={shipInvertY ? 'true' : 'false'}
        >
            <div className="sr-only" aria-live="polite">
                {focusedCard ? `Focused card ${focusedCard.name || focusedCard.cardId}. ${childCards.length} children. ${siblingCards.length} siblings.` : 'No card selected.'}
            </div>
            {/* Close button */}
            <button
                onClick={onClose}
                aria-label="Close Nexus"
                className={`${NEXUS_FOCUS_RING_CLASS} absolute top-4 right-4 z-50 p-3 bg-gray-900/80 hover:bg-red-500/30 border border-gray-700 hover:border-red-500/50 rounded-lg text-gray-400 hover:text-red-400 transition-all`}
                title="Close (Esc)"
            >
                <span className="text-xl">✕</span>
            </button>

            <div className="absolute top-4 right-16 z-50 flex items-center gap-2">
                <button
                    onClick={() => setLeftOpen((v) => !v)}
                    className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1 rounded text-[10px] font-mono bg-gray-900/70 border border-gray-700/50 text-gray-400 hover:text-gray-200 hover:border-cyan-500/40 transition-all`}
                    title="Toggle Nexus Rail"
                >
                    RAIL
                </button>
                <button
                    onClick={() => setRightOpen((v) => !v)}
                    className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1 rounded text-[10px] font-mono bg-gray-900/70 border border-gray-700/50 text-gray-400 hover:text-gray-200 hover:border-cyan-500/40 transition-all`}
                    title="Toggle Inspector"
                >
                    INSPECT
                </button>
            </div>

            {/* Title bar */}
            <div className="absolute top-4 left-4 z-50" data-nexus-shell-region="top-hud">
                <div className="bg-gray-900/80 backdrop-blur-sm border border-cyan-500/30 rounded-lg px-4 py-2">
                    <div className="flex items-center gap-3">
                        <span className="text-cyan-400 text-xl">◈</span>
                        <div>
                            <div className="text-cyan-300 font-mono text-sm font-bold">CARD NEXUS</div>
                            <div className="text-gray-500 text-xs font-mono">
                                {focusedCard?.name || 'No card selected'}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {leftOpen && (
                <div className="absolute top-20 left-4 z-50 w-72" data-nexus-shell-region="left-rail">
                    <div className="max-h-[calc(100vh-6rem)] overflow-auto bg-gray-950/80 backdrop-blur-sm border border-cyan-500/20 rounded-xl">
                        <div className="px-3 py-2 border-b border-gray-800/70 flex items-center justify-between">
                            <div className="text-[10px] font-bold uppercase tracking-widest text-cyan-200">Nexus Rail</div>
                            <div className="text-[10px] font-mono text-gray-500">{filteredCards.length}/{cardsToRender.length}</div>
                        </div>
                        <div className="p-3 space-y-3">
                            <div>
                                <div className="flex items-center justify-between">
                                    <div className="text-[10px] uppercase tracking-widest text-gray-500 font-bold">Search</div>
                                    <div className="text-[9px] font-mono text-gray-500">
                                        {searchHasQuery ? `${searchResults.length} result${searchResults.length === 1 ? '' : 's'}` : `${mediaFilteredCards.length} visible`}
                                    </div>
                                </div>
                                <input
                                    ref={searchInputRef}
                                    value={searchDraft}
                                    onChange={(e) => setSearchDraft(e.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter') {
                                            event.preventDefault();
                                            focusSearchMatch();
                                        } else if (event.key === 'Escape') {
                                            event.preventDefault();
                                            if (searchDraft || searchQuery) {
                                                clearSearch();
                                            } else {
                                                event.currentTarget.blur();
                                            }
                                        }
                                    }}
                                    placeholder="title, id, tag, media, skill"
                                    aria-label="Search Nexus cards by title, id, tags, media kind, key terms, or skills"
                                    className={`${NEXUS_FOCUS_RING_CLASS} mt-1 w-full bg-gray-900/70 border border-gray-800 rounded-lg px-2 py-1.5 text-xs text-gray-200 focus:border-cyan-500/40`}
                                    data-nexus-search-input="true"
                                />
                                <div className="mt-2 grid grid-cols-7 gap-1">
                                    {MEDIA_KIND_FILTERS.map((filter) => {
                                        const active = mediaKindFilter === filter.id;
                                        const count = cardsToRender.filter((card) => cardMatchesNexusMediaFilter(card, filter.id)).length;
                                        return (
                                            <button
                                                key={filter.id}
                                                type="button"
                                                onClick={() => setMediaKindFilter(filter.id)}
                                                className={`${NEXUS_FOCUS_RING_CLASS} rounded border px-1 py-1 text-[8px] font-mono transition-all ${
                                                    active
                                                        ? 'border-cyan-500/40 bg-cyan-900/30 text-cyan-100'
                                                        : 'border-gray-800 bg-gray-950/45 text-gray-500 hover:border-cyan-500/25 hover:text-gray-200'
                                                }`}
                                                title={`${filter.label} filter (${count})`}
                                                data-nexus-media-filter-control={filter.id}
                                                aria-pressed={active}
                                            >
                                                {filter.label}
                                            </button>
                                        );
                                    })}
                                </div>
                                <div className="mt-2 rounded-lg border border-gray-800/70 bg-gray-900/35 p-2" data-nexus-search-hud="true">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="min-w-0">
                                            <div className="text-[8px] uppercase tracking-widest text-gray-500 font-bold">
                                                {searchDraft !== searchQuery ? 'Debouncing' : searchHasQuery ? 'Result' : 'Filter'}
                                            </div>
                                            <div className="mt-0.5 truncate text-[10px] font-mono text-gray-200" data-nexus-search-current-result={activeSearchResult?.cardId || ''}>
                                                {searchHasQuery
                                                    ? activeSearchResult
                                                        ? `${searchResultIndex + 1}/${searchResults.length} ${activeSearchResult.name || activeSearchResult.cardId}`
                                                        : 'No matching card'
                                                    : `${mediaKindFilter.toUpperCase()} nodes`}
                                            </div>
                                        </div>
                                        <div className="flex flex-shrink-0 items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={focusPreviousSearchResult}
                                                disabled={searchResults.length === 0}
                                                className={`${NEXUS_FOCUS_RING_CLASS} h-7 w-7 rounded border text-[10px] font-mono transition-all ${
                                                    searchResults.length > 0
                                                        ? 'border-gray-700 bg-gray-950/55 text-gray-300 hover:border-cyan-500/35'
                                                        : 'border-gray-800 bg-gray-950/30 text-gray-700 cursor-not-allowed'
                                                }`}
                                                title="Previous search result"
                                                data-nexus-search-action="previous"
                                            >
                                                <ChevronLeft className="mx-auto h-3.5 w-3.5" aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={focusSearchMatch}
                                                disabled={searchResults.length === 0}
                                                className={`${NEXUS_FOCUS_RING_CLASS} h-7 w-7 rounded border text-[10px] font-mono transition-all ${
                                                    searchResults.length > 0
                                                        ? 'border-cyan-500/35 bg-cyan-900/25 text-cyan-100'
                                                        : 'border-gray-800 bg-gray-950/30 text-gray-700 cursor-not-allowed'
                                                }`}
                                                title="Focus current search result"
                                                data-nexus-search-action="focus"
                                            >
                                                <LocateFixed className="mx-auto h-3.5 w-3.5" aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={focusNextSearchResult}
                                                disabled={searchResults.length === 0}
                                                className={`${NEXUS_FOCUS_RING_CLASS} h-7 w-7 rounded border text-[10px] font-mono transition-all ${
                                                    searchResults.length > 0
                                                        ? 'border-gray-700 bg-gray-950/55 text-gray-300 hover:border-cyan-500/35'
                                                        : 'border-gray-800 bg-gray-950/30 text-gray-700 cursor-not-allowed'
                                                }`}
                                                title="Next search result"
                                                data-nexus-search-action="next"
                                            >
                                                <ChevronRight className="mx-auto h-3.5 w-3.5" aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                    <div className="mt-2 flex items-center justify-between text-[8px] font-mono uppercase tracking-widest text-gray-500">
                                        <span>{searchNeighborhoodIds.size} neighbor{searchNeighborhoodIds.size === 1 ? '' : 's'}</span>
                                        <span>{activeEdgeLayerCount}/{EDGE_LAYER_DEFS.length} edge layers</span>
                                    </div>
                                </div>
                                {isSearching && (
                                    <div className="mt-1 text-[9px] font-mono text-cyan-300/80 tracking-wider">
                                        SEARCHING…
                                    </div>
                                )}
                            </div>
                            <div>
                                <div className="flex items-center justify-between">
                                    <div className="text-[10px] uppercase tracking-widest text-gray-500 font-bold">Mode</div>
                                    <div className="text-[9px] font-mono text-gray-500">{activeMode.label.toUpperCase()}</div>
                                </div>
                                <div className="mt-2 grid grid-cols-2 gap-1">
                                    {NEXUS_VIEW_MODE_LABELS.map(({ mode, label }) => (
                                        <button
                                            key={mode}
                                            onClick={() => setViewMode(mode)}
                                            data-nexus-mode-button={mode}
                                            className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded-lg text-[9px] font-mono border transition-all ${
                                                viewMode === mode
                                                    ? 'bg-cyan-900/35 border-cyan-500/45 text-cyan-100'
                                                    : 'bg-gray-900/45 border-gray-800 text-gray-400 hover:border-cyan-500/25 hover:text-gray-200'
                                            }`}
                                            title={`Switch to ${NEXUS_VIEW_MODE_BEHAVIOR[mode].label}`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="rounded-lg bg-gray-900/40 border border-gray-800/70 p-2">
                                <div className="flex items-center justify-between">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Quality</div>
                                    <div
                                        className="text-[9px] font-mono text-emerald-200"
                                        data-nexus-quality-readout={displayQualityTier}
                                    >
                                        {displayQualityTier.toUpperCase()}
                                    </div>
                                </div>
                                <div className="mt-2 grid grid-cols-4 gap-1">
                                    {QUALITY_MODE_OPTIONS.map((option) => {
                                        const active = qualityMode === option.mode;
                                        return (
                                            <button
                                                key={option.mode}
                                                type="button"
                                                onClick={() => setQualityMode(option.mode)}
                                                className={`${NEXUS_FOCUS_RING_CLASS} px-1.5 py-1.5 rounded text-[9px] font-mono border transition-all ${
                                                    active
                                                        ? 'bg-emerald-900/30 border-emerald-500/40 text-emerald-200'
                                                        : 'bg-gray-950/45 border-gray-800 text-gray-400 hover:border-emerald-500/25 hover:text-gray-200'
                                                }`}
                                                title={option.title}
                                                data-nexus-quality-control={option.mode}
                                                aria-pressed={active}
                                            >
                                                {option.label}
                                            </button>
                                        );
                                    })}
                                </div>
                                <div className="mt-2 grid grid-cols-3 gap-1">
                                    <div className="rounded border border-gray-800 bg-gray-950/45 px-1.5 py-1">
                                        <div className="text-[8px] uppercase text-gray-500 font-mono">Bloom</div>
                                        <div className="text-[9px] font-mono text-gray-300">{qualityProfile.bloomEnabled ? 'ON' : 'OFF'}</div>
                                    </div>
                                    <div className="rounded border border-gray-800 bg-gray-950/45 px-1.5 py-1">
                                        <div className="text-[8px] uppercase text-gray-500 font-mono">Parts</div>
                                        <div className="text-[9px] font-mono text-gray-300">{qualityProfile.edgeParticlesEnabled ? 'FLOW' : 'STATIC'}</div>
                                    </div>
                                    <div className="rounded border border-gray-800 bg-gray-950/45 px-1.5 py-1">
                                        <div className="text-[8px] uppercase text-gray-500 font-mono">Tex</div>
                                        <div className="text-[9px] font-mono text-gray-300">{qualityProfile.cardTexturePolicy.toUpperCase()}</div>
                                    </div>
                                </div>
                                {qualityAutoMessage && qualityMode === 'auto' && (
                                    <div className="mt-2 rounded border border-emerald-500/20 bg-emerald-950/15 px-2 py-1.5 text-[9px] font-mono text-emerald-100">
                                        {qualityAutoMessage}
                                    </div>
                                )}
                                {qualityProfile.reducedMotionApplied && (
                                    <div className="mt-2 rounded border border-cyan-500/20 bg-cyan-950/15 px-2 py-1.5 text-[9px] font-mono text-cyan-100">
                                        Reduced motion is simplifying particles, camera motion, and animated effects.
                                    </div>
                                )}
                            </div>
                            <div className="rounded-lg bg-gray-900/40 border border-gray-800/70 p-2">
                                <div className="flex items-center justify-between">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Saved Maps</div>
                                    <div className="text-[9px] font-mono text-gray-500">{savedConstellations.length}</div>
                                </div>
                                <input
                                    type="text"
                                    value={savedConstellationNameDraft}
                                    onChange={(event) => setSavedConstellationNameDraft(event.target.value)}
                                    maxLength={96}
                                    placeholder="Map name"
                                    aria-label="Saved map name"
                                    className={`${NEXUS_FOCUS_RING_CLASS} mt-2 w-full rounded border border-gray-800 bg-gray-950/45 px-2 py-1.5 text-[10px] font-mono text-gray-200 placeholder:text-gray-600`}
                                    data-nexus-saved-map-name-draft
                                />
                                <textarea
                                    value={savedConstellationNotesDraft}
                                    onChange={(event) => setSavedConstellationNotesDraft(event.target.value)}
                                    maxLength={800}
                                    placeholder="Notes"
                                    aria-label="Saved map notes"
                                    rows={2}
                                    className={`${NEXUS_FOCUS_RING_CLASS} mt-1 w-full resize-none rounded border border-gray-800 bg-gray-950/45 px-2 py-1.5 text-[10px] font-mono text-gray-200 placeholder:text-gray-600`}
                                    data-nexus-saved-map-notes-draft
                                />
                                <input
                                    ref={savedMapImportInputRef}
                                    type="file"
                                    accept="application/json,.json"
                                    className="hidden"
                                    onChange={importSavedConstellations}
                                    data-nexus-saved-map-import-input
                                />
                                <div className="mt-2 grid grid-cols-3 gap-1">
                                    <button
                                        type="button"
                                        onClick={saveCurrentConstellation}
                                        className={`${NEXUS_FOCUS_RING_CLASS} flex items-center justify-center gap-1 rounded border border-cyan-500/25 bg-cyan-900/20 px-1.5 py-1.5 text-[9px] font-mono text-cyan-200 transition-all hover:border-cyan-500/45`}
                                        data-nexus-saved-map-action="save"
                                        title="Save map"
                                    >
                                        <Download className="h-3 w-3" />
                                        SAVE
                                    </button>
                                    <button
                                        type="button"
                                        onClick={exportSavedConstellations}
                                        disabled={savedConstellations.length === 0}
                                        className={`${NEXUS_FOCUS_RING_CLASS} flex items-center justify-center gap-1 rounded border px-1.5 py-1.5 text-[9px] font-mono transition-all ${
                                            savedConstellations.length === 0
                                                ? 'border-gray-800 bg-gray-950/30 text-gray-600'
                                                : 'border-gray-700 bg-gray-950/45 text-gray-300 hover:border-cyan-500/30'
                                        }`}
                                        data-nexus-saved-map-action="export"
                                        title="Export saved maps"
                                    >
                                        <Download className="h-3 w-3" />
                                        JSON
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => savedMapImportInputRef.current?.click()}
                                        className={`${NEXUS_FOCUS_RING_CLASS} flex items-center justify-center gap-1 rounded border border-gray-700 bg-gray-950/45 px-1.5 py-1.5 text-[9px] font-mono text-gray-300 transition-all hover:border-cyan-500/30`}
                                        data-nexus-saved-map-action="import"
                                        title="Import saved maps"
                                    >
                                        <Upload className="h-3 w-3" />
                                        JSON
                                    </button>
                                </div>
                                {savedConstellations.length > 0 && (
                                    <div className="mt-2 space-y-1">
                                        {savedConstellations.slice(0, 3).map((item) => (
                                            <div
                                                key={item.id}
                                                className="rounded border border-gray-800 bg-gray-950/45 p-1.5"
                                                data-nexus-saved-map-id={item.id}
                                                data-nexus-saved-map-focused-card-id={item.focusedCardId || ''}
                                                data-nexus-saved-map-card-count={item.cardIds.length}
                                                data-nexus-saved-map-has-camera={item.cameraPose ? 'true' : 'false'}
                                                data-nexus-saved-map-has-notes={item.notes ? 'true' : 'false'}
                                                data-nexus-saved-map-active-layers={(item.activeLayers || []).join(',')}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => openSavedConstellation(item)}
                                                    className={`${NEXUS_FOCUS_RING_CLASS} w-full rounded px-1 py-1 text-left transition-all hover:bg-cyan-950/20`}
                                                    data-nexus-saved-map-action="open"
                                                >
                                                    <div className="truncate text-[10px] font-mono text-gray-200">{item.name}</div>
                                                    <div className="mt-0.5 text-[8px] font-mono text-gray-500">
                                                        {item.cardIds.length} nodes · {item.scopeMode.toUpperCase()} · {item.cameraPose ? 'CAM' : 'NO CAM'} · {(item.activeLayers || []).length} layers
                                                    </div>
                                                    {item.notes && (
                                                        <div className="mt-1 line-clamp-2 text-[8px] font-mono text-gray-400">{item.notes}</div>
                                                    )}
                                                </button>
                                                <div className="mt-1 grid grid-cols-3 gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => onPromoteSavedConstellation?.(item)}
                                                        disabled={!onPromoteSavedConstellation}
                                                        className={`${NEXUS_FOCUS_RING_CLASS} flex items-center justify-center gap-1 rounded border border-cyan-800 bg-cyan-950/20 px-1.5 py-1 text-[8px] font-mono text-cyan-300 disabled:text-gray-600`}
                                                        data-nexus-saved-map-action="promote-formation"
                                                        title="Promote this view bookmark into a semantic Formation without granting authority"
                                                    >FORM</button>
                                                    <button
                                                        type="button"
                                                        onClick={() => editSavedConstellation(item)}
                                                        className={`${NEXUS_FOCUS_RING_CLASS} flex items-center justify-center gap-1 rounded border border-gray-800 bg-gray-900/35 px-1.5 py-1 text-[8px] font-mono text-gray-400 hover:border-cyan-500/25 hover:text-cyan-200`}
                                                        data-nexus-saved-map-action="edit"
                                                        title="Edit saved map"
                                                    >
                                                        <Pencil className="h-3 w-3" />
                                                        EDIT
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeSavedConstellation(item)}
                                                        className={`${NEXUS_FOCUS_RING_CLASS} flex items-center justify-center gap-1 rounded border border-gray-800 bg-gray-900/35 px-1.5 py-1 text-[8px] font-mono text-gray-400 hover:border-red-500/25 hover:text-red-200`}
                                                        data-nexus-saved-map-action="delete"
                                                        title="Delete saved map"
                                                    >
                                                        <Trash2 className="h-3 w-3" />
                                                        DEL
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            {viewMode === 'theatre' && (
                                <div className="rounded-lg bg-amber-950/20 border border-amber-500/25 p-2">
                                    <div className="flex items-center justify-between">
                                        <div className="text-[9px] uppercase tracking-widest text-amber-300 font-bold">Theatre Queue</div>
                                        <div className="text-[9px] font-mono text-amber-200">{playingVideoIds.length}/{theatreVideoBudget} live</div>
                                    </div>
                                    <div className="mt-2 grid grid-cols-2 gap-1">
                                        <button
                                            onClick={() => setGlobalMuted(!globalMuted)}
                                            className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded text-[9px] font-mono border transition-all ${
                                                globalMuted
                                                    ? 'bg-gray-900/45 border-gray-800 text-gray-400 hover:border-amber-500/25'
                                                    : 'bg-amber-900/25 border-amber-500/35 text-amber-200'
                                            }`}
                                        >
                                            {globalMuted ? 'MUTED' : 'LIVE AUDIO'}
                                        </button>
                                        <button
                                            onClick={() => setShowComponents(true)}
                                            className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded text-[9px] font-mono bg-gray-900/45 border border-gray-800 text-gray-300 hover:border-amber-500/30`}
                                        >
                                            MEDIA PARTS
                                        </button>
                                    </div>
                                    <div className="mt-2 space-y-1" data-nexus-theatre-queue="true">
                                        {theatreQueue.slice(0, 5).map((item, index) => {
                                            const active = activeTheatreVideoIds.has(item.cardId);
                                            const focused = item.cardId === focusedCard?.cardId;
                                            return (
                                                <button
                                                    key={item.cardId}
                                                    type="button"
                                                    onClick={() => focusNexusCard(item.cardId, 'direct')}
                                                    className={`${NEXUS_FOCUS_RING_CLASS} w-full rounded border px-2 py-1.5 text-left transition-all ${
                                                        active
                                                            ? 'border-amber-500/35 bg-amber-950/30 text-amber-100'
                                                            : focused
                                                                ? 'border-cyan-500/25 bg-cyan-950/15 text-cyan-100'
                                                                : 'border-gray-800 bg-gray-950/35 text-gray-400 hover:border-amber-500/25 hover:text-gray-200'
                                                    }`}
                                                    data-nexus-theatre-queue-card-id={item.cardId}
                                                    data-nexus-theatre-queue-active={active ? 'true' : 'false'}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="truncate text-[10px] font-mono">{index + 1}. {item.name}</span>
                                                        <span className="text-[8px] font-mono uppercase">{active ? 'ACTIVE' : 'QUEUED'}</span>
                                                    </div>
                                                    <div className="mt-0.5 text-[8px] font-mono uppercase tracking-widest text-gray-500">{item.source}</div>
                                                </button>
                                            );
                                        })}
                                        {theatreQueue.length === 0 && (
                                            <div className="rounded border border-gray-800 bg-gray-950/35 px-2 py-1.5 text-[9px] font-mono text-gray-500">
                                                No video cards in this queue.
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                            {viewMode === 'lineage' && (
                                <div className="rounded-lg bg-purple-950/20 border border-purple-500/25 p-2">
                                    <div className="flex items-center justify-between">
                                        <div className="text-[9px] uppercase tracking-widest text-purple-300 font-bold">Lineage Path</div>
                                        <div className="text-[9px] font-mono text-purple-200">{childCards.length} children</div>
                                    </div>
                                    <div className="mt-2 grid grid-cols-3 gap-1">
                                        <button
                                            disabled={!parentCard}
                                            onClick={() => parentCard && focusCameraOnCard(parentCard.cardId, 'focus')}
                                            className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded text-[9px] font-mono border transition-all ${
                                                parentCard
                                                    ? 'bg-gray-900/45 border-gray-800 text-cyan-200 hover:border-cyan-500/30'
                                                    : 'bg-gray-900/20 border-gray-800 text-gray-600 cursor-not-allowed'
                                            }`}
                                        >
                                            PARENT
                                        </button>
                                        <button
                                            onClick={() => focusedCard && focusCameraOnCard(focusedCard.cardId, 'top')}
                                            className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded text-[9px] font-mono bg-purple-900/20 border border-purple-500/30 text-purple-200`}
                                        >
                                            MAP
                                        </button>
                                        <button
                                            disabled={childCards.length === 0}
                                            onClick={() => childCards[0] && focusCameraOnCard(childCards[0].cardId, 'focus')}
                                            className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded text-[9px] font-mono border transition-all ${
                                                childCards.length > 0
                                                    ? 'bg-gray-900/45 border-gray-800 text-purple-200 hover:border-purple-500/30'
                                                    : 'bg-gray-900/20 border-gray-800 text-gray-600 cursor-not-allowed'
                                            }`}
                                        >
                                            CHILD
                                        </button>
                                    </div>
                                </div>
                            )}
                            {viewMode === 'badges' && (
                                <div className="rounded-lg bg-pink-950/20 border border-pink-500/25 p-2">
                                    <div className="text-[9px] uppercase tracking-widest text-pink-300 font-bold">Badge Atlas</div>
                                    <div className="mt-2 grid grid-cols-3 gap-1">
                                        {['mythic', 'legendary', 'epic', 'rare', 'uncommon', 'common'].map((tier) => (
                                            <div key={tier} className="rounded border border-gray-800 bg-gray-900/45 px-1.5 py-1">
                                                <div className="text-[8px] uppercase text-gray-500 font-mono truncate">{tier}</div>
                                                <div className="text-[10px] font-mono text-pink-200">{badgeTierCounts[tier] || 0}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={toggleScopeMode}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex-1 px-2 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
                                        scopeMode === 'global'
                                            ? 'bg-purple-900/25 border-purple-500/30 text-purple-200'
                                            : 'bg-gray-900/50 border-gray-800 text-gray-400'
                                    }`}
                                    title={scopeMode === 'global' ? 'Viewing global graph' : 'Viewing local constellation'}
                                >
                                    {scopeMode === 'global' ? 'GLOBAL' : 'LOCAL'}
                                </button>
                                <button
                                    onClick={() => setShowComponents((v) => !v)}
                                    disabled={scopeMode === 'global'}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex-1 px-2 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
                                        scopeMode === 'global'
                                            ? 'bg-gray-900/10 border-gray-800 text-gray-600 cursor-not-allowed'
                                            : showComponents
                                                ? 'bg-cyan-900/30 border-cyan-500/30 text-cyan-200'
                                                : 'bg-gray-900/50 border-gray-800 text-gray-500'
                                    }`}
                                >
                                    PARTS
                                </button>
                                <button
                                    onClick={() => useViewer3DStore.getState().resetView()}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex-1 px-2 py-1.5 rounded-lg text-[10px] font-mono bg-gray-900/50 border border-gray-800 text-gray-300 hover:border-cyan-500/30`}
                                >
                                    RESET
                                </button>
                            </div>
                            {scopeMode === 'global' && (
                                <button
                                    onClick={enterLocalConstellation}
                                    className={`${NEXUS_FOCUS_RING_CLASS} w-full px-2 py-2 rounded-lg text-[10px] font-mono bg-cyan-900/20 border border-cyan-500/25 text-cyan-200 hover:border-cyan-500/50 transition-all`}
                                >
                                    ENTER LOCAL CONSTELLATION
                                </button>
                            )}
                            {scopeMode === 'global' && (
                                <button
                                    onClick={() => onRequestMoreGlobal?.()}
                                    disabled={!onRequestMoreGlobal}
                                    className={`${NEXUS_FOCUS_RING_CLASS} w-full px-2 py-2 rounded-lg text-[10px] font-mono border transition-all ${
                                        onRequestMoreGlobal
                                            ? 'bg-gray-900/50 border-gray-800 text-gray-200 hover:border-cyan-500/30'
                                            : 'bg-gray-900/10 border-gray-800 text-gray-600 cursor-not-allowed'
                                    }`}
                                    title="Load more cards into the global feed"
                                >
                                    LOAD MORE
                                </button>
                            )}
                            {scopeMode === 'global' && (
                                <div className="flex items-center gap-2">
                                    <div className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Edges</div>
                                    <button
                                        onClick={() => setGlobalEdgeCap(0)}
                                        className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
                                            globalEdgeCap === 0
                                                ? 'bg-purple-900/20 border-purple-500/35 text-purple-200'
                                                : 'bg-gray-900/50 border-gray-800 text-gray-400 hover:border-purple-500/25 hover:text-gray-200'
                                        }`}
                                    >
                                        0
                                    </button>
                                    <button
                                        onClick={() => setGlobalEdgeCap(150)}
                                        className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
                                            globalEdgeCap === 150
                                                ? 'bg-purple-900/20 border-purple-500/35 text-purple-200'
                                                : 'bg-gray-900/50 border-gray-800 text-gray-400 hover:border-purple-500/25 hover:text-gray-200'
                                        }`}
                                    >
                                        150
                                    </button>
                                    <button
                                        onClick={() => setGlobalEdgeCap(450)}
                                        className={`${NEXUS_FOCUS_RING_CLASS} px-2 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
                                            globalEdgeCap === 450
                                                ? 'bg-purple-900/20 border-purple-500/35 text-purple-200'
                                                : 'bg-gray-900/50 border-gray-800 text-gray-400 hover:border-purple-500/25 hover:text-gray-200'
                                        }`}
                                    >
                                        450
                                    </button>
                                </div>
                            )}
                            <div className="rounded-lg bg-gray-900/40 border border-gray-800/70 p-2">
                                <div className="flex items-center justify-between">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Layers</div>
                                    <button
                                        onClick={() => {
                                            setEdgeLayerFilters({ ...EDGE_LAYER_DEFAULTS });
                                        }}
                                        className={`${NEXUS_FOCUS_RING_CLASS} rounded text-[9px] font-mono text-gray-400 hover:text-gray-200`}
                                    >
                                        Reset
                                    </button>
                                </div>
                                <div className="mt-2 grid grid-cols-3 gap-1 text-[9px] font-mono">
                                    <div className="rounded border border-gray-800 bg-gray-950/40 px-1.5 py-1">
                                        <div className="text-gray-500">NODES</div>
                                        <div className="text-cyan-200">{filteredCards.length}/{cardsToRender.length}</div>
                                    </div>
                                    <div className="rounded border border-gray-800 bg-gray-950/40 px-1.5 py-1">
                                        <div className="text-gray-500">EDGES</div>
                                        <div className="text-purple-200">{sceneCounts.visibleEdges}/{connections.length + (showComponents ? componentConnections.length : 0)}</div>
                                    </div>
                                    <div className="rounded border border-gray-800 bg-gray-950/40 px-1.5 py-1">
                                        <div className="text-gray-500">LAYERS</div>
                                        <div className="text-emerald-200">{activeEdgeLayerCount}/{EDGE_LAYER_DEFS.length}</div>
                                    </div>
                                </div>
                                <div className="mt-2 grid grid-cols-2 gap-1">
                                    {EDGE_LAYER_DEFS.map((def) => {
                                        const active = edgeLayerFilters[def.id];
                                        const counts = edgeLayerCounts[def.id];
                                        return (
                                            <button
                                                key={def.id}
                                                type="button"
                                                data-nexus-edge-layer={def.id}
                                                data-nexus-edge-layer-active={active ? 'true' : 'false'}
                                                onClick={() => {
                                                    setEdgeLayerFilters((current) => ({
                                                        ...current,
                                                        [def.id]: !current[def.id],
                                                    }));
                                                }}
                                                className={`${NEXUS_FOCUS_RING_CLASS} rounded border px-2 py-1.5 text-left transition-all ${
                                                    active
                                                        ? 'border-cyan-500/25 bg-gray-900/55 text-gray-100'
                                                        : 'border-gray-800 bg-gray-950/30 text-gray-600'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className={`w-6 ${def.lineClass}`} />
                                                    <span className={`flex-1 text-[9px] font-mono ${active ? def.textClass : 'text-gray-600'}`}>{def.shortLabel}</span>
                                                    <span className="text-[8px] font-mono text-gray-500">{counts.visible}/{counts.total}</span>
                                                </div>
                                                <div className="mt-0.5 text-[8px] font-mono uppercase tracking-widest text-gray-500">{def.label}</div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            {scopeMode === 'global' && (
                                <div>
                                    <div className="text-[10px] font-bold uppercase tracking-widest text-gray-500 mb-2">Formation</div>
                                    <div className="grid grid-cols-4 gap-1">
                                        {(Object.keys(FORMATION_LABELS) as FormationType[]).map((f) => (
                                            <button
                                                key={f}
                                                onClick={() => setFormation(f)}
                                                className={`${NEXUS_FOCUS_RING_CLASS} px-1.5 py-1.5 rounded text-[9px] font-mono border transition-all ${
                                                    formation === f
                                                        ? 'bg-emerald-900/30 border-emerald-500/40 text-emerald-200'
                                                        : 'bg-gray-900/50 border-gray-800 text-gray-400 hover:border-emerald-500/25 hover:text-gray-200'
                                                }`}
                                            >
                                                {FORMATION_LABELS[f]}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => {
                                        if (!focusedCard) return;
                                        focusCameraOnCard(focusedCard.cardId, 'focus');
                                    }}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex-1 px-2 py-1.5 rounded-lg text-[10px] font-mono bg-gray-900/50 border border-gray-800 text-gray-300 hover:border-cyan-500/30`}
                                >
                                    FOCUS
                                </button>
                                <button
                                    onClick={() => {
                                        if (!focusedCard) return;
                                        focusCameraOnCard(focusedCard.cardId, 'top');
                                    }}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex-1 px-2 py-1.5 rounded-lg text-[10px] font-mono bg-gray-900/50 border border-gray-800 text-gray-300 hover:border-cyan-500/30`}
                                >
                                    TOP
                                </button>
                                <button
                                    onClick={() => {
                                        if (!focusedCard) return;
                                        focusCameraOnCard(focusedCard.cardId, 'wide');
                                    }}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex-1 px-2 py-1.5 rounded-lg text-[10px] font-mono bg-gray-900/50 border border-gray-800 text-gray-300 hover:border-cyan-500/30`}
                                >
                                    WIDE
                                </button>
                            </div>

                            {/* Ship Mode Toggle */}
                            <button
                                onClick={() => setShipMode(v => !v)}
                                data-nexus-ship-action={shipMode ? 'exit' : 'enter'}
                                className={`${NEXUS_FOCUS_RING_CLASS} w-full px-2 py-2 rounded-lg text-[10px] font-mono border transition-all flex items-center justify-center gap-2 ${
                                    shipMode
                                        ? 'bg-orange-900/30 border-orange-500/40 text-orange-200'
                                        : 'bg-gray-900/50 border-gray-800 text-gray-400 hover:border-orange-500/30 hover:text-orange-300'
                                }`}
                            >
                                <span className="text-lg">🚀</span>
                                {shipMode ? 'EXIT SHIP' : 'FLY SHIP'}
                            </button>
                            {shipMode && (
                                <div
                                    className="text-[9px] text-gray-500 bg-gray-900/50 rounded p-2 border border-gray-800"
                                    data-nexus-ship-ui="true"
                                >
                                    <button
                                        onClick={() => setShipInvertY(v => !v)}
                                        className={`${NEXUS_FOCUS_RING_CLASS} w-full mb-2 px-2 py-1 rounded border text-[9px] font-mono transition-all ${
                                            shipInvertY
                                                ? 'bg-cyan-900/25 border-cyan-500/35 text-cyan-200'
                                                : 'bg-gray-900/40 border-gray-800 text-gray-400 hover:border-cyan-500/25 hover:text-gray-200'
                                        }`}
                                        data-nexus-ship-action="invert-y"
                                        aria-pressed={shipInvertY}
                                    >
                                        INVERT Y: {shipInvertY ? 'ON' : 'OFF'}
                                    </button>
                                    <div className="grid grid-cols-3 gap-1">
                                        <div className="rounded border border-gray-800 bg-gray-950/40 px-1.5 py-1">
                                            <div className="text-[8px] uppercase tracking-widest text-gray-500">Motion</div>
                                            <div className="text-[9px] font-mono text-orange-200">{shipModePolicy.label.toUpperCase()}</div>
                                        </div>
                                        <div className="rounded border border-gray-800 bg-gray-950/40 px-1.5 py-1">
                                            <div className="text-[8px] uppercase tracking-widest text-gray-500">FX</div>
                                            <div className="text-[9px] font-mono text-cyan-200">{shipModePolicy.effectsEnabled ? 'ON' : 'CALM'}</div>
                                        </div>
                                        <div className="rounded border border-gray-800 bg-gray-950/40 px-1.5 py-1">
                                            <div className="text-[8px] uppercase tracking-widest text-gray-500">Hits</div>
                                            <div className="text-[9px] font-mono text-purple-200">{hitCards.size}</div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div>
                                <div className="text-[10px] uppercase tracking-widest text-gray-500 font-bold">Cards</div>
                                <div className="mt-2 max-h-64 overflow-auto space-y-1">
                                    {filteredCards.slice(0, 40).map((c) => {
                                        const active = c.cardId === focusedCard?.cardId;
                                        return (
                                            <button
                                                key={c.cardId}
                                                onClick={() => focusNexusCard(c.cardId, 'direct')}
                                                aria-current={active ? 'true' : undefined}
                                                className={`${NEXUS_FOCUS_RING_CLASS} w-full text-left px-2 py-1.5 rounded-lg border text-xs transition-all ${
                                                    active
                                                        ? 'bg-cyan-900/25 border-cyan-500/30 text-cyan-200'
                                                        : 'bg-gray-900/30 border-gray-800/70 text-gray-300 hover:border-cyan-500/20 hover:text-white'
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <div className="truncate font-mono">{c.name || c.cardId}</div>
                                                        <div className="truncate text-[10px] text-gray-500 font-mono">{c.cardId}</div>
                                                    </div>
                                                    <div className="text-[10px] text-gray-500 font-mono flex-shrink-0">{String(c.mediaKind || 'doc').toUpperCase()}</div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                    {filteredCards.length > 40 && (
                                        <div className="text-[10px] text-gray-500 font-mono px-1">+{filteredCards.length - 40} more…</div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {rightOpen && (
                <div className="absolute top-20 right-4 z-50 w-[360px] max-w-[40vw]" data-nexus-shell-region="right-inspector">
                    <div className="max-h-[calc(100vh-6rem)] overflow-auto bg-gray-950/80 backdrop-blur-sm border border-purple-500/20 rounded-xl">
                        <div className="px-3 py-2 border-b border-gray-800/70 flex items-center justify-between">
                            <div className="text-[10px] font-bold uppercase tracking-widest text-purple-200">Inspector</div>
                            <div className="text-[10px] font-mono text-gray-500">{focusedCard?.mediaKind || 'document'}</div>
                        </div>
                        <div className="p-3 space-y-3">
                            <div>
                                <div className="flex items-center gap-2">
                                    <div className="min-w-0 flex-1">
                                        <div className="text-sm text-white font-mono truncate">{focusedCard?.name || 'No card selected'}</div>
                                        <div className="text-[10px] text-gray-500 font-mono truncate">{focusedCard?.cardId}</div>
                                    </div>
                                    <div className="rounded border border-cyan-500/25 bg-cyan-950/20 px-2 py-1 text-[9px] font-mono text-cyan-200">
                                        {activeMode.label.toUpperCase()}
                                    </div>
                                </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                <div className="rounded-lg bg-gray-900/40 border border-gray-800/70 p-2">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Children</div>
                                    <div className="text-xs font-mono text-purple-200">{childCards.length}</div>
                                </div>
                                <div className="rounded-lg bg-gray-900/40 border border-gray-800/70 p-2">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">{viewMode === 'theatre' ? 'Media' : 'Parts'}</div>
                                    <div className="text-xs font-mono text-cyan-200">{viewMode === 'theatre' ? mediaComponentCount : componentNodes.length}</div>
                                </div>
                                <div className="rounded-lg bg-gray-900/40 border border-gray-800/70 p-2">
                                    <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Edges</div>
                                    <div className="text-xs font-mono text-gray-200">{graphData.edges.length}</div>
                                </div>
                            </div>
                            <div className="rounded-lg bg-gray-950/60 border border-cyan-500/20 p-2">
                                <div className="flex items-center justify-between">
                                    <div className="text-[10px] uppercase tracking-widest text-cyan-300 font-bold">Actions</div>
                                    <div className="text-[9px] font-mono text-gray-500">{focusedMediaPath ? 'media' : 'card'}</div>
                                </div>
                                <div className="mt-2 grid grid-cols-2 gap-2">
                                    {inspectorActions.map((action) => (
                                        <InspectorActionButton key={action.id} action={action} />
                                    ))}
                                </div>
                                {inspectorActionStatus && (
                                    <div
                                        data-nexus-inspector-action-status={inspectorActionStatus.kind}
                                        className={`mt-2 rounded border px-2 py-1.5 text-[10px] font-mono ${
                                            inspectorActionStatus.kind === 'ok'
                                                ? 'border-cyan-500/25 bg-cyan-950/20 text-cyan-100'
                                                : 'border-amber-500/25 bg-amber-950/20 text-amber-100'
                                        }`}
                                    >
                                        {inspectorActionStatus.message}
                                    </div>
                                )}
                            </div>
                            {viewMode === 'theatre' && (
                                <div className="rounded-lg bg-amber-950/20 border border-amber-500/25 p-2">
                                    <div className="flex items-center justify-between">
                                        <div className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">Media Deck</div>
                                        <div className="text-[9px] font-mono text-amber-200">{playingVideoIds.length}/{theatreVideoBudget} active</div>
                                    </div>
                                    <div className="mt-2 flex items-center gap-2">
                                        <button
                                            onClick={() => setGlobalMuted(!globalMuted)}
                                            className={`${NEXUS_FOCUS_RING_CLASS} flex-1 px-2 py-1.5 rounded text-[10px] font-mono border transition-all ${
                                                globalMuted
                                                    ? 'bg-gray-900/45 border-gray-800 text-gray-400 hover:border-amber-500/25'
                                                    : 'bg-amber-900/25 border-amber-500/35 text-amber-200'
                                            }`}
                                        >
                                            {globalMuted ? 'MUTED' : 'AUDIO ON'}
                                        </button>
                                        <button
                                            onClick={() => focusedCard && focusCameraOnCard(focusedCard.cardId, 'focus')}
                                            className={`${NEXUS_FOCUS_RING_CLASS} flex-1 px-2 py-1.5 rounded text-[10px] font-mono bg-gray-900/45 border border-gray-800 text-amber-200 hover:border-amber-500/30`}
                                        >
                                            CENTER
                                        </button>
                                    </div>
                                    <div className="mt-2 grid grid-cols-3 gap-2">
                                        <div className="rounded border border-gray-800 bg-gray-950/40 px-2 py-1">
                                            <div className="text-[8px] uppercase tracking-widest text-gray-500 font-bold">Queue</div>
                                            <div className="text-[10px] font-mono text-amber-100">{theatreQueue.length}</div>
                                        </div>
                                        <div className="rounded border border-gray-800 bg-gray-950/40 px-2 py-1">
                                            <div className="text-[8px] uppercase tracking-widest text-gray-500 font-bold">Budget</div>
                                            <div className="text-[10px] font-mono text-amber-100">{theatreVideoBudget}</div>
                                        </div>
                                        <div className="rounded border border-gray-800 bg-gray-950/40 px-2 py-1">
                                            <div className="text-[8px] uppercase tracking-widest text-gray-500 font-bold">Audio</div>
                                            <div className="text-[10px] font-mono text-amber-100">{globalMuted ? 'MUTE' : 'LIVE'}</div>
                                        </div>
                                    </div>
                                    {activeTheatreVideos.length > 0 && (
                                        <div className="mt-2 space-y-1">
                                            {activeTheatreVideos.map((item) => (
                                                <button
                                                    key={item.cardId}
                                                    type="button"
                                                    onClick={() => focusNexusCard(item.cardId, 'direct')}
                                                    className={`${NEXUS_FOCUS_RING_CLASS} w-full rounded border border-amber-500/25 bg-amber-950/20 px-2 py-1.5 text-left text-[10px] font-mono text-amber-100 hover:border-amber-400/45`}
                                                >
                                                    {item.name}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                            {assetIssues.length > 0 && (
                                <div className="rounded-lg bg-amber-950/20 border border-amber-500/25 p-2">
                                    <div className="flex items-center justify-between">
                                        <div className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">Asset Issues</div>
                                        <div className="text-[9px] font-mono text-amber-200">{assetIssues.length}</div>
                                    </div>
                                    <div className="mt-2 space-y-1">
                                        {assetIssues.slice(0, 3).map((issue) => (
                                            <div key={issue.id} className="rounded bg-gray-950/55 border border-gray-800/80 px-2 py-1.5">
                                                <div className="text-[10px] font-mono text-amber-100 truncate">{issue.targetId}</div>
                                                <div className="text-[9px] text-gray-500 truncate">{issue.message}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            <div className="space-y-2">
                                <div className="text-[10px] uppercase tracking-widest text-gray-500 font-bold">Lineage</div>
                                <div className="space-y-1">
                                    <button
                                        disabled={!parentCard}
                                        onClick={() => {
                                            if (!parentCard) return;
                                            focusNexusCard(parentCard.cardId, 'parent');
                                        }}
                                        className={`${NEXUS_FOCUS_RING_CLASS} w-full text-left px-2 py-1.5 rounded-lg border text-xs font-mono transition-all ${
                                            parentCard
                                                ? 'bg-gray-900/30 border-cyan-500/20 text-cyan-200 hover:border-cyan-500/40'
                                                : 'bg-gray-900/10 border-gray-800 text-gray-600 cursor-not-allowed'
                                        }`}
                                    >
                                        ▲ {parentCard?.name || 'No parent'}
                                    </button>
                                    {childCards.slice(0, 6).map((c) => (
                                        <button
                                            key={c.cardId}
                                            onClick={() => focusNexusCard(c.cardId, 'child')}
                                            className={`${NEXUS_FOCUS_RING_CLASS} w-full text-left px-2 py-1.5 rounded-lg border border-purple-500/15 bg-gray-900/30 text-xs font-mono text-purple-200 hover:border-purple-500/30 transition-all`}
                                        >
                                            ▼ {c.name || c.cardId}
                                        </button>
                                    ))}
                                    {childCards.length > 6 && (
                                        <div className="text-[10px] text-gray-500 font-mono px-1">+{childCards.length - 6} more…</div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Main graph surface */}
            {useAtlas2D ? (
                atlasWorker.snapshot ? (
                    <>
                        <NexusAtlas2D
                            cards={filteredCards}
                            focusedCardId={focusedCard?.cardId}
                            searchQuery={searchQuery}
                            snapshot={atlasWorker.snapshot}
                            onSelectCard={(cardId) => focusNexusCard(cardId, 'direct', { camera: false })}
                        />
                        {atlasWorker.status === 'working' && (
                            <div
                                className="absolute left-1/2 top-6 -translate-x-1/2 rounded-lg border border-cyan-500/25 bg-gray-950/80 px-3 py-2 text-[10px] font-mono text-cyan-200"
                                data-nexus-layout-worker-status={atlasWorker.status}
                                data-nexus-layout-worker-progress={atlasWorker.progress}
                            >
                                LAYOUT {atlasWorker.progress}
                            </div>
                        )}
                    </>
                ) : (
                    <div
                        className="absolute inset-0 flex items-center justify-center bg-gray-950"
                        data-nexus-layout-worker-status={atlasWorker.status}
                        data-nexus-layout-worker-progress={atlasWorker.progress}
                    >
                        <div className="rounded-xl border border-cyan-500/25 bg-gray-950/85 px-5 py-4 text-center">
                            <div className="text-cyan-300 font-mono text-sm">Preparing Atlas</div>
                            <div className="mt-2 text-[11px] font-mono text-gray-500">
                                {atlasWorker.error || atlasWorker.progress || 'Starting worker'}
                            </div>
                        </div>
                    </div>
                )
            ) : (
            <NexusCanvasErrorBoundary resetKey={canvasResetKey} onError={handleCanvasError}>
            <Canvas key={canvasResetKey} shadows={qualityProfile.shadowsEnabled} dpr={qualityProfile.canvasDpr}>
                <PerspectiveCamera makeDefault position={[0, 0, 8]} fov={50} />
                <WebGLContextMonitor onContextLost={handleContextLost} />
                <CanvasPerformanceProbe
                    counts={sceneCounts}
                    qualityTier={displayQualityTier}
                    onSample={handlePerformanceSample}
                />
                <CameraRig
                    pose={cameraPose}
                    orbitRef={orbitRef}
                    lerpT={cameraLerpT}
                    reduceMotion={prefersReducedMotion}
                    onArrive={() => setCameraPose(null)}
                />

                {/* Lighting */}
                <ambientLight intensity={0.2} />
                <pointLight position={[10, 10, 10]} intensity={0.5} />
                <pointLight position={[-10, -10, -10]} intensity={0.3} color="#a855f7" />
                <spotLight
                    position={[0, 5, 5]}
                    angle={0.3}
                    penumbra={1}
                    intensity={0.5}
                    castShadow
                />

                {/* Background */}
                <Stars
                    radius={100}
                    depth={50}
                    count={qualityProfile.starCount}
                    factor={qualityProfile.starFactor}
                    saturation={0}
                    fade
                    speed={qualityProfile.starSpeed}
                />
                <color attach="background" args={['#0a0a1a']} />

                {/* Environment for reflections */}
                <Suspense fallback={null}>
                    <Environment preset="night" />
                </Suspense>

                {/* Connection lines */}
                <CardConnections connections={filteredConnections} qualityTier={connectionQualityTier} />

                {/* Cards */}
                <Suspense fallback={null}>
                    {filteredCards.map(card => {
                        const position = cardPositions.get(card.cardId) || [0, 0, 0];
                        const isFocused = card.cardId === focusedCard?.cardId;
                        const isParent = card.cardId === parentCard?.cardId;
                        const isChild = childCards.some(c => c.cardId === card.cardId);
                        const searchHighlight = searchResultIds.has(card.cardId)
                            ? 'match'
                            : searchNeighborhoodIds.has(card.cardId)
                                ? 'neighbor'
                                : null;
                        const videoPlaybackState = viewMode === 'theatre'
                            ? activeTheatreVideoIds.has(card.cardId)
                                ? 'active'
                                : queuedTheatreVideoIds.has(card.cardId)
                                    ? 'queued'
                                    : null
                            : null;
                        const modeScale = (() => {
                            if (viewMode === 'theatre') return isFocused ? 1.55 : 0.7;
                            if (viewMode === 'focus') return isFocused ? 1.35 : 0.72;
                            if (viewMode === 'lineage') return isFocused ? 1.12 : isParent || isChild ? 0.88 : 0.7;
                            if (viewMode === 'badges') return isFocused ? 0.95 : 0.62;
                            return isFocused ? 1.2 : isParent ? 0.9 : 0.75;
                        })();
                        const baseLabelLodDistance = viewMode === 'badges'
                            ? 18
                            : viewMode === 'lineage'
                                ? 16
                                : 12;
                        const labelLodDistance = baseLabelLodDistance * qualityProfile.labelDistanceMultiplier;

                        const cardChildCount = cardChildCounts.get(card.cardId) || 0;
                        const useCompactAtlasCard = scopeMode === 'global' && filteredCards.length >= qualityProfile.compactGlobalCardThreshold && !isFocused;
                        const cardTextureEnabled = qualityProfile.cardTexturePolicy === 'all'
                            || isFocused
                            || (
                                qualityProfile.cardTexturePolicy === 'nearby'
                                && (isParent || isChild || filteredCards.length <= 24)
                            );

                        if (useCompactAtlasCard) {
                            return (
                                <CompactCard3D
                                    key={card.cardId}
                                    cardId={card.cardId}
                                    name={card.name || 'Untitled'}
                                    tier={calculateNexusBadgeTier(card)}
                                    mediaKind={(card.mediaKind as any) || 'document'}
                                    position={position as [number, number, number]}
                                    scale={modeScale}
                                    isFocused={isFocused}
                                    isParent={isParent}
                                    isChild={isChild}
                                    childCount={cardChildCount}
                                    searchHighlight={searchHighlight}
                                    onClick={() => focusNexusCard(card.cardId, 'direct')}
                                    onDoubleClick={() => {
                                        if (childCards.length > 0) {
                                            handleNavigateChild(0);
                                        }
                                    }}
                                />
                            );
                        }

                        // Extract key terms as strings
                        const keyTermStrings = (card.cardRecord?.keyTerms || [])
                            .map((kt: any) => kt?.term || kt?.name || (typeof kt === 'string' ? kt : null))
                            .filter(Boolean)
                            .slice(0, 5);

                        // Extract lore from summaries or content
                        const loreText = (card.cardRecord as any)?.cardData?.lore
                            || (card.cardRecord as any)?.card_data?.lore
                            || card.cardRecord?.summaries?.[0]?.text
                            || card.cardRecord?.summaries?.[0]?.content
                            || card.cardRecord?.text
                            || card.cardRecord?.content
                            || undefined;

                        const skillNames = (() => {
                            const skillsAny = (card.cardRecord as any)?.cardData?.skills
                                || (card.cardRecord as any)?.card_data?.skills
                                || [];
                            if (!Array.isArray(skillsAny)) return [];
                            return skillsAny
                                .map((s: any) => s?.name)
                                .filter(Boolean)
                                .slice(0, 6);
                        })();

                        const facts = (() => {
                            const t = (card.cardRecord as any)?.truthAnalysis || (card.cardRecord as any)?.truth_analysis;
                            const arr = Array.isArray(t?.facts) ? t.facts : [];
                            return arr.filter(Boolean);
                        })();

                        const desires = (() => {
                            const t = (card.cardRecord as any)?.truthAnalysis || (card.cardRecord as any)?.truth_analysis;
                            const arr = Array.isArray(t?.desires) ? t.desires : [];
                            return arr.filter(Boolean);
                        })();

                        return (
                            <Card3D
                                key={card.cardId}
                                cardId={card.cardId}
                                name={card.name || 'Untitled'}
                                tier={calculateNexusBadgeTier(card)}
                                mediaKind={(card.mediaKind as any) || 'document'}
                                thumbnailUrl={getCardThumbnail(card)}
                                videoUrl={getCardVideo(card)}
                                position={position as [number, number, number]}
                                scale={modeScale}
                                isFocused={isFocused}
                                isParent={isParent}
                                isChild={isChild}
                                labelLodDistance={labelLodDistance}
                                motionEnabled={qualityProfile.cardMotionEnabled}
                                textureEnabled={cardTextureEnabled}
                                searchHighlight={searchHighlight}
                                videoPlaybackState={videoPlaybackState}
                                globalMuted={globalMuted}
                                hasSummary={!!card.cardRecord?.summaries?.length}
                                hasKeyTerms={!!card.cardRecord?.keyTerms?.length}
                                hasImages={!!card.cardRecord?.imageSet?.images?.length}
                                childCount={cardChildCount}
                                keyTerms={keyTermStrings}
                                lore={loreText}
                                skills={skillNames}
                                facts={facts}
                                desires={desires}
                                onAssetError={reportAssetIssue}
                                onClick={() => {
                                    focusNexusCard(card.cardId, 'direct', { camera: scopeMode === 'global' });
                                }}
                                onDoubleClick={() => {
                                    // Navigate into card's children
                                    if (childCards.length > 0) {
                                        handleNavigateChild(0);
                                    }
                                }}
                            />
                        );
                    })}
                </Suspense>

                {/* Component nodes (images, videos, summaries, etc.) */}
                {showComponents && (
                    <Suspense fallback={null}>
                        {componentNodes
                            .map(node => {
                                const position = componentPositions.get(node.id) || [0, 0, 0];
                                return (
                                    <ComponentNode3D
                                        key={node.id}
                                        node={node}
                                        position={position as [number, number, number]}
                                        isFocused={false}
                                        motionEnabled={qualityProfile.componentMotionEnabled}
                                        textureEnabled={qualityProfile.componentTexturesEnabled}
                                        showLabel={qualityProfile.level !== 'low'}
                                        onAssetError={reportAssetIssue}
                                        onClick={() => {
                                            // Could expand to show details
                                            console.log('Clicked component:', node);
                                        }}
                                    />
                                );
                            })}
                    </Suspense>
                )}

                {/* Component connection lines */}
                {showComponents && filteredComponentConnections.length > 0 && (
                    <CardConnections connections={filteredComponentConnections} qualityTier={connectionQualityTier} />
                )}

                {/* Spaceship */}
                <Spaceship
                    enabled={shipMode}
                    invertY={shipInvertY}
                    motionScale={shipModePolicy.motionScale}
                    effectsEnabled={shipModePolicy.effectsEnabled}
                    projectileLimit={shipModePolicy.projectileLimit}
                    reticleOpacity={shipModePolicy.reticleOpacity}
                    cardPositions={cardPositions}
                    onHitCard={(cardId) => {
                        setHitCards(prev => new Set(prev).add(cardId));
                        focusNexusCard(cardId, 'direct');
                    }}
                />

                {/* Controls - disabled when in ship mode */}
                <OrbitControls
                    ref={orbitRef}
                    enabled={!shipMode}
                    enablePan={!shipMode}
                    enableZoom={!shipMode}
                    enableRotate={!shipMode}
                    minDistance={viewMode === 'theatre' ? 2 : 3}
                    maxDistance={viewMode === 'badges' ? 90 : scopeMode === 'global' ? 70 : 50}
                    maxPolarAngle={viewMode === 'lineage' ? Math.PI * 0.55 : Math.PI * 0.85}
                    minPolarAngle={viewMode === 'lineage' ? Math.PI * 0.02 : Math.PI * 0.15}
                />

                {/* Post-processing effects */}
                {qualityProfile.bloomEnabled && (
                    <EffectComposer>
                        <Bloom
                            luminanceThreshold={0.2}
                            luminanceSmoothing={0.9}
                            intensity={qualityProfile.bloomIntensity}
                        />
                        <Vignette eskil={false} offset={0.1} darkness={0.5} />
                    </EffectComposer>
                )}
            </Canvas>
            </NexusCanvasErrorBoundary>
            )}

            {isScopeSwitching && (
                <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/55 backdrop-blur-sm">
                    <div className="rounded-xl border border-cyan-500/20 bg-gray-950/70 px-5 py-4">
                        <div className="flex items-center gap-3">
                            <div className={`text-cyan-400 text-xl ${prefersReducedMotion ? '' : 'animate-pulse'}`}>◈</div>
                            <div>
                                <div className="text-cyan-200 font-mono text-xs font-bold tracking-widest">SWITCHING SCOPE</div>
                                <div className="text-gray-400 font-mono text-[10px] mt-0.5">Stitching constellation…</div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Navigation Panel */}
            <NexusNavigator
                onNavigateParent={handleNavigateParent}
                onNavigateChild={handleNavigateChild}
                onNavigateNext={handleNavigateNext}
                onNavigatePrev={handleNavigatePrev}
                hasParent={!!parentCard}
                hasChildren={childCards.length > 0}
                hasSiblings={siblingCards.length > 0}
                childCount={childCards.length}
            />

            <div
                className="pointer-events-none absolute bottom-4 left-4 right-4 z-50 md:left-80 md:right-[25rem]"
                data-nexus-shell-region="bottom-strip"
            >
                <div className="pointer-events-auto mx-auto max-w-4xl rounded-xl border border-gray-700/50 bg-gray-950/75 backdrop-blur-sm px-3 py-2">
                    <div
                        className="mb-2 flex flex-wrap items-center gap-1.5 border-b border-gray-800/70 pb-2"
                        data-nexus-focus-history="true"
                        data-nexus-history-count={navigationHistory.entries.length}
                        data-nexus-history-index={navigationHistory.index >= 0 ? navigationHistory.index + 1 : 0}
                    >
                        <button
                            type="button"
                            onClick={navigateHistoryBack}
                            disabled={!navigationHistoryCanBack}
                            className={`${NEXUS_FOCUS_RING_CLASS} flex h-7 w-7 items-center justify-center rounded border transition-all ${
                                navigationHistoryCanBack
                                    ? 'border-cyan-500/25 bg-cyan-950/20 text-cyan-200 hover:border-cyan-400/45'
                                    : 'cursor-not-allowed border-gray-800 bg-gray-950/35 text-gray-600'
                            }`}
                            data-nexus-history-action="back"
                            title="Back"
                        >
                            <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                            type="button"
                            onClick={navigateHistoryForward}
                            disabled={!navigationHistoryCanForward}
                            className={`${NEXUS_FOCUS_RING_CLASS} flex h-7 w-7 items-center justify-center rounded border transition-all ${
                                navigationHistoryCanForward
                                    ? 'border-cyan-500/25 bg-cyan-950/20 text-cyan-200 hover:border-cyan-400/45'
                                    : 'cursor-not-allowed border-gray-800 bg-gray-950/35 text-gray-600'
                            }`}
                            data-nexus-history-action="forward"
                            title="Forward"
                        >
                            <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        <div className="min-w-0 flex-1 overflow-hidden">
                            <div className="flex min-w-0 items-center gap-1 overflow-hidden">
                                <span className="flex-shrink-0 rounded border border-gray-800 bg-gray-950/55 px-1.5 py-1 text-[8px] font-mono uppercase tracking-widest text-gray-500">
                                    HIST {navigationHistory.entries.length}
                                </span>
                                {recentNavigationTrail.map((entry, offset) => {
                                    const absoluteIndex = recentNavigationTrailStart + offset;
                                    const active = absoluteIndex === navigationHistory.index;
                                    return (
                                        <button
                                            key={`${entry.cardId}-${entry.viewMode}-${entry.at}-${absoluteIndex}`}
                                            type="button"
                                            onClick={() => jumpToNavigationHistoryIndex(absoluteIndex)}
                                            className={`${NEXUS_FOCUS_RING_CLASS} min-w-0 flex-shrink rounded border px-2 py-1 text-left text-[9px] font-mono transition-all ${
                                                active
                                                    ? 'border-white/20 bg-white/10 text-white'
                                                    : 'border-gray-800 bg-gray-950/35 text-gray-400 hover:border-cyan-500/25 hover:text-cyan-100'
                                            }`}
                                            data-nexus-history-card-id={entry.cardId}
                                            data-nexus-history-view-mode={entry.viewMode}
                                            data-nexus-history-relationship={entry.relationship}
                                            data-nexus-history-current={active ? 'true' : 'false'}
                                            title={entry.label || entry.cardId}
                                        >
                                            <span className="block truncate">{entry.label || entry.cardId}</span>
                                            <span className="block truncate text-[7px] uppercase tracking-widest text-gray-500">{entry.relationship} · {entry.viewMode}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={clearNavigationHistory}
                            className={`${NEXUS_FOCUS_RING_CLASS} rounded border border-gray-800 bg-gray-950/35 px-2 py-1.5 text-[9px] font-mono text-gray-500 transition-all hover:border-cyan-500/25 hover:text-cyan-100`}
                            data-nexus-history-action="clear"
                            title="Clear history"
                        >
                            CLEAR
                        </button>
                    </div>
                    <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            {parentCard && (
                                <button
                                    type="button"
                                    onClick={() => focusNexusCard(parentCard.cardId, 'parent')}
                                    className={`${NEXUS_FOCUS_RING_CLASS} rounded border border-cyan-500/20 bg-cyan-950/25 px-2 py-1 text-[10px] font-mono text-cyan-200`}
                                >
                                    ▲ {parentCard.name || parentCard.cardId}
                                </button>
                            )}
                            {focusedCard && (
                                <button
                                    type="button"
                                    onClick={() => centerFocusedCard()}
                                    className={`${NEXUS_FOCUS_RING_CLASS} rounded border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-mono text-white`}
                                >
                                    FOCUS {focusedCard.name || focusedCard.cardId}
                                </button>
                            )}
                            {childCards.slice(0, 3).map((child) => (
                                <button
                                    key={child.cardId}
                                    type="button"
                                    onClick={() => focusNexusCard(child.cardId, 'child')}
                                    className={`${NEXUS_FOCUS_RING_CLASS} rounded border border-purple-500/20 bg-purple-950/25 px-2 py-1 text-[10px] font-mono text-purple-200`}
                                >
                                    ▼ {child.name || child.cardId}
                                </button>
                            ))}
                            {childCards.length > 3 && (
                                <span className="rounded border border-gray-800 bg-gray-900/50 px-2 py-1 text-[10px] font-mono text-gray-500">
                                    +{childCards.length - 3}
                                </span>
                            )}
                        </div>
                        <div className="min-w-[220px] md:w-80" data-nexus-timeline-scrubber="true">
                            <div className="flex items-center justify-between gap-2 text-[9px] font-mono uppercase tracking-widest text-gray-500">
                                <span>Timeline</span>
                                <span className="truncate text-cyan-200">{timelineStats.label}</span>
                                <span>{timelineStats.visibleCount}/{timelineStats.totalCount}</span>
                            </div>
                            <input
                                type="range"
                                min={0}
                                max={timelineModel.maxStep}
                                step={1}
                                value={effectiveTimelineStep}
                                disabled={timelineModel.points.length <= 1}
                                onChange={(event) => {
                                    setTimelinePlaying(false);
                                    setTimelineCursorStep(Number(event.target.value));
                                }}
                                className="mt-1 h-1.5 w-full accent-cyan-300"
                                aria-label="Timeline scrubber"
                                data-nexus-timeline-action="scrub"
                            />
                            <div className="mt-2 flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => setTimelinePlaying((value) => !value)}
                                    disabled={timelineModel.points.length <= 1}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex h-7 w-7 items-center justify-center rounded border transition-all ${
                                        timelinePlaying
                                            ? 'border-amber-500/30 bg-amber-950/25 text-amber-200'
                                            : timelineModel.points.length <= 1
                                                ? 'cursor-not-allowed border-gray-800 bg-gray-950/35 text-gray-600'
                                                : 'border-cyan-500/25 bg-cyan-950/20 text-cyan-200 hover:border-cyan-400/45'
                                    }`}
                                    data-nexus-timeline-action={timelinePlaying ? 'pause' : 'play'}
                                    title={timelinePlaying ? 'Pause lineage playback' : 'Play lineage playback'}
                                >
                                    {timelinePlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                                </button>
                                <button
                                    type="button"
                                    onClick={restartTimelinePlayback}
                                    disabled={timelineModel.points.length <= 1}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex h-7 w-7 items-center justify-center rounded border border-gray-800 bg-gray-950/35 text-gray-400 transition-all hover:border-cyan-500/25 hover:text-cyan-100 disabled:cursor-not-allowed disabled:text-gray-600`}
                                    data-nexus-timeline-action="restart"
                                    title="Restart lineage playback"
                                >
                                    <Repeat2 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={jumpTimelineToFocusedCard}
                                    disabled={timelineModel.points.length === 0}
                                    className={`${NEXUS_FOCUS_RING_CLASS} flex h-7 w-7 items-center justify-center rounded border border-gray-800 bg-gray-950/35 text-gray-400 transition-all hover:border-cyan-500/25 hover:text-cyan-100 disabled:cursor-not-allowed disabled:text-gray-600`}
                                    data-nexus-timeline-action="jump-focused"
                                    title="Jump to focused card"
                                >
                                    <LocateFixed className="h-3.5 w-3.5" />
                                </button>
                                <div className="min-w-0 flex-1 overflow-hidden" data-nexus-lineage-path="true">
                                    <div className="flex min-w-0 items-center gap-1 overflow-hidden">
                                        {activeLineagePath.map(({ card, relationship, visible }) => {
                                            const step = timelineStepByCardId.get(card.cardId) ?? timelineModel.maxStep;
                                            return (
                                                <button
                                                    key={`${relationship}-${card.cardId}`}
                                                    type="button"
                                                    onClick={() => {
                                                        setTimelineCursorStep(step);
                                                        setTimelinePlaying(false);
                                                        focusNexusCard(card.cardId, relationship);
                                                    }}
                                                    className={`${NEXUS_FOCUS_RING_CLASS} min-w-0 flex-shrink rounded border px-1.5 py-1 text-left text-[8px] font-mono transition-all ${
                                                        card.cardId === focusedCard?.cardId
                                                            ? 'border-white/20 bg-white/10 text-white'
                                                            : visible
                                                                ? 'border-gray-800 bg-gray-950/35 text-gray-400 hover:border-cyan-500/25 hover:text-cyan-100'
                                                                : 'border-gray-900 bg-gray-950/20 text-gray-600 hover:border-gray-700'
                                                    }`}
                                                    data-nexus-lineage-card-id={card.cardId}
                                                    data-nexus-lineage-relationship={relationship}
                                                    data-nexus-lineage-visible={visible ? 'true' : 'false'}
                                                    data-nexus-lineage-step={step}
                                                    title={card.name || card.cardId}
                                                >
                                                    <span className="block max-w-[4.5rem] truncate">{relationship === 'self' ? 'FOCUS' : relationship.toUpperCase()}</span>
                                                    <span className="block max-w-[4.5rem] truncate text-[7px] text-gray-500">{card.name || card.cardId}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Compact status bar */}
            <div
                className="absolute bottom-20 right-4 flex items-center gap-2"
                style={{ zIndex: 2147483647 }}
            >
                <button
                    onClick={() => setShowPerformanceTelemetry((v) => !v)}
                    className={`px-2 py-1 rounded text-[10px] font-mono transition-all ${
                        showPerformanceTelemetry
                            ? 'bg-emerald-900/50 border border-emerald-500/50 text-emerald-300'
                            : performanceSnapshot.warning
                                ? 'bg-red-950/60 border border-red-500/50 text-red-300'
                                : 'bg-gray-900/70 border border-gray-700/50 text-gray-400'
                    }`}
                    title="Toggle performance telemetry"
                >
                    PERF {performanceSnapshot.fps || '--'} FPS
                </button>
                <button
                    onClick={() => setShowComponents(!showComponents)}
                    className={`px-2 py-1 rounded text-[10px] font-mono transition-all ${
                        showComponents
                            ? 'bg-cyan-900/50 border border-cyan-500/50 text-cyan-300'
                            : 'bg-gray-900/70 border border-gray-700/50 text-gray-500'
                    }`}
                    title="Toggle component nodes (images, videos, summaries)"
                >
                    ◈ {componentNodes.length} parts
                </button>
                <div className="bg-gray-900/70 backdrop-blur-sm border border-gray-700/50 rounded px-2 py-1 text-[10px] font-mono text-gray-400">
                    {viewMode.toUpperCase()}
                </div>
                <div
                    className="bg-emerald-950/40 backdrop-blur-sm border border-emerald-500/25 rounded px-2 py-1 text-[10px] font-mono text-emerald-200"
                    data-nexus-quality-status={displayQualityTier}
                >
                    Q {displayQualityTier.toUpperCase()}
                </div>
                <div className="bg-gray-900/70 backdrop-blur-sm border border-gray-700/50 rounded px-2 py-1 text-[10px] font-mono text-gray-400">
                    {cardsToRender.length} cards
                </div>
                {parentCard && (
                    <div className="bg-cyan-900/30 border border-cyan-500/30 rounded px-2 py-1 text-[10px] font-mono text-cyan-400">
                        ▲ {parentCard.name?.slice(0, 15)}
                    </div>
                )}
                {childCards.length > 0 && (
                    <div className="bg-purple-900/30 border border-purple-500/30 rounded px-2 py-1 text-[10px] font-mono text-purple-400">
                        ▼ {childCards.length} children
                    </div>
                )}
            </div>

            {showPerformanceTelemetry && (
                <div
                    className="absolute bottom-32 right-4 w-72 rounded-xl border border-emerald-500/25 bg-gray-950/85 backdrop-blur-sm overflow-hidden"
                    style={{ zIndex: 2147483647 }}
                >
                    <div className="px-3 py-2 border-b border-gray-800/70 flex items-center justify-between">
                        <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-200">Performance</div>
                        <div className={`text-[10px] font-mono ${performanceSnapshot.warning ? 'text-red-300' : 'text-gray-500'}`}>
                            {performanceSnapshot.warning || 'LIVE'}
                        </div>
                    </div>
                    <div className="p-3 grid grid-cols-2 gap-2">
                        <div className="rounded-lg bg-gray-900/50 border border-gray-800/70 p-2">
                            <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">FPS</div>
                            <div className={`text-sm font-mono ${performanceSnapshot.warning ? 'text-red-300' : 'text-emerald-200'}`}>
                                {performanceSnapshot.fps || '--'}
                            </div>
                        </div>
                        <div className="rounded-lg bg-gray-900/50 border border-gray-800/70 p-2">
                            <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Frame</div>
                            <div className="text-sm font-mono text-gray-200">{performanceSnapshot.frameMs || '--'}ms</div>
                        </div>
                        <div className="rounded-lg bg-gray-900/50 border border-gray-800/70 p-2">
                            <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Textures</div>
                            <div className="text-sm font-mono text-cyan-200">{performanceSnapshot.activeTextures}</div>
                        </div>
                        <div className="rounded-lg bg-gray-900/50 border border-gray-800/70 p-2">
                            <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Quality</div>
                            <div className="text-sm font-mono text-purple-200">{performanceSnapshot.qualityTier.toUpperCase()}</div>
                        </div>
                        <div className="rounded-lg bg-gray-900/50 border border-gray-800/70 p-2">
                            <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Cards</div>
                            <div className="text-sm font-mono text-gray-200">{performanceSnapshot.visibleCards}</div>
                        </div>
                        <div className="rounded-lg bg-gray-900/50 border border-gray-800/70 p-2">
                            <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Edges</div>
                            <div className="text-sm font-mono text-gray-200">{performanceSnapshot.visibleEdges}</div>
                        </div>
                        <div className="rounded-lg bg-gray-900/50 border border-gray-800/70 p-2">
                            <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Calls</div>
                            <div className="text-sm font-mono text-gray-200">{performanceSnapshot.renderCalls}</div>
                        </div>
                        <div className="rounded-lg bg-gray-900/50 border border-gray-800/70 p-2">
                            <div className="text-[9px] uppercase tracking-widest text-gray-500 font-bold">Tris</div>
                            <div className="text-sm font-mono text-gray-200">{performanceSnapshot.triangles.toLocaleString()}</div>
                        </div>
                    </div>
                    <div className="px-3 pb-3 text-[10px] font-mono text-gray-500">
                        Parts {performanceSnapshot.componentNodes} | sampled every {PERF_SAMPLE_INTERVAL_MS}ms | target {NEXUS_QUALITY_TARGET_FPS} FPS | floor {PERF_WARNING_FPS} FPS
                        {qualityMode === 'auto' && ` | recover ${NEXUS_QUALITY_RECOVER_FPS} FPS/${NEXUS_QUALITY_RECOVER_SECONDS}s`}
                    </div>
                </div>
            )}
        </div>
    );
};

export default Card3DViewer;
