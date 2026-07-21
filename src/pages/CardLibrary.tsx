// @ts-nocheck
import React, { useEffect, useState, useMemo, Suspense, useRef, useCallback } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import PageContainer from '../components/PageContainer';
import CardWorkspace from '../components/CardWorkspace';
import { HoverVideoThumbnail, getCardVideoPath, getCardImagePath } from '../components/HoverVideoThumbnail';
import { animateCardPulse } from '../hooks/useAnime';
import VirtualCardGrid from '../components/cards/VirtualCardGrid';
import { useUiModeStore } from '../gravity/useUiModeStore';
import { MODE_CONFIG } from '../gravity/uiModes';

// Feature flag for progressive loading (set to true to use new system)
const USE_PROGRESSIVE_LOADING = true;
// Default for pagination (can be overridden by settings)
const DEFAULT_USE_PAGINATION = true;
type LoopVideoProvider = 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';

type Page = {
    cursor: number;
    items: CardIndexEntry[];
    hasMore: boolean;
    nextCursor: number;
    totalLength: number | null;
};

type PageCache = {
    prev?: Page;
    current?: Page;
    next?: Page;
};

import {
    calculateCardQuality,
    getCardType,
    getTierBadge,
    getAllTiers,
    getAllCardTypes,
    type CardQualityTier,
    type CardType
} from '../utils/cardQuality';
import { calculateAllLineage, type LineageInfo } from '../utils/cardLineage';
import { LineageBadgePair } from '../components/cards/LineageBadge';
import { useHand } from '../contexts/HandContext';
import { useMediaDownload } from '../hooks/useMediaDownload';
import type { CardIndexEntry } from '../types/cardIndexEntry';
import {
    hasCompleteCardContent,
    mapIndexItemsToCardEntries,
    sanitizeCardRecordForInspector,
    toFileUrl,
    toRenderableSrc,
} from '../utils/cardLibraryNormalization';
import {
    buildCardLibrarySearchPayload,
    fetchCardLibrarySearchPage,
} from '../utils/cardLibrarySearchClient';
import { buildCardLibraryInspectorModel, type CardLibraryInspectorActionId } from '../utils/cardLibraryInspector';
import { getCardLibraryUxState, type CardLibraryUxAction } from '../utils/cardLibraryUxState';
import { SendToNodeDialog } from '../components/p2p/SendToNodeDialog';

const CARD_LIBRARY_CORE_NAME = 'card-library';
type CardContentProfile = 'complete' | 'all';
const DEFAULT_CONTENT_PROFILE: CardContentProfile = 'complete';
type CardLibraryBackendPreference = 'auto' | 'local';
type MasterFilterKey = 'types' | 'sources' | 'tags' | 'grades' | 'schemas' | 'validationStates' | 'mediaKinds';
type CardLibraryGroupMode = 'none' | 'type' | 'source' | 'tag' | 'grade' | 'schema' | 'validation' | 'mediaKind' | 'relationshipClass';
const CARD_LIBRARY_UX_ACTION_LABELS: Record<CardLibraryUxAction, string> = {
    retry: 'Retry',
    rebuildProjection: 'Rebuild',
    clearFilters: 'Clear Filters',
    openDiagnostics: 'Diagnostics',
    useLocalFallback: 'Use Local',
};
const emptyMasterFilters = () => ({
    types: [] as string[],
    sources: [] as string[],
    tags: [] as string[],
    grades: [] as string[],
    schemas: [] as string[],
    validationStates: [] as string[],
    mediaKinds: [] as string[],
});
const emptySearchFacets = () => ({
    types: [],
    sources: [],
    tags: [],
    grades: [],
    schemas: [],
    validationStates: [],
    mediaKinds: [],
});
const INITIAL_FILTERS_HASH = JSON.stringify({
    search: '',
    sortBy: 'newest',
    filterTiers: [],
    filterTypes: [],
    contentProfile: DEFAULT_CONTENT_PROFILE,
    masterFilters: emptyMasterFilters(),
    groupBy: 'none',
    activeSetId: null,
    representationMode: 'all',
});

interface ModelInfo {
    name: string;
    displayName: string;
    description: string;
}

const VIDEO_THUMB_PLACEHOLDER = `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 180"><rect width="240" height="180" fill="#0b1220"/><path d="M98 60 L160 90 L98 120 Z" fill="#7c3aed" opacity="0.9"/><rect x="16" y="140" width="208" height="20" fill="#111827" opacity="0.7"/></svg>`,
)}`;

// Card Content Component - renders the inside of a card (used by VirtualCardGrid)
interface CardContentProps {
    card: CardIndexEntry;
    quality: ReturnType<typeof calculateCardQuality>;
    isSetCard: boolean;
    isMergedSet: boolean;
    containedCount: number;
    renderThumbnail: (card: CardIndexEntry, large?: boolean) => React.ReactNode;
    lineageMap: Map<string, any>;
}

const CardContent: React.FC<CardContentProps> = ({
    card, quality, isSetCard, isMergedSet, containedCount, renderThumbnail, lineageMap
}) => {
    const lineage = lineageMap?.get(card.cardId);
    const hasAncestor = lineage?.ancestors && lineage.ancestors.length > 0;
    const hasDescendant = lineage?.descendants && lineage.descendants.length > 0;

    // Count affixes
    const children = card.cardRecord?.children || card.raw?.children || [];
    const hasLoopVideo = children.some((c: any) => c.type === 'loop-video');
    const transcriptCount = children.filter((c: any) => c.type === 'transcript').length;
    const summaryCount = children.filter((c: any) => c.type === 'summary').length;
    const keyTermCount = children.filter((c: any) => c.type === 'key-terms').length;
    const wikiCount = children.filter((c: any) => c.type === 'wiki-entry').length;

    return (
        <div className="relative flex flex-col h-full">
            {/* Set Card Badge */}
            {isSetCard && (
                <div className="absolute top-0 left-0 right-0 z-10 py-1 flex items-center justify-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.2em] backdrop-blur-sm border-b border-amber-400/30 bg-gradient-to-r from-amber-900/80 via-amber-800/80 to-amber-900/80 text-amber-300">
                    <span>📦</span> SET CARD
                </div>
            )}
            {/* Merged Set Badge */}
            {isMergedSet && (
                <div className="absolute top-0 left-0 right-0 z-10 py-1 flex items-center justify-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.2em] backdrop-blur-sm border-b border-violet-400/30 bg-gradient-to-r from-violet-900/80 via-violet-800/80 to-violet-900/80 text-violet-300">
                    <span>🔮</span> MERGED SET
                </div>
            )}
            {/* Standard Tier Badge */}
            {!isSetCard && !isMergedSet && (
                <div className={`absolute top-0 left-0 right-0 z-10 py-1 flex items-center justify-center text-[9px] font-bold uppercase tracking-[0.2em] backdrop-blur-sm border-b border-white/10 ${quality.badgeClass}`}>
                    {quality.tierLabel}
                </div>
            )}

            {/* Thumbnail */}
            <div className="relative w-full aspect-[4/3] bg-black/40 overflow-hidden">
                {renderThumbnail(card)}
            </div>

            {/* Card Info Footer */}
            <div className="p-2 flex flex-col gap-1 flex-1 bg-gradient-to-t from-black/60 to-transparent">
                <div className="text-[10px] text-gray-300 font-medium line-clamp-2 leading-tight">
                    {card.name || card.cardId?.substring(0, 12) + '...'}
                </div>
                <div className="flex items-center gap-1 flex-wrap mt-auto">
                    {/* Lineage badges */}
                    {(hasAncestor || hasDescendant) && (
                        <LineageBadgePair
                            cardId={card.cardId}
                            lineageMap={lineageMap}
                            size="xs"
                        />
                    )}
                    {/* Affix indicators */}
                    {hasLoopVideo && (
                        <div className="flex items-center gap-1 text-pink-400">
                            <rux-icon icon="animation" size="extra-small"></rux-icon>
                        </div>
                    )}
                    {transcriptCount > 0 && (
                        <div className="flex items-center gap-1 text-yellow-400">
                            <rux-icon icon="mic" size="extra-small"></rux-icon>
                        </div>
                    )}
                    {summaryCount > 0 && (
                        <div className="flex items-center gap-1 text-cyan-400">
                            <rux-icon icon="subject" size="extra-small"></rux-icon>
                        </div>
                    )}
                    {card.mediaKind && (
                        <rux-icon
                            icon={
                                card.mediaKind === 'video' ? 'videocam' :
                                    card.mediaKind === 'audio' ? 'audiotrack' :
                                        card.mediaKind === 'message' ? 'chat' :
                                            card.mediaKind === 'pet' ? 'pets' : 'image'
                            }
                            size="extra-small"
                            className={card.mediaKind === 'message' ? 'text-purple-500' : 'text-gray-600'}
                        ></rux-icon>
                    )}
                </div>
            </div>
        </div>
    );
};

const CardLibrary: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [cards, setCards] = useState<CardIndexEntry[]>([]);
    const cardsRef = useRef<CardIndexEntry[]>([]);

    // Gravity UI Mode integration
    const uiMode = useUiModeStore((s) => s.mode);
    const setUiMode = useUiModeStore((s) => s.setMode);
    const uiModeState = MODE_CONFIG[uiMode];
    const uiModeSource = useUiModeStore((s) => s.source);
    const [usePagination, setUsePagination] = useState(DEFAULT_USE_PAGINATION);
    const USE_PAGINATION = usePagination;
    const [pageSize, setPageSize] = useState(120);
    const [pageCursor, setPageCursor] = useState(0);
    const [totalLength, setTotalLength] = useState<number | null>(null);
    const [pages, setPages] = useState<PageCache>({});
    const [isFetchingPage, setIsFetchingPage] = useState(false);
    const [filtersHash, setFiltersHash] = useState<string>(INITIAL_FILTERS_HASH);
    const [indexHasMore, setIndexHasMore] = useState(false);
    const [indexCursor, setIndexCursor] = useState<number | undefined>(undefined);
    const [indexTotalLength, setIndexTotalLength] = useState<number | null>(null);
    const [isFetchingMore, setIsFetchingMore] = useState(false);
    const indexMapRef = useRef<Map<string, CardIndexEntry>>(new Map());
    const requestMoreCallCountRef = useRef(0);
    const [selected, setSelected] = useState<CardIndexEntry | null>(null);
    const [sendToNodeOpen, setSendToNodeOpen] = useState(false);
    const selectedRef = useRef<CardIndexEntry | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [wormholeActionPending, setWormholeActionPending] = useState(false);
    const [activeWormholeStep, setActiveWormholeStep] = useState<'summarization' | 'keyTerms' | 'wikiUpdate' | null>(
        null,
    );
    const [overrideSummarizationModel, setOverrideSummarizationModel] = useState('');
    const [overrideKeyTermsModel, setOverrideKeyTermsModel] = useState('');
    const [overrideWikiModel, setOverrideWikiModel] = useState('');
    const [geminiModels, setGeminiModels] = useState<ModelInfo[]>([]);
    const [search, setSearch] = useState('');
    const [editingName, setEditingName] = useState('');
    const [isEditingName, setIsEditingName] = useState(false);

    // Drag and Drop State
    const [draggedCard, setDraggedCard] = useState<CardIndexEntry | null>(null);
    const [isOverDropZone, setIsOverDropZone] = useState(false);
    const [activeWorkspaceCard, setActiveWorkspaceCard] = useState<CardIndexEntry | null>(null);

    // Filter & Sort State
    const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'quality-high' | 'quality-low' | 'name-az' | 'name-za'>('newest');
    const [filterTiers, setFilterTiers] = useState<CardQualityTier[]>([]);
    const [filterTypes, setFilterTypes] = useState<CardType[]>([]);
    const [contentProfile, setContentProfile] = useState<CardContentProfile>(DEFAULT_CONTENT_PROFILE);
    const [masterFilters, setMasterFilters] = useState(emptyMasterFilters);
    const [facetBuckets, setFacetBuckets] = useState(emptySearchFacets);
    const [groupBy, setGroupBy] = useState<CardLibraryGroupMode>('none');
    const [groupBuckets, setGroupBuckets] = useState<any[]>([]);
    const [backendMeta, setBackendMeta] = useState<any>({
        searchBackend: 'hypercore',
        cacheState: 'local',
        fallbackReason: '',
        latencyMs: 0,
    });
    const [backendPreference, setBackendPreference] = useState<CardLibraryBackendPreference>('auto');
    const backendPreferenceRef = useRef<CardLibraryBackendPreference>('auto');
    const [savedFacetViews, setSavedFacetViews] = useState<any[]>([]);
    const [representationMode, setRepresentationMode] = useState<'all' | 'cards-only'>('all');
    const [showFilters, setShowFilters] = useState(false);

    // Card Sets State
    const [cardSets, setCardSets] = useState<any[]>([]);
    const [activeSetId, setActiveSetId] = useState<string | null>(null);
    const [activeSetCardIds, setActiveSetCardIds] = useState<string[]>([]);
    const [loadingSets, setLoadingSets] = useState(false);

    // Extraction State
    const [extracting, setExtracting] = useState<{ [key: string]: boolean }>({});
    const [extractedChildren, setExtractedChildren] = useState<{ [cardId: string]: string[] }>({});

    // Scroll Attachment State
    const [showScrollPicker, setShowScrollPicker] = useState(false);
    const [availableScrollCards, setAvailableScrollCards] = useState<{ cardId: string; name: string; mediaType: string }[]>([]);
    const [scrollAttaching, setScrollAttaching] = useState(false);

    // Image Generation State
    const [imageGenState, setImageGenState] = useState<'idle' | 'crafting' | 'generating' | 'looping' | 'complete' | 'error'>('idle');
    const [imageGenError, setImageGenError] = useState<string | null>(null);
    const [imageProvider, setImageProvider] = useState<'hapa-ltx' | 'openai-image' | 'gemini' | 'local-vision' | 'hapa-media'>('hapa-media');
    const [loopVideoProvider, setLoopVideoProvider] = useState<LoopVideoProvider>('hapa-ltx');
    const [localVisionStatus, setLocalVisionStatus] = useState<{ running: boolean }>({ running: false });

    useEffect(() => {
        window.electronAPI?.getGenerationTemplateSettings?.().then((generationSettings) => {
            const imageTemplate = generationSettings.templates.find((item) => item.id === generationSettings.defaults.cms?.image);
            const videoTemplate = generationSettings.templates.find((item) => item.id === generationSettings.defaults.cms?.video);
            if (imageTemplate && ['hapa-ltx', 'openai-image', 'gemini', 'local-vision', 'hapa-media'].includes(imageTemplate.node)) {
                setImageProvider(imageTemplate.node as typeof imageProvider);
            }
            if (videoTemplate && ['hapa-ltx', 'sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1'].includes(videoTemplate.node)) {
                setLoopVideoProvider(videoTemplate.node as LoopVideoProvider);
            }
        }).catch(() => undefined);
    }, []);

    // Lightbox State (for full-screen image view)
    const [showLightbox, setShowLightbox] = useState(false);

    // Media download/export hook
    const { downloadMedia, exportMedia } = useMediaDownload();
    const [exportingMedia, setExportingMedia] = useState(false);

    // Grid ref (used for legacy rendering or measurements)
    const cardGridRef = useRef<HTMLDivElement>(null);

    // Video Generation State for Hell Week cards
    const [hwVideoGenStatus, setHwVideoGenStatus] = useState<'idle' | 'generating' | 'complete' | 'error'>('idle');
    const [inspectorVideoPath, setInspectorVideoPath] = useState<string | null>(null);
    const [inspectorShowReveal, setInspectorShowReveal] = useState(false);
    const [inspectorTab, setInspectorTab] = useState<'overview' | 'provenance' | 'raw'>('overview');

    // Compute density-based settings
    const gridCardHeight = useMemo(() => {
        switch (uiModeState.dataDensity) {
            case 'low': return 350;     // Larger cards, fewer per row
            case 'medium': return 300;  // Default size
            case 'high': return 250;    // Smaller cards, more per row
            case 'ritual': return 320;  // Slightly larger for ritual mode
            default: return 300;
        }
    }, [uiModeState.dataDensity]);

    const showDetailedInfo = useMemo(() => {
        // Show more details in inspect mode or high data density
        return uiMode === 'inspect' || uiModeState.dataDensity === 'high' || uiModeState.dataDensity === 'ritual';
    }, [uiMode, uiModeState.dataDensity]);

    const inspectorColumnsClass = useMemo(() => {
        // Adjust inspector layout based on data density
        switch (uiModeState.dataDensity) {
            case 'low': return 'grid-cols-1';      // Single column, simple
            case 'medium': return 'grid-cols-2';   // Two columns
            case 'high': return 'grid-cols-2';     // Two columns, more data
            case 'ritual': return 'grid-cols-3';   // Three columns for ritual
            default: return 'grid-cols-2';
        }
    }, [uiModeState.dataDensity]);

    // Reset inspector state when selected card changes
    useEffect(() => {
        setInspectorVideoPath(null);
        setInspectorShowReveal(false);
        setInspectorTab('overview');
    }, [selected?.cardId]);

    // React to UI mode changes - close inspector when mode changes to 'browse'
    useEffect(() => {
        if (uiMode === 'browse' && selected) {
            setSelected(null);
            setShowLightbox(false);
        }
    }, [uiMode, selected]);

    useEffect(() => {
        selectedRef.current = selected;
    }, [selected]);

    useEffect(() => {
        let cancelled = false;
        const loadMediaDefaults = async () => {
            try {
                const settings = await window.electronAPI?.getPipelineSettings?.();
                if (cancelled || !settings) return;
                if (['hapa-ltx', 'openai-image', 'hapa-media'].includes(settings.imageProvider)) {
                    setImageProvider(settings.imageProvider);
                }
                if (['hapa-ltx', 'sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1'].includes(settings.videoLoopProvider)) {
                    setLoopVideoProvider(settings.videoLoopProvider);
                }
            } catch {
                // Keep local defaults if pipeline settings are not available.
            }
        };
        loadMediaDefaults();
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        cardsRef.current = cards;
    }, [cards]);

    useEffect(() => {
        const w: any = window as any;
        try {
            if (!w.__HAPA_DEBUG_STATE__ || typeof w.__HAPA_DEBUG_STATE__ !== 'object') w.__HAPA_DEBUG_STATE__ = {};
            if (!w.__HAPA_DEBUG_STATE__.cardLibrary || typeof w.__HAPA_DEBUG_STATE__.cardLibrary !== 'object') {
                w.__HAPA_DEBUG_STATE__.cardLibrary = {};
            }
            w.__HAPA_DEBUG_STATE__.cardLibrary.active = true;
            w.__HAPA_DEBUG_STATE__.cardLibrary.mountedAt = new Date().toISOString();
        } catch {}

        return () => {
            try {
                if (!w.__HAPA_DEBUG_STATE__ || typeof w.__HAPA_DEBUG_STATE__ !== 'object') w.__HAPA_DEBUG_STATE__ = {};
                if (!w.__HAPA_DEBUG_STATE__.cardLibrary || typeof w.__HAPA_DEBUG_STATE__.cardLibrary !== 'object') {
                    w.__HAPA_DEBUG_STATE__.cardLibrary = {};
                }
                w.__HAPA_DEBUG_STATE__.cardLibrary.active = false;
                w.__HAPA_DEBUG_STATE__.cardLibrary.unmountedAt = new Date().toISOString();
            } catch {}
        };
    }, []);

    // Check Local Vision status
    useEffect(() => {
        const checkStatus = async () => {
            if (window.electronAPI?.getLocalVisionStatus) {
                try {
                    const status = await window.electronAPI.getLocalVisionStatus();
                    setLocalVisionStatus(status);
                } catch (e) {
                    // ignore
                }
            }
        };
        checkStatus();
        const interval = setInterval(checkStatus, 5000);
        return () => clearInterval(interval);
    }, []);

    // Loop Video State
    const [loopGenStatus, setLoopGenStatus] = useState<{ [imageId: string]: { status: string; progress?: number; message?: string } }>({});
    const [hoveredImageId, setHoveredImageId] = useState<string | null>(null);

    // Global Mute State (persisted to localStorage)
    const [globalMuted, setGlobalMuted] = useState<boolean>(() => {
        if (typeof window !== 'undefined') {
            return localStorage.getItem('globalMuted') === 'true';
        }
        return true; // Default muted
    });

    // Persist mute state
    useEffect(() => {
        localStorage.setItem('globalMuted', String(globalMuted));
    }, [globalMuted]);

    // Load Card Sets and handle URL param
    useEffect(() => {
        const loadCardSets = async () => {
            if (!window.electronAPI?.cardSetsList) return;
            setLoadingSets(true);
            try {
                const sets = await window.electronAPI.cardSetsList();
                setCardSets(sets || []);
            } catch (err) {
                console.error('Failed to load card sets:', err);
            } finally {
                setLoadingSets(false);
            }
        };
        loadCardSets();
    }, []);

    // Handle setId from URL params
    useEffect(() => {
        const setIdFromUrl = searchParams.get('setId');
        if (setIdFromUrl && setIdFromUrl !== activeSetId) {
            setActiveSetId(setIdFromUrl);
        }
    }, [searchParams]);

    // Load card IDs for active set
    useEffect(() => {
        const loadSetCardIds = async () => {
            if (!activeSetId || !window.electronAPI?.cardSetsGetCardIds) {
                setActiveSetCardIds([]);
                return;
            }
            try {
                const cardIds = await window.electronAPI.cardSetsGetCardIds(activeSetId);
                setActiveSetCardIds(cardIds || []);
            } catch (err) {
                console.error('Failed to load set card IDs:', err);
                setActiveSetCardIds([]);
            }
        };
        loadSetCardIds();
    }, [activeSetId]);

    // Helper to clear set filter
    const clearSetFilter = () => {
        setActiveSetId(null);
        setActiveSetCardIds([]);
        setSearchParams({});
    };

    // Get active set info
    const activeSet = useMemo(() => {
        return cardSets.find(s => s.setId === activeSetId || s.mergedSetId === activeSetId);
    }, [cardSets, activeSetId]);

    // Navigation Animation State
    const [navAnimation, setNavAnimation] = useState<'none' | 'zoom-to-child' | 'zoom-to-parent' | 'slide-left' | 'slide-right'>('none');
    const [pendingCard, setPendingCard] = useState<CardIndexEntry | null>(null);

    const openNexus = useCallback((cardId?: string | null) => {
        const qp = new URLSearchParams();
        qp.set('from', `${location.pathname}${location.search}`);
        if (cardId) qp.set('cardId', String(cardId));
        navigate(`/nexus?${qp.toString()}`);
    }, [location.pathname, location.search, navigate]);

    const emitWormholeRunEvent = (
        type: 'start' | 'end',
        step: 'summarization' | 'keyTerms' | 'wikiUpdate',
    ) => {
        if (typeof window === 'undefined') return;
        const eventName = type === 'start' ? 'wormhole-run-start' : 'wormhole-run-end';
        window.dispatchEvent(new CustomEvent(eventName, { detail: { step } }));
    };

    const mergeEntryWithRecord = (entry: CardIndexEntry, rawRecord: any): CardIndexEntry => {
        let cardRecord: any | null = null;
        try {
            if (rawRecord && rawRecord.type === 'card-state' && rawRecord.card) {
                cardRecord = rawRecord.card;
            } else if (rawRecord && typeof rawRecord === 'object') {
                cardRecord = rawRecord;
            }
        } catch {
            cardRecord = null;
        }

        if (!cardRecord) return entry;

        let mediaKind: 'image' | 'video' | 'audio' | 'message' | undefined;
        let mediaLocalPath: string | undefined;
        let mediaRemoteUrl: string | undefined;
        let mediaMimeType: string | undefined;
        let messageContent: string | undefined;
        let messageRole: 'user' | 'model' | undefined;
        let attachmentCount: number | undefined;
        let hasVideo: boolean | undefined;

        if (cardRecord.kind === 'message' || cardRecord.message) {
            mediaKind = 'message';
            messageContent = cardRecord.message?.content;
            messageRole = cardRecord.message?.role;
            attachmentCount = cardRecord.attachments?.length;
            hasVideo = !!cardRecord.video;
            if (cardRecord.attachments?.[0]?.dataUrl) {
                mediaRemoteUrl = cardRecord.attachments[0].dataUrl;
            }
        } else if (cardRecord.image) {
            mediaKind = 'image';
            mediaLocalPath = cardRecord.image.localPath;
            mediaRemoteUrl = cardRecord.image.remoteUrl || cardRecord.image.dataUrl;
            mediaMimeType = cardRecord.image.mimeType;
        } else if (cardRecord.video) {
            mediaKind = 'video';
            mediaLocalPath = cardRecord.video.localPath;
            mediaRemoteUrl = cardRecord.video.remoteUrl;
            mediaMimeType = cardRecord.video.mimeType;
        } else if (cardRecord.mediaKind === 'video') {
            mediaKind = 'video';
            mediaLocalPath = cardRecord.mediaLocalPath;
            mediaMimeType = 'video/mp4';
        } else if (cardRecord.audio) {
            mediaKind = 'audio';
            mediaLocalPath = cardRecord.audio.localPath;
            mediaRemoteUrl = cardRecord.audio.remoteUrl;
            mediaMimeType = cardRecord.audio.mimeType;
        }

        const mergedCardRecord = {
            ...(entry.cardRecord || {}),
            ...cardRecord,
            name: cardRecord.name || entry.cardRecord?.name,
            lore: cardRecord.lore || entry.cardRecord?.lore,
            skills: cardRecord.skills || entry.cardRecord?.skills,
            stats: cardRecord.stats || entry.cardRecord?.stats,
            abilities: cardRecord.abilities || entry.cardRecord?.abilities,
            flavor_text: cardRecord.flavor_text || entry.cardRecord?.flavor_text,
            type: cardRecord.type || entry.cardRecord?.type,
            element: cardRecord.element || entry.cardRecord?.element,
            rarity: cardRecord.rarity || entry.cardRecord?.rarity,
            mediaPrompts: cardRecord.mediaPrompts || entry.cardRecord?.mediaPrompts,
            truthAnalysis: cardRecord.truthAnalysis || entry.cardRecord?.truthAnalysis,
        };

        return {
            ...entry,
            mediaKind: mediaKind || entry.mediaKind,
            mediaLocalPath: mediaLocalPath || entry.mediaLocalPath,
            mediaRemoteUrl: mediaRemoteUrl || entry.mediaRemoteUrl,
            mediaMimeType: mediaMimeType || entry.mediaMimeType,
            messageContent: messageContent || entry.messageContent,
            messageRole: messageRole || entry.messageRole,
            attachmentCount: attachmentCount ?? entry.attachmentCount,
            hasVideo: hasVideo ?? entry.hasVideo,
            subType: cardRecord.subType || entry.subType,
            derivedGif: cardRecord.derivedGif || entry.derivedGif,
            cardRecord: mergedCardRecord,
        };
    };

    const sanitizeCardRecord = sanitizeCardRecordForInspector;

    const hydrateSelectedCardRecord = useCallback(async (card: CardIndexEntry): Promise<CardIndexEntry> => {
        const api = (typeof window !== 'undefined' ? (window as any).electronAPI : null) as any;
        if (!api) return card;

        const coreName = card.coreName || card.cardId;

        try {
            if (api.nexusCardLatestBatch) {
                const res = await api.nexusCardLatestBatch({ entries: [{ cardId: card.cardId, coreName }] });
                const byId = (res && typeof res === 'object' ? res.recordsById : null) as any;
                const rawRecord = byId && typeof byId === 'object' ? byId[card.cardId] : null;
                const merged = rawRecord ? mergeEntryWithRecord(card, rawRecord) : card;
                if (merged.cardRecord) merged.cardRecord = sanitizeCardRecord(merged.cardRecord);
                return merged;
            }
        } catch {
            // ignore
        }

        try {
            if (!api.p2pRead) return card;
            const records = await api.p2pRead(coreName, { reverse: true, limit: 24 });
            if (!Array.isArray(records) || records.length === 0) return card;

            let rawRecord: any | null = null;
            for (const raw of records) {
                if (!raw || typeof raw !== 'string') continue;
                try {
                    rawRecord = JSON.parse(raw);
                    break;
                } catch {
                    // ignore
                }
            }

            const merged = rawRecord ? mergeEntryWithRecord(card, rawRecord) : card;
            if (merged.cardRecord) merged.cardRecord = sanitizeCardRecord(merged.cardRecord);
            return merged;
        } catch {
            return card;
        }
    }, []);

    const enrichWithCardRecords = useCallback(async (entries: CardIndexEntry[]): Promise<CardIndexEntry[]> => {
        const api = (typeof window !== 'undefined' ? (window as any).electronAPI : null) as any;
        if (!api) return entries;

        if (api.nexusCardLatestBatch) {
            try {
                const batch = entries
                    .map((e) => ({ cardId: e.cardId, coreName: e.coreName || e.cardId }))
                    .filter((e) => !!e.cardId);
                const res = await api.nexusCardLatestBatch({ entries: batch });
                const byId = (res && typeof res === 'object' ? res.recordsById : null) as any;
                if (!byId || typeof byId !== 'object') return entries;
                return entries.map((e) => {
                    const merged = mergeEntryWithRecord(e, byId[e.cardId]);
                    if (merged.cardRecord) merged.cardRecord = sanitizeCardRecord(merged.cardRecord);
                    return merged;
                });
            } catch {
                return entries;
            }
        }

        if (!api.p2pRead) return entries;

        const enriched = await Promise.all(
            entries.map(async (entry) => {
                if (!entry.coreName) {
                    return entry;
                }

                try {
                    const records = await api.p2pRead(entry.coreName);
                    if (!Array.isArray(records) || records.length === 0) {
                        return entry;
                    }

                    let rawRecord: any | null = null;
                    for (let i = records.length - 1; i >= 0; i -= 1) {
                        const raw = records[i];
                        if (!raw || typeof raw !== 'string') continue;
                        try {
                            rawRecord = JSON.parse(raw);
                            break;
                        } catch {
                            // ignore
                        }
                    }

                    if (!rawRecord) return entry;
                    const merged = mergeEntryWithRecord(entry, rawRecord);
                    if (merged.cardRecord) merged.cardRecord = sanitizeCardRecord(merged.cardRecord);
                    return merged;
                } catch {
                    return entry;
                }
            }),
        );

        return enriched;
    }, []);

    const mapIndexItemsToEntries = useCallback(
        (items: unknown[]): CardIndexEntry[] => mapIndexItemsToCardEntries(items),
        [],
    );

    const buildBackendFilters = useCallback(() => ({
        ...masterFilters,
        filterTypes,
        contentProfile,
    }), [contentProfile, filterTypes, masterFilters]);

    const updateSearchResponseMeta = useCallback((res: any) => {
        if (res?.facets) setFacetBuckets(res.facets);
        if (Array.isArray(res?.groups)) setGroupBuckets(res.groups);
        setBackendMeta({
            searchBackend: res?.searchBackend || res?.backend || 'hypercore',
            cacheState: res?.cacheState || 'local',
            fallbackReason: res?.fallbackReason || '',
            latencyMs: typeof res?.latencyMs === 'number' ? res.latencyMs : 0,
            truthState: res?.truthState || (res?.searchBackend === 'overwind' ? 'overwind-acknowledged' : 'local-stale'),
            offline: res?.offline === true,
            staleAsOf: res?.staleAsOf || '',
            asOfWatermark: res?.asOfWatermark,
            originWatermark: res?.originWatermark,
            consistencyState: res?.consistencyState || '',
            servingBackend: res?.servingBackend || '',
        });
    }, []);

    const toggleMasterFilter = useCallback((key: MasterFilterKey, value: string) => {
        const clean = String(value || '').trim();
        if (!clean) return;
        setMasterFilters((prev) => {
            const current = Array.isArray(prev[key]) ? prev[key] : [];
            const exists = current.some((item) => item.toLowerCase() === clean.toLowerCase());
            return {
                ...prev,
                [key]: exists ? current.filter((item) => item.toLowerCase() !== clean.toLowerCase()) : [...current, clean],
            };
        });
    }, []);

    useEffect(() => {
        try {
            const raw = localStorage.getItem('hapa.cardLibrary.savedFacetViews');
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) setSavedFacetViews(parsed.slice(0, 8));
        } catch {
            setSavedFacetViews([]);
        }
    }, []);

    const persistSavedFacetViews = useCallback((views: any[]) => {
        const next = views.slice(0, 8);
        setSavedFacetViews(next);
        try {
            localStorage.setItem('hapa.cardLibrary.savedFacetViews', JSON.stringify(next));
        } catch {}
    }, []);

    const saveCurrentFacetView = useCallback(() => {
        const label = `${groupBy === 'none' ? 'Library' : groupBy} view ${savedFacetViews.length + 1}`;
        persistSavedFacetViews([
            {
                id: `${Date.now()}`,
                label,
                search,
                sortBy,
                contentProfile,
                masterFilters,
                groupBy,
            },
            ...savedFacetViews,
        ]);
    }, [contentProfile, groupBy, masterFilters, persistSavedFacetViews, savedFacetViews, search, sortBy]);

    const applySavedFacetView = useCallback((view: any) => {
        if (!view || typeof view !== 'object') return;
        setSearch(typeof view.search === 'string' ? view.search : '');
        setSortBy(view.sortBy || 'newest');
        setContentProfile(view.contentProfile === 'all' ? 'all' : DEFAULT_CONTENT_PROFILE);
        setMasterFilters(view.masterFilters && typeof view.masterFilters === 'object' ? { ...emptyMasterFilters(), ...view.masterFilters } : emptyMasterFilters());
        setGroupBy(view.groupBy || 'none');
        setShowFilters(true);
    }, []);

    const fetchPage = useCallback(
        async (cursor: number, limit: number): Promise<Page> => {
            if (typeof window === 'undefined' || !window.electronAPI) {
                throw new Error('Card Library requires the Electron backend.');
            }
            const api = (window as any).electronAPI as any;
            if (!api?.cardLibrarySearch && !api?.nexusIndexPage) {
                throw new Error('Card Library requires the Electron backend.');
            }

            const res = await fetchCardLibrarySearchPage(api, buildCardLibrarySearchPayload({
                coreName: CARD_LIBRARY_CORE_NAME,
                cursor,
                limit,
                search: search.trim() || undefined,
                sortBy,
                filterTypes,
                filters: buildBackendFilters(),
                contentProfile,
                groupBy,
                backend: backendPreferenceRef.current || backendPreference,
            }));
            updateSearchResponseMeta(res);

            const items = Array.isArray(res?.items) ? res.items : [];
            const entries = mapIndexItemsToEntries(items);
            const nextCursor = typeof res?.nextCursor === 'number' ? res.nextCursor : cursor + items.length;
            const hasMore = !!res?.hasMore;
            const tl = typeof res?.totalLength === 'number' ? res.totalLength : null;

            return {
                cursor,
                items: entries,
                hasMore,
                nextCursor,
                totalLength: tl,
            };
        },
        [backendPreference, buildBackendFilters, contentProfile, filterTypes, groupBy, mapIndexItemsToEntries, search, sortBy, updateSearchResponseMeta],
    );

    const prefetchNextForPage = useCallback(
        (page: Page, limitOverride?: number) => {
            if (!page.hasMore) {
                setPages((prev) => ({ ...prev, next: undefined }));
                return;
            }
            const nextCursor = page.nextCursor;
            void (async () => {
                try {
                    const nextPage = await fetchPage(nextCursor, limitOverride ?? pageSize);
                    setPages((prev) => {
                        if (prev.current?.cursor !== page.cursor) return prev;
                        return { ...prev, next: nextPage };
                    });
                } catch {
                    // ignore prefetch errors
                }
            })();
        },
        [fetchPage, pageSize],
    );

    const loadPage = useCallback(
        async (cursor: number, limitOverride?: number) => {
            if (!USE_PAGINATION) return;
            const clamped = Math.max(0, Number.isFinite(cursor) ? cursor : 0);
            const effectiveLimit = limitOverride ?? pageSize;
            setIsFetchingPage(true);
            setError(null);
            try {
                const page = await fetchPage(clamped, effectiveLimit);
                setTotalLength((prev) => page.totalLength ?? prev);
                setPageCursor(page.cursor);
                setPages({ current: page });
                setCards(page.items);
                prefetchNextForPage(page, effectiveLimit);
            } catch (e: any) {
                setError(e?.message || 'Failed to load page');
            } finally {
                setIsFetchingPage(false);
            }
        },
        [USE_PAGINATION, fetchPage, pageSize, prefetchNextForPage],
    );

    const goNext = useCallback(() => {
        if (!USE_PAGINATION) return;
        if (isFetchingPage) return;

        if (pages.next) {
            const nextPage = pages.next;
            setPages({ current: nextPage, next: undefined });
            setPageCursor(nextPage.cursor);
            setTotalLength((prev) => nextPage.totalLength ?? prev);
            setCards(nextPage.items);
            prefetchNextForPage(nextPage);
            return;
        }

        const current = pages.current;
        if (!current) {
            void loadPage(0);
            return;
        }
        if (!current.hasMore) return;

        const targetCursor = typeof current.nextCursor === 'number' ? current.nextCursor : current.cursor + pageSize;
        void loadPage(targetCursor);
    }, [USE_PAGINATION, isFetchingPage, loadPage, pageSize, pages.current, pages.next, prefetchNextForPage]);

    const goPrev = useCallback(() => {
        if (!USE_PAGINATION) return;
        if (isFetchingPage) return;

        const current = pages.current;
        const targetCursor = Math.max(0, (current?.cursor ?? pageCursor) - pageSize);
        if (current && targetCursor === current.cursor) return;
        void loadPage(targetCursor);
    }, [USE_PAGINATION, isFetchingPage, loadPage, pageCursor, pageSize, pages.current]);

    const goHome = useCallback(() => {
        if (!USE_PAGINATION) return;
        if (isFetchingPage) return;
        void loadPage(0);
    }, [USE_PAGINATION, isFetchingPage, loadPage]);

    const goEnd = useCallback(() => {
        if (!USE_PAGINATION) return;
        if (isFetchingPage) return;
        if (typeof totalLength !== 'number') return;
        const targetCursor = Math.max(0, Math.floor(Math.max(0, totalLength - 1) / pageSize) * pageSize);
        void loadPage(targetCursor);
    }, [USE_PAGINATION, isFetchingPage, loadPage, pageSize, totalLength]);

    const handlePageSizeChange = useCallback(
        (nextSize: number) => {
            setPageSize(nextSize);
            if (!USE_PAGINATION) return;
            setPageCursor(0);
            setPages({});
            setCards([]);
            setTotalLength(null);
            void loadPage(0, nextSize);
        },
        [USE_PAGINATION, loadPage],
    );

    useEffect(() => {
        if (!USE_PAGINATION) return;
        const handler = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
            const editable =
                tag === 'input' ||
                tag === 'textarea' ||
                tag === 'select' ||
                (e.target as HTMLElement | null)?.isContentEditable;
            if (editable) return;

            if (e.key === 'ArrowRight') {
                e.preventDefault();
                goNext();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                goPrev();
            } else if (e.key === 'Home') {
                e.preventDefault();
                goHome();
            } else if (e.key === 'End') {
                e.preventDefault();
                goEnd();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [USE_PAGINATION, goNext, goPrev, goHome, goEnd]);

    const computeFiltersHash = useCallback(() => {
        return JSON.stringify({
            search,
            sortBy,
            filterTiers: [...filterTiers].sort(),
            filterTypes: [...filterTypes].sort(),
            contentProfile,
            masterFilters,
            groupBy,
            activeSetId,
            representationMode,
        });
    }, [search, sortBy, filterTiers, filterTypes, contentProfile, masterFilters, groupBy, activeSetId, representationMode]);

    useEffect(() => {
        if (!USE_PAGINATION) return;
        const nextHash = computeFiltersHash();
        if (nextHash === filtersHash) return;
        setFiltersHash(nextHash);
        setPageCursor(0);
        setTotalLength(null);
        setPages({});
        setCards([]);
        void loadPage(0);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [USE_PAGINATION, computeFiltersHash, filtersHash, loadPage]);

    const loadCards = async (preferredCardId?: string | null, backendOverride?: CardLibraryBackendPreference) => {
        if (typeof window === 'undefined' || !window.electronAPI) {
            setError('Card Library requires the Electron backend.');
            return;
        }

        const api = (window as any).electronAPI as any;
        const hadCardsBeforeLoad = cards.length > 0;
        const requestedBackend = backendOverride || backendPreferenceRef.current || backendPreference;

        let shouldUsePagination = USE_PAGINATION;
        try {
            const settings = api.getSettings ? await api.getSettings() : null;
            if (settings && typeof settings === 'object') {
                shouldUsePagination = settings.cardLibraryPaging === 'legacy' ? false : true;
                setUsePagination(shouldUsePagination);
            }
        } catch {
            // ignore settings fetch error; fall back to current state
        }

        if (shouldUsePagination) {
            setLoading(true);
            setError(null);
            setPages({});
            setPageCursor(0);
            setTotalLength(null);
            if (!hadCardsBeforeLoad) setCards([]);
            try {
                const settings = api.nexusGetSettings ? await api.nexusGetSettings() : { globalPageSize: 120 };
                const ps = typeof settings?.globalPageSize === 'number' ? settings.globalPageSize : 120;
                setPageSize(ps);
            } catch {
                // ignore settings fetch error, fall back to default page size
            }
            await loadPage(0);
            setLoading(false);
            return;
        }

        // Progressive / incremental path (preferred)
        if (USE_PROGRESSIVE_LOADING && (api.cardLibrarySearch || api.nexusIndexPage)) {
            setLoading(true);
            setError(null);
            if (!hadCardsBeforeLoad) setCards([]);
            setIndexHasMore(false);
            setIndexCursor(undefined);
            setIndexTotalLength(null);
            setIsFetchingMore(false);
            indexMapRef.current = new Map();
            if (!preferredCardId && !hadCardsBeforeLoad) {
                setSelected(null);
            }

            try {
                const settings = api.nexusGetSettings ? await api.nexusGetSettings() : { globalRenderCap: 1000, globalPageSize: 120 };
                const pageSize = typeof settings?.globalPageSize === 'number' ? settings.globalPageSize : 120;
                const res = await fetchCardLibrarySearchPage(api, buildCardLibrarySearchPayload({
                    coreName: CARD_LIBRARY_CORE_NAME,
                    cursor: undefined,
                    limit: pageSize,
                    search: search.trim() || undefined,
                    sortBy,
                    filterTypes,
                    filters: buildBackendFilters(),
                    contentProfile,
                    groupBy,
                    backend: requestedBackend,
                }));
                updateSearchResponseMeta(res);

                const items = Array.isArray(res?.items) ? res.items : [];
                const nextCursor =
                    typeof res?.nextCursor === 'number' ? res.nextCursor : 0 + items.length;
                const totalLength = typeof res?.totalLength === 'number' ? res.totalLength : null;
                const hasMore =
                    !!res?.hasMore ||
                    items.length >= pageSize ||
                    (typeof totalLength === 'number' ? nextCursor < totalLength : false);

                try {
                    const w: any = window as any;
                    if (!w.__HAPA_DEBUG_STATE__ || typeof w.__HAPA_DEBUG_STATE__ !== 'object') w.__HAPA_DEBUG_STATE__ = {};
                    if (!w.__HAPA_DEBUG_STATE__.cardLibrary || typeof w.__HAPA_DEBUG_STATE__.cardLibrary !== 'object') {
                        w.__HAPA_DEBUG_STATE__.cardLibrary = {};
                    }
                    w.__HAPA_DEBUG_STATE__.cardLibrary = {
                        ...(w.__HAPA_DEBUG_STATE__.cardLibrary || {}),
                        lastInitialIndexPage: {
                            at: new Date().toISOString(),
                            pageSize,
                            itemsLength: items.length,
                            hasMore: res?.hasMore,
                            nextCursor: res?.nextCursor,
                            totalLength: res?.totalLength,
                        },
                    };
                } catch {}

                void (async () => {
                    try {
                        const [stats, coreLen] = await Promise.all([
                            api.getPersistenceStats ? api.getPersistenceStats() : null,
                            api.p2pGetLength ? api.p2pGetLength(CARD_LIBRARY_CORE_NAME) : null,
                        ]);
                        const w: any = window as any;
                        if (!w.__HAPA_DEBUG_STATE__ || typeof w.__HAPA_DEBUG_STATE__ !== 'object') w.__HAPA_DEBUG_STATE__ = {};
                        if (!w.__HAPA_DEBUG_STATE__.cardLibrary || typeof w.__HAPA_DEBUG_STATE__.cardLibrary !== 'object') {
                            w.__HAPA_DEBUG_STATE__.cardLibrary = {};
                        }
                        w.__HAPA_DEBUG_STATE__.cardLibrary = {
                            ...(w.__HAPA_DEBUG_STATE__.cardLibrary || {}),
                            backendCounts: {
                                at: new Date().toISOString(),
                                persistenceStats: stats,
                                cardLibraryCoreLength: coreLen,
                            },
                        };
                    } catch {}
                })();

                setIndexCursor(nextCursor);
                setIndexHasMore(hasMore);
                setIndexTotalLength(totalLength);

	                const pageEntries = mapIndexItemsToEntries(items);

	                for (const e of pageEntries) {
	                    const existing = indexMapRef.current.get(e.cardId);
	                    indexMapRef.current.set(e.cardId, existing ? { ...existing, ...e } : e);
	                }

                const merged = Array.from(indexMapRef.current.values());
                merged.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
                setCards(merged);

                const targetId = preferredCardId || (selected && selected.cardId) || null;
                if (targetId && !selected) {
                    const match = merged.find((c) => c.cardId === targetId);
                    if (match) {
                        setSelected(match);
                        setEditingName(match.name || '');
                    }
                }
            } catch (e: any) {
                setError(e?.message || 'Failed to load Card Library');
            } finally {
                setLoading(false);
            }
            return;
        }

        // Legacy path
        if (!api.p2pRead) {
            setError('Card Library requires the Electron P2P backend.');
            return;
        }

        setLoading(true);
        setError(null);
        try {
            let items: string[] = [];
            try {
                items = await api.p2pRead(CARD_LIBRARY_CORE_NAME);
            } catch (inner: any) {
                const msg = inner?.message || '';
                if (msg.includes('not found')) {
                    setCards([]);
                    setSelected(null);
                    setLoading(false);
                    return;
                }
                throw inner;
            }

            const parsedMap = new Map<string, CardIndexEntry>();
            for (const raw of items) {
                if (!raw || typeof raw !== 'string') continue;
                try {
                    const data = JSON.parse(raw);
                    if (!data || data.type !== 'card-index') continue;
                    const cardId = String(data.cardId || data.id || '');
                    if (!cardId) continue;
                    const entry: CardIndexEntry = {
                        cardId,
                        cardType: data.cardType,
                        name: typeof data.name === 'string' ? data.name : undefined,
                        createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
                        threadId: typeof data.threadId === 'string' ? data.threadId : undefined,
                        messageId: typeof data.messageId === 'string' ? data.messageId : undefined,
                        provider: typeof data.provider === 'string' ? data.provider : undefined,
                        model: typeof data.model === 'string' ? data.model : undefined,
                        coreName: typeof data.coreName === 'string' ? data.coreName : undefined,
                        coreKey: typeof data.coreKey === 'string' ? data.coreKey : undefined,
                        coreDiscoveryKey: typeof data.coreDiscoveryKey === 'string' ? data.coreDiscoveryKey : undefined,
	                        thumbnail: typeof data.thumbnail === 'string' ? toRenderableSrc(data.thumbnail) || undefined : undefined,
	                        mediaKind: data.mediaKind,
	                        tier: data.tier,
                        parentCardId: data.parentCardId,
                        memberOfSets: data.memberOfSets,
                        containedCards: data.containedCards,
                        containedCardCount: data.containedCardCount || data.containedCards?.length,
                        skills: data.skills,
                        description: data.description,
                        cardRecord: data.cardData ? { ...data.cardData, mediaPrompts: data.mediaPrompts } : undefined,
                        raw: data,
                    };
                    const existing = parsedMap.get(cardId);
                    parsedMap.set(cardId, existing ? { ...existing, ...entry } : entry);
                } catch {
                    // ignore
                }
            }

            const parsed = Array.from(parsedMap.values());
            parsed.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

            const enriched = await enrichWithCardRecords(parsed);
            setCards(enriched);

            const targetId = preferredCardId || (selected && selected.cardId) || null;
            if (targetId) {
                const match = enriched.find((c) => c.cardId === targetId);
                if (match) {
                    setSelected(match);
                    setEditingName(match.name || '');
                    return;
                }
            }
        } catch (e: any) {
            setError(e?.message || 'Failed to load Card Library');
        } finally {
            setLoading(false);
        }
    };

    const refreshIndexHead = useCallback(async (preferredCardId?: string | null) => {
        if (typeof window === 'undefined' || !window.electronAPI) return;
        const api = (window as any).electronAPI as any;
        if (!USE_PROGRESSIVE_LOADING || (!api?.cardLibrarySearch && !api?.nexusIndexPage)) return;

        try {
            const settings = api.nexusGetSettings ? await api.nexusGetSettings() : { globalRenderCap: 1000, globalPageSize: 120 };
            const pageSize = typeof settings?.globalPageSize === 'number' ? settings.globalPageSize : 120;
            const res = await fetchCardLibrarySearchPage(api, buildCardLibrarySearchPayload({
	                coreName: CARD_LIBRARY_CORE_NAME,
	                cursor: undefined,
	                limit: pageSize,
		                search: search.trim() || undefined,
		                sortBy,
		                filterTypes,
		                filters: buildBackendFilters(),
		                contentProfile,
		                groupBy,
		            }));
            updateSearchResponseMeta(res);

            const items = Array.isArray(res?.items) ? res.items : [];
            const totalLength = typeof res?.totalLength === 'number' ? res.totalLength : null;
            setIndexTotalLength(totalLength);

	            const pageEntries = mapIndexItemsToEntries(items);

	            for (const e of pageEntries) {
	                const existing = indexMapRef.current.get(e.cardId);
	                indexMapRef.current.set(e.cardId, existing ? { ...existing, ...e } : e);
	            }

            const merged = Array.from(indexMapRef.current.values());
            merged.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setCards(merged);

            const targetId = preferredCardId || selectedRef.current?.cardId || null;
            if (targetId) {
                const match = merged.find((c) => c.cardId === targetId);
                if (match) {
                    setSelected(match);
                    setEditingName(match.name || '');
                }
            }
        } catch {
        }
		    }, [buildBackendFilters, contentProfile, filterTypes, groupBy, mapIndexItemsToEntries, search, sortBy, updateSearchResponseMeta]);

    const refreshCardFromBackend = useCallback(async (cardId: string) => {
        if (!cardId) return;
        const existing = indexMapRef.current.get(cardId) || cardsRef.current.find((c) => c.cardId === cardId) || (selectedRef.current?.cardId === cardId ? selectedRef.current : null);
        if (!existing) return;

        const hydrated = await hydrateSelectedCardRecord(existing);
        const next = hydrated.cardRecord ? { ...hydrated, cardRecord: sanitizeCardRecord(hydrated.cardRecord) } : hydrated;

        indexMapRef.current.set(cardId, { ...(indexMapRef.current.get(cardId) || existing), ...next });

        setCards((prev) => prev.map((c) => (c.cardId === cardId ? { ...c, ...next } : c)));
        setSelected((prev) => (prev && prev.cardId === cardId ? { ...prev, ...next } : prev));
    }, [hydrateSelectedCardRecord]);

    const cardById = useMemo(() => {
        const map = new Map<string, CardIndexEntry>();
        cards.forEach((card) => {
            map.set(card.cardId, card);
        });
        return map;
    }, [cards]);

    const childCardsByParentId = useMemo(() => {
        const map = new Map<string, CardIndexEntry[]>();
        cards.forEach((card) => {
            const parentId = card.cardRecord?.parentCardId || card.parentCardId;
            if (!parentId) return;
            const existing = map.get(parentId);
            if (existing) {
                existing.push(card);
            } else {
                map.set(parentId, [card]);
            }
        });
        return map;
    }, [cards]);

    const isConsolidatedChildCard = useCallback((card: CardIndexEntry) => {
        const parentId = card.cardRecord?.parentCardId || card.parentCardId;
        if (!parentId) return false;
        const memberOfSets = Array.isArray(card.memberOfSets)
            ? card.memberOfSets
            : Array.isArray(card.cardRecord?.memberOfSets)
                ? card.cardRecord.memberOfSets
                : [];
        if (memberOfSets.some((set: any) => set?.setCardId === parentId)) return false;
        const parent = cardById.get(parentId);
        const parentType = parent?.cardType || parent?.cardRecord?.cardType || parent?.cardRecord?.kind;
        if (parentType === 'set' || parentType === 'merged-set') return false;
        if (card.mediaKind === 'image' || card.mediaKind === 'video' || card.mediaKind === 'audio') return true;
        if (card.cardRecord?.image || card.cardRecord?.video || card.cardRecord?.audio) return true;
        if (card.cardRecord?.extractionSource || card.cardRecord?.sourceImage) return true;
        if (card.subType === 'generated') return true;
        if (card.cardId.startsWith('img-') || card.cardId.startsWith('vid-')) return true;
        if (typeof card.coreName === 'string' && (card.coreName.startsWith('img-') || card.coreName.startsWith('vid-'))) return true;
        return false;
    }, [cardById]);

    const getRepresentativeMedia = useCallback((card: CardIndexEntry) => {
        const ownImageSrc =
            (card.representativeMediaKind === 'image' ? toRenderableSrc(card.representativeMediaLocalPath) : null) ||
            toRenderableSrc(card.representativeThumbnail) ||
            toRenderableSrc(card.mediaLocalPath) ||
            toRenderableSrc(card.mediaRemoteUrl) ||
            toRenderableSrc(card.thumbnail) ||
            toRenderableSrc(card.cardRecord?.image?.localPath) ||
            toRenderableSrc(card.cardRecord?.image?.remoteUrl) ||
            card.cardRecord?.image?.dataUrl ||
            toRenderableSrc(card.cardRecord?.mediaPrompts?.generated_image_local) ||
            null;
        const ownVideoSrc =
            (card.representativeMediaKind === 'video' ? toRenderableSrc(card.representativeMediaLocalPath) : null) ||
            toRenderableSrc(getCardVideoPath(card)) ||
            toRenderableSrc(card.cardRecord?.video?.localPath) ||
            toRenderableSrc(card.cardRecord?.video?.remoteUrl) ||
            null;
        const childCards = childCardsByParentId.get(card.cardId) || [];
        const imageChild = childCards.find((child) => child.mediaKind === 'image' || child.cardRecord?.image);
        const videoChild = childCards.find((child) => child.mediaKind === 'video' || child.cardRecord?.video);
        const childImageSrc = imageChild ? toRenderableSrc(getCardImagePath(imageChild)) : null;
        const childVideoSrc = videoChild ? toRenderableSrc(getCardVideoPath(videoChild)) : null;
        return {
            imageSrc: ownImageSrc || childImageSrc || null,
            videoSrc: ownVideoSrc || childVideoSrc || null,
        };
    }, [childCardsByParentId]);

    useEffect(() => {
        const params = new URLSearchParams(location.search || '');
        const preferredCardId = params.get('cardId');
        loadCards(preferredCardId);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.search]);

    const requestMoreCards = useCallback(async () => {
        if (typeof window === 'undefined' || !window.electronAPI) return;
        const api = (window as any).electronAPI as any;
        if (!USE_PROGRESSIVE_LOADING || (!api?.cardLibrarySearch && !api?.nexusIndexPage)) return;

        requestMoreCallCountRef.current += 1;
        const attemptNo = requestMoreCallCountRef.current;
        const skipReason = isFetchingMore ? 'isFetchingMore' : !indexHasMore ? 'indexHasMore_false' : null;
        try {
            const w: any = window as any;
            if (!w.__HAPA_DEBUG_STATE__ || typeof w.__HAPA_DEBUG_STATE__ !== 'object') w.__HAPA_DEBUG_STATE__ = {};
            if (!w.__HAPA_DEBUG_STATE__.cardLibrary || typeof w.__HAPA_DEBUG_STATE__.cardLibrary !== 'object') {
                w.__HAPA_DEBUG_STATE__.cardLibrary = {};
            }
            w.__HAPA_DEBUG_STATE__.cardLibrary = {
                ...(w.__HAPA_DEBUG_STATE__.cardLibrary || {}),
                requestMoreAttempts: attemptNo,
                lastRequestMoreAttempt: {
                    at: new Date().toISOString(),
                    attemptNo,
                    indexCursor,
                    indexHasMore,
                    isFetchingMore,
                    skipReason,
                },
            };
        } catch {}

        if (skipReason) return;

        try {
            setIsFetchingMore(true);
            const settings = api.nexusGetSettings ? await api.nexusGetSettings() : { globalPageSize: 120 };
            const pageSize = typeof settings?.globalPageSize === 'number' ? settings.globalPageSize : 120;
	            const res = await fetchCardLibrarySearchPage(api, buildCardLibrarySearchPayload({
	                coreName: CARD_LIBRARY_CORE_NAME,
	                cursor: indexCursor,
	                limit: pageSize,
		                search: search.trim() || undefined,
		                sortBy,
		                filterTypes,
		                filters: buildBackendFilters(),
		                contentProfile,
		                groupBy,
		            }));
            updateSearchResponseMeta(res);

            const items = Array.isArray(res?.items) ? res.items : [];
            const offset = typeof indexCursor === 'number' ? indexCursor : 0;
            const nextCursor =
                typeof res?.nextCursor === 'number' ? res.nextCursor : offset + items.length;
            const totalLength = typeof res?.totalLength === 'number' ? res.totalLength : null;
            const hasMore =
                !!res?.hasMore ||
                items.length >= pageSize ||
                (typeof totalLength === 'number' ? nextCursor < totalLength : false);

            try {
                const w: any = window as any;
                if (!w.__HAPA_DEBUG_STATE__ || typeof w.__HAPA_DEBUG_STATE__ !== 'object') w.__HAPA_DEBUG_STATE__ = {};
                if (!w.__HAPA_DEBUG_STATE__.cardLibrary || typeof w.__HAPA_DEBUG_STATE__.cardLibrary !== 'object') {
                    w.__HAPA_DEBUG_STATE__.cardLibrary = {};
                }
                w.__HAPA_DEBUG_STATE__.cardLibrary = {
                    ...(w.__HAPA_DEBUG_STATE__.cardLibrary || {}),
                    lastRequestMoreResponse: {
                        at: new Date().toISOString(),
                        attemptNo,
                        cursor: indexCursor,
                        pageSize,
                        itemsLength: items.length,
                        hasMore: res?.hasMore,
                        nextCursor: res?.nextCursor,
                        totalLength: res?.totalLength,
                        computedNextCursor: nextCursor,
                        computedHasMore: hasMore,
                        computedTotalLength: totalLength,
                    },
                };
            } catch {}

            setIndexCursor(nextCursor);
            setIndexHasMore(hasMore);
            setIndexTotalLength(totalLength);

            if (!items.length) return;

	            const pageEntries = mapIndexItemsToEntries(items);

	            for (const e of pageEntries) {
	                const existing = indexMapRef.current.get(e.cardId);
	                indexMapRef.current.set(e.cardId, existing ? { ...existing, ...e } : e);
	            }

            const merged = Array.from(indexMapRef.current.values());
            merged.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
            setCards(merged);
        } finally {
            setIsFetchingMore(false);
        }
	    }, [buildBackendFilters, contentProfile, filterTypes, groupBy, indexCursor, indexHasMore, isFetchingMore, mapIndexItemsToEntries, search, sortBy, updateSearchResponseMeta]);

    const loadGeminiModels = useCallback(async () => {
        if (!window.electronAPI || !window.electronAPI.listGeminiModels) return;
        try {
            const models = await window.electronAPI.listGeminiModels();
            if (Array.isArray(models) && models.length > 0) {
                setGeminiModels(models as ModelInfo[]);
            }
        } catch (e) {
            // eslint-disable-next-line no-console
            console.error('Failed to load Gemini models for Card Library:', e);
        }
    }, []);

    useEffect(() => {
        loadGeminiModels();
    }, [loadGeminiModels]);

    // Listen for loop video generation progress
    useEffect(() => {
        if (!window.electronAPI?.onLoopVideoProgress) return;

        const cleanup = window.electronAPI.onLoopVideoProgress((payload: any) => {
            console.log('[CardLibrary] Loop video progress:', payload);
            if (payload.imageId) {
                setLoopGenStatus(prev => ({
                    ...prev,
                    [payload.imageId]: {
                        status: payload.status,
                        progress: payload.progress,
                        message: payload.message,
                    },
                }));

                // Update Hell Week video status if this is the selected card
                if (selected && payload.imageId === selected.cardId) {
                    if (payload.status === 'complete') {
                        setHwVideoGenStatus('complete');
                        setTimeout(() => setHwVideoGenStatus('idle'), 5000);
                    } else if (payload.status === 'error') {
                        setHwVideoGenStatus('error');
                        setTimeout(() => setHwVideoGenStatus('idle'), 5000);
                    } else if (payload.status === 'generating' || payload.status === 'crafted') {
                        setHwVideoGenStatus('generating');
                    }
                }

                // If complete, reload cards to get updated data including the new video card
                if (payload.status === 'complete') {
                    // Delay slightly to let backend finish saving
                    setTimeout(() => {
                        refreshIndexHead().then(() => {
                            const sid = selectedRef.current?.cardId;
                            if (sid) refreshCardFromBackend(sid);
                        });
                    }, 500);
                }
            }
        });

        return cleanup;
    }, []);

    // Helper to find text content from various possible fields
    const findTextContent = (record: any, raw: any) => {
        if (!record && !raw) return '';

        // Check cardRecord first
        if (record) {
            if (record.text) return record.text;
            if (record.content) return record.content;
            if (record.data?.text) return record.data.text;
            if (record.data?.content) return record.data.content;
            if (record.markdown) return record.markdown;
        }

        // Fallback to raw index entry
        if (raw) {
            if (raw.text) return raw.text;
            if (raw.content) return raw.content;
            if (raw.description) return raw.description;
        }

        return '';
    };

    useEffect(() => {
        const fetchContent = async () => {
            if (!activeWorkspaceCard) return;

            // Check if we already have text content
            const currentText = findTextContent(activeWorkspaceCard.cardRecord, activeWorkspaceCard.raw);

            // If text is empty, try to fetch it from backend
            if (!currentText && window.electronAPI?.wormholeGetCardText) {
                try {
                    const text = await window.electronAPI.wormholeGetCardText({ cardId: activeWorkspaceCard.cardId });
                    if (text) {
                        setActiveWorkspaceCard(prev => {
                            if (!prev || prev.cardId !== activeWorkspaceCard.cardId) return prev;
                            // Update cardRecord with the fetched text
                            return {
                                ...prev,
                                cardRecord: {
                                    ...(prev.cardRecord || {}),
                                    text: text
                                }
                            };
                        });
                    }
                } catch (e) {
                    console.error("Failed to fetch card text:", e);
                }
            }
        };

        fetchContent();
    }, [activeWorkspaceCard]);

    const handleCardClick = (card: CardIndexEntry, e?: React.MouseEvent<HTMLDivElement>) => {
        // Pulse animation on click
        if (e?.currentTarget) {
            animateCardPulse(e.currentTarget as HTMLElement);
        }
        setSelected(card);
        setEditingName(card.name || '');
        setIsEditingName(false);
        // Set UI mode to inspect when selecting a card
        setUiMode('inspect');
    };

    useEffect(() => {
        const card = selected;
        if (!card) return;
        if (card.cardRecord) return;
        let cancelled = false;
        (async () => {
            const hydrated = await hydrateSelectedCardRecord(card);
            if (cancelled) return;
            if (hydrated && hydrated.cardId === card.cardId && hydrated.cardRecord) {
                setSelected((prev) => {
                    if (!prev || prev.cardId !== card.cardId) return prev;
                    if (prev.cardRecord) return prev;
                    return hydrated;
                });
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [hydrateSelectedCardRecord, selected]);

    const handleSaveName = async () => {
        if (!selected || !window.electronAPI || !window.electronAPI.p2pAppend) return;

        try {
            const updatedEntry = {
                ...selected.raw,
                name: editingName,
                updatedAt: new Date().toISOString()
            };

            await window.electronAPI.p2pAppend({
                name: CARD_LIBRARY_CORE_NAME,
                data: JSON.stringify(updatedEntry)
            });

            // Optimistic update
            const updatedCard = { ...selected, name: editingName };
            setSelected(updatedCard);
            setCards(prev => prev.map(c => c.cardId === selected.cardId ? updatedCard : c));
            setIsEditingName(false);
        } catch (e) {
            console.error('Failed to save card name:', e);
            setError('Failed to save card name.');
        }
    };

    const selectedWormhole: any = selected && selected.cardRecord && selected.cardRecord.wormhole
        ? selected.cardRecord.wormhole
        : null;
    const selectedWormholeIngest: any = selectedWormhole && selectedWormhole.ingest;
    const selectedWormholeProcessing: any = selectedWormhole && selectedWormhole.processing;
    const selectedInspector = useMemo(
        () => (selected ? buildCardLibraryInspectorModel(selected) : null),
        [selected],
    );

    const runWormholeStep = async (step: 'summarization' | 'keyTerms' | 'wikiUpdate') => {
        if (!selected || !selected.cardRecord) {
            setError('No card is currently selected.');
            return;
        }

        if (typeof window === 'undefined' || !window.electronAPI) {
            setError('Wormhole processing requires the Electron backend.');
            return;
        }

        const cardId = selected.cardId;
        const mediaType = (selected.cardRecord.mediaType || '').toString();

        let overrideModel: string | undefined;
        if (step === 'summarization') {
            overrideModel = overrideSummarizationModel.trim() || undefined;
        } else if (step === 'keyTerms') {
            overrideModel = overrideKeyTermsModel.trim() || undefined;
        } else if (step === 'wikiUpdate') {
            overrideModel = overrideWikiModel.trim() || undefined;
        }

        if (step === 'summarization') {
            // Now supports: audio, text, markdown, image, video (multimodal analysis)
            const supportedTypes = ['audio', 'text', 'markdown', 'image', 'video'];
            const effectiveMediaType = mediaType || selected.mediaKind || '';
            if (!supportedTypes.includes(effectiveMediaType)) {
                setError(`Summarization is not supported for '${effectiveMediaType}' cards. Supported: audio, text, markdown, image, video.`);
                return;
            }
            if (!window.electronAPI.wormholeRunSummarization) {
                setError('Wormhole summarization is only available in the Electron app.');
                return;
            }
        } else if (step === 'keyTerms') {
            if (!window.electronAPI.wormholeRunKeyTerms) {
                setError('Wormhole key-term extraction is only available in the Electron app.');
                return;
            }
        } else if (step === 'wikiUpdate') {
            if (!window.electronAPI.wormholeRunWikiUpdate) {
                setError('Wormhole wiki update is only available in the Electron app.');
                return;
            }
        }

        try {
            setError(null);
            setWormholeActionPending(true);
            setActiveWormholeStep(step);
            emitWormholeRunEvent('start', step);

            if (step === 'summarization') {
                await window.electronAPI.wormholeRunSummarization!({ cardId, overrideModel } as any);
            } else if (step === 'keyTerms') {
                await window.electronAPI.wormholeRunKeyTerms!({ cardId, overrideModel } as any);
            } else if (step === 'wikiUpdate') {
                await window.electronAPI.wormholeRunWikiUpdate!({ cardId, overrideModel } as any);
            }

            await refreshIndexHead();
            await refreshCardFromBackend(cardId);
        } catch (e: any) {
            // eslint-disable-next-line no-console
            console.error('Wormhole processing from Card Library failed:', e);
            setError(e?.message || 'Wormhole processing failed.');
        } finally {
            setWormholeActionPending(false);
            setActiveWormholeStep(null);
            emitWormholeRunEvent('end', step);
        }
    };

    const renderWormholeStepBadge = (label: string, step: any) => {
        if (!step) return null;
        const status = typeof step.status === 'string' ? step.status : 'unknown';

        let ruxStatus = 'standby';
        if (status === 'complete') ruxStatus = 'normal';
        else if (status === 'failed') ruxStatus = 'critical';
        else if (status === 'in_progress') ruxStatus = 'caution';

        const provider = step.provider ? String(step.provider) : '';
        const model = step.model ? String(step.model) : '';

        const parts: string[] = [label, status];
        if (provider) parts.push(provider);
        if (model) parts.push(model);

        return (
            <div
                key={label}
                className="inline-flex items-center gap-1.5 rounded border border-gray-700 px-2 py-0.5 text-[10px] text-gray-300 bg-gray-900"
            >
                <rux-status status={ruxStatus}></rux-status>
                <span>{parts.join(' · ')}</span>
            </div>
        );
    };

    // Mini thumbnail for lineage previews
    const getMiniThumbnailSrc = (card: CardIndexEntry): string | null => {
        if (card.mediaKind === 'image') {
            return card.mediaLocalPath ? toFileUrl(card.mediaLocalPath) : toRenderableSrc(card.thumbnail) || toRenderableSrc(card.mediaRemoteUrl) || null;
        }
        if (card.mediaKind === 'video') {
            // For videos, use the thumbnail if available, or the cardRecord image dataUrl
            if (card.thumbnail) return toRenderableSrc(card.thumbnail);
            if (card.cardRecord?.video?.thumbnail) return toRenderableSrc(card.cardRecord.video.thumbnail);
            // Can't easily show video as mini preview, return null
            return null;
        }
        if (card.thumbnail) return toRenderableSrc(card.thumbnail);
        // Check cardRecord for image dataUrl
        if (card.cardRecord?.image?.dataUrl) return card.cardRecord.image.dataUrl;
        return null;
    };

    const renderThumbnail = (card: CardIndexEntry, large = false) => {
        // Note: We removed pointer-events-none for thumbnails with videos so hover works
        // Large mode uses h-full to fill the inspector container (aspect-[3/4])
        const baseClassName = large
            ? "w-full h-full object-cover"
            : "w-full h-40 object-cover rounded-t-lg bg-black/40 group-hover:opacity-90 transition-opacity";

        // Only add pointer-events-none for non-video thumbnails (to prevent drag interference)
        const className = baseClassName;
        const representativeMedia = getRepresentativeMedia(card);

        // HELL WEEK CARDS: Check for image in cardRecord.mediaPrompts
        const hellWeekImagePath = card.cardRecord?.mediaPrompts?.generated_image_local;
        if (hellWeekImagePath && !card.mediaKind) {
            const imageSrc = toFileUrl(hellWeekImagePath);
            // Get video path if exists
            const videoPath = getCardVideoPath(card);
            const videoSrc = videoPath ? toFileUrl(videoPath) : null;

            if (!large) {
                return (
                    <HoverVideoThumbnail
                        imageSrc={imageSrc}
                        videoSrc={videoSrc}
                        alt={card.cardId}
                        className={className}
                        showLoopBadge={!!videoSrc}
                        badgePosition="top-right"
                    />
                );
            }

            // Large view - AUTO-PLAY looping video if child video exists
            if (videoSrc) {
                return (
                    <div className="w-full h-full relative">
                        <video
                            src={videoSrc}
                            className="absolute inset-0 w-full h-full object-cover"
                            autoPlay
                            loop
                            muted={globalMuted}
                            playsInline
                            preload="metadata"
                        />
                        {/* LOOP badge */}
                        <div className="absolute top-2 right-2 bg-purple-500 text-white text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 z-10">
                            <rux-icon icon="loop" size="extra-small"></rux-icon>
                            LOOP
                        </div>
                        {/* Mute toggle */}
                        <button
                            onClick={(e) => { e.stopPropagation(); setGlobalMuted(!globalMuted); }}
                            className="absolute bottom-2 right-2 p-2 bg-black/70 hover:bg-black/90 rounded-full transition-colors z-10"
                            title={globalMuted ? 'Unmute' : 'Mute'}
                            aria-label={globalMuted ? 'Unmute' : 'Mute'}
                        >
                            <rux-icon
                                icon={globalMuted ? 'volume-off' : 'volume-up'}
                                size="small"
                                className="text-white"
                            ></rux-icon>
                        </button>
                    </div>
                );
            }

            // No video yet - show image with hover effect for lightbox
            return (
                <div className="w-full h-full relative cursor-pointer group/hwimg" onClick={() => setShowLightbox(true)}>
                    <img src={imageSrc} alt={card.name} className="absolute inset-0 w-full h-full object-cover" loading="lazy" />
                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/hwimg:opacity-100 transition-opacity flex items-center justify-center z-10">
                        <rux-icon icon="zoom-in" size="normal" className="text-white"></rux-icon>
                    </div>
                </div>
            );
        }

        if (card.mediaKind === 'image') {
            const imageSrc = card.mediaLocalPath ? toFileUrl(card.mediaLocalPath) : toRenderableSrc(card.thumbnail) || toRenderableSrc(card.mediaRemoteUrl);
            if (imageSrc) {
                // Get video path from card (new taxonomy children or legacy)
                const videoPath = getCardVideoPath(card);
                const videoSrc = videoPath ? toFileUrl(videoPath) : null;

                // For card grid (small thumbnails) - use modular HoverVideoThumbnail
                if (!large) {
                    return (
                        <HoverVideoThumbnail
                            imageSrc={imageSrc}
                            videoSrc={videoSrc}
                            alt={card.cardId}
                            className={className}
                            showLoopBadge={!!videoSrc}
                            badgePosition="top-right"
                        />
                    );
                }

                // For detail view (large=true) - AUTO-PLAY looping video if child video exists
                if (videoSrc) {
                    // Has loop video - auto-play it
                    return (
                        <div className="w-full h-full relative">
                            <video
                                src={videoSrc}
                                className="absolute inset-0 w-full h-full object-cover"
                                autoPlay
                                loop
                                muted={globalMuted}
                                playsInline
                                preload="metadata"
                            />
                            {/* LOOP badge */}
                            <div className="absolute top-2 right-2 bg-purple-500 text-white text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 z-10">
                                <rux-icon icon="loop" size="extra-small"></rux-icon>
                                LOOP
                            </div>
                            {/* Mute toggle */}
                            <button
                                onClick={(e) => { e.stopPropagation(); setGlobalMuted(!globalMuted); }}
                                className="absolute bottom-2 right-2 p-2 bg-black/70 hover:bg-black/90 rounded-full transition-colors z-10"
                                title={globalMuted ? 'Unmute' : 'Mute'}
                                aria-label={globalMuted ? 'Unmute' : 'Mute'}
                            >
                                <rux-icon
                                    icon={globalMuted ? 'volume-off' : 'volume-up'}
                                    size="small"
                                    className="text-white"
                                ></rux-icon>
                            </button>
                        </div>
                    );
                }

                // No loop video - show create button overlay
                const loopStatus = loopGenStatus[card.cardId];
                const isGenerating = loopStatus?.status === 'generating';

                return (
                    <div className="w-full h-full relative group/imagethumb">
                        <img src={imageSrc} alt={card.cardId} className="absolute inset-0 w-full h-full object-cover" loading="lazy" />
                        {/* Create Loop Video overlay button */}
                        {!isGenerating && (
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/imagethumb:opacity-100 transition-opacity flex items-center justify-center">
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleCreateLoopVideoFromImageCard(card);
                                    }}
                                    className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg flex items-center gap-2 text-white font-bold text-sm transition-colors shadow-lg"
                                >
                                    <rux-icon icon="movie" size="small"></rux-icon>
                                    Create Loop Video
                                </button>
                            </div>
                        )}
                        {/* Generating overlay */}
                        {isGenerating && (
                            <div className="absolute inset-0 bg-purple-900/60 flex flex-col items-center justify-center">
                                <rux-icon icon="autorenew" size="normal" className="animate-spin text-purple-300"></rux-icon>
                                <span className="mt-2 text-sm text-purple-200 font-bold">Creating Loop...</span>
                            </div>
                        )}
                    </div>
                );
            }
        }

        if (card.mediaKind === 'video') {
            // Get video source - check multiple possible locations
            const rawVideoPath = card.mediaLocalPath ||
                card.cardRecord?.mediaLocalPath ||
                card.cardRecord?.video?.localPath;
            const videoSrc = rawVideoPath ? toFileUrl(rawVideoPath) : toRenderableSrc(card.mediaRemoteUrl);

            if (videoSrc) {
                // For grid view (small) - hover to play with thumbnail
                if (!large) {
                    // Get thumbnail - use sourceImage, thumbnail, or generate from video
                    const thumbSrc = toRenderableSrc(card.thumbnail) ||
                        (card.cardRecord?.sourceImage?.localPath ? toFileUrl(card.cardRecord.sourceImage.localPath) : null) ||
                        toRenderableSrc(card.cardRecord?.thumbnail);

                    if (thumbSrc) {
                        return (
                            <HoverVideoThumbnail
                                imageSrc={thumbSrc}
                                videoSrc={videoSrc}
                                alt={card.cardId}
                                className={className}
                                showLoopBadge={true}
                                badgePosition="top-right"
                            />
                        );
                    }

                    // No thumbnail - just show video directly with poster frame
                    return (
                        <HoverVideoThumbnail
                            imageSrc={VIDEO_THUMB_PLACEHOLDER}
                            videoSrc={videoSrc}
                            alt={card.cardId}
                            className={className}
                            showLoopBadge={true}
                            badgePosition="top-right"
                        />
                    );
                }

                // For detail view (large) - full video player
                return (
                    <div className="w-full h-full relative">
                        <video
                            src={videoSrc}
                            className="absolute inset-0 w-full h-full object-cover"
                            autoPlay={large}
                            loop={large}
                            muted={globalMuted}
                            playsInline
                            controls={large}
                            preload="metadata"
                        />
                        {/* Mute toggle button */}
                        {large && (
                            <button
                                onClick={(e) => { e.stopPropagation(); setGlobalMuted(!globalMuted); }}
                                className="absolute bottom-4 right-4 p-2 bg-black/70 hover:bg-black/90 rounded-full transition-colors z-10"
                                title={globalMuted ? 'Unmute' : 'Mute'}
                                aria-label={globalMuted ? 'Unmute' : 'Mute'}
                            >
                                <rux-icon
                                    icon={globalMuted ? 'volume-off' : 'volume-up'}
                                    size="small"
                                    className="text-white"
                                ></rux-icon>
                            </button>
                        )}
                    </div>
                );
            }
        }

        if (card.mediaKind === 'audio') {
            return (
                <div className={large ? "w-full h-full flex flex-col items-center justify-center bg-gray-900 text-gray-300" : `${className} flex flex-col items-center justify-center bg-gray-900 text-gray-300`}>
                    <rux-icon icon="audiotrack" size={large ? "large" : "normal"}></rux-icon>
                    <span className="mt-2 text-xs font-mono">{card.mediaMimeType || 'AUDIO'}</span>
                </div>
            );
        }

        if (card.mediaKind === 'message') {
            const hasMedia = (card.attachmentCount || 0) > 0 || card.hasVideo;
            // If message has thumbnail from attachment, show it
            const messageThumbSrc = toRenderableSrc(card.thumbnail) || toRenderableSrc(card.mediaRemoteUrl);
            if (messageThumbSrc) {
                return (
                    <div className={large ? "w-full h-full relative" : `${className} relative`}>
                        <img
                            src={messageThumbSrc}
                            alt={card.cardId}
                            className={large ? "absolute inset-0 w-full h-full object-cover" : "w-full h-full object-cover"}
                        />
                        {/* Message badge overlay */}
                        <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-1 bg-black/70 rounded text-xs">
                            <rux-icon icon={card.messageRole === 'user' ? 'person' : 'smart-toy'} size="12px" className="text-purple-400"></rux-icon>
                            <span className="text-purple-300 font-medium">{card.messageRole === 'user' ? 'Request' : 'Response'}</span>
                        </div>
                    </div>
                );
            }
            // Text-only message card
            return (
                <div className={`${className} flex flex-col p-3 bg-gradient-to-br from-purple-900/50 to-gray-900`}>
                    <div className="flex items-center gap-2 mb-2">
                        <rux-icon icon={card.messageRole === 'user' ? 'person' : 'smart-toy'} size="small" className="text-purple-400"></rux-icon>
                        <span className="text-xs font-medium text-purple-300">{card.messageRole === 'user' ? 'User Request' : 'AI Response'}</span>
                    </div>
                    <p className="text-xs text-gray-300 line-clamp-4 flex-1">{card.messageContent || card.name}</p>
                    {hasMedia && (
                        <div className="flex items-center gap-2 mt-2 text-[10px] text-purple-400">
                            {(card.attachmentCount || 0) > 0 && (
                                <span className="flex items-center gap-1">
                                    <rux-icon icon="attach-file" size="12px"></rux-icon>
                                    {card.attachmentCount} media
                                </span>
                            )}
                            {card.hasVideo && (
                                <span className="flex items-center gap-1">
                                    <rux-icon icon="videocam" size="12px"></rux-icon>
                                    Video
                                </span>
                            )}
                        </div>
                    )}
                </div>
            );
        }

        if (card.mediaKind === 'pet') {
            // Check for video from cardRecord (forged avatars)
            const videoPath = card.cardRecord?.video?.localPath || card.raw?.video?.localPath;
            if (videoPath) {
                return (
                    <video
                        src={toFileUrl(videoPath)}
                        className={className}
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload="metadata"
                    />
                );
            }
            // Fallback to image
            const imagePath = card.cardRecord?.image?.localPath || card.raw?.image?.localPath;
            const src = toRenderableSrc(card.thumbnail) || toRenderableSrc(card.mediaRemoteUrl) || (imagePath ? toFileUrl(imagePath) : null);
            if (src) {
                return <img src={src} alt={card.cardId} className={className} style={{ imageRendering: 'pixelated' }} loading="lazy" />;
            }
        }

        if (!card.mediaKind && (representativeMedia.imageSrc || representativeMedia.videoSrc)) {
            if (!large) {
                return (
                    <HoverVideoThumbnail
                        imageSrc={representativeMedia.imageSrc || VIDEO_THUMB_PLACEHOLDER}
                        videoSrc={representativeMedia.videoSrc}
                        alt={card.cardId}
                        className={className}
                        showLoopBadge={!!representativeMedia.videoSrc}
                        badgePosition="top-right"
                    />
                );
            }

            if (representativeMedia.videoSrc) {
                return (
                    <div className="w-full h-full relative">
                        <video
                            src={representativeMedia.videoSrc}
                            className="absolute inset-0 w-full h-full object-cover"
                            autoPlay
                            loop
                            muted={globalMuted}
                            playsInline
                            preload="metadata"
                        />
                        <button
                            onClick={(e) => { e.stopPropagation(); setGlobalMuted(!globalMuted); }}
                            className="absolute bottom-2 right-2 p-2 bg-black/70 hover:bg-black/90 rounded-full transition-colors z-10"
                            title={globalMuted ? 'Unmute' : 'Mute'}
                            aria-label={globalMuted ? 'Unmute' : 'Mute'}
                        >
                            <rux-icon
                                icon={globalMuted ? 'volume-off' : 'volume-up'}
                                size="small"
                                className="text-white"
                            ></rux-icon>
                        </button>
                    </div>
                );
            }

            if (representativeMedia.imageSrc) {
                return <img src={representativeMedia.imageSrc} alt={card.cardId} className={large ? "absolute inset-0 w-full h-full object-cover" : className} loading="lazy" />;
            }
        }

        // Generic fallback: check for any video in cardRecord
        const videoPath = card.cardRecord?.video?.localPath || card.raw?.video?.localPath;
        if (videoPath) {
            return (
                <video
                    src={toFileUrl(videoPath)}
                    className={className}
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                />
            );
        }

        if (card.thumbnail) {
            return <img src={toRenderableSrc(card.thumbnail) || ''} alt={card.cardId} className={className} loading="lazy" />;
        }

        return (
            <div className={`${className} flex items-center justify-center bg-gray-900 text-gray-500`}>
                <rux-icon icon="image-not-supported" size={large ? "large" : "normal"}></rux-icon>
            </div>
        );
    };

    const filteredCards = useMemo(() => {
        const source = cards;
        let result = [...source];

        // Filter by Card Set (first, to narrow scope)
        if (activeSetId) {
            const setCardIdSet = new Set(activeSetCardIds);
            result = result.filter((c) => {
                if (setCardIdSet.has(c.cardId)) return true;
                const parentId = c.cardRecord?.parentCardId || c.parentCardId;
                if (parentId && setCardIdSet.has(parentId)) return true;
                return false;
            });
        }

        if (representationMode === 'cards-only') {
            result = result.filter((c) => !isConsolidatedChildCard(c));
        }

        if (contentProfile === 'complete') {
            result = result.filter(hasCompleteCardContent);
        }

        // Text search filter
        if (search) {
            const q = search.toLowerCase();
            result = result.filter((c) =>
                (c.name && c.name.toLowerCase().includes(q)) ||
                c.cardId.toLowerCase().includes(q) ||
                (c.provider && c.provider.toLowerCase().includes(q))
            );
        }

        // Filter by tier
        if (filterTiers.length > 0) {
            result = result.filter((c) => {
                const quality = calculateCardQuality(c);
                return filterTiers.includes(quality.tier);
            });
        }

        // Filter by type
        if (filterTypes.length > 0) {
            result = result.filter((c) => {
                const cardType = getCardType(c);
                return filterTypes.includes(cardType);
            });
        }

        // Sort
        result.sort((a, b) => {
            switch (sortBy) {
                case 'newest':
                    return (b.createdAt || '').localeCompare(a.createdAt || '');
                case 'oldest':
                    return (a.createdAt || '').localeCompare(b.createdAt || '');
                case 'quality-high':
                    return calculateCardQuality(b).score - calculateCardQuality(a).score;
                case 'quality-low':
                    return calculateCardQuality(a).score - calculateCardQuality(b).score;
                case 'name-az':
                    return (a.name || 'Untitled').localeCompare(b.name || 'Untitled');
                case 'name-za':
                    return (b.name || 'Untitled').localeCompare(a.name || 'Untitled');
                default:
                    return 0;
            }
        });

        return result;
    }, [cards, search, filterTiers, filterTypes, contentProfile, sortBy, activeSetId, activeSetCardIds, representationMode, isConsolidatedChildCard]);

    const displayCards = useMemo(() => filteredCards, [filteredCards]);
    const activeMasterFilterCount = useMemo(
        () => Object.values(masterFilters).reduce((sum: number, values: any) => sum + (Array.isArray(values) ? values.length : 0), 0),
        [masterFilters],
    );
    const hasActiveLibraryFilters =
        contentProfile !== 'all' ||
        filterTiers.length > 0 ||
        filterTypes.length > 0 ||
        activeMasterFilterCount > 0 ||
        groupBy !== 'none';

    const facetSections = useMemo(() => [
        { key: 'types' as MasterFilterKey, label: 'Type', buckets: facetBuckets.types || [] },
        { key: 'sources' as MasterFilterKey, label: 'Source', buckets: facetBuckets.sources || [] },
        { key: 'tags' as MasterFilterKey, label: 'Tag', buckets: facetBuckets.tags || [] },
        { key: 'grades' as MasterFilterKey, label: 'Grade', buckets: facetBuckets.grades || [] },
        { key: 'schemas' as MasterFilterKey, label: 'Schema', buckets: facetBuckets.schemas || [] },
        { key: 'validationStates' as MasterFilterKey, label: 'State', buckets: facetBuckets.validationStates || [] },
        { key: 'mediaKinds' as MasterFilterKey, label: 'Media', buckets: facetBuckets.mediaKinds || [] },
    ], [facetBuckets]);

    const activeMasterChips = useMemo(() => (
        Object.entries(masterFilters).flatMap(([key, values]) =>
            (Array.isArray(values) ? values : []).map((value) => ({ key: key as MasterFilterKey, value }))
        )
    ), [masterFilters]);

    const groupModeOptions = [
        { value: 'none', label: 'None' },
        { value: 'source', label: 'Source' },
        { value: 'type', label: 'Type' },
        { value: 'grade', label: 'Grade' },
        { value: 'schema', label: 'Schema' },
        { value: 'validation', label: 'State' },
        { value: 'mediaKind', label: 'Media' },
        { value: 'relationshipClass', label: 'Relation' },
    ];

    const pagingView = useMemo(() => {
        if (!USE_PAGINATION) {
            return {
                pageNumber: null,
                pageCount: null,
                showingA: 0,
                showingB: filteredCards.length,
                currentHasMore: false,
                nextCursorValue: null as number | null,
                canGoPrev: false,
                canGoNext: false,
            };
        }

        const pageNumber = Math.floor(pageCursor / pageSize) + 1;
        const pageCount =
            typeof totalLength === 'number' && totalLength > 0
                ? Math.max(1, Math.ceil(totalLength / pageSize))
                : null;
        const showingA = displayCards.length > 0 ? pageCursor + 1 : 0;
        const showingB = pageCursor + displayCards.length;
        const currentHasMore = pages.current?.hasMore ?? false;
        const nextCursorValue = pages.next?.cursor ?? pages.current?.nextCursor ?? null;
        const canGoPrev = pageCursor > 0 && !isFetchingPage;
        const canGoNext = !isFetchingPage && (!!pages.next || currentHasMore);

        return {
            pageNumber,
            pageCount,
            showingA,
            showingB,
            currentHasMore,
            nextCursorValue,
            canGoPrev,
            canGoNext,
        };
    }, [
        USE_PAGINATION,
        displayCards.length,
        filteredCards.length,
        isFetchingPage,
        pageCursor,
        pageSize,
        pages.current,
        pages.next,
        totalLength,
    ]);

    const { pageNumber, pageCount, showingA, showingB, currentHasMore, nextCursorValue, canGoPrev, canGoNext } = pagingView;

    const gridHeightStyle = useMemo(() => ({ height: 'calc(100vh - 220px)' }), []);
    const libraryUxState = useMemo(() => getCardLibraryUxState({
        loading,
        error,
        cardsLength: cards.length,
        totalLength: USE_PAGINATION ? totalLength : indexTotalLength,
        searchBackend: backendMeta.searchBackend,
        cacheState: backendMeta.cacheState,
        fallbackReason: backendMeta.fallbackReason,
        latencyMs: backendMeta.latencyMs,
        indexIncomplete: backendMeta.fallbackReason === 'sqlite_projection_catching_up',
        activeFilterCount: activeMasterFilterCount + filterTiers.length + filterTypes.length + (search.trim() ? 1 : 0),
    }), [USE_PAGINATION, activeMasterFilterCount, backendMeta, cards.length, error, filterTiers.length, filterTypes.length, indexTotalLength, loading, search, totalLength]);
    const setLibraryBackendPreference = useCallback((preference: CardLibraryBackendPreference) => {
        backendPreferenceRef.current = preference;
        setBackendPreference(preference);
    }, []);

    const runLibraryUxAction = useCallback(async (action: CardLibraryUxAction) => {
        if (action === 'retry') {
            setLibraryBackendPreference('auto');
            await loadCards(selected?.cardId || null, 'auto');
            return;
        }
        if (action === 'useLocalFallback') {
            setLibraryBackendPreference('local');
            await loadCards(selected?.cardId || null, 'local');
            return;
        }
        if (action === 'rebuildProjection') {
            try {
                setLoading(true);
                await window.electronAPI?.persistenceRebuildCardLibraryIndex?.();
                setLibraryBackendPreference('local');
                await loadCards(selected?.cardId || null, 'local');
            } finally {
                setLoading(false);
            }
            return;
        }
        if (action === 'clearFilters') {
            setSearch('');
            setFilterTiers([]);
            setFilterTypes([]);
            setMasterFilters(emptyMasterFilters());
            setGroupBy('none');
            setContentProfile(DEFAULT_CONTENT_PROFILE);
            return;
        }
        if (action === 'openDiagnostics') {
            setShowFilters(true);
            try {
                console.log('[CardLibrary diagnostics]', { backendMeta, backendPreference, libraryUxState });
            } catch {}
        }
    }, [backendMeta, backendPreference, libraryUxState, loadCards, selected, setLibraryBackendPreference]);

    const runInspectorAction = useCallback(async (action: CardLibraryInspectorActionId) => {
        if (!selected || !selectedInspector) return;
        if (action === 'copyIds') {
            const payload = {
                cardId: selectedInspector.cardId,
                masterCardId: selectedInspector.masterCardId,
                stableKey: selectedInspector.stableKey,
                coreName: selected.coreName,
                sourceMode: selectedInspector.sourceMode,
            };
            await navigator.clipboard?.writeText(JSON.stringify(payload, null, 2));
            return;
        }
        if (action === 'copySourcePath') {
            if (!selectedInspector.primarySourcePath) return;
            await navigator.clipboard?.writeText(selectedInspector.primarySourcePath);
            return;
        }
        if (action === 'openSourcePath') {
            if (!selectedInspector.primarySourcePath) return;
            if (window.electronAPI?.cardLibraryOpenSourcePath) {
                await window.electronAPI.cardLibraryOpenSourcePath({ path: selectedInspector.primarySourcePath });
            } else {
                await navigator.clipboard?.writeText(selectedInspector.primarySourcePath);
            }
            return;
        }
        if (action === 'rebuildProjection') {
            await runLibraryUxAction('rebuildProjection');
            return;
        }
        if (action === 'editLocalOverlay') {
            if (selectedInspector.readOnly) {
                setError('External master-ledger cards need promotion or a local overlay before tag/note edits.');
                return;
            }
            if (!window.electronAPI?.cardLibraryLocalOverlaySave) {
                setError('Local overlay save bridge is unavailable.');
                return;
            }
            const tagText = window.prompt('Add local tags (comma separated)', '');
            const note = window.prompt('Add a local note (optional)', '');
            const gradeOverride = window.prompt('Grade override (optional)', '');
            const addTags = String(tagText || '')
                .split(',')
                .map((tag) => tag.trim())
                .filter(Boolean);
            if (addTags.length === 0 && !note && !gradeOverride) return;
            await window.electronAPI.cardLibraryLocalOverlaySave({
                cardId: selectedInspector.cardId,
                masterCardId: selectedInspector.masterCardId,
                stableKey: selectedInspector.stableKey,
                reason: 'inspector_local_edit',
                addTags,
                note: note || undefined,
                gradeOverride: gradeOverride || undefined,
                originalQualityGrade: selectedInspector.qualityGrade,
                originalQualityEvaluation: selectedInspector.qualityEvaluation,
                sourceRefs: selectedInspector.sourceRefs,
            });
            setError(null);
            await refreshCardFromBackend(selected.cardId);
            return;
        }
        if (action === 'promoteImport') {
            if (!selectedInspector.readOnly) {
                setError('This card is already local or promoted.');
                return;
            }
            if (!window.electronAPI?.cardLibraryPromoteMasterCard) {
                setError('Promotion bridge is unavailable.');
                return;
            }
            const ok = window.confirm(`Promote ${selectedInspector.title} into a dev-proto card?`);
            if (!ok) return;
            const result = await window.electronAPI.cardLibraryPromoteMasterCard({
                cardId: selectedInspector.cardId,
                masterCardId: selectedInspector.masterCardId,
                stableKey: selectedInspector.stableKey,
                title: selectedInspector.title,
                mediaKind: selected.mediaKind,
                typeId: selectedInspector.typeId,
                typeName: selectedInspector.typeName,
                sourceGroups: selectedInspector.sourceGroups,
                sourceRefs: selectedInspector.sourceRefs,
                tags: selectedInspector.tags,
                schemaVersions: selectedInspector.schemaVersions,
                qualityGrade: selectedInspector.qualityGrade,
                qualityRank: selectedInspector.qualityRank,
                qualityEvaluation: selectedInspector.qualityEvaluation,
                reason: 'inspector_promote_import',
            });
            setError(null);
            await loadCards(result?.record?.cardId || selected.cardId);
            return;
        }
        if (action === 'queueFollowup') {
            const summary = `${selectedInspector.title} (${selectedInspector.cardId}) needs Card Library follow-up.`;
            await navigator.clipboard?.writeText(summary);
            if (window.electronAPI?.cardLibraryLocalOverlaySave && !selectedInspector.readOnly) {
                await window.electronAPI.cardLibraryLocalOverlaySave({
                    cardId: selectedInspector.cardId,
                    masterCardId: selectedInspector.masterCardId,
                    stableKey: selectedInspector.stableKey,
                    reason: 'inspector_followup',
                    note: summary,
                    sourceRefs: selectedInspector.sourceRefs,
                });
                await refreshCardFromBackend(selected.cardId);
            }
            return;
        }
    }, [loadCards, refreshCardFromBackend, runLibraryUxAction, selected, selectedInspector]);

    useEffect(() => {
        try {
            const w: any = window as any;
            if (!w.__HAPA_DEBUG_STATE__ || typeof w.__HAPA_DEBUG_STATE__ !== 'object') w.__HAPA_DEBUG_STATE__ = {};
            const baseState: any = {
                ...(w.__HAPA_DEBUG_STATE__.cardLibrary || {}),
                active: true,
                updatedAt: new Date().toISOString(),
                cardsCount: cards.length,
                loading,
                error,
                uxState: libraryUxState,
                backendMeta,
                backendPreference,
                mode: USE_PAGINATION ? 'pagination' : 'legacy',
                contentProfile,
                prefetchNextReady: USE_PAGINATION ? !!pages.next : false,
                prefetchNextCursor: USE_PAGINATION ? pages.next?.cursor ?? null : null,
            };

            if (USE_PAGINATION) {
                baseState.pageCursor = pageCursor;
                baseState.pageSize = pageSize;
                baseState.pageTotalLength = totalLength;
                baseState.pageCurrentCount = pages.current?.items?.length ?? 0;
                baseState.pageHasMore = pages.current?.hasMore ?? false;
                baseState.pageNextCursor = nextCursorValue;
                baseState.pageNumber = pageNumber;
                baseState.pageCount = pageCount;
                baseState.pageShowingA = showingA;
                baseState.pageShowingB = showingB;
                baseState.pageCurrentHasMore = currentHasMore;
            } else {
                baseState.indexCursor = indexCursor;
                baseState.indexHasMore = indexHasMore;
                baseState.indexTotalLength = indexTotalLength;
                baseState.isFetchingMore = isFetchingMore;
            }

            w.__HAPA_DEBUG_STATE__.cardLibrary = baseState;
        } catch {}
    }, [
        USE_PAGINATION,
        cards.length,
        error,
        indexCursor,
        indexHasMore,
        indexTotalLength,
        isFetchingMore,
        loading,
        libraryUxState,
        backendMeta,
        backendPreference,
        pageCursor,
        pageSize,
        pages.current,
        pages.next,
        totalLength,
        pageNumber,
        pageCount,
        showingA,
        showingB,
        currentHasMore,
        nextCursorValue,
        contentProfile,
    ]);

	    // Calculate lineage (ancestors/descendants) for all cards
    const lineageMap = useMemo(() => {
        if (cards.length === 0) return new Map<string, LineageInfo>();

        // Build lineage entries from cards
        const lineageEntries = cards.map(c => ({
            cardId: c.cardId,
            parentCardId: c.cardRecord?.parentCardId || c.parentCardId || null,
            children: c.cardRecord?.children || [],
        }));

        return calculateAllLineage(lineageEntries);
    }, [cards]);

    // Get the Hand context for drag-to-hand functionality
    const { addCard: addToHand, hasCard: isInHand } = useHand();

    useEffect(() => {
        try {
            const w: any = window as any;
            if (!w.__HAPA_DEBUG_STATE__ || typeof w.__HAPA_DEBUG_STATE__ !== 'object') w.__HAPA_DEBUG_STATE__ = {};
            if (!w.__HAPA_DEBUG_STATE__.cardLibrary || typeof w.__HAPA_DEBUG_STATE__.cardLibrary !== 'object') {
                w.__HAPA_DEBUG_STATE__.cardLibrary = {};
            }
            w.__HAPA_DEBUG_STATE__.cardLibrary = {
                ...(w.__HAPA_DEBUG_STATE__.cardLibrary || {}),
                filteredCardsLength: filteredCards.length,
                filters: {
                    search,
                    filterTiers,
                    filterTypes,
                    sortBy,
                    activeSetId,
                    representationMode,
                    activeSetCardIdsLength: activeSetCardIds.length,
                },
                filtersUpdatedAt: new Date().toISOString(),
            };
        } catch {}
    }, [filteredCards.length, search, filterTiers, filterTypes, sortBy, activeSetId, representationMode, activeSetCardIds.length]);

    // Calculate tier distribution for stats
    const tierStats = useMemo(() => {
        const stats: Record<CardQualityTier, number> = {
            common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, mythic: 0
        };
        cards.forEach(c => {
            const quality = calculateCardQuality(c);
            stats[quality.tier]++;
        });
        return stats;
    }, [cards]);

    // Helper to find related cards
    const findCardById = (cardId: string) => cardById.get(cardId);

    const getParentCard = (card: CardIndexEntry) => {
        const parentId = card.cardRecord?.parentCardId || card.parentCardId;
        return parentId ? findCardById(parentId) || null : null;
    };

    const getChildCards = (card: CardIndexEntry) => {
        return childCardsByParentId.get(card.cardId) || [];
    };

    const getSiblingCards = (card: CardIndexEntry) => {
        const parent = getParentCard(card);
        if (!parent) return [];
        return getChildCards(parent).filter(c => c.cardId !== card.cardId);
    };

    // Animated navigation between cards
    const navigateToCard = (toCard: CardIndexEntry, relationship: 'parent' | 'child' | 'sibling') => {
        const animMap = {
            parent: 'zoom-to-parent',
            child: 'zoom-to-child',
            sibling: 'slide-left'
        } as const;

        setNavAnimation(animMap[relationship]);
        setPendingCard(toCard);

        setTimeout(() => {
            setSelected(toCard);
            setNavAnimation('none');
            setPendingCard(null);
        }, 300);
    };

    // Extract media from video card
    const handleExtract = async (extractType: 'first-frame' | 'last-frame' | 'audio') => {
        if (!selected || !selected.mediaLocalPath || selected.mediaKind !== 'video') return;
        if (!window.electronAPI) return;

        const extractKey = `${selected.cardId}-${extractType}`;
        if (extracting[extractKey]) return;

        setExtracting(prev => ({ ...prev, [extractKey]: true }));

        try {
            let result: any;
            if (extractType === 'audio') {
                result = await window.electronAPI.extractVideoAudio({ videoPath: selected.mediaLocalPath });
            } else {
                const frameType = extractType === 'first-frame' ? 'first' : 'last';
                result = await window.electronAPI.extractVideoFrame({
                    videoPath: selected.mediaLocalPath,
                    frameType
                });
            }

            // Create new card
            const childCoreName = `card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
            const isAudio = extractType === 'audio';
            const dataUrl = isAudio
                ? `data:${result.mimeType};base64,${result.audioBase64}`
                : `data:${result.mimeType};base64,${result.imageBase64}`;

            const childRecord = {
                type: 'card',
                id: childCoreName,
                kind: isAudio ? 'audio' : 'image',
                title: `${extractType === 'first-frame' ? 'First Frame' : extractType === 'last-frame' ? 'Last Frame' : 'Audio'} from ${selected.name || 'Video'}`,
                [isAudio ? 'audio' : 'image']: { dataUrl, localPath: isAudio ? result.audioPath : result.imagePath },
                mimeType: result.mimeType,
                parentCardId: selected.cardId,
                extractionSource: {
                    type: extractType,
                    extractedAt: new Date().toISOString(),
                    sourceVideoPath: selected.mediaLocalPath
                },
                tags: ['extracted', isAudio ? 'audio' : 'frame', extractType],
                createdAt: new Date().toISOString(),
            };

            // Save child card
            await window.electronAPI.p2pCreateCore(childCoreName);
            await window.electronAPI.p2pAppend({ name: childCoreName, data: JSON.stringify(childRecord) });

            // Update parent card with child reference
            const existingChildIds = selected.cardRecord?.childCardIds || [];
            const updatedParentRecord = {
                ...selected.cardRecord,
                childCardIds: [...existingChildIds, childCoreName]
            };
            await window.electronAPI.p2pAppend({ name: selected.coreName, data: JSON.stringify(updatedParentRecord) });

            // Add to library index
            await window.electronAPI.p2pCreateCore('card-library');
            await window.electronAPI.p2pAppend({
                name: 'card-library', data: JSON.stringify({
                    type: 'card-index',
                    cardId: childCoreName,
                    coreName: childCoreName,
                    name: childRecord.title,
                    createdAt: childRecord.createdAt,
                    parentCardId: selected.cardId,
                })
            });

            // Track locally
            setExtractedChildren(prev => ({
                ...prev,
                [selected.cardId]: [...(prev[selected.cardId] || []), childCoreName]
            }));

            // Refresh cards
            await refreshIndexHead(childCoreName);
            await refreshCardFromBackend(selected.cardId);
            await refreshCardFromBackend(childCoreName);

        } catch (err) {
            console.error('Extraction failed:', err);
        } finally {
            setExtracting(prev => ({ ...prev, [extractKey]: false }));
        }
    };

    // Check if extraction type already exists
    const hasExtractionChild = (card: CardIndexEntry, extractType: 'first-frame' | 'last-frame' | 'audio') => {
        const childIds = card.cardRecord?.childCardIds || [];
        return childIds.some(id => {
            const child = findCardById(id);
            return child?.cardRecord?.extractionSource?.type === extractType;
        });
    };

    // ========== HELL WEEK CARD HELPERS ==========

    // Check if card has Hell Week data (from pipeline)
    const isHellWeekCard = (card: CardIndexEntry): boolean => {
        const rec = card.cardRecord || {};
        // Check for Hell Week fields (lore, skills, stats are at top level after merge)
        return !!(rec.lore || rec.skills || rec.stats || rec.truthAnalysis || rec.mediaPrompts || rec.state);
    };

    // Get rarity based on card type (matches CardDetails.tsx)
    const getHellWeekRarity = (type?: string): { name: string; color: string; stars: number; bgColor: string } => {
        const rarities: Record<string, { name: string; color: string; stars: number; bgColor: string }> = {
            'Concept': { name: 'COMMON', color: 'text-gray-400', stars: 1, bgColor: 'bg-gray-500/20' },
            'Entity': { name: 'UNCOMMON', color: 'text-green-400', stars: 2, bgColor: 'bg-green-500/20' },
            'Rule': { name: 'RARE', color: 'text-blue-400', stars: 3, bgColor: 'bg-blue-500/20' },
            'Principle': { name: 'EPIC', color: 'text-purple-400', stars: 4, bgColor: 'bg-purple-500/20' },
            'Law': { name: 'LEGENDARY', color: 'text-amber-400', stars: 5, bgColor: 'bg-amber-500/20' },
        };
        return rarities[type || ''] || rarities['Concept'];
    };

    // Generate pseudo-random stats based on card name (for visual interest)
    const generateHellWeekStats = (name?: string) => {
        const generateStat = (seed: string, base: number = 50) => {
            let hash = 0;
            for (let i = 0; i < seed.length; i++) {
                hash = ((hash << 5) - hash) + seed.charCodeAt(i);
                hash = hash & hash;
            }
            return Math.abs(hash % 50) + base;
        };
        const cardName = name || 'card';
        return {
            power: generateStat(cardName + 'power', 40),
            wisdom: generateStat(cardName + 'wisdom', 30),
            speed: generateStat(cardName + 'speed', 35),
            magic: generateStat(cardName + 'magic', 45),
        };
    };

    // Handle video generation for Hell Week cards
    const handleHellWeekVideoGenerate = async () => {
        if (!selected) return;
        const rec = selected.cardRecord || {};
        const imagePath = rec.mediaPrompts?.generated_image_local || selected.mediaLocalPath || selected.thumbnail;
        if (!imagePath || !window.electronAPI?.createLoopVideoForImage) return;

        // Clean path for backend (remove file protocol, fix slashes for Windows)
        let cleanPath = imagePath;
        if (cleanPath.startsWith('file://')) {
            try {
                cleanPath = decodeURIComponent(new URL(cleanPath).pathname);
            } catch {
                cleanPath = cleanPath.replace('file:///', '/').replace('file://', '');
            }
        }

        setHwVideoGenStatus('generating');
        try {
            // Use the existing createLoopVideoForImage API
            const result = await window.electronAPI.createLoopVideoForImage({
                parentCardId: selected.cardId,
                imageId: selected.cardId, // Use cardId as imageId for Hell Week cards
                imagePath: cleanPath,
                imageOrder: 0,
                originalPrompt: rec.mediaPrompts?.base_image || `Image of ${rec.name || selected.name}`,
                cardName: rec.name || selected.name,
                provider: loopVideoProvider,
                workflow: 'hell-week',
            });
            setHwVideoGenStatus('complete');

            if (result && result.videoPath) {
                setInspectorVideoPath(`file://${result.videoPath}`);
                setInspectorShowReveal(true);
                setTimeout(() => setInspectorShowReveal(false), 3000);
            }

            setTimeout(() => setHwVideoGenStatus('idle'), 5000);
        } catch (err) {
            console.error('Video generation failed:', err);
            setHwVideoGenStatus('error');
            setTimeout(() => setHwVideoGenStatus('idle'), 5000);
        }
    };

    // Get the image set from a card (supports NEW children[] and LEGACY imageSet)
    const getImageSet = (card: CardIndexEntry): { images: any[]; heroIndex: number; displayOrder: number[]; isNewTaxonomy: boolean } => {
        const rec = card.cardRecord || {};

        // NEW TAXONOMY: Check for image children first
        const imageChildren = (rec.children || []).filter((c: any) => c.type === 'image');
        if (imageChildren.length > 0) {
            return {
                images: imageChildren.map((child: any, i: number) => ({
                    id: child.cardId,
                    cardId: child.cardId,           // Mark as a card reference
                    localPath: child.imageUrl?.replace('file:///', '').replace(/\//g, '\\') || '',
                    imageUrl: child.imageUrl,
                    label: child.label,
                    craftedPrompt: '',              // Stored in child card
                    generatedAt: child.createdAt,
                    creationOrder: i,
                    isCard: true,                   // Flag to indicate this is a separate card
                })),
                heroIndex: 0,
                displayOrder: imageChildren.map((_: any, i: number) => i),
                isNewTaxonomy: true,
            };
        }

        // LEGACY: Check for imageSet
        if (rec.imageSet) {
            return { ...rec.imageSet, isNewTaxonomy: false };
        }

        // LEGACY: Single image field
        if (rec.image?.localPath) {
            return {
                images: [{
                    id: `img-${Date.now()}`,
                    localPath: rec.image.localPath,
                    mimeType: rec.image.mimeType || 'image/jpeg',
                    craftedPrompt: rec.image.generatedPrompt || '',
                    generatedAt: rec.image.generatedAt || new Date().toISOString(),
                    creationOrder: 0,
                    isCard: false,
                }],
                heroIndex: 0,
                displayOrder: [0],
                isNewTaxonomy: false,
            };
        }

        return { images: [], heroIndex: 0, displayOrder: [], isNewTaxonomy: false };
    };

    // Collect context from parent cards for richer generation
    const collectParentContext = async (card: CardIndexEntry): Promise<{ names: string[]; summaries: string[]; tags: string[] }> => {
        const names: string[] = [];
        const summaries: string[] = [];
        const tags: string[] = [];

        let currentParentId = card.cardRecord?.parentCardId || card.parentCardId;
        let depth = 0;
        const maxDepth = 5; // Limit traversal depth

        while (currentParentId && depth < maxDepth) {
            // Try to find parent in loaded cards first
            let parentCard = cards.find(c => c.cardId === currentParentId);

            // If not found, try to load from Hypercore
            if (!parentCard && window.electronAPI?.p2pRead) {
                try {
                    const records = await window.electronAPI.p2pRead(currentParentId, { reverse: true, limit: 24 });
                    if (Array.isArray(records) && records.length > 0) {
                        // NOTE: p2pRead({ reverse: true }) returns newest-first.
                        for (const raw of records) {
                            if (!raw || typeof raw !== 'string') continue;
                            try {
                                const parsed = JSON.parse(raw);
                                if (!parsed) continue;
                                const cardRecord = parsed?.type === 'card-state' && parsed?.card ? parsed.card : parsed;
                                parentCard = { cardId: currentParentId, cardRecord: sanitizeCardRecord(cardRecord) } as any;
                                break;
                            } catch {
                                // skip
                            }
                        }
                    }
                } catch { /* skip */ }
            }

            if (parentCard) {
                const pRec = parentCard.cardRecord || {};
                if (parentCard.name || pRec.name) names.push(parentCard.name || pRec.name);
                if (pRec.summaries?.length > 0) {
                    summaries.push(...pRec.summaries.map((s: any) => s.text || s.medium || s.short || '').filter(Boolean).slice(0, 2));
                }
                if (pRec.tags?.length > 0) {
                    tags.push(...pRec.tags.slice(0, 5));
                }
                currentParentId = pRec.parentCardId || parentCard.parentCardId;
                depth++;
            } else {
                break;
            }
        }

        return { names, summaries, tags };
    };

    // Generate image for card using AI (supports series continuation)
    const handleGenerateImage = async (autoCreateLoop = false) => {
        if (!selected || !window.electronAPI?.generateImageForCard) return;

        // Extract context from the card - ENHANCED to handle wormhole documents
        const rec = selected.cardRecord || selected.raw || {};

        // Collect parent context for child cards (like video cards)
        const parentContext = await collectParentContext(selected);

        // 1. Try direct text fields
        let textContent = rec.text || rec.content || rec.description || rec.bio || '';

        // 2. Extract from summaries (most valuable for wormhole docs)
        if (!textContent && rec.summaries?.length > 0) {
            textContent = rec.summaries
                .map((s: any) => s.text || s.medium || s.short || '')
                .filter(Boolean)
                .slice(0, 3) // Limit to first 3 summaries
                .join('\n\n');
        }

        // 3. Extract key terms and add to tags
        let tags = Array.isArray(rec.tags) ? [...rec.tags] : [];
        if (rec.keyTerms?.length > 0) {
            const terms = rec.keyTerms
                .map((kt: any) => typeof kt === 'string' ? kt : kt.term || kt.name || '')
                .filter(Boolean)
                .slice(0, 20); // Limit to 20 key terms
            tags = [...tags, ...terms];
        }

        // 4. Card title/name
        const name = selected.name || rec.name || rec.title || 'Untitled';

        // 5. Message content for chat cards
        const messageContent = rec.message?.content || selected.messageContent || '';

        // 6. Get card kind for context
        const mediaKind = selected.mediaKind || rec.kind || 'unknown';

        // 7. For video cards, include the loop prompt as context
        const loopVideoContext = rec.generationParams?.loopPrompt || rec.sourceImage?.craftedPrompt || '';

        // 8. Merge parent context into tags and text
        const combinedTags = [...new Set([...tags, ...parentContext.tags])];
        const combinedText = [
            textContent,
            ...parentContext.summaries,
            loopVideoContext,
        ].filter(Boolean).join('\n\n');
        const combinedName = parentContext.names.length > 0
            ? `${name} (from ${parentContext.names[0]})`
            : name;

        const cardContext = {
            name: combinedName,
            mediaKind,
            text: combinedText,
            tags: combinedTags,
            messageContent,
        };

        // Check if there's enough context - RELAXED: name + any other content is enough
        const hasContent = cardContext.text || cardContext.messageContent || cardContext.tags.length > 0;
        const hasName = cardContext.name && cardContext.name !== 'Untitled';

        if (!hasContent && !hasName) {
            setImageGenError('Not enough context to generate an image. Add some text, tags, or a title.');
            setImageGenState('error');
            setTimeout(() => setImageGenState('idle'), 3000);
            return;
        }

        // Get existing image set for series continuation
        const currentImageSet = getImageSet(selected);
        const imageNumber = currentImageSet.images.length + 1;
        const lastImage = currentImageSet.images[currentImageSet.images.length - 1];

        // Build series context if this is a continuation
        const seriesContext = imageNumber > 1 && lastImage ? {
            imageNumber,
            previousPrompt: lastImage.craftedPrompt,
            previousImagePath: lastImage.localPath,
        } : undefined;
        const providerForRun = imageProvider;

        try {
            setImageGenState('crafting');
            setImageGenError(null);

            // Small delay for UX - show "crafting" state
            await new Promise(r => setTimeout(r, 500));
            setImageGenState('generating');

            console.log('[ImageGen] Generating image #', imageNumber, seriesContext ? '(series continuation)' : '(first image)');

            const result = await window.electronAPI.generateImageForCard({
                cardContext,
                seriesContext,
                provider: providerForRun,
                workflow: 'cms',
            });

            if (result.success && result.localPath) {
                // ============================================================
                // NEW TAXONOMY: Create a separate Image Card for each generated image
                // ============================================================

                const imageCardId = `img-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
                const now = new Date().toISOString();

                // 1. Create Image Card record
                const imageCardRecord = {
                    id: imageCardId,
                    type: 'card',
                    mediaType: 'image',
                    subType: 'generated',

                    // Relationships
                    parentId: selected.cardId,
                    children: [], // Can have loop videos, upscaled versions, etc.

                    // Content
                    title: `${cardContext.name} - Image #${imageNumber}`,

                    // File storage
                    wormhole: {
                        ingest: {
                            originalPath: result.localPath,
                            mimeType: result.mimeType,
                        }
                    },

                    // Generation metadata
                    generationPrompt: result.craftedPrompt,
                    generationModel: providerForRun,
                    generationIndex: imageNumber,
                    seriesContext: seriesContext ? {
                        previousPrompt: seriesContext.previousPrompt,
                        continuationOf: lastImage?.id,
                    } : undefined,

                    // Standard fields
                    tags: ['generated', 'ai-image', ...(cardContext.tags?.slice(0, 5) || [])],
                    createdAt: now,
                    updatedAt: now,
                };

                console.log('[ImageGen] Creating Image Card:', imageCardId);

                // 2. Create Hypercore for the Image Card
                try {
                    await window.electronAPI.p2pCreateCore(imageCardId);
                    await window.electronAPI.p2pAppend({
                        name: imageCardId,
                        data: JSON.stringify(imageCardRecord)
                    });
                    console.log('[ImageGen] Image Card saved to Hypercore:', imageCardId);
                } catch (err) {
                    console.error('[ImageGen] Failed to create Image Card Hypercore:', err);
                }

                // 3. Update PARENT card's children array
                const parentCoreName = selected.coreName || selected.cardId;
                const existingChildren = selected.cardRecord?.children || [];

                // Read latest parent record
                let parentLatest = selected.cardRecord || {};
                try {
                    const parentRecords = await window.electronAPI.p2pRead(parentCoreName);
                    for (const r of parentRecords) {
                        try {
                            const parsed = JSON.parse(r);
                            if (parsed) parentLatest = parsed;
                        } catch { }
                    }
                } catch { }

                const updatedParentRecord = {
                    ...parentLatest,
                    children: [
                        ...(parentLatest.children || []),
                        {
                            cardId: imageCardId,
                            type: 'image',
                            label: `Image #${imageNumber}`,
                            imageUrl: `file:///${result.localPath.replace(/\\/g, '/')}`,
                            createdAt: now,
                        }
                    ],
                    updatedAt: now,
                    // Set first image as thumbnail if none exists
                    thumbnail: parentLatest.thumbnail || `file:///${result.localPath.replace(/\\/g, '/')}`,
                };

                try {
                    await window.electronAPI.p2pAppend({
                        name: parentCoreName,
                        data: JSON.stringify(updatedParentRecord)
                    });
                    console.log('[ImageGen] Parent card updated with child reference');
                } catch (err) {
                    console.error('[ImageGen] Failed to update parent card:', err);
                }

                // 4. Add Image Card to library index
                try {
                    await window.electronAPI.p2pCreateCore(CARD_LIBRARY_CORE_NAME);
                    await window.electronAPI.p2pAppend({
                        name: CARD_LIBRARY_CORE_NAME,
                        data: JSON.stringify({
                            type: 'card-index',
                            cardId: imageCardId,
                            coreName: imageCardId,
                            name: imageCardRecord.title,
                            mediaKind: 'image',
                            subType: 'generated',
                            thumbnail: `file:///${result.localPath.replace(/\\/g, '/')}`,
                            createdAt: now,
                            parentCardId: selected.cardId,
                        })
                    });
                    console.log('[ImageGen] Image Card added to library index');
                } catch (err) {
                    console.error('[ImageGen] Failed to add to library index:', err);
                }

                let loopFailed = false;
                if (autoCreateLoop && window.electronAPI?.createLoopVideoForImage) {
                    setImageGenState('looping');
                    setLoopGenStatus(prev => ({
                        ...prev,
                        [imageCardId]: { status: 'generating', message: `Creating ${loopVideoProvider} loop...` },
                    }));

                    try {
                        const loopResult = await window.electronAPI.createLoopVideoForImage({
                            parentCardId: imageCardId,
                            imageId: imageCardId,
                            imagePath: result.localPath,
                            originalPrompt: result.craftedPrompt || '',
                            cardName: imageCardRecord.title,
                            imageOrder: imageNumber - 1,
                            provider: loopVideoProvider,
                            workflow: 'cms',
                        });

                        if (loopResult?.success) {
                            setLoopGenStatus(prev => ({
                                ...prev,
                                [imageCardId]: { status: 'complete', message: 'Loop video created!' },
                            }));
                        }
                    } catch (loopErr: any) {
                        loopFailed = true;
                        console.error('[ImageGen] Image created, loop generation failed:', loopErr);
                        setLoopGenStatus(prev => ({
                            ...prev,
                            [imageCardId]: { status: 'error', message: loopErr?.message || 'Loop generation failed' },
                        }));
                        setImageGenError(`Image created, loop failed: ${loopErr?.message || 'unknown error'}`);
                    }
                }

                setImageGenState(loopFailed ? 'error' : 'complete');

                // Reload cards to show the new image card
                await refreshIndexHead(imageCardId);
                await refreshCardFromBackend(selected.cardId);
                await refreshCardFromBackend(imageCardId);

                setTimeout(() => setImageGenState('idle'), 2000);
            }
        } catch (err: any) {
            console.error('[ImageGen] Error:', err);
            setImageGenError(err?.message || 'Failed to generate image');
            setImageGenState('error');
            setTimeout(() => setImageGenState('idle'), 4000);
        }
    };

    // Set hero image for a card
    const handleSetHeroImage = async (imageIndex: number) => {
        if (!selected) return;

        const currentImageSet = getImageSet(selected);
        if (imageIndex < 0 || imageIndex >= currentImageSet.images.length) return;

        const updatedImageSet = {
            ...currentImageSet,
            heroIndex: imageIndex,
        };

        const heroImage = currentImageSet.images[imageIndex];
        const updatedRecord = {
            ...selected.cardRecord,
            updatedAt: new Date().toISOString(),
            imageSet: updatedImageSet,
            // Update legacy image field to point to new hero
            image: {
                localPath: heroImage?.localPath,
                mimeType: heroImage?.mimeType,
                generatedPrompt: heroImage?.craftedPrompt,
                generatedAt: heroImage?.generatedAt,
            },
        };

        const coreToUse = selected.coreName || selected.cardId;
        if (window.electronAPI?.p2pAppend && coreToUse) {
            try {
                await window.electronAPI.p2pAppend({
                    name: coreToUse,
                    data: JSON.stringify(updatedRecord)
                });
                await refreshCardFromBackend(selected.cardId);
            } catch (err) {
                console.error('[ImageGen] Failed to set hero:', err);
            }
        }
    };

    // Move image in display order
    const handleMoveImage = async (imageIndex: number, direction: 'up' | 'down') => {
        if (!selected) return;

        const currentImageSet = getImageSet(selected);
        const displayOrder = [...currentImageSet.displayOrder];
        const currentPos = displayOrder.indexOf(imageIndex);

        if (currentPos === -1) return;
        const newPos = direction === 'up' ? currentPos - 1 : currentPos + 1;
        if (newPos < 0 || newPos >= displayOrder.length) return;

        // Swap positions
        [displayOrder[currentPos], displayOrder[newPos]] = [displayOrder[newPos], displayOrder[currentPos]];

        const updatedRecord = {
            ...selected.cardRecord,
            updatedAt: new Date().toISOString(),
            imageSet: {
                ...currentImageSet,
                displayOrder,
            },
        };

        const coreToUse = selected.coreName || selected.cardId;
        if (window.electronAPI?.p2pAppend && coreToUse) {
            try {
                await window.electronAPI.p2pAppend({
                    name: coreToUse,
                    data: JSON.stringify(updatedRecord)
                });
                await refreshCardFromBackend(selected.cardId);
            } catch (err) {
                console.error('[ImageGen] Failed to reorder:', err);
            }
        }
    };

    // Check if card has any images
    const cardHasImage = (card: CardIndexEntry): boolean => {
        const imageSet = getImageSet(card);
        return imageSet.images.length > 0 || !!(card.thumbnail || card.mediaLocalPath);
    };

    // Get image count for a card
    const getImageCount = (card: CardIndexEntry): number => {
        return getImageSet(card).images.length;
    };

    // Create looping video from an image
    const handleCreateLoopVideo = async (imgIdx: number) => {
        if (!selected || !window.electronAPI?.createLoopVideoForImage) return;

        const imageSet = getImageSet(selected);
        const img = imageSet.images[imgIdx];
        if (!img) return;

        // Set generating status
        setLoopGenStatus(prev => ({
            ...prev,
            [img.id]: { status: 'generating', message: 'Starting loop generation...' },
        }));

        try {
            // NEW TAXONOMY: If image is a card, use its cardId as parent
            // The loop video's parent should be the IMAGE card, not the source document
            const loopParentCardId = img.isCard && img.cardId ? img.cardId : selected.cardId;

            const result = await window.electronAPI.createLoopVideoForImage({
                parentCardId: loopParentCardId,
                imageId: img.id,
                imagePath: img.localPath,
                originalPrompt: img.craftedPrompt || '',
                cardName: img.isCard ? (img.label || `Image #${img.creationOrder + 1}`) : (selected.name || 'Untitled'),
                imageOrder: img.creationOrder,
                provider: loopVideoProvider,
                workflow: 'cms',
            });

            if (result.success) {
                const now = new Date().toISOString();

                // NEW TAXONOMY: Update the IMAGE card's children array
                if (img.isCard && img.cardId) {
                    try {
                        // Read the image card
                        const imageCardRecords = await window.electronAPI.p2pRead(img.cardId, { reverse: true, limit: 24 });
                        let imageCardLatest: any = {};
                        if (Array.isArray(imageCardRecords)) {
                            // NOTE: p2pRead({ reverse: true }) returns newest-first.
                            for (const r of imageCardRecords) {
                                if (!r || typeof r !== 'string') continue;
                                try {
                                    const parsed = JSON.parse(r);
                                    if (parsed) {
                                        imageCardLatest = parsed;
                                        break;
                                    }
                                } catch { }
                            }
                        }

                        // Update with loop video child
                        const isCardState = imageCardLatest?.type === 'card-state' && imageCardLatest?.card;
                        const baseCard = isCardState ? imageCardLatest.card : imageCardLatest;
                        const updatedBaseCard = {
                            ...(baseCard || {}),
                            children: [
                                ...((baseCard && baseCard.children) || []),
                                {
                                    cardId: result.videoCardId,
                                    type: 'loop-video',
                                    label: 'Loop Video',
                                    createdAt: now,
                                },
                            ],
                            updatedAt: now,
                        };
                        const updatedImageCard = isCardState
                            ? { ...(imageCardLatest || {}), type: 'card-state', card: updatedBaseCard, updatedAt: now }
                            : updatedBaseCard;

                        await window.electronAPI.p2pAppend({
                            name: img.cardId,
                            data: JSON.stringify(updatedImageCard),
                        });
                        console.log('[LoopVideo] Updated Image Card with loop video child');
                    } catch (err) {
                        console.error('[LoopVideo] Failed to update Image Card:', err);
                    }
                }

                // LEGACY: Update the source card's imageSet
                else {
                    const updatedImages = [...imageSet.images];
                    updatedImages[imgIdx] = {
                        ...img,
                        loopVideo: {
                            cardId: result.videoCardId,
                            localPath: result.videoPath,
                            generatedAt: now,
                            status: 'complete' as const,
                        },
                    };

                    const updatedRecord = {
                        ...selected.cardRecord,
                        updatedAt: now,
                        imageSet: {
                            ...imageSet,
                            images: updatedImages,
                        },
                    };

                    // Save to Hypercore
                    const coreToUse = selected.coreName || selected.cardId;
                    if (window.electronAPI?.p2pAppend && coreToUse) {
                        await window.electronAPI.p2pAppend({
                            name: coreToUse,
                            data: JSON.stringify(updatedRecord),
                        });
                    }
                }

                // Reload cards
                await refreshIndexHead(result.videoCardId);
                await refreshCardFromBackend(loopParentCardId);
                if (selected?.cardId) await refreshCardFromBackend(selected.cardId);
                if (result.videoCardId) await refreshCardFromBackend(result.videoCardId);

                setLoopGenStatus(prev => ({
                    ...prev,
                    [img.id]: { status: 'complete', message: 'Loop video created!' },
                }));
            }
        } catch (err: any) {
            console.error('[LoopVideo] Error:', err);
            setLoopGenStatus(prev => ({
                ...prev,
                [img.id]: { status: 'error', message: err?.message || 'Failed to create loop' },
            }));
        }
    };

    // Create loop video directly from an Image Card (new taxonomy)
    const handleCreateLoopVideoFromImageCard = async (imageCard: CardIndexEntry) => {
        if (!window.electronAPI?.createLoopVideoForImage) return;

        const imageId = imageCard.cardId;
        const imagePath = imageCard.cardRecord?.wormhole?.ingest?.originalPath || imageCard.mediaLocalPath || '';
        const imagePrompt = imageCard.cardRecord?.generationPrompt || '';
        const imageName = imageCard.name || imageCard.cardRecord?.title || 'Image';

        if (!imagePath) {
            console.error('[LoopVideo] No image path found for Image Card:', imageId);
            return;
        }

        // Set generating status
        setLoopGenStatus(prev => ({
            ...prev,
            [imageId]: { status: 'generating', message: 'Starting loop generation...' },
        }));

        try {
            const result = await window.electronAPI.createLoopVideoForImage({
                parentCardId: imageId, // Parent is the IMAGE card itself
                imageId: imageId,
                imagePath: imagePath,
                originalPrompt: imagePrompt,
                cardName: imageName,
                imageOrder: imageCard.cardRecord?.generationIndex || 0,
                provider: loopVideoProvider,
                workflow: 'cms',
            });

            if (result.success) {
                const now = new Date().toISOString();

                // Update the Image Card's children array with loop video
                try {
                    const imageCardRecords = await window.electronAPI.p2pRead(imageId, { reverse: true, limit: 24 });
                    let imageCardLatest: any = {};
                    if (Array.isArray(imageCardRecords)) {
                        // NOTE: p2pRead({ reverse: true }) returns newest-first.
                        for (const r of imageCardRecords) {
                            if (!r || typeof r !== 'string') continue;
                            try {
                                const parsed = JSON.parse(r);
                                if (parsed) {
                                    imageCardLatest = parsed;
                                    break;
                                }
                            } catch { }
                        }
                    }

                    const isCardState = imageCardLatest?.type === 'card-state' && imageCardLatest?.card;
                    const baseCard = isCardState ? imageCardLatest.card : imageCardLatest;
                    const updatedBaseCard = {
                        ...(baseCard || {}),
                        children: [
                            ...((baseCard && baseCard.children) || []),
                            {
                                cardId: result.videoCardId,
                                type: 'loop-video',
                                label: 'Loop Video',
                                videoPath: result.videoPath,
                                createdAt: now,
                            },
                        ],
                        updatedAt: now,
                    };
                    const updatedImageCard = isCardState
                        ? { ...(imageCardLatest || {}), type: 'card-state', card: updatedBaseCard, updatedAt: now }
                        : updatedBaseCard;

                    await window.electronAPI.p2pAppend({
                        name: imageId,
                        data: JSON.stringify(updatedImageCard),
                    });
                    console.log('[LoopVideo] Updated Image Card with loop video child');
                } catch (err) {
                    console.error('[LoopVideo] Failed to update Image Card:', err);
                }

                // Reload to show the new video
                await refreshIndexHead(result.videoCardId);
                await refreshCardFromBackend(imageId);
                if (result.videoCardId) await refreshCardFromBackend(result.videoCardId);

                setLoopGenStatus(prev => ({
                    ...prev,
                    [imageId]: { status: 'complete', message: 'Loop video created!' },
                }));
            }
        } catch (err: any) {
            console.error('[LoopVideo] Error creating loop from Image Card:', err);
            setLoopGenStatus(prev => ({
                ...prev,
                [imageId]: { status: 'error', message: err?.message || 'Failed to create loop' },
            }));
        }
    };

    // Navigate to a loop video's card page
    const handleNavigateToLoopVideo = async (loopVideoCardId: string) => {
        console.log('[LoopVideo] Navigating to video card:', loopVideoCardId);

        // First check if already in current cards
        const videoCard = cards.find(c => c.cardId === loopVideoCardId);
        if (videoCard) {
            console.log('[LoopVideo] Found video card in current cards, selecting');
            setSelected(videoCard);
            return;
        }

        // Card not in current list - need to reload and find it
        console.log('[LoopVideo] Video card not in current list, reloading...');

        // Try to load the card directly from its core
        if (window.electronAPI?.p2pRead) {
            try {
                const records = await window.electronAPI.p2pRead(loopVideoCardId, { reverse: true, limit: 24 });
                if (Array.isArray(records) && records.length > 0) {
                    // Parse the most recent record
                    let cardRecord: any = null;
                    for (let i = 0; i < records.length; i += 1) {
                        try {
                            const parsed = JSON.parse(records[i]);
                            if (parsed) {
                                cardRecord = parsed?.type === 'card-state' && parsed?.card ? parsed.card : parsed;
                                break;
                            }
                        } catch { /* skip */ }
                    }

                    if (cardRecord) {
                        console.log('[LoopVideo] Loaded video card record directly:', cardRecord);
                        const videoEntry: CardIndexEntry = {
                            cardId: loopVideoCardId,
                            name: cardRecord.name || 'Loop Video',
                            createdAt: cardRecord.createdAt || new Date().toISOString(),
                            mediaKind: cardRecord.mediaKind || 'video',
                            mediaLocalPath: cardRecord.mediaLocalPath,
                            coreName: loopVideoCardId,
                            parentCardId: cardRecord.parentCardId,
                            cardRecord: cardRecord,
                            raw: cardRecord,
                        };
                        setSelected(videoEntry);
                        return;
                    }
                }
            } catch (err) {
                console.error('[LoopVideo] Failed to load video card directly:', err);
            }
        }

        // Fallback: reload all cards with preference
        loadCards(loopVideoCardId);
    };

    // Drag Handlers
    const handleDragStart = (e: React.DragEvent, card: CardIndexEntry) => {
        setDraggedCard(card);
        e.dataTransfer.setData('text/plain', card.cardId);
        // Include full card data for cross-component drops (e.g., to Veo frame slots, Pet Portal)
        e.dataTransfer.setData('application/json', JSON.stringify({
            cardId: card.cardId,
            name: card.name,
            mediaKind: card.mediaKind,
            mediaLocalPath: card.mediaLocalPath,
            thumbnail: card.thumbnail || getCardThumbnail(card),
            coreName: card.coreName,
            createdAt: card.createdAt,
            tier: card.tier || calculateCardQuality(card).tierNumber,
            type: 'card-transfer'
        }));

        if (card.mediaKind === 'pet') {
            const record: any = card.cardRecord || {};
            const fallbackPetCard: any = {
                type: 'pet',
                id: card.cardId,
                coreName: card.coreName,
                name: card.name || record.name || 'Unknown Pet',
                species: record.species || 'custom',
                color: record.color || 'black',
                thumbnail: card.thumbnail || record.thumbnail || '',
                animations: record.animations || { idle: '' },
                behavior: record.behavior || { speed: 1, scale: 1, restFrequency: 0.3, playfulness: 0.5 },
                location: record.location || { zone: 'library', enteredAt: Date.now() },
                createdAt: record.createdAt || Date.now(),
                updatedAt: record.updatedAt || Date.now(),
                version: record.version || 1,
                capabilities: record.capabilities,
                activeCapabilityId: record.activeCapabilityId,
                agentStateAnimations: record.agentStateAnimations,
            };

            const petDragPayload = JSON.stringify({
                type: 'pet-card',
                petId: card.cardId,
                coreName: card.coreName,
                sourceZone: 'library',
                petCard: record && record.type === 'pet' ? record : fallbackPetCard,
            });

            e.dataTransfer.setData('application/x-pet-card', petDragPayload);
            e.dataTransfer.setData('text/plain', petDragPayload);
        }
        e.dataTransfer.effectAllowed = 'copyMove';
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault(); // Necessary to allow dropping
        e.dataTransfer.dropEffect = 'move';
        setIsOverDropZone(true);
    };

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        setIsOverDropZone(false);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsOverDropZone(false);
        if (draggedCard) {
            setActiveWorkspaceCard(draggedCard);
            setDraggedCard(null);
        }
    };

    const handleWorkspaceSave = async (newContent: string) => {
        if (!activeWorkspaceCard || !window.electronAPI?.p2pAppend || !window.electronAPI?.p2pRead) return;

        try {
            const cardId = activeWorkspaceCard.cardId;
            const coreName = activeWorkspaceCard.coreName || cardId;
            const nowIso = new Date().toISOString();

            const records = await window.electronAPI.p2pRead(coreName, { reverse: true, limit: 48 });

            let latestWrapper: any = null;
            let latestCard: any = null;
            let wrapperKind: 'card-state' | 'card' | 'raw' = 'raw';
            for (let i = 0; i < records.length; i += 1) {
                const raw = records[i];
                if (!raw || typeof raw !== 'string') continue;
                try {
                    const parsed = JSON.parse(raw);
                    if (parsed?.type === 'card-state' && parsed?.card) {
                        latestWrapper = parsed;
                        latestCard = parsed.card;
                        wrapperKind = 'card-state';
                        break;
                    }
                    if (parsed?.type === 'card') {
                        latestWrapper = parsed;
                        latestCard = parsed;
                        wrapperKind = 'card';
                        break;
                    }
                    if (parsed?.cardId || parsed?.id) {
                        latestWrapper = parsed;
                        latestCard = parsed;
                        wrapperKind = 'raw';
                        break;
                    }
                } catch {
                }
            }

            const base = latestCard && typeof latestCard === 'object' ? latestCard : {};
            const updatedCard: any = {
                ...base,
                text: newContent,
                updatedAt: nowIso,
            };

            if (typeof base?.content !== 'undefined') {
                updatedCard.content = newContent;
            }

            if (typeof base?.messageContent !== 'undefined') {
                updatedCard.messageContent = newContent;
            }

            const nextAppendRecord = wrapperKind === 'card-state'
                ? {
                    ...(latestWrapper && typeof latestWrapper === 'object' ? latestWrapper : {}),
                    type: 'card-state',
                    card: updatedCard,
                    updatedAt: nowIso,
                }
                : updatedCard;

            await window.electronAPI.p2pAppend({
                name: coreName,
                data: JSON.stringify(nextAppendRecord),
            });

            await window.electronAPI.p2pAppend({
                name: CARD_LIBRARY_CORE_NAME,
                data: JSON.stringify({
                    type: 'card-index',
                    cardId,
                    name: activeWorkspaceCard.name,
                    createdAt: activeWorkspaceCard.createdAt,
                    updatedAt: nowIso,
                    coreName,
                    coreKey: activeWorkspaceCard.coreKey,
                    coreDiscoveryKey: activeWorkspaceCard.coreDiscoveryKey,
                    thumbnail: activeWorkspaceCard.thumbnail,
                    mediaKind: activeWorkspaceCard.mediaKind,
                    mediaLocalPath: activeWorkspaceCard.mediaLocalPath,
                    mediaRemoteUrl: activeWorkspaceCard.mediaRemoteUrl,
                    tier: activeWorkspaceCard.tier,
                    cardType: activeWorkspaceCard.cardType,
                    parentCardId: activeWorkspaceCard.parentCardId,
                    memberOfSets: activeWorkspaceCard.memberOfSets,
                }),
            });

            try {
                const refreshed = await window.electronAPI.p2pRead(coreName, { reverse: true, limit: 48 });
                let latest: any = null;
                for (let i = 0; i < refreshed.length; i += 1) {
                    const raw = refreshed[i];
                    if (!raw || typeof raw !== 'string') continue;
                    try {
                        const parsed = JSON.parse(raw);
                        if (parsed?.type === 'card-state' && parsed?.card) {
                            latest = parsed.card;
                            break;
                        }
                        if (parsed?.type === 'card') {
                            latest = parsed;
                            break;
                        }
                    } catch {
                    }
                }
                setActiveWorkspaceCard(prev => prev ? ({ ...prev, cardRecord: latest || prev.cardRecord }) : null);
            } catch {
            }

            await refreshIndexHead(cardId);
            await refreshCardFromBackend(cardId);
        } catch (e) {
            console.error("Failed to save workspace changes", e);
        }
    };

    // If Workspace is active, show it instead of the grid
    if (activeWorkspaceCard) {
        // Construct a 'card' object compatible with CardWorkspace
        // We need to map CardIndexEntry + CardRecord to what CardWorkspace expects



        const textContent = findTextContent(activeWorkspaceCard.cardRecord, activeWorkspaceCard.raw);

        const workspaceCard = {
            id: activeWorkspaceCard.cardId,
            type: (activeWorkspaceCard.mediaKind === 'image' || activeWorkspaceCard.mediaKind === 'video' || activeWorkspaceCard.mediaKind === 'audio')
                ? activeWorkspaceCard.mediaKind
                : 'text',
            timestamp: new Date(activeWorkspaceCard.createdAt).getTime(),
            data: {
                title: activeWorkspaceCard.name,
                text: textContent,
                url: activeWorkspaceCard.mediaRemoteUrl || toFileUrl(activeWorkspaceCard.mediaLocalPath),
                imageUrl: activeWorkspaceCard.mediaRemoteUrl || toFileUrl(activeWorkspaceCard.mediaLocalPath),
                tags: activeWorkspaceCard.cardRecord?.tags || [],
                isSpriteSeed: activeWorkspaceCard.cardRecord?.isSpriteSeed,
                localPath: activeWorkspaceCard.mediaLocalPath,
                generatedPrompt: activeWorkspaceCard.cardRecord?.sourceImage?.craftedPrompt || activeWorkspaceCard.cardRecord?.generatedPrompt
            },
            coreName: activeWorkspaceCard.coreName || activeWorkspaceCard.cardId
        };

        return (
            <PageContainer>
                <div className="w-full h-full max-w-[1800px] mx-auto p-6">
                    <CardWorkspace
                        card={workspaceCard}
                        onClose={() => setActiveWorkspaceCard(null)}
                        onSave={handleWorkspaceSave}
                        onUpdate={async () => {
                            if (window.electronAPI?.p2pRead) {
                                const coreName = activeWorkspaceCard.coreName || activeWorkspaceCard.cardId;
                                try {
                                    const records = await window.electronAPI.p2pRead(coreName, { reverse: true, limit: 48 });
                                    let latest: any = {};
                                    for (const r of records) {
                                        try {
                                            const p = JSON.parse(r);
                                            if (p?.type === 'card-state' && p?.card) {
                                                latest = p.card;
                                                break;
                                            }
                                            if (p?.type === 'card') {
                                                latest = p;
                                                break;
                                            }
                                        } catch { }
                                    }
                                    setActiveWorkspaceCard(prev => prev ? ({ ...prev, cardRecord: latest }) : null);
                                    await refreshIndexHead(activeWorkspaceCard.cardId);
                                    await refreshCardFromBackend(activeWorkspaceCard.cardId);
                                } catch (e) { console.error("Failed to refresh workspace card", e); }
                            }
                        }}
                    />
                </div>
            </PageContainer>
        );
    }

    return (
        <>
            <div className="flex flex-col h-full bg-gray-900 text-white overflow-hidden">
                {/* Status Header Bar */}
                <div className="flex-none px-6 py-3 bg-gray-900/80 backdrop-blur border-b border-gray-700 flex items-center justify-between z-10">
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded bg-purple-500/10 flex items-center justify-center border border-purple-500/30">
                                <rux-icon icon="photo-library" size="small" className="text-purple-400"></rux-icon>
                            </div>
                            <div className="flex flex-col">
                                <h2 className="text-sm font-bold text-white tracking-widest uppercase leading-none">Card Library</h2>
                                <span className="text-[10px] text-purple-400/80 font-mono tracking-wider">MEMORY CORE</span>
                            </div>
                        </div>

                        <div className="h-6 w-px bg-gray-700 mx-2"></div>

                        <div className="flex items-center gap-2">
                            <rux-status status={loading ? 'caution' : 'standby'} className="mt-1"></rux-status>
                            <span className="text-xs text-gray-400 font-mono uppercase">
                                {loading ? 'Syncing...' : `${cards.length} Cards`}
                            </span>
                        </div>
                        <div
                            className={`hidden lg:flex items-center gap-2 rounded border px-2 py-1 text-[10px] font-mono uppercase ${
                                libraryUxState.tone === 'error'
                                    ? 'border-red-700 bg-red-950/30 text-red-200'
                                    : libraryUxState.tone === 'degraded' || libraryUxState.tone === 'offline'
                                      ? 'border-amber-700 bg-amber-950/20 text-amber-200'
                                      : 'border-gray-700 bg-gray-950/50 text-gray-400'
                            }`}
                            title={`${libraryUxState.detail}${backendMeta.asOfWatermark != null ? ` · as-of ${backendMeta.asOfWatermark}/${backendMeta.originWatermark ?? '?'}` : ''}${backendMeta.staleAsOf ? ` · stale snapshot ${backendMeta.staleAsOf}` : ''}`}
                        >
                            <span>{libraryUxState.label}</span>
                            <span className="text-cyan-300">{backendMeta.searchBackend || 'local'}</span>
                            <span className={backendMeta.truthState === 'overwind-acknowledged' ? 'text-emerald-300' : 'text-amber-300'}>{backendMeta.truthState || 'local-stale'}</span>
                            {backendPreference !== 'auto' && <span className="text-amber-300">{backendPreference}</span>}
                            <span>{backendMeta.cacheState || 'warm'}</span>
                            {typeof backendMeta.latencyMs === 'number' && (
                                <span>{Math.round(backendMeta.latencyMs)}ms</span>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <div className="relative group">
                            <div className="absolute -inset-0.5 bg-gradient-to-r from-purple-500 to-blue-500 rounded-lg blur opacity-20 group-hover:opacity-40 transition duration-200"></div>
                            <rux-input
                                type="text"
                                value={search}
                                onInput={(e: any) => setSearch(e.target.value)}
                                placeholder="Search cards..."
                                className="relative min-w-[200px]"
                            >
                                <rux-icon slot="prefix" icon="search" size="small"></rux-icon>
                            </rux-input>
                        </div>
                        <rux-button
                            onClick={() => setShowFilters(!showFilters)}
	                            icon="filter-list"
	                            secondary
	                            size="small"
	                            className={hasActiveLibraryFilters ? 'ring-2 ring-purple-500' : ''}
	                        >
	                            Filter
                        </rux-button>
                        <rux-button
                            onClick={() => loadCards(selected?.cardId || null)}
                            disabled={loading}
                            icon="refresh"
                            secondary
                            size="small"
                        >
                            Sync
                        </rux-button>
                        <rux-button
                            onClick={async () => {
                                if (!window.electronAPI?.pipelineRecoverCards) return;
                                try {
                                    setLoading(true);

                                    try {
                                        const stats = await window.electronAPI.getSystemStats?.();
                                        console.log('[Recover] SystemStats', stats);
                                    } catch (e) {
                                        console.log('[Recover] SystemStats unavailable', e);
                                    }

                                    // Run orphaned card recovery
                                    const result = await window.electronAPI.pipelineRecoverCards();
                                    console.log('[Recovery]', result);

                                    // Also run parent repair for Hell Week cards
                                    let repairResult = { repaired: 0, errors: [] };
                                    if (window.electronAPI?.repairHellWeekParents) {
                                        repairResult = await window.electronAPI.repairHellWeekParents();
                                        console.log('[Repair]', repairResult);
                                    }

                                    if (window.electronAPI?.persistenceRebuildCardLibraryIndex) {
                                        const rebuild = await window.electronAPI.persistenceRebuildCardLibraryIndex();
                                        console.log('[Recover] RebuildCardLibraryIndex', rebuild);
                                    }

                                    await loadCards();

                                    // Show result message
                                    const msg = `Recovered ${result.recovered} cards. Fixed ${repairResult.repaired} parent relationships.`;
                                    console.log(msg);
                                } catch (err) {
                                    console.error('Recovery failed:', err);
                                } finally {
                                    setLoading(false);
                                }
                            }}
                            disabled={loading}
                            icon="history"
                            secondary
                            size="small"
                            title="Recover orphaned cards and fix parent relationships"
                        >
                            Recover
                        </rux-button>
                        <rux-button
                            onClick={() => openNexus(selected?.cardId || null)}
                            disabled={cards.length === 0}
                            icon="view-in-ar"
                            size="small"
                            className="bg-purple-500/20 hover:bg-purple-500/30 border-purple-500/50"
                        >
                            3D Nexus
                        </rux-button>
                    </div>
                </div>

                {/* Active Set Filter Indicator */}
                {activeSet && (
                    <div className="flex-none px-6 py-2 bg-gradient-to-r from-purple-900/30 to-cyan-900/30 border-b border-purple-700/50 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <rux-icon icon="folder-special" size="small" className="text-purple-400"></rux-icon>
                            <div>
                                <span className="text-xs text-purple-400 uppercase font-bold">Viewing Set:</span>
                                <span className="ml-2 text-sm text-white font-medium">{activeSet.name}</span>
                            </div>
                            <span className="text-xs text-gray-500">
                                ({activeSetCardIds.length} cards{activeSetCardIds.length !== filteredCards.length ? `, showing ${filteredCards.length}` : ''})
                            </span>
                        </div>
                        <rux-button
                            size="small"
                            secondary
                            icon="close"
                            onClick={clearSetFilter}
                        >
                            Clear Filter
                        </rux-button>
                    </div>
                )}

                {/* Card Sets Selector (when no set active) */}
                {!activeSet && cardSets.length > 0 && (
                    <div className="flex-none px-6 py-2 bg-gray-800/30 border-b border-gray-700/50">
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                            <span className="text-xs text-gray-500 uppercase font-mono flex-shrink-0">Sets:</span>
                            {cardSets.slice(0, 5).map((set, i) => (
                                <button
                                    key={`${set.setId || set.mergedSetId || 'set'}:${(set as any)?.createdAt || ''}:${i}`}
                                    onClick={() => {
                                        const id = set.setId || set.mergedSetId;
                                        setActiveSetId(id);
                                        setSearchParams({ setId: id });
                                    }}
                                    className="flex-shrink-0 px-3 py-1 bg-gray-800 hover:bg-gray-700 border border-gray-700 hover:border-purple-500/50 rounded text-xs text-gray-300 hover:text-white transition-all flex items-center gap-2"
                                >
                                    <rux-icon icon={set.type === 'merged-set' ? 'folder' : 'style'} size="extra-small"></rux-icon>
                                    <span className="max-w-[120px] truncate">{set.name}</span>
                                    <span className="text-gray-500">{set.cardCount || set.cardIds?.length || '?'}</span>
                                </button>
                            ))}
                            {cardSets.length > 5 && (
                                <span className="text-xs text-gray-500">+{cardSets.length - 5} more</span>
                            )}
                        </div>
                    </div>
                )}

                {/* Filter & Sort Panel */}
                {showFilters && (
                    <div className="flex-none px-6 py-3 bg-gray-800/50 border-b border-gray-700/50 flex flex-wrap items-center gap-4">
                        {/* Sort By */}
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">Sort:</span>
                            <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value as any)}
                                className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-gray-300 focus:border-purple-500 focus:outline-none"
                                title="Sort order"
                            >
                                <option value="newest">Newest First</option>
                                <option value="oldest">Oldest First</option>
                                <option value="quality-high">Quality ↓</option>
                                <option value="quality-low">Quality ↑</option>
                                <option value="name-az">Name A-Z</option>
                                <option value="name-za">Name Z-A</option>
                            </select>
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">View:</span>
                            <select
                                value={representationMode}
                                onChange={(e) => setRepresentationMode(e.target.value as 'all' | 'cards-only')}
                                className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-gray-300 focus:border-purple-500 focus:outline-none"
                                title="Representation filter"
                            >
                                <option value="all">All Entries</option>
                                <option value="cards-only">Consolidated Cards</option>
                            </select>
                        </div>

	                        <div className="h-4 w-px bg-gray-700"></div>

	                        <div className="flex items-center gap-2">
	                            <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">Profile:</span>
	                            <div className="flex overflow-hidden rounded border border-gray-700 bg-gray-900">
	                                {[
	                                    { value: 'complete' as CardContentProfile, label: 'Complete' },
	                                    { value: 'all' as CardContentProfile, label: 'All' },
	                                ].map((profile) => (
	                                    <button
	                                        key={profile.value}
	                                        type="button"
	                                        onClick={() => setContentProfile(profile.value)}
	                                        className={`px-2.5 py-1 text-[10px] font-bold uppercase transition-all ${contentProfile === profile.value
	                                            ? 'bg-cyan-500/20 text-cyan-300'
	                                            : 'text-gray-500 hover:text-gray-300'
	                                            }`}
	                                    >
	                                        {profile.label}
	                                    </button>
	                                ))}
	                            </div>
	                        </div>

	                        <div className="h-4 w-px bg-gray-700"></div>

	                        {/* Tier Filter */}
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">Tier:</span>
                            <div className="flex gap-1">
                                {[
                                    { value: 'common' as CardQualityTier, label: 'Common', activeClass: 'bg-gray-500/30 text-gray-400 ring-1 ring-gray-500' },
                                    { value: 'uncommon' as CardQualityTier, label: 'Uncommon', activeClass: 'bg-emerald-500/30 text-emerald-400 ring-1 ring-emerald-500' },
                                    { value: 'rare' as CardQualityTier, label: 'Rare', activeClass: 'bg-blue-500/30 text-blue-400 ring-1 ring-blue-500' },
                                    { value: 'epic' as CardQualityTier, label: 'Epic', activeClass: 'bg-purple-500/30 text-purple-400 ring-1 ring-purple-500' },
                                    { value: 'legendary' as CardQualityTier, label: 'Legendary', activeClass: 'bg-orange-500/30 text-orange-400 ring-1 ring-orange-500' },
                                    { value: 'mythic' as CardQualityTier, label: 'Mythic', activeClass: 'bg-rose-500/30 text-rose-400 ring-1 ring-rose-500' },
                                ].map(tier => (
                                    <button
                                        key={tier.value}
                                        onClick={() => {
                                            setFilterTiers(prev =>
                                                prev.includes(tier.value)
                                                    ? prev.filter(t => t !== tier.value)
                                                    : [...prev, tier.value]
                                            );
                                        }}
                                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition-all ${filterTiers.includes(tier.value)
                                            ? tier.activeClass
                                            : 'bg-gray-800 text-gray-500 hover:text-gray-300'
                                            }`}
                                        data-tooltip={`${tier.label} (${tierStats[tier.value]} cards)`}
                                        data-tooltip-tier={tier.value}
                                    >
                                        {getTierBadge(tier.value)} <span className="opacity-60">{tierStats[tier.value]}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="h-4 w-px bg-gray-700"></div>

                        {/* Type Filter */}
                        <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">Type:</span>
                            <div className="flex gap-1">
                                {getAllCardTypes().map(type => (
                                    <button
                                        key={type.value}
                                        onClick={() => {
                                            setFilterTypes(prev =>
                                                prev.includes(type.value)
                                                    ? prev.filter(t => t !== type.value)
                                                    : [...prev, type.value]
                                            );
                                        }}
                                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase transition-all flex items-center gap-1 ${filterTypes.includes(type.value)
                                            ? 'bg-purple-500/30 text-purple-400 ring-1 ring-purple-500'
                                            : 'bg-gray-800 text-gray-500 hover:text-gray-300'
                                            }`}
                                        data-tooltip={type.label}
                                    >
                                        <rux-icon icon={type.icon} size="extra-small"></rux-icon>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="h-4 w-px bg-gray-700"></div>

                        <div className="flex items-center gap-2">
                            <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">Group:</span>
                            <div className="flex overflow-hidden rounded border border-gray-700 bg-gray-900">
                                {groupModeOptions.map((mode) => (
                                    <button
                                        key={mode.value}
                                        type="button"
                                        onClick={() => setGroupBy(mode.value as CardLibraryGroupMode)}
                                        className={`px-2 py-1 text-[10px] font-bold uppercase transition-all ${groupBy === mode.value
                                            ? 'bg-purple-500/25 text-purple-200'
                                            : 'text-gray-500 hover:text-gray-300'
                                            }`}
                                    >
                                        {mode.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={saveCurrentFacetView}
                                className="px-2 py-1 rounded border border-cyan-700/50 bg-cyan-950/30 text-[10px] font-bold uppercase tracking-wider text-cyan-300 hover:bg-cyan-900/40"
                            >
                                Save View
                            </button>
                            {savedFacetViews.slice(0, 3).map((view) => (
                                <button
                                    key={view.id}
                                    type="button"
                                    onClick={() => applySavedFacetView(view)}
                                    className="max-w-[110px] truncate px-2 py-1 rounded border border-gray-700 bg-gray-900 text-[10px] text-gray-300 hover:border-cyan-600"
                                    title={view.label}
                                >
                                    {view.label}
                                </button>
                            ))}
                        </div>

                        {facetSections.map((section) => {
                            const buckets = (section.buckets || []).slice(0, 8);
                            if (buckets.length === 0) return null;
                            return (
                                <div key={section.key} className="flex items-center gap-2 min-w-0">
                                    <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">{section.label}:</span>
                                    <div className="flex gap-1 flex-wrap">
                                        {buckets.map((bucket: any) => {
                                            const value = bucket.label || bucket.id;
                                            const active = (masterFilters[section.key] || []).some((item) => item.toLowerCase() === String(value).toLowerCase());
                                            return (
                                                <button
                                                    key={`${section.key}:${bucket.id || value}`}
                                                    type="button"
                                                    onClick={() => toggleMasterFilter(section.key, value)}
                                                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${active
                                                        ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-500/60'
                                                        : 'bg-gray-900 text-gray-500 hover:text-gray-200 border border-gray-800'
                                                        }`}
                                                    title={`${section.label}: ${value}`}
                                                >
                                                    <span className="max-w-[120px] truncate inline-block align-bottom">{value}</span>
                                                    <span className="ml-1 opacity-60">{bucket.count}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}

                        {groupBuckets.length > 0 && (
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">Buckets:</span>
                                <div className="flex gap-1 flex-wrap">
                                    {groupBuckets.slice(0, 8).map((bucket: any) => (
                                        <span
                                            key={bucket.id}
                                            className="px-2 py-0.5 rounded border border-purple-700/40 bg-purple-950/30 text-[10px] text-purple-200"
                                        >
                                            <span className="max-w-[140px] truncate inline-block align-bottom">{bucket.label}</span>
                                            <span className="ml-1 opacity-60">{bucket.count}</span>
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {activeMasterChips.length > 0 && (
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">Active:</span>
                                <div className="flex gap-1 flex-wrap">
                                    {activeMasterChips.map((chip) => (
                                        <button
                                            key={`${chip.key}:${chip.value}`}
                                            type="button"
                                            onClick={() => toggleMasterFilter(chip.key, chip.value)}
                                            className="px-2 py-0.5 rounded bg-cyan-500/15 text-[10px] text-cyan-200 hover:bg-cyan-500/25"
                                            title={`Remove ${chip.value}`}
                                        >
                                            {chip.value} x
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Clear Filters */}
	                        {(filterTiers.length > 0 || filterTypes.length > 0 || contentProfile !== DEFAULT_CONTENT_PROFILE || activeMasterFilterCount > 0 || groupBy !== 'none') && (
	                            <>
	                                <div className="h-4 w-px bg-gray-700"></div>
	                                <button
	                                    onClick={() => {
	                                        setFilterTiers([]);
	                                        setFilterTypes([]);
	                                        setContentProfile(DEFAULT_CONTENT_PROFILE);
	                                        setMasterFilters(emptyMasterFilters());
	                                        setGroupBy('none');
	                                    }}
                                    className="text-[10px] uppercase tracking-wider text-red-400 hover:text-red-300 font-bold"
                                >
                                    Clear Filters
                                </button>
                            </>
                        )}

                        {/* Results Count */}
                        <div className="ml-auto text-[10px] text-gray-500 font-mono">
                            Showing {filteredCards.length} of {cards.length}
                        </div>
                    </div>
                )}

                <div className="flex flex-col flex-1 min-h-[70vh] overflow-auto p-6 custom-scrollbar">
                    <style>{`
                .card-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
                    gap: 1rem;
                }
                .glass-overlay {
                    background: rgba(15, 23, 42, 0.95);
                    backdrop-filter: blur(16px);
                }
                .custom-scrollbar::-webkit-scrollbar {
                    width: 6px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: rgba(0, 0, 0, 0.2);
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: rgba(255, 255, 255, 0.1);
                    border-radius: 3px;
                }

                @keyframes pulse-border {
                    0% { border-color: rgba(34, 211, 238, 0.3); box-shadow: 0 0 0 rgba(34, 211, 238, 0); }
                    50% { border-color: rgba(34, 211, 238, 0.8); box-shadow: 0 0 20px rgba(34, 211, 238, 0.3); }
                    100% { border-color: rgba(34, 211, 238, 0.3); box-shadow: 0 0 0 rgba(34, 211, 238, 0); }
                }
                .drop-zone-active {
                    animation: pulse-border 2s infinite;
                }
            `}</style>

                    <div className="w-full text-white h-full flex flex-col min-h-0 max-w-[1800px] mx-auto relative">
                        {error && (
                            <div className="mb-6 p-4 bg-red-900/20 border border-red-500/30 rounded-lg flex flex-col gap-3 text-red-300 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex items-start gap-3">
                                    <rux-icon icon="warning" size="small"></rux-icon>
                                    <div>
                                        <div className="font-mono text-sm font-bold uppercase tracking-wider">{libraryUxState.label}</div>
                                        <div className="mt-1 max-w-3xl text-xs text-red-200/80">{libraryUxState.detail}</div>
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {libraryUxState.actions.map((action) => (
                                        <button
                                            key={action}
                                            type="button"
                                            onClick={() => void runLibraryUxAction(action)}
                                            disabled={loading && action !== 'openDiagnostics'}
                                            className="rounded border border-red-500/40 bg-red-950/40 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-red-100 transition-colors hover:bg-red-900/50 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            {CARD_LIBRARY_UX_ACTION_LABELS[action]}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {!error && cards.length > 0 && (libraryUxState.tone === 'degraded' || libraryUxState.tone === 'offline') && (
                            <div className="mb-4 rounded border border-amber-700/50 bg-amber-950/20 px-4 py-3 text-amber-100">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="flex items-start gap-3">
                                        <rux-icon icon="warning" size="small" className="text-amber-300"></rux-icon>
                                        <div>
                                            <div className="font-mono text-xs font-bold uppercase tracking-wider">{libraryUxState.label}</div>
                                            <div className="mt-1 text-xs text-amber-100/75">{libraryUxState.detail}</div>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {libraryUxState.actions.map((action) => (
                                            <button
                                                key={action}
                                                type="button"
                                                onClick={() => void runLibraryUxAction(action)}
                                                disabled={loading && action !== 'openDiagnostics'}
                                                className="rounded border border-amber-600/40 bg-amber-950/40 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-100 transition-colors hover:bg-amber-900/40 disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                                {CARD_LIBRARY_UX_ACTION_LABELS[action]}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}

                        {loading && cards.length === 0 && (
                            <div className="flex-1 overflow-hidden pb-10">
                                {/* Loading status */}
                                <div className="flex items-center justify-center gap-3 py-4">
                                    <rux-progress type="circular" className="w-4 h-4"></rux-progress>
                                    <span className="font-mono text-sm text-cyan-400 animate-pulse">INITIALIZING MEMORY MATRIX...</span>
                                </div>
                                {/* Skeleton Grid */}
                                <div className="card-grid">
                                    {Array.from({ length: 12 }).map((_, i) => (
                                        <div
                                            key={i}
                                            className="card-skeleton rounded-lg aspect-[3/4]"
                                        >
                                            {/* Card shape placeholder */}
                                            <div className="h-full flex flex-col">
                                                <div className="flex-1 bg-gray-800/50"></div>
                                                <div className="p-2 space-y-2">
                                                    <div className="h-2 bg-gray-700/50 rounded w-3/4"></div>
                                                    <div className="h-2 bg-gray-700/50 rounded w-1/2"></div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {!loading && cards.length === 0 && !error && (
                            <div className="flex-1 flex flex-col items-center justify-center text-gray-500 gap-4">
                                <rux-icon icon="sd-card-alert" size="large" className="opacity-20"></rux-icon>
                                <div className="text-center">
                                    <div className="text-lg font-medium text-gray-300">{libraryUxState.label}</div>
                                    <div className="text-sm text-gray-500 mt-1">
                                        {libraryUxState.detail}
                                    </div>
                                </div>
                                {libraryUxState.actions.length > 0 && (
                                    <div className="flex flex-wrap items-center justify-center gap-2">
                                        {libraryUxState.actions.map((action) => (
                                            <button
                                                key={action}
                                                type="button"
                                                onClick={() => void runLibraryUxAction(action)}
                                                disabled={loading && action !== 'openDiagnostics'}
                                                className="rounded border border-gray-700 bg-gray-900/80 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-300 transition-colors hover:border-cyan-600 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                                {CARD_LIBRARY_UX_ACTION_LABELS[action]}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {USE_PAGINATION && (
                            <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-gray-200">
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={goPrev}
                                        disabled={!canGoPrev}
                                        className={`px-3 py-1 rounded border border-gray-700 bg-gray-800/70 hover:bg-gray-700 transition-colors ${!canGoPrev ? 'opacity-40 cursor-not-allowed' : ''}`}
                                        title="Previous page (←)"
                                    >
                                        ← Prev
                                    </button>
                                    <button
                                        onClick={goNext}
                                        disabled={!canGoNext}
                                        className={`px-3 py-1 rounded border border-gray-700 bg-gray-800/70 hover:bg-gray-700 transition-colors ${!canGoNext ? 'opacity-40 cursor-not-allowed' : ''}`}
                                        title="Next page (→)"
                                    >
                                        Next →
                                    </button>
                                </div>

                                <div className="h-4 w-px bg-gray-700"></div>

                                <div className="flex items-center gap-2 text-xs text-gray-400">
                                    <span>Page</span>
                                    <span className="font-mono text-gray-200">{pageNumber ?? '—'}</span>
                                    {pageCount ? (
                                        <span className="text-gray-500">/ {pageCount}</span>
                                    ) : (
                                        <span className="text-gray-500">/ ?</span>
                                    )}
                                </div>

                                <div className="flex items-center gap-2 text-xs text-gray-400">
                                    <span>Showing</span>
                                    <span className="font-mono text-gray-200">
                                        {showingA}–{showingB}
                                    </span>
                                    {typeof totalLength === 'number' ? (
                                        <span className="text-gray-500">of {totalLength}</span>
                                    ) : (
                                        <span className="text-gray-500">of ?</span>
                                    )}
                                </div>

                                <div className="h-4 w-px bg-gray-700"></div>

                                <label className="flex items-center gap-2 text-xs text-gray-400">
                                    <span>Page size:</span>
                                    <select
                                        value={pageSize}
                                        onChange={(e) => handlePageSizeChange(Number(e.target.value))}
                                        className="bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-gray-200 focus:border-purple-500 focus:outline-none"
                                        title="Page size"
                                        disabled={isFetchingPage}
                                    >
                                        {[30, 60, 120, 240].map((size) => (
                                            <option key={size} value={size}>{size}</option>
                                        ))}
                                    </select>
                                </label>

                                {isFetchingPage && (
                                    <div className="flex items-center gap-2 text-xs text-cyan-300">
                                        <rux-progress type="circular" className="w-4 h-4"></rux-progress>
                                        <span className="font-mono">Loading page…</span>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Pagination path (phase A) */}
                        {USE_PAGINATION && displayCards.length > 0 && (
	                            <VirtualCardGrid
	                                key={`pagination-${pageCursor}-${pageSize}`}
	                                cards={displayCards}
	                                onCardClick={(card, e) => handleCardClick(card, e)}
	                                getPortalColorMode={(card) => (card?.provider === 'revid' ? 'red' : 'blue')}
	                                selectedCardId={selected?.cardId}
	                                className="flex-1 min-h-0 h-full pb-10"
	                                cardHeight={gridCardHeight}
	                                isFetchingMore={isFetchingPage}
	                                renderCard={(card) => {
                                    const quality = calculateCardQuality(card);
                                    const isSetCard = card.cardType === 'set';
                                    const isMergedSet = card.cardType === 'merged-set';
                                    const containedCount = card.containedCardCount || card.containedCards?.length || 0;
                                    return (
                                        <CardContent
                                            card={card}
                                            quality={quality}
                                            isSetCard={isSetCard}
                                            isMergedSet={isMergedSet}
                                            containedCount={containedCount}
                                            renderThumbnail={renderThumbnail}
                                            lineageMap={lineageMap}
                                        />
                                    );
                                }}
                            />
                        )}

                        {/* Progressive Loading Grid (existing path) */}
                        {!USE_PAGINATION && USE_PROGRESSIVE_LOADING && filteredCards.length > 0 && (
                            <VirtualCardGrid
                                cards={filteredCards}
                                onCardClick={(card, e) => handleCardClick(card, e)}
                                getPortalColorMode={(card) => (card?.provider === 'revid' ? 'red' : 'blue')}
                                selectedCardId={selected?.cardId}
                                className="flex-1 min-h-0 h-full pb-10"
                                cardHeight={gridCardHeight}
                                onRequestMore={requestMoreCards}
                                isFetchingMore={isFetchingMore}
                                hasMore={indexHasMore}
                                renderCard={(card) => {
                                    const quality = calculateCardQuality(card);
                                    const isSetCard = card.cardType === 'set';
                                    const isMergedSet = card.cardType === 'merged-set';
                                    const containedCount = card.containedCardCount || card.containedCards?.length || 0;
                                    return (
                                        <CardContent
                                            card={card}
                                            quality={quality}
                                            isSetCard={isSetCard}
                                            isMergedSet={isMergedSet}
                                            containedCount={containedCount}
                                            renderThumbnail={renderThumbnail}
                                            lineageMap={lineageMap}
                                        />
                                    );
                                }}
                            />
                        )}

                        {/* Legacy Grid (fallback when progressive loading disabled) */}
                        {!USE_PROGRESSIVE_LOADING && (
                            <div className="flex-1 overflow-y-auto custom-scrollbar pb-10 relative" ref={cardGridRef}>
                                <div className="card-grid pb-32">
                                    {filteredCards.map((card) => {
                                        const quality = calculateCardQuality(card);
                                        const isSetCard = card.cardType === 'set';
                                        const isMergedSet = card.cardType === 'merged-set';
                                        const containedCount = card.containedCardCount || card.containedCards?.length || 0;

                                        // Set Cards get special styling
                                        const setCardClasses = isSetCard
                                            ? 'border-amber-500/60 shadow-[0_0_20px_rgba(245,158,11,0.3)] ring-1 ring-amber-400/30'
                                            : isMergedSet
                                                ? 'border-violet-500/60 shadow-[0_0_20px_rgba(139,92,246,0.3)] ring-1 ring-violet-400/30'
                                                : '';

                                        return (
                                            <div
                                                key={card.cardId + card.createdAt}
                                                draggable={false}
                                                onClick={(e) => handleCardClick(card, e)}
                                                className={`group relative bg-gray-900/40 border-2 rounded-lg cursor-grab active:cursor-grabbing hover:scale-[1.02] transition-all duration-300 flex flex-col overflow-hidden ${selected?.cardId === card.cardId ? 'card-selected' : ''} ${isSetCard || isMergedSet ? setCardClasses : `${quality.borderClass} ${quality.glowClass}`}`}
                                            >
                                                {/* Set Card Badge */}
                                                {isSetCard && (
                                                    <div
                                                        className="absolute top-0 left-0 right-0 z-10 py-1 flex items-center justify-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.2em] backdrop-blur-sm border-b border-amber-400/30 bg-gradient-to-r from-amber-900/80 via-amber-800/80 to-amber-900/80 text-amber-300"
                                                        data-tooltip={`Set Card • ${containedCount} cards`}
                                                        data-tooltip-pos="bottom"
                                                    >
                                                        <rux-icon icon="auto-awesome" size="extra-small" className="text-amber-200"></rux-icon>
                                                        <span>Set Card</span>
                                                    </div>
                                                )}
                                                {/* Merged Set Badge */}
                                                {isMergedSet && (
                                                    <div
                                                        className="absolute top-0 left-0 right-0 z-10 py-1 flex items-center justify-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.2em] backdrop-blur-sm border-b border-violet-400/30 bg-gradient-to-r from-violet-900/80 via-violet-800/80 to-violet-900/80 text-violet-200"
                                                        data-tooltip={`Merged Set • ${containedCount} cards`}
                                                        data-tooltip-pos="bottom"
                                                    >
                                                        <rux-icon icon="hub" size="extra-small" className="text-violet-200"></rux-icon>
                                                        <span>Merged Set</span>
                                                    </div>
                                                )}
                                                {/* Standard Card Tier Badge (Quality Bar) */}
                                                {!isSetCard && !isMergedSet && (
                                                    <div
                                                        className={`absolute top-0 left-0 right-0 z-10 py-1 flex items-center justify-center text-[9px] font-bold uppercase tracking-[0.2em] backdrop-blur-sm border-b border-white/10 ${quality.badgeClass}`}
                                                        data-tooltip={`${quality.tierLabel} • Score: ${quality.score}/13`}
                                                        data-tooltip-tier={quality.tier}
                                                        data-tooltip-pos="bottom"
                                                    >
                                                        {quality.tierLabel}
                                                    </div>
                                                )}
                                                {/* Contained Cards Count (Set Cards) */}
                                                {isSetCard && containedCount > 0 && (
                                                    <div
                                                        className="absolute top-7 left-2 z-10 flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold"
                                                        data-tooltip={`Contains ${containedCount} card${containedCount > 1 ? 's' : ''}`}
                                                    >
                                                        <rux-icon icon="folder" size="extra-small"></rux-icon>
                                                        {containedCount}
                                                    </div>
                                                )}
                                                {/* Lineage Badges - Ancestor (⬆) and Descendant (⬇) counts */}
                                                {!isSetCard && !isMergedSet && (() => {
                                                    const lineage = lineageMap.get(card.cardId);
                                                    if (!lineage) return null;
                                                    return <LineageBadgePair lineage={lineage} layout="corners" size="small" />;
                                                })()}

                                                {/* In-Hand Indicator */}
                                                {isInHand(card.cardId) && (
                                                    <div
                                                        className="absolute bottom-2 left-2 z-10 flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cyan-500/30 border border-cyan-500/50 text-cyan-400"
                                                        data-tooltip="In your Hand"
                                                    >
                                                        <rux-icon icon="style" size="extra-small"></rux-icon>
                                                    </div>
                                                )}
                                                {renderThumbnail(card)}
                                                <div className="p-4 flex flex-col gap-1">
                                                    <div className="font-bold text-sm text-gray-200 truncate group-hover:text-purple-300 transition-colors">
                                                        {card.name || 'Untitled Card'}
                                                    </div>
                                                    <div className="text-[10px] font-mono text-gray-500 truncate">
                                                        {card.cardId}
                                                    </div>
                                                    <div className="mt-2 flex items-center justify-between">
                                                        <span className="text-[10px] uppercase tracking-wider text-gray-600 font-bold">
                                                            {card.provider || 'SYSTEM'}
                                                        </span>
                                                        <div className="flex items-center gap-2">
                                                            {/* Affix Badges */}
                                                            {(() => {
                                                                const summaryCount = card.cardRecord?.summaries?.length || 0;
                                                                const keyTermCount = card.cardRecord?.keyTerms?.length || 0;
                                                                const wikiCount = card.cardRecord?.wormhole?.wikiEntries?.length || 0;
                                                                const transcriptCount = card.cardRecord?.transcripts?.length || 0;

                                                                if (summaryCount === 0 && keyTermCount === 0 && wikiCount === 0 && transcriptCount === 0 && !card.derivedGif && card.subType !== 'sprite-sheet') return null;

                                                                return (
                                                                    <div className="flex items-center gap-2 mr-2 border-r border-gray-700 pr-2">
                                                                        {(card.derivedGif || card.subType === 'sprite-sheet') && (
                                                                            <div className="flex items-center gap-1 text-pink-400" data-tooltip="Animated Loop">
                                                                                <rux-icon icon="animation" size="extra-small"></rux-icon>
                                                                            </div>
                                                                        )}
                                                                        {transcriptCount > 0 && (
                                                                            <div className="flex items-center gap-1 text-yellow-400" data-tooltip={`${transcriptCount} Transcript${transcriptCount > 1 ? 's' : ''}`}>
                                                                                <rux-icon icon="mic" size="extra-small"></rux-icon>
                                                                            </div>
                                                                        )}
                                                                        {summaryCount > 0 && (
                                                                            <div className="flex items-center gap-1 text-cyan-400" data-tooltip={`${summaryCount} Summar${summaryCount > 1 ? 'ies' : 'y'}`}>
                                                                                <rux-icon icon="subject" size="extra-small"></rux-icon>
                                                                            </div>
                                                                        )}
                                                                        {keyTermCount > 0 && (
                                                                            <div className="flex items-center gap-1 text-purple-400" data-tooltip={`${keyTermCount} Key Term Set${keyTermCount > 1 ? 's' : ''}`}>
                                                                                <rux-icon icon="local-offer" size="extra-small"></rux-icon>
                                                                            </div>
                                                                        )}
                                                                        {wikiCount > 0 && (
                                                                            <div className="flex items-center gap-1 text-emerald-400" data-tooltip={`${wikiCount} Wiki Entr${wikiCount > 1 ? 'ies' : 'y'}`}>
                                                                                <rux-icon icon="public" size="extra-small"></rux-icon>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()}
                                                            {card.mediaKind && (
                                                                <rux-icon
                                                                    icon={
                                                                        card.mediaKind === 'video' ? 'videocam' :
                                                                            card.mediaKind === 'audio' ? 'audiotrack' :
                                                                                card.mediaKind === 'message' ? 'chat' :
                                                                                    card.mediaKind === 'pet' ? 'pets' : 'image'
                                                                    }
                                                                    size="extra-small"
                                                                    className={card.mediaKind === 'message' ? 'text-purple-500' : 'text-gray-600'}
                                                                ></rux-icon>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Drop Zone */}
                        {/* <div
                    className={`absolute bottom-8 right-8 w-64 h-48 rounded-2xl border-2 transition-all duration-300 flex flex-col items-center justify-center gap-2 backdrop-blur-md z-40 ${isOverDropZone
                        ? 'border-cyan-400 bg-cyan-900/40 shadow-[0_0_30px_rgba(34,211,238,0.4)] scale-105 drop-zone-active'
                        : draggedCard
                            ? 'border-gray-600 bg-gray-900/80 border-dashed opacity-100'
                            : 'border-transparent bg-transparent opacity-0 pointer-events-none'
                        }`}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                >
                    <rux-icon icon="input" size="large" className={isOverDropZone ? "text-cyan-400 animate-bounce" : "text-gray-500"}></rux-icon>
                    <span className={`font-mono text-xs font-bold tracking-widest uppercase ${isOverDropZone ? "text-cyan-300" : "text-gray-500"}`}>
                        {isOverDropZone ? "DROP TO OPEN" : "DROP ZONE"}
                    </span>
                </div> */}

                        {/* Redesigned Card Inspector - The Neural Artifact Inspector */}
                        {selected && !activeWorkspaceCard && (
                            <div className="absolute inset-0 z-50 flex justify-end animate-in slide-in-from-right duration-300 backdrop-blur-sm bg-black/20">
                                <style>{`
                            .scanline-bg {
                                background: linear-gradient(to bottom, rgba(15, 23, 42, 0) 50%, rgba(0, 240, 255, 0.02) 50%);
                                background-size: 100% 4px;
                            }
                            .scanline-sweep {
                                position: absolute;
                                top: 0; left: 0; right: 0; height: 100%;
                                background: linear-gradient(to bottom, transparent, rgba(0, 240, 255, 0.1) 50%, transparent);
                                animation: sweep 3s linear infinite;
                                pointer-events: none;
                            }
                            @keyframes sweep {
                                0% { transform: translateY(-100%); }
                                100% { transform: translateY(100%); }
                            }
                            .holo-corner {
                                position: absolute;
                                width: 10px; height: 10px;
                                border-color: rgba(0, 240, 255, 0.5);
                                border-style: solid;
                                pointer-events: none;
                                transition: all 0.3s ease;
                            }
                            .group:hover .holo-corner {
                                width: 20px; height: 20px;
                                border-color: rgba(0, 240, 255, 1);
                                box-shadow: 0 0 10px rgba(0, 240, 255, 0.5);
                            }
                            .holo-tl { top: 0; left: 0; border-width: 2px 0 0 2px; }
                            .holo-tr { top: 0; right: 0; border-width: 2px 2px 0 0; }
                            .holo-bl { bottom: 0; left: 0; border-width: 0 0 2px 2px; }
                            .holo-br { bottom: 0; right: 0; border-width: 0 2px 2px 0; }


                            .tech-text {
                                font-family: 'Courier New', monospace;
                                letter-spacing: 0.05em;
                            }
                        `}</style>

                                <div className="w-full max-w-5xl h-full bg-[#050510] border-l border-cyan-900/50 flex flex-col shadow-[0_0_50px_rgba(0,0,0,0.8)] relative overflow-hidden">
                                    {/* Background Elements */}
                                    <div className="absolute inset-0 scanline-bg pointer-events-none opacity-50"></div>


                                    {/* Header */}
                                    <div className="h-16 bg-gray-900/20 border-b border-cyan-900/30 p-4 flex items-center justify-between">
                                        <span className="text-cyan-400 font-bold tracking-widest">ARTIFACT ANALYSIS</span>
                                        <button
                                            onClick={() => {
                                                setSelected(null);
                                                setShowLightbox(false);
                                                setUiMode('browse');
                                            }}
                                            className="p-2 text-cyan-600 hover:text-white"
                                            title="Close Inspector"
                                            aria-label="Close Inspector"
                                        >
                                            <rux-icon icon="close" size="small"></rux-icon>
                                        </button>
                                    </div>

                                    {/* Content Grid */}
                                    <div className={`flex-1 grid ${uiModeState.dataDensity === 'low' ? 'grid-cols-1' : 'grid-cols-12'} overflow-hidden`}>
                                        {/* Left Column: Visuals & Pipeline */}
                                        <div className="col-span-5 bg-gray-900/30 border-r border-cyan-900/30 p-6 flex flex-col gap-6 overflow-y-auto custom-scrollbar relative">
                                            {/* Holo Projector */}
                                            <div className="relative group aspect-[3/4] bg-black/50 border border-cyan-900/50 rounded-lg overflow-hidden shadow-[0_0_20px_rgba(0,0,0,0.5)]">
                                                <div className="absolute inset-0 z-0">
                                                    {renderThumbnail(selected, true)}
                                                </div>

                                                {/* Overlays */}
                                                <div className="absolute inset-0 scanline-sweep opacity-30"></div>
                                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none"></div>

                                                {/* Holo Corners */}
                                                <div className="holo-corner holo-tl"></div>
                                                <div className="holo-corner holo-tr"></div>
                                                <div className="holo-corner holo-bl"></div>
                                                <div className="holo-corner holo-br"></div>

                                                {/* Video Overlay */}
                                                {inspectorVideoPath && (
                                                    <video
                                                        src={inspectorVideoPath}
                                                        className="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500 z-10"
                                                        muted
                                                        loop
                                                        playsInline
                                                        onMouseEnter={(e) => e.currentTarget.play()}
                                                        onMouseLeave={(e) => e.currentTarget.pause()}
                                                    />
                                                )}

                                                {/* Reveal Animation */}
                                                {inspectorShowReveal && (
                                                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-300">
                                                        <div className="absolute inset-0 bg-white/10 animate-pulse"></div>
                                                        <rux-icon icon="movie" size="large" className="text-cyan-400 mb-2 drop-shadow-[0_0_15px_rgba(34,211,238,0.8)] animate-bounce"></rux-icon>
                                                        <div className="text-xl font-bold text-white tracking-widest drop-shadow-lg animate-pulse">VIDEO UNLOCKED</div>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Evolution Pipeline */}
                                            {(() => {
                                                const rec = selected.cardRecord || {};
                                                const hasImage = !!rec.mediaPrompts?.generated_image_local;
                                                const state = rec.state || 'blob';

                                                return (
                                                    <div className="p-4 bg-gray-900/50 border border-cyan-900/30 rounded-lg">
                                                        <div className="text-[10px] text-cyan-500 uppercase tracking-widest mb-3 flex items-center gap-2">
                                                            <rux-icon icon="linear-scale" size="extra-small"></rux-icon>
                                                            Evolution Pipeline
                                                        </div>

                                                        <div className="flex items-center justify-between relative">
                                                            {/* Connecting Line */}
                                                            <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-gray-800 -z-10"></div>
                                                            <div className={`absolute top-1/2 left-0 h-0.5 bg-cyan-500 transition-all duration-500 -z-10`} style={{ width: hasImage ? '100%' : '50%' }}></div>

                                                            {/* Nodes */}
                                                            {[
                                                                { label: 'BLOB', active: true },
                                                                { label: 'SORT', active: state !== 'blob' },
                                                                { label: 'VISUAL', active: hasImage },
                                                                { label: 'LOOP', active: !!inspectorVideoPath || (rec.children || []).some((c: any) => c.type === 'loop-video') }
                                                            ].map((step, i) => (
                                                                <div key={i} className="flex flex-col items-center gap-2 group/node">
                                                                    <div className={`w-3 h-3 rounded-full border-2 transition-all duration-300 ${step.active ? 'bg-cyan-500 border-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.5)]' : 'bg-gray-900 border-gray-700'
                                                                        }`}></div>
                                                                    <span className={`text-[9px] font-mono transition-colors ${step.active ? 'text-cyan-300' : 'text-gray-600'}`}>{step.label}</span>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                );
                                            })()}

                                            {/* Video Action */}
                                            {(() => {
                                                const rec = selected.cardRecord || {};
                                                // Update: Allow loops for cards with ANY valid image source (including thumbnail)
                                                const hasImage = !!(rec.mediaPrompts?.generated_image_local || selected.mediaLocalPath || selected.thumbnail);
                                                if (hasImage) {
                                                    return (
                                                        <div className="flex flex-col gap-2">
                                                            <button
                                                                onClick={handleHellWeekVideoGenerate}
                                                                disabled={hwVideoGenStatus === 'generating'}
                                                                className={`w-full py-4 relative overflow-hidden group border transition-all duration-300 ${hwVideoGenStatus === 'generating' ? 'border-purple-500/50 bg-purple-900/20' :
                                                                    hwVideoGenStatus === 'error' ? 'border-red-500/50 bg-red-900/20' :
                                                                        'border-cyan-500/50 bg-cyan-900/10 hover:bg-cyan-900/30 hover:border-cyan-400'
                                                                    }`}
                                                            >
                                                                <div className="absolute inset-0 bg-scanline-bg opacity-20"></div>
                                                                <div className="flex items-center justify-center gap-3 relative z-10">
                                                                    {hwVideoGenStatus === 'generating' ? (
                                                                        <>
                                                                            <rux-icon icon="autorenew" size="small" className="animate-spin text-purple-400"></rux-icon>
                                                                            <span className="text-purple-300 font-mono text-xs uppercase tracking-widest">Compiling Loop...</span>
                                                                        </>
                                                                    ) : hwVideoGenStatus === 'error' ? (
                                                                        <>
                                                                            <rux-icon icon="error" size="small" className="text-red-400"></rux-icon>
                                                                            <span className="text-red-300 font-mono text-xs uppercase tracking-widest">Generation Failed</span>
                                                                        </>
                                                                    ) : (
                                                                        <>
                                                                            <rux-icon icon="movie" size="small" className="text-cyan-400 group-hover:animate-pulse"></rux-icon>
                                                                            <span className="text-cyan-300 font-mono text-xs uppercase tracking-widest">Initialize Loop Sequence</span>
                                                                        </>
                                                                    )}
                                                                </div>
                                                            </button>
                                                            {hwVideoGenStatus === 'error' && (
                                                                <div className="text-[10px] text-red-400 font-mono px-2">
                                                                    Check console for details.
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                }
                                                return null;
                                            })()}

                                            {/* EXPORT MEDIA button - weighty and animated */}
                                            {(() => {
                                                const rec = selected.cardRecord || {};
                                                const hasMedia = !!(rec.mediaPrompts?.generated_image_local || selected.mediaLocalPath || selected.thumbnail);

                                                if (hasMedia) {
                                                    return (
                                                        <button
                                                            onClick={async () => {
                                                                setExportingMedia(true);
                                                                try {
                                                                    const imgPath = rec.mediaPrompts?.generated_image_local || selected.mediaLocalPath || selected.thumbnail;
                                                                    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
                                                                    const cardId = selected.cardId || 'unknown';
                                                                    const hypercoreDID = selected.coreDiscoveryKey || 'no-did';
                                                                    const cardName = selected.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();

                                                                    const fileName = `${cardName}_${timestamp}_${cardId}_${hypercoreDID}.png`;

                                                                    if (imgPath) {
                                                                        const toFileUrl = (p: string) => p.startsWith('file://') ? p : `file://${p}`;
                                                                        await exportMedia(toFileUrl(imgPath), fileName, 'image');
                                                                    }
                                                                } catch (error) {
                                                                    console.error('Export failed:', error);
                                                                } finally {
                                                                    setExportingMedia(false);
                                                                }
                                                            }}
                                                            disabled={exportingMedia}
                                                            className={`w-full py-5 relative overflow-hidden group border-2 transition-all duration-500 transform hover:scale-[1.02] active:scale-[0.98] ${exportingMedia
                                                                ? 'border-emerald-500/60 bg-emerald-900/30 shadow-[0_0_30px_rgba(16,185,129,0.3)]'
                                                                : 'border-amber-500/60 bg-gradient-to-r from-amber-900/20 to-orange-900/20 hover:from-amber-800/40 hover:to-orange-800/40 hover:border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.2)] hover:shadow-[0_0_35px_rgba(245,158,11,0.4)]'
                                                                }`}
                                                        >
                                                            {/* Animated background gradient */}
                                                            <div className={`absolute inset-0 bg-gradient-to-r from-transparent via-amber-400/10 to-transparent ${exportingMedia ? 'animate-shimmer' : ''}`}></div>

                                                            {/* Scanline effect */}
                                                            <div className="absolute inset-0 bg-scanline-bg opacity-10"></div>

                                                            {/* Glow pulse effect */}
                                                            {!exportingMedia && (
                                                                <div className="absolute inset-0 bg-amber-500/5 animate-pulse"></div>
                                                            )}

                                                            <div className="flex items-center justify-center gap-4 relative z-10">
                                                                {exportingMedia ? (
                                                                    <>
                                                                        <div className="relative">
                                                                            <rux-icon icon="cloud-upload" size="large" className="text-emerald-400 animate-bounce"></rux-icon>
                                                                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full animate-ping"></div>
                                                                        </div>
                                                                        <div className="flex flex-col items-start">
                                                                            <span className="text-emerald-300 font-bold text-base uppercase tracking-[0.2em] animate-pulse">EXPORTING</span>
                                                                            <span className="text-emerald-500/70 font-mono text-[10px] tracking-wider">TRANSFERRING TO ARCHIVE...</span>
                                                                        </div>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <div className="relative transform group-hover:rotate-12 transition-transform duration-300">
                                                                            <rux-icon icon="download" size="large" className="text-amber-300 group-hover:text-amber-200 transition-colors"></rux-icon>
                                                                            <div className="absolute inset-0 bg-amber-400/20 blur-xl group-hover:bg-amber-300/40 transition-all"></div>
                                                                        </div>
                                                                        <div className="flex flex-col items-start">
                                                                            <span className="text-amber-200 font-black text-lg uppercase tracking-[0.25em] group-hover:tracking-[0.3em] transition-all">EXPORT</span>
                                                                            <span className="text-amber-500/80 font-mono text-[10px] tracking-wider group-hover:text-amber-400 transition-colors">ARCHIVE TO DISK</span>
                                                                        </div>
                                                                        <rux-icon icon="chevron-right" size="small" className="text-amber-500 group-hover:translate-x-1 transition-transform"></rux-icon>
                                                                    </>
                                                                )}
                                                            </div>

                                                            {/* Bottom progress bar effect */}
                                                            <div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-amber-500 to-transparent opacity-0 group-hover:opacity-70 transition-opacity"></div>
                                                        </button>
                                                    );
                                                }
                                                return null;
                                            })()}
                                        </div>

                                        {/* Right Column: Data Matrix */}
                                        <div className="col-span-7 p-8 overflow-y-auto custom-scrollbar flex flex-col gap-8">
                                            {/* Name & ID Block */}
                                            <div className="flex flex-col gap-2">
                                                <div className="text-[10px] text-gray-500 font-mono uppercase tracking-widest">Subject Identifier</div>
                                                {isEditingName ? (
                                                    <div className="flex gap-2">
                                                        <rux-input
                                                            value={editingName}
                                                            onInput={(e: any) => setEditingName(e.target.value)}
                                                            className="flex-1"
                                                        ></rux-input>
                                                        <rux-button icon="save" onClick={handleSaveName}></rux-button>
                                                    </div>
                                                ) : (
                                                    <div className="group flex items-center gap-4">
                                                        <h1 className="text-3xl font-bold text-white tracking-tight drop-shadow-[0_0_10px_rgba(255,255,255,0.2)]">{selectedInspector?.title || selected.name || 'UNKNOWN ENTITY'}</h1>
                                                        <button
                                                            onClick={() => setIsEditingName(true)}
                                                            className="opacity-0 group-hover:opacity-100 text-cyan-500 hover:text-cyan-300 transition-opacity"
                                                            title="Edit Name"
                                                            aria-label="Edit Name"
                                                        >
                                                            <rux-icon icon="edit" size="small"></rux-icon>
                                                        </button>
                                                    </div>
                                                )}
                                                <div className="flex items-center gap-4 text-xs font-mono text-gray-500">
                                                    <span>ID: {selected.cardId.substring(0, 12)}...</span>
                                                    <span className="text-cyan-900">|</span>
                                                    <span>{new Date(selected.createdAt).toLocaleDateString()}</span>
                                                    <span className="text-cyan-900">|</span>
                                                    <span className="text-cyan-500">{selected.mediaKind || 'DATA'}</span>
                                                </div>
                                            </div>

                                            {selectedInspector && (
                                                <div className="space-y-5">
                                                    <div className="flex flex-wrap gap-2 border-b border-gray-800 pb-2">
                                                        {[
                                                            { id: 'overview', label: 'Overview' },
                                                            { id: 'provenance', label: 'Provenance' },
                                                            { id: 'raw', label: 'Raw JSON' },
                                                        ].map((tab) => (
                                                            <button
                                                                key={tab.id}
                                                                type="button"
                                                                onClick={() => setInspectorTab(tab.id as any)}
                                                                className={`rounded border px-3 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors ${inspectorTab === tab.id
                                                                    ? 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200'
                                                                    : 'border-gray-700 bg-gray-900/70 text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                            >
                                                                {tab.label}
                                                            </button>
                                                        ))}
                                                    </div>

                                                    <div className="rounded-lg border border-cyan-900/30 bg-gray-900/40 p-4">
                                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className={`rounded border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${selectedInspector.readOnly
                                                                    ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                                                                    : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                                                                    }`}>
                                                                    {selectedInspector.sourceLabel}
                                                                </span>
                                                                <span className="rounded border border-gray-700 bg-gray-950/70 px-2 py-1 text-[10px] font-mono uppercase text-gray-400">
                                                                    {selectedInspector.readOnly ? 'Read Only' : 'Editable Surface'}
                                                                </span>
                                                                {selectedInspector.qualityGrade && (
                                                                    <span className="rounded border border-purple-700/50 bg-purple-950/30 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-purple-200">
                                                                        {selectedInspector.qualityGrade}
                                                                    </span>
                                                                )}
                                                                {selectedInspector.validationState && (
                                                                    <span className="rounded border border-cyan-700/50 bg-cyan-950/30 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                                                                        {selectedInspector.validationState}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="flex flex-wrap gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setSendToNodeOpen(true)}
                                                                    className="rounded border border-cyan-700 bg-cyan-950/30 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-cyan-200 transition-colors hover:border-cyan-400 hover:text-white"
                                                                    data-p2p-send-card={selected.cardId}
                                                                >
                                                                    Send to node
                                                                </button>
                                                                {selectedInspector.actions.map((action) => (
                                                                    <button
                                                                        key={action.id}
                                                                        type="button"
                                                                        onClick={() => void runInspectorAction(action.id)}
                                                                        disabled={!action.enabled}
                                                                        title={action.reason || action.label}
                                                                        className="rounded border border-gray-700 bg-gray-950/70 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-300 transition-colors hover:border-cyan-600 hover:text-cyan-200 disabled:cursor-not-allowed disabled:opacity-45"
                                                                    >
                                                                        {action.label}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        </div>

                                                        <div className="mt-4 grid grid-cols-2 gap-3 text-xs lg:grid-cols-4">
                                                            {[
                                                                { label: 'Master ID', value: selectedInspector.masterCardId || selectedInspector.cardId },
                                                                { label: 'Stable Key', value: selectedInspector.stableKey || 'none' },
                                                                { label: 'Type', value: selectedInspector.typeName || selectedInspector.typeId || 'Unknown' },
                                                                { label: 'Sources', value: selectedInspector.sourceGroups.length ? selectedInspector.sourceGroups.join(', ') : 'local' },
                                                            ].map((item) => (
                                                                <div key={item.label} className="min-w-0 rounded border border-gray-800 bg-black/20 p-3">
                                                                    <div className="text-[9px] font-bold uppercase tracking-wider text-gray-500">{item.label}</div>
                                                                    <div className="mt-1 truncate font-mono text-gray-300" title={item.value}>{item.value}</div>
                                                                </div>
                                                            ))}
                                                        </div>

                                                        {(selectedInspector.tags.length > 0 || selectedInspector.schemaVersions.length > 0) && (
                                                            <div className="mt-4 flex flex-wrap gap-2">
                                                                {selectedInspector.tags.slice(0, 12).map((tag) => (
                                                                    <span key={`tag:${tag}`} className="rounded bg-cyan-500/10 px-2 py-0.5 text-[10px] text-cyan-200">
                                                                        {tag}
                                                                    </span>
                                                                ))}
                                                                {selectedInspector.schemaVersions.slice(0, 4).map((schema) => (
                                                                    <span key={`schema:${schema}`} className="rounded bg-purple-500/10 px-2 py-0.5 text-[10px] text-purple-200">
                                                                        {schema}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {inspectorTab === 'provenance' && selectedInspector && (
                                                <div className="space-y-6">
                                                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                                        <div className="rounded-lg border border-gray-800 bg-gray-900/40 p-4">
                                                            <div className="mb-3 flex items-center gap-2 text-teal-300">
                                                                <rux-icon icon="fingerprint" size="small"></rux-icon>
                                                                <h3 className="text-sm font-bold uppercase tracking-wider">Source Refs</h3>
                                                            </div>
                                                            <div className="space-y-2">
                                                                {selectedInspector.sourceRefs.length > 0 ? selectedInspector.sourceRefs.slice(0, 8).map((ref, i) => (
                                                                    <div key={`${ref.sourceId}:${ref.localId || i}`} className="rounded border border-gray-800 bg-black/20 p-3 text-xs">
                                                                        <div className="flex items-center justify-between gap-2">
                                                                            <span className="font-bold text-gray-200">{ref.sourceId}</span>
                                                                            {ref.rawType && <span className="text-[10px] uppercase text-gray-500">{ref.rawType}</span>}
                                                                        </div>
                                                                        <div className="mt-1 font-mono text-gray-500">{ref.localId || 'no local id'}</div>
                                                                        {(ref.path || ref.uri) && (
                                                                            <div className="mt-1 truncate font-mono text-[10px] text-cyan-300" title={ref.path || ref.uri}>
                                                                                {ref.path || ref.uri}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )) : (
                                                                    <div className="text-sm italic text-gray-500">No source refs attached.</div>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="rounded-lg border border-gray-800 bg-gray-900/40 p-4">
                                                            <div className="mb-3 flex items-center gap-2 text-purple-300">
                                                                <rux-icon icon="verified" size="small"></rux-icon>
                                                                <h3 className="text-sm font-bold uppercase tracking-wider">Quality Evidence</h3>
                                                            </div>
                                                            <div className="grid grid-cols-2 gap-3 text-xs">
                                                                <div className="rounded border border-gray-800 bg-black/20 p-3">
                                                                    <div className="text-[9px] uppercase tracking-wider text-gray-500">Grade</div>
                                                                    <div className="mt-1 font-mono text-gray-200">{selectedInspector.qualityGrade || 'none'}</div>
                                                                </div>
                                                                <div className="rounded border border-gray-800 bg-black/20 p-3">
                                                                    <div className="text-[9px] uppercase tracking-wider text-gray-500">Rank</div>
                                                                    <div className="mt-1 font-mono text-gray-200">{selectedInspector.qualityRank ?? 'none'}</div>
                                                                </div>
                                                            </div>
                                                            {selectedInspector.qualityGateSummary.length > 0 && (
                                                                <div className="mt-3 flex flex-wrap gap-2">
                                                                    {selectedInspector.qualityGateSummary.map((gate) => (
                                                                        <span
                                                                            key={gate.gate}
                                                                            className={`rounded px-2 py-0.5 text-[10px] ${gate.passed ? 'bg-emerald-500/15 text-emerald-200' : 'bg-amber-500/15 text-amber-200'}`}
                                                                        >
                                                                            {gate.gate}: {gate.passed ? 'pass' : 'open'}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                                                        <div className="rounded-lg border border-gray-800 bg-gray-900/40 p-4">
                                                            <div className="mb-3 flex items-center gap-2 text-amber-300">
                                                                <rux-icon icon="warning" size="small"></rux-icon>
                                                                <h3 className="text-sm font-bold uppercase tracking-wider">Validation</h3>
                                                            </div>
                                                            <div className="text-xs text-gray-300">{selectedInspector.validationState || 'No validation state'}</div>
                                                            {[...selectedInspector.validationWarnings, ...selectedInspector.validationMissing].slice(0, 8).map((item) => (
                                                                <div key={item} className="mt-2 rounded border border-amber-700/30 bg-amber-950/20 px-2 py-1 text-xs text-amber-100">
                                                                    {item}
                                                                </div>
                                                            ))}
                                                        </div>

                                                        <div className="rounded-lg border border-gray-800 bg-gray-900/40 p-4">
                                                            <div className="mb-3 flex items-center gap-2 text-cyan-300">
                                                                <rux-icon icon="perm-media" size="small"></rux-icon>
                                                                <h3 className="text-sm font-bold uppercase tracking-wider">Media Rollup</h3>
                                                            </div>
                                                            <div className="grid grid-cols-4 gap-2 text-center text-xs">
                                                                {[
                                                                    ['Images', selectedInspector.mediaCounts.imageCount],
                                                                    ['Videos', selectedInspector.mediaCounts.videoCount],
                                                                    ['Audio', selectedInspector.mediaCounts.audioCount],
                                                                    ['Assets', selectedInspector.mediaCounts.assetCount],
                                                                ].map(([label, count]) => (
                                                                    <div key={label} className="rounded bg-black/20 p-2">
                                                                        <div className="font-mono text-gray-200">{count}</div>
                                                                        <div className="text-[9px] uppercase text-gray-500">{label}</div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                            {selectedInspector.mediaSamples.slice(0, 3).map((sample, i) => (
                                                                <div key={`${sample.path || sample.kind}:${i}`} className="mt-2 truncate font-mono text-[10px] text-gray-500" title={sample.path}>
                                                                    {sample.kind || 'media'} {sample.path || sample.mime || ''}
                                                                </div>
                                                            ))}
                                                        </div>

                                                        <div className="rounded-lg border border-gray-800 bg-gray-900/40 p-4">
                                                            <div className="mb-3 flex items-center gap-2 text-pink-300">
                                                                <rux-icon icon="hub" size="small"></rux-icon>
                                                                <h3 className="text-sm font-bold uppercase tracking-wider">Relationships</h3>
                                                            </div>
                                                            <div className="grid grid-cols-2 gap-2 text-xs">
                                                                <div className="rounded bg-black/20 p-2">
                                                                    <div className="font-mono text-gray-200">{selectedInspector.relationshipCounts.inboundCount}</div>
                                                                    <div className="text-[9px] uppercase text-gray-500">Inbound</div>
                                                                </div>
                                                                <div className="rounded bg-black/20 p-2">
                                                                    <div className="font-mono text-gray-200">{selectedInspector.relationshipCounts.outboundCount}</div>
                                                                    <div className="text-[9px] uppercase text-gray-500">Outbound</div>
                                                                </div>
                                                            </div>
                                                            <div className="mt-3 flex flex-wrap gap-1">
                                                                {selectedInspector.relationshipClasses.slice(0, 8).map((item) => (
                                                                    <span key={item.label} className="rounded bg-pink-500/10 px-2 py-0.5 text-[10px] text-pink-200">
                                                                        {item.label} {item.count}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {selectedInspector.overlays.length > 0 && (
                                                        <div className="rounded-lg border border-gray-800 bg-gray-900/40 p-4">
                                                            <div className="mb-3 flex items-center gap-2 text-emerald-300">
                                                                <rux-icon icon="layers" size="small"></rux-icon>
                                                                <h3 className="text-sm font-bold uppercase tracking-wider">Overlays</h3>
                                                            </div>
                                                            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                                                {selectedInspector.overlays.map((overlay) => (
                                                                    <div key={overlay.key} className="rounded border border-gray-800 bg-black/20 p-3 text-xs">
                                                                        <div className="font-bold text-gray-200">{overlay.label}</div>
                                                                        <div className="mt-1 font-mono text-gray-500">{overlay.schemaVersion || overlay.key}</div>
                                                                        {overlay.updatedAt && <div className="mt-1 text-[10px] text-gray-600">{overlay.updatedAt}</div>}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {selectedInspector.relationshipSamples.length > 0 && (
                                                        <div className="rounded-lg border border-gray-800 bg-gray-900/40 p-4">
                                                            <div className="mb-3 flex items-center gap-2 text-pink-300">
                                                                <rux-icon icon="account-tree" size="small"></rux-icon>
                                                                <h3 className="text-sm font-bold uppercase tracking-wider">Relationship Samples</h3>
                                                            </div>
                                                            <div className="space-y-2">
                                                                {selectedInspector.relationshipSamples.map((sample, i) => (
                                                                    <div key={`${sample.from || i}:${sample.to || ''}`} className="rounded border border-gray-800 bg-black/20 p-3 text-xs">
                                                                        <span className="text-gray-400">{sample.fromTitle || sample.from || 'source'}</span>
                                                                        <span className="px-2 text-pink-300">{sample.relation || sample.relationClass || 'related'}</span>
                                                                        <span className="text-gray-200">{sample.toTitle || sample.to || 'target'}</span>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {inspectorTab === 'overview' && (
                                                <>
                                            {/* Stats Matrix (Hell Week Only) */}
                                            {isHellWeekCard(selected) && (
                                                <div>
                                                    <div className="bg-gray-900/30 border border-cyan-900/30 p-6 relative overflow-hidden">
                                                        {/* Corner Accents */}
                                                        <div className="absolute top-0 right-0 w-4 h-4 border-t border-r border-cyan-500/30"></div>
                                                        <div className="absolute bottom-0 left-0 w-4 h-4 border-b border-l border-cyan-500/30"></div>


                                                        <div className="text-[10px] text-cyan-500 font-mono uppercase tracking-widest mb-4 flex items-center gap-2">
                                                            <rux-icon icon="bar-chart" size="extra-small"></rux-icon>
                                                            Power Matrix
                                                        </div>


                                                        {(() => {
                                                            const rec = selected.cardRecord || {};
                                                            const stats = generateHellWeekStats(rec.name || selected.name);
                                                            return (
                                                                <div className="space-y-4">
                                                                    {[
                                                                        { label: 'PWR', fullLabel: 'POWER', value: stats.power, color: 'text-red-400' },
                                                                        { label: 'WIS', fullLabel: 'WISDOM', value: stats.wisdom, color: 'text-blue-400' },
                                                                        { label: 'SPD', fullLabel: 'SPEED', value: stats.speed, color: 'text-green-400' },
                                                                        { label: 'MAG', fullLabel: 'MAGIC', value: stats.magic, color: 'text-purple-400' },
                                                                    ].map(stat => (
                                                                        <div key={stat.label} className="group/stat">
                                                                            <div className="flex justify-between text-[10px] font-mono mb-1 text-gray-500">
                                                                                <span>{stat.fullLabel}</span>
                                                                                <span className={stat.color}>{stat.value}/100</span>
                                                                            </div>
                                                                            <div className="h-2 bg-gray-800/50 flex gap-0.5 overflow-hidden">
                                                                                {[...Array(20)].map((_, i) => (
                                                                                    <div
                                                                                        key={i}
                                                                                        className={`flex-1 transition-all duration-300 ${(i / 20) * 100 < stat.value
                                                                                            ? `${stat.color.replace('text', 'bg')} opacity-80 group-hover/stat:opacity-100 shadow-[0_0_5px_currentColor]`
                                                                                            : 'bg-transparent'
                                                                                            }`}
                                                                                    ></div>
                                                                                ))}
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>

                                                    {/* ═══════════════════════════════════════════════════════════════
                                            SKILLS MATRIX - RPG-Style Skill Cards with Neon Effects
                                            ═══════════════════════════════════════════════════════════════ */}
                                                    {(() => {
                                                        const rec = selected.cardRecord || {};
                                                        const cardData = rec.cardData || {};
                                                        // Check multiple possible locations for skills data
                                                        const skills = cardData.skills || rec.skills || [];
                                                        if (skills.length === 0) return null;

                                                        return (
                                                            <div className="bg-gray-900/40 border border-cyan-900/30 p-5 relative overflow-hidden">
                                                                {/* Animated Background Grid */}
                                                                <div className="absolute inset-0 opacity-5">
                                                                    <div className="absolute inset-0" style={{
                                                                        backgroundImage: `linear-gradient(rgba(0,255,255,0.1) 1px, transparent 1px),
                                                                             linear-gradient(90deg, rgba(0,255,255,0.1) 1px, transparent 1px)`,
                                                                        backgroundSize: '20px 20px',
                                                                        animation: 'pulse 4s ease-in-out infinite'
                                                                    }}></div>
                                                                </div>

                                                                {/* Corner Decorations */}
                                                                <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-cyan-500/50"></div>
                                                                <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-cyan-500/50"></div>
                                                                <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-cyan-500/50"></div>
                                                                <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-cyan-500/50"></div>

                                                                {/* Section Header */}
                                                                <div className="relative flex items-center gap-3 mb-5">
                                                                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-fuchsia-600 flex items-center justify-center shadow-lg shadow-violet-500/30">
                                                                        <rux-icon icon="flash-on" size="small" className="text-white"></rux-icon>
                                                                    </div>
                                                                    <div>
                                                                        <h3 className="text-sm font-bold text-white uppercase tracking-wider">Combat Skills</h3>
                                                                        <p className="text-[10px] text-gray-500 font-mono">{skills.length} ABILITIES UNLOCKED</p>
                                                                    </div>
                                                                    <div className="ml-auto flex gap-2">
                                                                        <span className="px-2 py-0.5 text-[9px] font-bold bg-emerald-500/20 text-emerald-400 rounded border border-emerald-500/30">
                                                                            {skills.filter((s: any) => s.type === 'Passive').length} PASSIVE
                                                                        </span>
                                                                        <span className="px-2 py-0.5 text-[9px] font-bold bg-orange-500/20 text-orange-400 rounded border border-orange-500/30">
                                                                            {skills.filter((s: any) => s.type === 'Active').length} ACTIVE
                                                                        </span>
                                                                    </div>
                                                                </div>

                                                                {/* Skills Grid */}
                                                                <div className="relative space-y-3">
                                                                    {skills.map((skill: any, idx: number) => {
                                                                        const isActive = skill.type === 'Active';
                                                                        const skillColor = isActive
                                                                            ? { border: 'border-orange-500/40', bg: 'bg-orange-500', text: 'text-orange-400', glow: 'shadow-orange-500/30', accent: 'from-orange-600 to-amber-500' }
                                                                            : { border: 'border-emerald-500/40', bg: 'bg-emerald-500', text: 'text-emerald-400', glow: 'shadow-emerald-500/30', accent: 'from-emerald-600 to-teal-500' };

                                                                        return (
                                                                            <div
                                                                                key={idx}
                                                                                className={`group relative bg-gray-900/60 rounded-lg border ${skillColor.border} overflow-hidden transition-all duration-300 hover:scale-[1.02] hover:${skillColor.glow} hover:shadow-lg cursor-pointer`}
                                                                            >
                                                                                {/* Skill Glow Effect on Hover */}
                                                                                <div className={`absolute inset-0 bg-gradient-to-r ${skillColor.accent} opacity-0 group-hover:opacity-10 transition-opacity duration-300`}></div>

                                                                                {/* Scanning Line Animation */}
                                                                                <div className="absolute inset-0 overflow-hidden opacity-0 group-hover:opacity-100">
                                                                                    <div className={`absolute top-0 left-0 w-full h-0.5 ${skillColor.bg} animate-[scan_2s_ease-in-out_infinite]`}
                                                                                        style={{ animation: 'scan 2s ease-in-out infinite' }}></div>
                                                                                </div>

                                                                                <div className="relative p-4 flex gap-4">
                                                                                    {/* Skill Icon/Badge */}
                                                                                    <div className="flex-shrink-0">
                                                                                        <div className={`w-12 h-12 rounded-lg bg-gradient-to-br ${skillColor.accent} flex items-center justify-center shadow-lg ${skillColor.glow} relative overflow-hidden`}>
                                                                                            {/* Inner glow */}
                                                                                            <div className="absolute inset-0 bg-white/10 rounded-lg"></div>
                                                                                            {/* Icon */}
                                                                                            <span className="text-white text-lg font-black relative z-10">
                                                                                                {isActive ? '⚔' : '🛡'}
                                                                                            </span>
                                                                                            {/* Level indicator */}
                                                                                            <div className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-gray-900 rounded-full border-2 border-gray-800 flex items-center justify-center">
                                                                                                <span className="text-[8px] font-bold text-white">{idx + 1}</span>
                                                                                            </div>
                                                                                        </div>
                                                                                    </div>

                                                                                    {/* Skill Info */}
                                                                                    <div className="flex-1 min-w-0">
                                                                                        <div className="flex items-center gap-2 mb-1.5">
                                                                                            <h4 className={`font-bold text-sm ${skillColor.text} truncate`}>{skill.name}</h4>
                                                                                            <span className={`flex-shrink-0 px-1.5 py-0.5 text-[8px] font-bold uppercase rounded ${isActive
                                                                                                ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                                                                                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                                                                }`}>
                                                                                                {skill.type || 'PASSIVE'}
                                                                                            </span>
                                                                                        </div>
                                                                                        <p className="text-xs text-gray-400 leading-relaxed line-clamp-2">{skill.description}</p>

                                                                                        {/* Skill Stats Bar */}
                                                                                        <div className="mt-2 flex items-center gap-2">
                                                                                            <div className="flex-1 h-1 bg-gray-800 rounded-full overflow-hidden">
                                                                                                <div
                                                                                                    className={`h-full ${skillColor.bg} rounded-full transition-all duration-500 group-hover:animate-pulse`}
                                                                                                    style={{ width: `${Math.min(100, 40 + (skill.name?.length || 5) * 5)}%` }}
                                                                                                ></div>
                                                                                            </div>
                                                                                            <span className="text-[9px] font-mono text-gray-500">
                                                                                                PWR {Math.floor(40 + (skill.name?.length || 5) * 5)}
                                                                                            </span>
                                                                                        </div>
                                                                                    </div>

                                                                                    {/* Activation Indicator */}
                                                                                    <div className="flex-shrink-0 flex flex-col items-center justify-center gap-1">
                                                                                        <div className={`w-2 h-2 rounded-full ${skillColor.bg} animate-pulse shadow-lg ${skillColor.glow}`}></div>
                                                                                        <span className="text-[8px] font-mono text-gray-600 uppercase">ready</span>
                                                                                    </div>
                                                                                </div>

                                                                                {/* Bottom Energy Bar */}
                                                                                <div className="h-0.5 w-full bg-gray-800">
                                                                                    <div className={`h-full ${skillColor.bg} opacity-50 group-hover:opacity-100 transition-opacity`} style={{ width: '100%' }}></div>
                                                                                </div>
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>

                                                                {/* Footer Stats */}
                                                                <div className="relative mt-4 pt-3 border-t border-gray-800/50 flex justify-between text-[9px] font-mono text-gray-600">
                                                                    <span>SKILL TREE v2.1</span>
                                                                    <span>TOTAL PWR: {skills.reduce((acc: number, s: any) => acc + Math.floor(40 + (s.name?.length || 5) * 5), 0)}</span>
                                                                </div>
                                                            </div>
                                                        );
                                                    })()}

                                                    {/* Flavor Text */}
                                                    {(() => {
                                                        const rec = selected.cardRecord || {};
                                                        const flavorText = rec.flavorText || rec.lore;

                                                        return (
                                                            <>
                                                                <div className="h-px bg-gray-800"></div>
                                                                <div className="space-y-3">
                                                                    <div className="flex items-center gap-2 text-violet-400">
                                                                        <rux-icon icon="format-quote" size="small"></rux-icon>
                                                                        <h3 className="font-bold uppercase tracking-wider text-sm">Flavor Text</h3>
                                                                    </div>
                                                                    <div className="bg-violet-900/10 rounded-lg p-4 border border-violet-500/20">
                                                                        <p className="text-sm text-gray-400 leading-relaxed italic font-light">"{flavorText}"</p>
                                                                    </div>
                                                                </div>
                                                            </>
                                                        );
                                                    })()}

                                                    {/* Card Classification (Type, Element, Rarity) */}
                                                    {(() => {
                                                        const rec = selected.cardRecord || {};
                                                        const type = rec.type;
                                                        const element = rec.element;
                                                        const rarity = rec.rarity;
                                                        if (!type && !element && !rarity) return null;

                                                        return (
                                                            <>
                                                                <div className="h-px bg-gray-800"></div>
                                                                <div className="space-y-3">
                                                                    <div className="flex items-center gap-2 text-teal-400">
                                                                        <rux-icon icon="label" size="small"></rux-icon>
                                                                        <h3 className="font-bold uppercase tracking-wider text-sm">Classification</h3>
                                                                    </div>
                                                                    <div className="flex flex-wrap gap-2">
                                                                        {type && (
                                                                            <span className="px-3 py-1.5 bg-gray-800/50 rounded-lg border border-gray-700/50 text-xs font-mono">
                                                                                <span className="text-gray-500">Type: </span>
                                                                                <span className="text-white">{type}</span>
                                                                            </span>
                                                                        )}
                                                                        {element && (
                                                                            <span className="px-3 py-1.5 bg-cyan-900/20 rounded-lg border border-cyan-500/30 text-xs font-mono">
                                                                                <span className="text-cyan-500">Element: </span>
                                                                                <span className="text-cyan-300">{element}</span>
                                                                            </span>
                                                                        )}
                                                                        {rarity && (
                                                                            <span className="px-3 py-1.5 bg-amber-900/20 rounded-lg border border-amber-500/30 text-xs font-mono">
                                                                                <span className="text-amber-500">Rarity: </span>
                                                                                <span className="text-amber-300">{rarity}</span>
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </>
                                                        );
                                                    })()}

                                                    {/* Abilities Section */}
                                                    {(() => {
                                                        const rec = selected.cardRecord || {};
                                                        const abilities = rec.abilities || [];
                                                        if (abilities.length === 0) return null;

                                                        return (
                                                            <>
                                                                <div className="h-px bg-gray-800"></div>
                                                                <div className="space-y-3">
                                                                    <div className="flex items-center gap-2 text-rose-400">
                                                                        <rux-icon icon="flash-on" size="small"></rux-icon>
                                                                        <h3 className="font-bold uppercase tracking-wider text-sm">Abilities</h3>
                                                                    </div>
                                                                    <div className="space-y-2">
                                                                        {abilities.map((ability: any, i: number) => (
                                                                            <div key={i} className="bg-rose-900/10 rounded-lg p-3 border border-rose-500/20">
                                                                                <div className="text-sm font-bold text-rose-300 mb-1">{ability.name || ability}</div>
                                                                                {ability.description && (
                                                                                    <p className="text-xs text-gray-400">{ability.description}</p>
                                                                                )}
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            </>
                                                        );
                                                    })()}

                                                    {/* Truth Analysis Section */}
                                                    {showDetailedInfo && (() => {
                                                        const rec = selected.cardRecord || {};
                                                        const truth = rec.truthAnalysis;
                                                        if (!truth || (!truth.facts?.length && !truth.desires?.length)) return null;

                                                        return (
                                                            <>
                                                                <div className="h-px bg-gray-800"></div>
                                                                <div className="space-y-3">
                                                                    <div className="flex items-center gap-2 text-orange-400">
                                                                        <rux-icon icon="psychology" size="small"></rux-icon>
                                                                        <h3 className="font-bold uppercase tracking-wider text-sm">Truth Analysis</h3>
                                                                    </div>
                                                                    <div className="grid grid-cols-2 gap-4">
                                                                        {/* Facts */}
                                                                        <div className="bg-blue-900/20 rounded-lg p-3 border border-blue-500/30">
                                                                            <div className="text-[10px] uppercase font-bold text-blue-400 mb-2 tracking-wider">Facts</div>
                                                                            <ul className="space-y-1">
                                                                                {(truth.facts || []).slice(0, 4).map((fact: string, i: number) => (
                                                                                    <li key={i} className="text-xs text-gray-300 flex gap-2">
                                                                                        <span className="text-blue-400">•</span>
                                                                                        <span className="line-clamp-2">{fact}</span>
                                                                                    </li>
                                                                                ))}
                                                                            </ul>
                                                                        </div>
                                                                        {/* Desires */}
                                                                        <div className="bg-purple-900/20 rounded-lg p-3 border border-purple-500/30">
                                                                            <div className="text-[10px] uppercase font-bold text-purple-400 mb-2 tracking-wider">Desires</div>
                                                                            <ul className="space-y-1">
                                                                                {(truth.desires || []).slice(0, 4).map((desire: string, i: number) => (
                                                                                    <li key={i} className="text-xs text-gray-300 flex gap-2">
                                                                                        <span className="text-purple-400">•</span>
                                                                                        <span className="line-clamp-2">{desire}</span>
                                                                                    </li>
                                                                                ))}
                                                                            </ul>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </>
                                                        );
                                                    })()}

                                                    {/* Provenance Section */}
                                                    {(() => {
                                                        const rec = selected.cardRecord || {};
                                                        const prov = rec.provenance;
                                                        if (!prov) return null;

                                                        return (
                                                            <>
                                                                <div className="h-px bg-gray-800"></div>
                                                                <div className="space-y-3">
                                                                    <div className="flex items-center gap-2 text-teal-400">
                                                                        <rux-icon icon="fingerprint" size="small"></rux-icon>
                                                                        <h3 className="font-bold uppercase tracking-wider text-sm">Provenance</h3>
                                                                    </div>
                                                                    <div className="bg-gray-800/30 rounded-lg p-4 border border-gray-700/50 space-y-2 text-xs">
                                                                        {prov.leo && (
                                                                            <div className="flex justify-between">
                                                                                <span className="text-gray-500">LEO</span>
                                                                                <span className="text-gray-300 font-mono">{prov.leo.commonName || prov.leo.modelName}</span>
                                                                            </div>
                                                                        )}
                                                                        {prov.thor && (
                                                                            <div className="flex justify-between">
                                                                                <span className="text-gray-500">THOR</span>
                                                                                <span className="text-gray-300 font-mono">{prov.thor.commonName || prov.thor.modelName}</span>
                                                                            </div>
                                                                        )}
                                                                        {prov.image && (
                                                                            <div className="flex justify-between">
                                                                                <span className="text-gray-500">IMAGE</span>
                                                                                <span className="text-gray-300 font-mono">{prov.image.commonName || prov.image.modelName}</span>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </>
                                                        );
                                                    })()}
                                                </div>
                                            )}

                                            {/* Loop Video Generation Details - Show for loop video cards */}
                                            {selected.cardRecord?.generationParams?.loopMode && (
                                                <>
                                                    <div className="h-px bg-gray-800"></div>
                                                    <div className="space-y-4">
                                                        <div className="flex items-center gap-2 text-purple-400">
                                                            <rux-icon icon="loop" size="small"></rux-icon>
                                                            <h3 className="font-bold uppercase tracking-wider text-sm">Loop Video Details</h3>
                                                        </div>

                                                        {/* View Parent Image Card Button */}
                                                        {selected.cardRecord?.parentCardId && (
                                                            <button
                                                                onClick={() => {
                                                                    const parentCard = cards.find(c => c.cardId === selected.cardRecord?.parentCardId);
                                                                    if (parentCard) {
                                                                        setSelected(parentCard);
                                                                    } else {
                                                                        loadCards(selected.cardRecord?.parentCardId);
                                                                    }
                                                                }}
                                                                className="w-full py-2 px-4 bg-cyan-900/30 hover:bg-cyan-900/50 border border-cyan-500/50 rounded-lg flex items-center justify-center gap-2 text-cyan-300 transition-all"
                                                            >
                                                                <rux-icon icon="image" size="small"></rux-icon>
                                                                <span className="font-bold text-sm">← View Source Image Card</span>
                                                            </button>
                                                        )}

                                                        {/* Loop Prompt */}
                                                        <div className="bg-purple-900/20 border border-purple-500/30 rounded-lg p-4">
                                                            <div className="text-[10px] uppercase font-bold text-purple-400 mb-2 tracking-wider">
                                                                AI-Crafted Motion Prompt
                                                            </div>
                                                            <p className="text-gray-300 text-sm leading-relaxed">
                                                                {selected.cardRecord?.generationParams?.loopPrompt || 'No prompt available'}
                                                            </p>
                                                        </div>

                                                        {/* Source Image Info */}
                                                        {selected.cardRecord?.sourceImage && (
                                                            <div className="grid grid-cols-2 gap-4 text-xs">
                                                                <div>
                                                                    <div className="text-gray-500 mb-1">Model</div>
                                                                    <div className="text-gray-300 font-mono">
                                                                        {selected.cardRecord?.generationParams?.model || 'Veo 3.1'}
                                                                    </div>
                                                                </div>
                                                                <div>
                                                                    <div className="text-gray-500 mb-1">Parent</div>
                                                                    <div className="text-gray-300 font-mono truncate" title={selected.cardRecord?.parentCardId}>
                                                                        {selected.cardRecord?.parentCardId?.slice(0, 20)}...
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        )}

                                                        {/* Original Image Prompt */}
                                                        {selected.cardRecord?.sourceImage?.craftedPrompt && (
                                                            <div className="bg-gray-800/50 border border-gray-700 rounded-lg p-4">
                                                                <div className="text-[10px] uppercase font-bold text-gray-500 mb-2 tracking-wider">
                                                                    Original Image Prompt
                                                                </div>
                                                                <p className="text-gray-400 text-sm leading-relaxed">
                                                                    {selected.cardRecord?.sourceImage?.craftedPrompt}
                                                                </p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </>
                                            )}

                                            {/* Image Card Details - Show for generated image cards */}
                                            {selected.mediaKind === 'image' && selected.cardRecord?.subType === 'generated' && (
                                                <>
                                                    <div className="h-px bg-gray-800"></div>
                                                    <div className="space-y-4">
                                                        <div className="flex items-center gap-2 text-cyan-400">
                                                            <rux-icon icon="image" size="small"></rux-icon>
                                                            <h3 className="font-bold uppercase tracking-wider text-sm">Image Details</h3>
                                                        </div>

                                                        {/* Generation Prompt */}
                                                        {selected.cardRecord?.generationPrompt && (
                                                            <div className="bg-cyan-900/20 border border-cyan-500/30 rounded-lg p-4">
                                                                <div className="text-[10px] uppercase font-bold text-cyan-400 mb-2 tracking-wider">
                                                                    AI-Crafted Image Prompt
                                                                </div>
                                                                <p className="text-gray-300 text-sm leading-relaxed">
                                                                    {selected.cardRecord?.generationPrompt}
                                                                </p>
                                                            </div>
                                                        )}

                                                        {/* Generation Info */}
                                                        <div className="grid grid-cols-2 gap-4 text-xs">
                                                            <div>
                                                                <div className="text-gray-500 mb-1">Model</div>
                                                                <div className="text-gray-300 font-mono">
                                                                    {selected.cardRecord?.generationModel || 'Unknown'}
                                                                </div>
                                                            </div>
                                                            <div>
                                                                <div className="text-gray-500 mb-1">Series #</div>
                                                                <div className="text-gray-300 font-mono">
                                                                    #{selected.cardRecord?.generationIndex || 1}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* Create Loop Video Button / Status */}
                                                        {(() => {
                                                            const hasLoopVideo = selected.cardRecord?.children?.some((c: any) => c.type === 'loop-video');
                                                            const loopStatus = loopGenStatus[selected.cardId];
                                                            const isGenerating = loopStatus?.status === 'generating';

                                                            if (hasLoopVideo) {
                                                                // Already has loop video - show success state
                                                                return (
                                                                    <div className="pt-2">
                                                                        <div className="w-full py-3 px-4 bg-green-900/20 border border-green-500/30 rounded-lg flex items-center justify-center gap-2 text-green-400">
                                                                            <rux-icon icon="check-circle" size="small"></rux-icon>
                                                                            <span className="font-bold uppercase text-sm tracking-wider">Loop Video Created</span>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            }

                                                            if (isGenerating) {
                                                                // Currently generating
                                                                return (
                                                                    <div className="pt-2">
                                                                        <div className="w-full py-3 px-4 bg-purple-900/40 border border-purple-500/50 rounded-lg flex items-center justify-center gap-2 text-purple-300 animate-pulse">
                                                                            <rux-icon icon="autorenew" size="small" className="animate-spin"></rux-icon>
                                                                            <span className="font-bold uppercase text-sm tracking-wider">Creating Loop Video...</span>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            }

                                                            // Show create button
                                                            return (
                                                                <div className="pt-2">
                                                                    <button
                                                                        onClick={() => handleCreateLoopVideoFromImageCard(selected)}
                                                                        className="w-full py-3 px-4 bg-purple-900/30 hover:bg-purple-900/50 border border-purple-500/50 rounded-lg flex items-center justify-center gap-2 text-purple-300 transition-all hover:border-purple-400"
                                                                    >
                                                                        <rux-icon icon="movie" size="small"></rux-icon>
                                                                        <span className="font-bold uppercase text-sm tracking-wider">Create Loop Video</span>
                                                                    </button>
                                                                </div>
                                                            );
                                                        })()}

                                                        {/* Child Loop Videos */}
                                                        {selected.cardRecord?.children?.filter((c: any) => c.type === 'loop-video').length > 0 && (
                                                            <div className="pt-4">
                                                                <div className="text-[10px] uppercase font-bold text-gray-500 mb-3 tracking-wider">
                                                                    Derived Loop Videos
                                                                </div>
                                                                <div className="grid grid-cols-2 gap-2">
                                                                    {selected.cardRecord.children.filter((c: any) => c.type === 'loop-video').map((child: any) => (
                                                                        <button
                                                                            key={child.cardId}
                                                                            onClick={() => {
                                                                                const videoCard = cards.find(c => c.cardId === child.cardId);
                                                                                if (videoCard) setSelected(videoCard);
                                                                                else loadCards(child.cardId);
                                                                            }}
                                                                            className="p-3 bg-purple-900/20 border border-purple-500/30 rounded-lg text-left hover:bg-purple-900/40 transition-colors"
                                                                        >
                                                                            <div className="flex items-center gap-2 text-purple-300">
                                                                                <rux-icon icon="loop" size="extra-small"></rux-icon>
                                                                                <span className="text-xs font-mono truncate">{child.label || 'Loop Video'}</span>
                                                                            </div>
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                </>
                                            )}

                                            <div className="h-px bg-gray-800"></div>

                                            {/* AI Image Generation Panel */}
                                            {(() => {
                                                const imageSet = getImageSet(selected);
                                                const imageCount = imageSet.images.length;
                                                return (
                                                    <div className="space-y-4">
                                                        <div className="flex items-center justify-between">
                                                            <div className="flex items-center gap-2 text-cyan-400">
                                                                <rux-icon icon="auto-awesome" size="small"></rux-icon>
                                                                <h3 className="font-bold uppercase tracking-wider text-sm">
                                                                    AI Images {imageCount > 0 && <span className="text-gray-500">({imageCount})</span>}
                                                                </h3>
                                                            </div>
                                                        </div>

                                                        {/* Image Gallery - Show if images exist */}
                                                        {imageCount > 0 && (
                                                            <div className="grid grid-cols-3 gap-2">
                                                                {imageSet.displayOrder.map((imgIdx, displayPos) => {
                                                                    const img = imageSet.images[imgIdx];
                                                                    if (!img) return null;
                                                                    const isHero = imgIdx === imageSet.heroIndex;

                                                                    // Check for loop video (supports both new and legacy)
                                                                    // NEW TAXONOMY: Look up Image Card's children for loop-video
                                                                    let hasLoop = img.loopVideo?.status === 'complete';
                                                                    let loopVideoPath = img.loopVideo?.localPath;

                                                                    if (img.isCard && img.cardId) {
                                                                        const imageCard = cards.find(c => c.cardId === img.cardId);
                                                                        const loopChild = imageCard?.cardRecord?.children?.find((c: any) => c.type === 'loop-video');
                                                                        if (loopChild) {
                                                                            hasLoop = true;
                                                                            loopVideoPath = loopChild.videoPath;
                                                                        }
                                                                    }

                                                                    const loopStatus = loopGenStatus[img.id] || loopGenStatus[img.cardId];
                                                                    const isGeneratingLoop = loopStatus?.status === 'generating' || loopStatus?.status === 'crafted';
                                                                    const isHovered = hoveredImageId === img.id;

                                                                    return (
                                                                        <div
                                                                            key={img.id || imgIdx}
                                                                            className={`relative group aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${isGeneratingLoop
                                                                                ? 'border-purple-500 animate-pulse shadow-[0_0_15px_rgba(168,85,247,0.4)]'
                                                                                : hasLoop
                                                                                    ? 'has-loop-video'
                                                                                    : isHero
                                                                                        ? 'border-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.3)]'
                                                                                        : 'border-gray-700 hover:border-cyan-500/50'
                                                                                }`}
                                                                            onMouseEnter={() => setHoveredImageId(img.id)}
                                                                            onMouseLeave={() => setHoveredImageId(null)}
                                                                            onClick={() => {
                                                                                // NEW TAXONOMY: Navigate to Image Card if it's a card
                                                                                if (img.isCard && img.cardId) {
                                                                                    const imageCard = cards.find(c => c.cardId === img.cardId);
                                                                                    if (imageCard) {
                                                                                        setSelected(imageCard);
                                                                                    } else {
                                                                                        // Card not in local list, try to load it
                                                                                        loadCards(img.cardId);
                                                                                    }
                                                                                }
                                                                                // LEGACY: Navigate to loop video if exists
                                                                                else if (hasLoop && img.loopVideo?.cardId) {
                                                                                    handleNavigateToLoopVideo(img.loopVideo.cardId);
                                                                                }
                                                                            }}
                                                                        >
                                                                            {/* Base Image */}
                                                                            <img
                                                                                src={img.imageUrl || toFileUrl(img.localPath)}
                                                                                alt={`Image #${img.creationOrder + 1}`}
                                                                                className={`w-full h-full object-cover transition-opacity ${hasLoop && isHovered ? 'opacity-0' : 'opacity-100'
                                                                                    }`}
                                                                            />

                                                                            {/* Loop Video Preview on Hover */}
                                                                            {hasLoop && loopVideoPath && isHovered && (
                                                                                <video
                                                                                    src={toFileUrl(loopVideoPath)}
                                                                                    autoPlay
                                                                                    loop
                                                                                    muted
                                                                                    playsInline
                                                                                    preload="metadata"
                                                                                    className="absolute inset-0 w-full h-full object-cover"
                                                                                />
                                                                            )}

                                                                            {/* Loop Video Badge */}
                                                                            {hasLoop && (
                                                                                <div className="absolute top-1 right-1 bg-purple-500 text-white text-[8px] font-bold px-1 py-0.5 rounded flex items-center gap-0.5">
                                                                                    <rux-icon icon="loop" size="extra-small"></rux-icon>
                                                                                    LOOP
                                                                                </div>
                                                                            )}

                                                                            {/* Generating Loop Overlay */}
                                                                            {isGeneratingLoop && (
                                                                                <div className="absolute inset-0 bg-purple-900/70 flex flex-col items-center justify-center">
                                                                                    <rux-icon icon="autorenew" size="small" className="animate-spin text-purple-300"></rux-icon>
                                                                                    <span className="text-[8px] text-purple-200 mt-1">
                                                                                        {loopStatus?.progress ? `${loopStatus.progress}%` : 'Creating...'}
                                                                                    </span>
                                                                                </div>
                                                                            )}

                                                                            {/* Hero badge */}
                                                                            {isHero && (
                                                                                <div className="absolute top-1 left-1 bg-amber-500 text-black text-[8px] font-bold px-1 py-0.5 rounded flex items-center gap-0.5">
                                                                                    <rux-icon icon="star" size="extra-small"></rux-icon>
                                                                                    HERO
                                                                                </div>
                                                                            )}

                                                                            {/* Creation order badge */}
                                                                            <div className="absolute bottom-1 right-1 bg-black/70 text-gray-300 text-[10px] font-mono px-1.5 py-0.5 rounded">
                                                                                #{img.creationOrder + 1}
                                                                            </div>

                                                                            {/* Image Card indicator */}
                                                                            {img.isCard && (
                                                                                <div className="absolute bottom-1 left-1 bg-cyan-500/80 text-white text-[8px] font-bold px-1 py-0.5 rounded flex items-center gap-0.5">
                                                                                    <rux-icon icon="open-in-new" size="extra-small"></rux-icon>
                                                                                </div>
                                                                            )}

                                                                            {/* Hover controls */}
                                                                            {!isGeneratingLoop && (
                                                                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                                                                                    {/* View Image Card Button (new taxonomy) */}
                                                                                    {img.isCard && img.cardId && (
                                                                                        <button
                                                                                            onClick={(e) => {
                                                                                                e.stopPropagation();
                                                                                                const imageCard = cards.find(c => c.cardId === img.cardId);
                                                                                                if (imageCard) setSelected(imageCard);
                                                                                                else loadCards(img.cardId);
                                                                                            }}
                                                                                            className="p-1.5 bg-cyan-500/30 hover:bg-cyan-500/50 rounded text-cyan-300"
                                                                                            title="View Image Card"
                                                                                        >
                                                                                            <rux-icon icon="open-in-new" size="extra-small"></rux-icon>
                                                                                        </button>
                                                                                    )}
                                                                                    {/* Create Loop Button */}
                                                                                    {!hasLoop && (
                                                                                        <button
                                                                                            onClick={(e) => { e.stopPropagation(); handleCreateLoopVideo(imgIdx); }}
                                                                                            className="p-1.5 bg-purple-500/30 hover:bg-purple-500/50 rounded text-purple-300"
                                                                                            title="Create Loop Video"
                                                                                        >
                                                                                            <rux-icon icon="movie" size="extra-small"></rux-icon>
                                                                                        </button>
                                                                                    )}
                                                                                    {!isHero && (
                                                                                        <button
                                                                                            onClick={(e) => { e.stopPropagation(); handleSetHeroImage(imgIdx); }}
                                                                                            className="p-1.5 bg-amber-500/20 hover:bg-amber-500/40 rounded text-amber-400"
                                                                                            title="Set as Hero"
                                                                                        >
                                                                                            <rux-icon icon="star" size="extra-small"></rux-icon>
                                                                                        </button>
                                                                                    )}
                                                                                    {displayPos > 0 && (
                                                                                        <button
                                                                                            onClick={(e) => { e.stopPropagation(); handleMoveImage(imgIdx, 'up'); }}
                                                                                            className="p-1.5 bg-gray-500/20 hover:bg-gray-500/40 rounded text-gray-300"
                                                                                            title="Move Left"
                                                                                        >
                                                                                            <rux-icon icon="chevron-left" size="extra-small"></rux-icon>
                                                                                        </button>
                                                                                    )}
                                                                                    {displayPos < imageCount - 1 && (
                                                                                        <button
                                                                                            onClick={(e) => { e.stopPropagation(); handleMoveImage(imgIdx, 'down'); }}
                                                                                            className="p-1.5 bg-gray-500/20 hover:bg-gray-500/40 rounded text-gray-300"
                                                                                            title="Move Right"
                                                                                        >
                                                                                            <rux-icon icon="chevron-right" size="extra-small"></rux-icon>
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}

                                                        {/* Provider Selector */}
                                                        <div className="flex flex-wrap gap-2 mb-2 bg-gray-900/50 p-1 rounded-lg">
                                                            <button
                                                                onClick={() => setImageProvider('hapa-ltx')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${imageProvider === 'hapa-ltx'
                                                                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                            >
                                                                Hapa LTX
                                                            </button>
                                                            <button
                                                                onClick={() => setImageProvider('openai-image')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${imageProvider === 'openai-image'
                                                                    ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                            >
                                                                OpenAI Image
                                                            </button>
                                                            <button
                                                                onClick={() => setImageProvider('gemini')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${imageProvider === 'gemini'
                                                                    ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                            >
                                                                Gemini (Cloud)
                                                            </button>
                                                            <button
                                                                onClick={() => setImageProvider('hapa-media')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${imageProvider === 'hapa-media'
                                                                    ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                            >
                                                                Hapa Media
                                                            </button>
                                                            <button
                                                                onClick={() => setImageProvider('local-vision')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors flex items-center justify-center gap-1 ${imageProvider === 'local-vision'
                                                                    ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                            >
                                                                Local Vision
                                                                {imageProvider !== 'local-vision' && localVisionStatus.running && (
                                                                    <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
                                                                )}
                                                            </button>
                                                        </div>

                                                        <div className="flex flex-wrap gap-2 mb-2 bg-gray-900/50 p-1 rounded-lg">
                                                            <button
                                                                onClick={() => setLoopVideoProvider('hapa-ltx')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${loopVideoProvider === 'hapa-ltx'
                                                                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                                title="Create loops with the local Hapa LTX node"
                                                            >
                                                                Loop: Hapa LTX
                                                            </button>
                                                            <button
                                                                onClick={() => setLoopVideoProvider('sora-2')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${loopVideoProvider === 'sora-2'
                                                                    ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                                title="Create paid loops with OpenAI Sora 2"
                                                            >
                                                                Loop: Sora 2
                                                            </button>
                                                            <button
                                                                onClick={() => setLoopVideoProvider('sora-2-pro')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${loopVideoProvider === 'sora-2-pro'
                                                                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                                title="Create paid loops with OpenAI Sora 2 Pro"
                                                            >
                                                                Loop: Sora Pro
                                                            </button>
                                                            <button
                                                                onClick={() => setLoopVideoProvider('xai-grok-imagine')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${loopVideoProvider === 'xai-grok-imagine'
                                                                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                                title="Create paid loops with xAI Grok Imagine"
                                                            >
                                                                Loop: Grok
                                                            </button>
                                                            <button
                                                                onClick={() => setLoopVideoProvider('openrouter-veo-3.1')}
                                                                className={`flex-1 py-1.5 text-xs font-bold rounded transition-colors ${loopVideoProvider === 'openrouter-veo-3.1'
                                                                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                                                    : 'text-gray-500 hover:text-gray-300'
                                                                    }`}
                                                                title="Create paid loops with OpenRouter Veo 3.1"
                                                            >
                                                                Loop: Veo 3.1
                                                            </button>
                                                        </div>

                                                        {/* Local Vision Status Warning */}
                                                        {imageProvider === 'local-vision' && !localVisionStatus.running && (
                                                            <div className="mb-2 px-2 py-1.5 bg-red-900/20 border border-red-500/30 rounded text-[10px] text-red-300 flex items-center gap-2">
                                                                <rux-icon icon="warning" size="extra-small"></rux-icon>
                                                                {/* Assuming Link is available, or use window.location */}
                                                                <span>Server offline. Check Local Vision settings.</span>
                                                            </div>
                                                        )}

                                                        {/* Generate Button */}
                                                        <button
                                                            onClick={() => handleGenerateImage(false)}
                                                            disabled={
                                                                (imageGenState !== 'idle' && imageGenState !== 'error') ||
                                                                (imageProvider === 'local-vision' && !localVisionStatus.running)
                                                            }
                                                            className={`w-full p-4 rounded-lg border-2 transition-all duration-300 flex items-center justify-center gap-3 ${imageGenState === 'complete'
                                                                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                                                                : imageGenState === 'error'
                                                                    ? 'bg-red-500/20 border-red-500/50 text-red-400'
                                                                    : imageGenState === 'crafting' || imageGenState === 'generating' || imageGenState === 'looping'
                                                                        ? 'bg-cyan-500/10 border-cyan-500/50 text-cyan-400 animate-neon-pulse'
                                                                        : 'bg-cyan-500/10 border-cyan-500/50 text-cyan-400 hover:bg-cyan-500/20 hover:shadow-[0_0_20px_rgba(34,211,238,0.3)]'
                                                                }`}
                                                        >
                                                            {imageGenState === 'crafting' ? (
                                                                <>
                                                                    <rux-icon icon="psychology" size="small" className="animate-pulse"></rux-icon>
                                                                    <span className="text-sm font-bold uppercase tracking-wider">Crafting Vision...</span>
                                                                </>
                                                            ) : imageGenState === 'generating' ? (
                                                                <>
                                                                    <rux-icon icon="brush" size="small" className="animate-spin"></rux-icon>
                                                                    <span className="text-sm font-bold uppercase tracking-wider">Manifesting #{imageCount + 1}...</span>
                                                                </>
                                                            ) : imageGenState === 'looping' ? (
                                                                <>
                                                                    <rux-icon icon="movie" size="small" className="animate-spin"></rux-icon>
                                                                    <span className="text-sm font-bold uppercase tracking-wider">Creating Loop...</span>
                                                                </>
                                                            ) : imageGenState === 'complete' ? (
                                                                <>
                                                                    <rux-icon icon="check-circle" size="small"></rux-icon>
                                                                    <span className="text-sm font-bold uppercase tracking-wider">Image #{imageCount} Created!</span>
                                                                </>
                                                            ) : imageGenState === 'error' ? (
                                                                <>
                                                                    <rux-icon icon="error" size="small"></rux-icon>
                                                                    <span className="text-xs">{imageGenError || 'Generation failed'}</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <rux-icon icon="auto-awesome" size="small"></rux-icon>
                                                                    <span className="text-sm font-bold uppercase tracking-wider">
                                                                        {imageCount > 0 ? `Generate Next Image (#${imageCount + 1})` : 'Create Image'}
                                                                    </span>
                                                                </>
                                                            )}
                                                        </button>
                                                        <button
                                                            onClick={() => handleGenerateImage(true)}
                                                            disabled={
                                                                (imageGenState !== 'idle' && imageGenState !== 'error') ||
                                                                (imageProvider === 'local-vision' && !localVisionStatus.running)
                                                            }
                                                            className="w-full p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                                        >
                                                            <rux-icon icon="movie" size="small"></rux-icon>
                                                            <span className="text-xs font-bold uppercase tracking-wider">
                                                                Create Image + Loop
                                                            </span>
                                                        </button>
                                                    </div>
                                                );
                                            })()}

                                            <div className="h-px bg-gray-800"></div>

                                            {/* Extraction Panel - Only for video cards */}
                                            {selected.mediaKind === 'video' && (
                                                <div className="space-y-4">
                                                    <div className="flex items-center gap-2 text-purple-400">
                                                        <rux-icon icon="content-cut" size="small"></rux-icon>
                                                        <h3 className="font-bold uppercase tracking-wider text-sm">Extract Media</h3>
                                                    </div>
                                                    <div className="flex gap-3">
                                                        {(['first-frame', 'last-frame', 'audio'] as const).map((extractType) => {
                                                            const isExtracting = extracting[`${selected.cardId}-${extractType}`];
                                                            const isDone = hasExtractionChild(selected, extractType);
                                                            const config = {
                                                                'first-frame': { icon: 'first-page', label: 'First Frame' },
                                                                'last-frame': { icon: 'last-page', label: 'Last Frame' },
                                                                'audio': { icon: 'audiotrack', label: 'Audio' }
                                                            }[extractType];

                                                            return (
                                                                <button
                                                                    key={extractType}
                                                                    onClick={() => handleExtract(extractType)}
                                                                    disabled={isExtracting || isDone}
                                                                    className={`flex-1 flex flex-col items-center gap-2 p-4 rounded-lg border transition-all ${isDone
                                                                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                                                                        : isExtracting
                                                                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                                                                            : 'bg-purple-500/10 border-purple-500/30 text-purple-400 hover:bg-purple-500/20 animate-extract-pulse'
                                                                        }`}
                                                                    data-tooltip={isDone ? 'Already extracted' : isExtracting ? 'Extracting...' : `Extract ${config.label}`}
                                                                >
                                                                    <rux-icon icon={isDone ? 'check' : config.icon} size="small"></rux-icon>
                                                                    <span className="text-[10px] font-bold uppercase tracking-wider">
                                                                        {isDone ? 'Done' : isExtracting ? 'Working...' : config.label}
                                                                    </span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}

                                            {/* Lineage Panel */}
                                            <div className="space-y-4">
                                                <div className="flex items-center gap-2 text-cyan-400">
                                                    <rux-icon icon="account-tree" size="small"></rux-icon>
                                                    <h3 className="font-bold uppercase tracking-wider text-sm">Card Lineage</h3>
                                                </div>

                                                <div className="bg-gray-800/30 rounded-lg p-4 border border-gray-700/50 space-y-4">
                                                    {/* Parent Card */}
                                                    {(() => {
                                                        const parent = getParentCard(selected);
                                                        const parentThumb = parent ? getMiniThumbnailSrc(parent) : null;
                                                        return parent ? (
                                                            <div>
                                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider mb-2">Parent</div>
                                                                <button
                                                                    onClick={() => navigateToCard(parent, 'parent')}
                                                                    className="w-full flex items-center gap-3 p-3 bg-gray-900/50 rounded-lg border border-gray-700/30 hover:border-purple-500/50 hover:bg-purple-500/10 transition-all group"
                                                                >
                                                                    <div className="w-16 h-16 rounded overflow-hidden border border-gray-700 flex-shrink-0 bg-gray-800">
                                                                        {parentThumb ? (
                                                                            <img src={parentThumb} alt="" className="w-full h-full object-cover" loading="lazy" />
                                                                        ) : parent.mediaKind === 'video' && parent.mediaLocalPath ? (
                                                                            <video src={toFileUrl(parent.mediaLocalPath)} className="w-full h-full object-cover" muted preload="metadata" />
                                                                        ) : (
                                                                            <div className="w-full h-full flex items-center justify-center">
                                                                                <rux-icon icon={parent.mediaKind === 'video' ? 'videocam' : parent.mediaKind === 'audio' ? 'audiotrack' : 'image'} size="small" className="text-gray-600"></rux-icon>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                    <div className="flex-1 text-left">
                                                                        <div className="text-sm text-white group-hover:text-purple-300 truncate">
                                                                            {parent.name || 'Untitled'}
                                                                        </div>
                                                                        <div className="text-[10px] text-gray-500 uppercase">{parent.mediaKind}</div>
                                                                    </div>
                                                                    <rux-icon icon="arrow-upward" size="small" className="text-gray-500 group-hover:text-purple-400"></rux-icon>
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="flex items-center gap-2 text-gray-500">
                                                                <rux-icon icon="star" size="extra-small"></rux-icon>
                                                                <span className="text-xs">Original (No Parent)</span>
                                                            </div>
                                                        );
                                                    })()}

                                                    {/* Children Cards */}
                                                    {(() => {
                                                        const children = getChildCards(selected);
                                                        return children.length > 0 && (
                                                            <div>
                                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider mb-2">
                                                                    Children ({children.length})
                                                                </div>
                                                                <div className="flex gap-2 overflow-x-auto pb-2">
                                                                    {children.map(child => {
                                                                        const childThumb = getMiniThumbnailSrc(child);
                                                                        return (
                                                                            <button
                                                                                key={child.cardId}
                                                                                onClick={() => navigateToCard(child, 'child')}
                                                                                className="flex-shrink-0 flex flex-col items-center gap-1 p-2 bg-gray-900/50 rounded-lg border border-gray-700/30 hover:border-cyan-500/50 hover:bg-cyan-500/10 transition-all group"
                                                                            >
                                                                                <div className="w-14 h-14 rounded overflow-hidden border border-gray-700 bg-gray-800">
                                                                                    {childThumb ? (
                                                                                        <img src={childThumb} alt="" className="w-full h-full object-cover" loading="lazy" />
                                                                                    ) : (
                                                                                        <div className="w-full h-full flex items-center justify-center">
                                                                                            <rux-icon
                                                                                                icon={child.mediaKind === 'audio' ? 'audiotrack' : 'image'}
                                                                                                size="small"
                                                                                                className="text-gray-600"
                                                                                            ></rux-icon>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                                <span className="text-[9px] text-gray-400 truncate max-w-[60px] group-hover:text-cyan-300">
                                                                                    {child.cardRecord?.extractionSource?.type || child.mediaKind}
                                                                                </span>
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>
                                                        );
                                                    })()}

                                                    {/* Siblings */}
                                                    {(() => {
                                                        const siblings = getSiblingCards(selected);
                                                        return siblings.length > 0 && (
                                                            <div>
                                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider mb-2">
                                                                    Siblings ({siblings.length})
                                                                </div>
                                                                <div className="flex gap-2 overflow-x-auto pb-2">
                                                                    {siblings.map(sibling => {
                                                                        const siblingThumb = getMiniThumbnailSrc(sibling);
                                                                        return (
                                                                            <button
                                                                                key={sibling.cardId}
                                                                                onClick={() => navigateToCard(sibling, 'sibling')}
                                                                                className="flex-shrink-0 flex flex-col items-center gap-1 p-2 bg-gray-900/50 rounded-lg border border-gray-700/30 hover:border-pink-500/50 hover:bg-pink-500/10 transition-all group"
                                                                            >
                                                                                <div className="w-12 h-12 rounded overflow-hidden border border-gray-700 bg-gray-800">
                                                                                    {siblingThumb ? (
                                                                                        <img src={siblingThumb} alt="" className="w-full h-full object-cover" loading="lazy" />
                                                                                    ) : (
                                                                                        <div className="w-full h-full flex items-center justify-center">
                                                                                            <rux-icon
                                                                                                icon={sibling.mediaKind === 'audio' ? 'audiotrack' : 'image'}
                                                                                                size="extra-small"
                                                                                                className="text-gray-600"
                                                                                            ></rux-icon>
                                                                                        </div>
                                                                                    )}
                                                                                </div>
                                                                                <span className="text-[9px] text-gray-400 truncate max-w-[50px] group-hover:text-pink-300">
                                                                                    {sibling.cardRecord?.extractionSource?.type || sibling.mediaKind}
                                                                                </span>
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            </div>

                                            <div className="h-px bg-gray-800"></div>

                                            {/* Wormhole Section */}
                                            <div className="space-y-4">
                                                <div className="flex items-center gap-2 text-emerald-400">
                                                    <rux-icon icon="cloud-queue" size="small"></rux-icon>
                                                    <h3 className="font-bold uppercase tracking-wider text-sm">Wormhole Status</h3>
                                                </div>

                                                {selectedWormholeProcessing ? (
                                                    <div className="bg-gray-800/30 rounded-lg p-4 border border-gray-700/50">
                                                        <div className="flex flex-wrap gap-2 mb-4">
                                                            {renderWormholeStepBadge('Ingest', selectedWormholeProcessing.ingest)}
                                                            {renderWormholeStepBadge('Transcription', selectedWormholeProcessing.transcription)}
                                                            {renderWormholeStepBadge('Summarization', selectedWormholeProcessing.summarization)}
                                                            {renderWormholeStepBadge('Key terms', selectedWormholeProcessing.keyTerms)}
                                                            {renderWormholeStepBadge('Wiki update', selectedWormholeProcessing.wikiUpdate)}
                                                        </div>

                                                        {/* Run Stats */}
                                                        <div className="grid grid-cols-3 gap-4 mb-4 border-t border-gray-700/50 pt-4">
                                                            <div className="flex flex-col items-center p-3 bg-gray-900/50 rounded-lg border border-gray-700/30">
                                                                <rux-icon icon="subject" size="small" className="text-cyan-400 mb-1"></rux-icon>
                                                                <span className="text-2xl font-bold text-white">{selected.cardRecord?.summaries?.length || 0}</span>
                                                                <span className="text-[10px] text-gray-500 uppercase tracking-wider">Summaries</span>
                                                            </div>
                                                            <div className="flex flex-col items-center p-3 bg-gray-900/50 rounded-lg border border-gray-700/30">
                                                                <rux-icon icon="local-offer" size="small" className="text-purple-400 mb-1"></rux-icon>
                                                                <span className="text-2xl font-bold text-white">{selected.cardRecord?.keyTerms?.length || 0}</span>
                                                                <span className="text-[10px] text-gray-500 uppercase tracking-wider">Key Terms</span>
                                                            </div>
                                                            <div className="flex flex-col items-center p-3 bg-gray-900/50 rounded-lg border border-gray-700/30">
                                                                <rux-icon icon="public" size="small" className="text-emerald-400 mb-1"></rux-icon>
                                                                <span className="text-2xl font-bold text-white">{selected.cardRecord?.wormhole?.wikiEntries?.length || 0}</span>
                                                                <span className="text-[10px] text-gray-500 uppercase tracking-wider">Wiki Entries</span>
                                                            </div>
                                                        </div>

                                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                                                            <rux-button
                                                                size="small"
                                                                secondary
                                                                onClick={() => runWormholeStep('summarization')}
                                                                disabled={wormholeActionPending}
                                                            >
                                                                {wormholeActionPending && activeWormholeStep === 'summarization' ? (
                                                                    <>
                                                                        <rux-icon
                                                                            icon="sync"
                                                                            size="extra-small"
                                                                            className="animate-spin mr-1"
                                                                        ></rux-icon>
                                                                        Running…
                                                                    </>
                                                                ) : (
                                                                    'Run Summarization'
                                                                )}
                                                            </rux-button>
                                                            <rux-button
                                                                size="small"
                                                                secondary
                                                                onClick={() => runWormholeStep('keyTerms')}
                                                                disabled={wormholeActionPending}
                                                            >
                                                                {wormholeActionPending && activeWormholeStep === 'keyTerms' ? (
                                                                    <>
                                                                        <rux-icon
                                                                            icon="sync"
                                                                            size="extra-small"
                                                                            className="animate-spin mr-1"
                                                                        ></rux-icon>
                                                                        Running…
                                                                    </>
                                                                ) : (
                                                                    'Run Key Terms'
                                                                )}
                                                            </rux-button>
                                                            <rux-button
                                                                size="small"
                                                                secondary
                                                                onClick={() => runWormholeStep('wikiUpdate')}
                                                                disabled={wormholeActionPending}
                                                            >
                                                                {wormholeActionPending && activeWormholeStep === 'wikiUpdate' ? (
                                                                    <>
                                                                        <rux-icon
                                                                            icon="sync"
                                                                            size="extra-small"
                                                                            className="animate-spin mr-1"
                                                                        ></rux-icon>
                                                                        Running…
                                                                    </>
                                                                ) : (
                                                                    'Run Wiki Update'
                                                                )}
                                                            </rux-button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="text-gray-500 text-sm italic">
                                                        No Wormhole data associated with this card.
                                                    </div>
                                                )}
                                            </div>

                                            {/* SCROLLS Section - Context documents for LLM analysis */}
                                            <div className="space-y-4">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-2 text-amber-400">
                                                        <rux-icon icon="description" size="small"></rux-icon>
                                                        <h3 className="font-bold uppercase tracking-wider text-sm">Scrolls (Context)</h3>
                                                    </div>
                                                    <button
                                                        onClick={async () => {
                                                            if (!window.electronAPI?.getTextCardsForScroll) return;
                                                            try {
                                                                const textCards = await window.electronAPI.getTextCardsForScroll();
                                                                setAvailableScrollCards(textCards || []);
                                                                setShowScrollPicker(true);
                                                            } catch (e) {
                                                                console.error('Failed to load text cards:', e);
                                                            }
                                                        }}
                                                        className="text-xs px-3 py-1 bg-amber-900/30 hover:bg-amber-900/50 border border-amber-500/30 rounded text-amber-300 transition-colors"
                                                    >
                                                        + Attach Scroll
                                                    </button>
                                                </div>

                                                {/* Attached Scrolls */}
                                                {selected.cardRecord?.scrolls && selected.cardRecord.scrolls.length > 0 ? (
                                                    <div className="space-y-2">
                                                        {selected.cardRecord.scrolls.map((scroll: any) => (
                                                            <div
                                                                key={scroll.cardId}
                                                                className="flex items-center justify-between p-3 bg-amber-900/20 border border-amber-500/30 rounded-lg"
                                                            >
                                                                <div className="flex items-center gap-2">
                                                                    <rux-icon icon="text-snippet" size="extra-small" className="text-amber-300"></rux-icon>
                                                                    <span className="text-sm text-amber-200 font-mono truncate max-w-[200px]">
                                                                        {scroll.label || scroll.cardId}
                                                                    </span>
                                                                </div>
                                                                <button
                                                                    onClick={async () => {
                                                                        if (!window.electronAPI?.detachCardScroll || !selected) return;
                                                                        try {
                                                                            await window.electronAPI.detachCardScroll({
                                                                                cardId: selected.cardId,
                                                                                scrollCardId: scroll.cardId,
                                                                            });
                                                                            await refreshCardFromBackend(selected.cardId);
                                                                        } catch (e: any) {
                                                                            setError(e?.message || 'Failed to detach scroll');
                                                                        }
                                                                    }}
                                                                    className="text-red-400 hover:text-red-300 text-xs px-2"
                                                                    title="Remove scroll"
                                                                >
                                                                    ✕
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <div className="text-gray-500 text-xs italic p-3 bg-gray-900/30 rounded-lg border border-gray-800">
                                                        No scrolls attached. Attach a text/markdown card to provide context for AI analysis.
                                                    </div>
                                                )}
                                            </div>
                                                </>
                                            )}

                                            {/* Raw Data Section */}
                                            {inspectorTab === 'raw' && (
                                            <div className="space-y-2">
                                                <div className="flex items-center gap-2 text-gray-500">
                                                    <rux-icon icon="code" size="small"></rux-icon>
                                                    <h3 className="font-bold uppercase tracking-wider text-xs">Raw Metadata</h3>
                                                </div>
                                                <div className="rounded border border-amber-700/40 bg-amber-950/20 p-3 text-xs text-amber-100">
                                                    Raw records are shown only on this tab and use the existing inspector redaction pass for payload-like fields.
                                                </div>
                                                <pre className="bg-black/50 border border-gray-800 rounded-lg p-4 text-[10px] font-mono text-gray-400 overflow-x-auto max-h-60 custom-scrollbar">
                                                    {JSON.stringify(sanitizeCardRecord(selected.cardRecord || selected.raw), null, 2)}
                                                </pre>
                                            </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Lightbox Modal for Full-Screen Image View */}
            {showLightbox && selected && (
                <div
                    className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center cursor-zoom-out"
                    onClick={() => setShowLightbox(false)}
                >
                    <div className="absolute top-4 right-4 flex gap-2 z-10">
                        <button
                            onClick={async (e) => {
                                e.stopPropagation();
                                const rec = selected.cardRecord || {};
                                const imgPath = rec.mediaPrompts?.generated_image_local || selected.thumbnail || selected.mediaLocalPath;
                                if (imgPath) {
                                    await downloadMedia(
                                        toFileUrl(imgPath),
                                        `${selected.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.png`,
                                        'image'
                                    );
                                }
                            }}
                            className="p-2 bg-gray-800/80 hover:bg-gray-700 rounded-full text-white transition-colors"
                            title="Download image"
                            aria-label="Download image"
                        >
                            <rux-icon icon="download" size="small"></rux-icon>
                        </button>
                        <button
                            onClick={(e) => { e.stopPropagation(); setShowLightbox(false); }}
                            className="p-2 bg-gray-800/80 hover:bg-gray-700 rounded-full text-white transition-colors"
                            title="Close lightbox"
                            aria-label="Close lightbox"
                        >
                            <rux-icon icon="close" size="small"></rux-icon>
                        </button>
                    </div>
                    <img
                        src={(() => {
                            const rec = selected.cardRecord || {};
                            const imgPath = rec.mediaPrompts?.generated_image_local || selected.thumbnail || selected.mediaLocalPath;
                            return imgPath ? toFileUrl(imgPath) : '';
                        })()}
                        alt={selected.name}
                        className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    />
                    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-black/60 px-4 py-2 rounded-full">
                        <span className="text-white font-mono text-sm">{selected.name}</span>
                    </div>
                </div>
            )}



            {/* Scroll Picker Modal */}
            <SendToNodeDialog
                open={sendToNodeOpen && !!selected}
                onClose={() => setSendToNodeOpen(false)}
                selection={{ cardIds: selected ? [selected.cardId] : [] }}
                title={`Send ${selected?.name || 'card'} to node`}
            />

            {showScrollPicker && selected && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
                    <div className="bg-gray-900 border border-amber-500/30 rounded-xl p-6 w-full max-w-md max-h-[70vh] overflow-hidden flex flex-col">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-bold text-amber-400 flex items-center gap-2">
                                <rux-icon icon="description" size="small"></rux-icon>
                                Attach Scroll
                            </h2>
                            <button
                                onClick={() => setShowScrollPicker(false)}
                                className="text-gray-400 hover:text-white text-xl"
                            >
                                ✕
                            </button>
                        </div>

                        <p className="text-sm text-gray-400 mb-4">
                            Select a text or markdown card to attach as context for AI analysis.
                        </p>

                        <div className="flex-1 overflow-y-auto space-y-2 custom-scrollbar">
                            {availableScrollCards.length === 0 ? (
                                <div className="text-gray-500 text-sm italic text-center py-8">
                                    No text or markdown cards found in your library.
                                </div>
                            ) : (
                                availableScrollCards
                                    .filter(sc => sc.cardId !== selected.cardId) // Don't show self
                                    .filter(sc => !selected.cardRecord?.scrolls?.some((s: any) => s.cardId === sc.cardId)) // Don't show already attached
                                    .map(scrollCard => (
                                        <button
                                            key={scrollCard.cardId}
                                            onClick={async () => {
                                                if (!window.electronAPI?.attachCardScroll || scrollAttaching) return;
                                                setScrollAttaching(true);
                                                try {
                                                    await window.electronAPI.attachCardScroll({
                                                        cardId: selected.cardId,
                                                        scrollCardId: scrollCard.cardId,
                                                    });
                                                    await refreshCardFromBackend(selected.cardId);
                                                    setShowScrollPicker(false);
                                                } catch (e: any) {
                                                    setError(e?.message || 'Failed to attach scroll');
                                                } finally {
                                                    setScrollAttaching(false);
                                                }
                                            }}
                                            disabled={scrollAttaching}
                                            className="w-full text-left p-3 bg-gray-800/50 hover:bg-amber-900/30 border border-gray-700 hover:border-amber-500/50 rounded-lg transition-all"
                                        >
                                            <div className="flex items-center gap-3">
                                                <rux-icon
                                                    icon={scrollCard.mediaType === 'markdown' ? 'article' : 'text-snippet'}
                                                    size="small"
                                                    className="text-amber-400"
                                                ></rux-icon>
                                                <div className="flex-1 min-w-0">
                                                    <div className="text-sm text-gray-200 truncate font-mono">
                                                        {scrollCard.name}
                                                    </div>
                                                    <div className="text-xs text-gray-500">
                                                        {scrollCard.mediaType.toUpperCase()}
                                                    </div>
                                                </div>
                                            </div>
                                        </button>
                                    ))
                            )}
                        </div>

                        <div className="mt-4 pt-4 border-t border-gray-800 flex justify-end">
                            <button
                                onClick={() => setShowScrollPicker(false)}
                                className="px-4 py-2 text-sm text-gray-400 hover:text-white transition-colors"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default CardLibrary;
