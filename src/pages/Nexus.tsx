import React, { Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { CardData } from '../components/Card3DViewer/Card3DViewer';
import { createNexusFixtureDataset, type NexusFixtureIndexEntry } from '../components/Card3DViewer/fixtureDatasets';
import { useNavigationHistory } from '../contexts/NavigationHistoryContext';
import { useViewer3DStore } from '../components/Card3DViewer/viewer3DStore';
import { MODE_CONFIG } from '../gravity/uiModes';
import { useUiModeStore } from '../gravity/useUiModeStore';
import { SendToNodeDialog } from '../components/p2p/SendToNodeDialog';
import { useHand } from '../contexts/HandContext';
import { useFormationControlPlane } from '../contexts/FormationControlPlaneContext';

const Card3DViewer = React.lazy(() => import('../components/Card3DViewer/Card3DViewer').then((m) => ({ default: m.Card3DViewer })));

type IndexEntry = NexusFixtureIndexEntry;

const CARD_LIBRARY_CORE_NAME = 'card-library';

const Nexus: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const navHistory = useNavigationHistory();
    const hand = useHand();
    const formationControl = useFormationControlPlane();

    const uiMode = useUiModeStore((s) => s.mode);
    const uiModeState = MODE_CONFIG[uiMode];

    const viewMode = useViewer3DStore((s) => s.viewMode);
    const viewerFocusedCardId = useViewer3DStore((s) => s.focusedCardId);
    const resetView = useViewer3DStore((s) => s.resetView);
    const setViewMode = useViewer3DStore((s) => s.setViewMode);

    const focusedCardId = searchParams.get('cardId') || undefined;
    const from = searchParams.get('from') || '/cards';
    const requestedFixtureSize = React.useMemo(() => {
        const raw = searchParams.get('fixture');
        const parsed = raw ? Number(raw) : 0;
        return parsed === 50 || parsed === 250 || parsed === 1000 ? parsed : null;
    }, [searchParams]);
    const forceFixtureAssetIssue = searchParams.get('assetfail') === '1';

    const [error, setError] = React.useState<string | null>(null);
    const [loading, setLoading] = React.useState(false);
    const [indexEntries, setIndexEntries] = React.useState<IndexEntry[]>([]);
    const [cardRecords, setCardRecords] = React.useState<Record<string, any>>({});

    const [nexusSettings, setNexusSettings] = React.useState<{ globalRenderCap: number; globalPageSize: number } | null>(null);
    const [indexCursor, setIndexCursor] = React.useState<number | null>(null);
    const [indexHasMore, setIndexHasMore] = React.useState<boolean>(true);
    const [searchJobId, setSearchJobId] = React.useState<string | null>(null);
    const [searchLoading, setSearchLoading] = React.useState(false);
    const [sendToNodeOpen, setSendToNodeOpen] = React.useState(false);
    const searchQueryRef = React.useRef<string>('');

    const prefetchedCardIdsRef = React.useRef<Set<string>>(new Set());

    const effectiveFocusedCardId = viewerFocusedCardId || focusedCardId || null;
    const focusedCardName = React.useMemo(() => {
        if (!effectiveFocusedCardId) return null;

        const entry = indexEntries.find((e) => e.cardId === effectiveFocusedCardId);
        if (entry?.name) return entry.name;

        const record = cardRecords[effectiveFocusedCardId];
        if (record && typeof record === 'object') {
            const candidate = (record as any).name ?? (record as any).title ?? (record as any).displayName;
            if (typeof candidate === 'string' && candidate.trim()) return candidate;
        }

        return null;
    }, [cardRecords, effectiveFocusedCardId, indexEntries]);

    const hudOpacity = React.useMemo(() => {
        const o = uiModeState.panelOpacity;
        if (typeof o !== 'number' || !Number.isFinite(o)) return 0.85;
        return Math.min(0.95, Math.max(0.35, o));
    }, [uiModeState.panelOpacity]);

    const hudCompact = uiModeState.inputDensity === 'low';
    const hudPaddingClass = hudCompact ? 'px-2 py-2' : uiModeState.inputDensity === 'high' ? 'px-3 py-3' : 'px-3 py-2.5';

    const mergeIndexEntries = React.useCallback((incoming: IndexEntry[]) => {
        if (!incoming || incoming.length === 0) return;
        setIndexEntries((prev) => {
            const byId = new Map<string, IndexEntry>();
            for (const e of prev) {
                if (!e?.cardId) continue;
                byId.set(String(e.cardId), e);
            }
            for (const e of incoming) {
                if (!e?.cardId) continue;
                const id = String(e.cardId);
                if (!byId.has(id)) {
                    byId.set(id, e);
                }
            }
            const next = Array.from(byId.values());
            next.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
            return next;
        });
    }, []);

    const loadSettings = React.useCallback(async () => {
        const api = (typeof window !== 'undefined' ? (window as any).electronAPI : null) as any;
        if (!api?.nexusGetSettings) {
            setNexusSettings({ globalRenderCap: 1000, globalPageSize: 120 });
            return;
        }
        try {
            const s = await api.nexusGetSettings();
            if (s && typeof s === 'object') {
                setNexusSettings({
                    globalRenderCap: typeof s.globalRenderCap === 'number' ? s.globalRenderCap : 1000,
                    globalPageSize: typeof s.globalPageSize === 'number' ? s.globalPageSize : 120,
                });
            }
        } catch {
            setNexusSettings({ globalRenderCap: 1000, globalPageSize: 120 });
        }
    }, []);

    const loadIndexPage = React.useCallback(async (opts?: { reset?: boolean }) => {
        const api = (typeof window !== 'undefined' ? (window as any).electronAPI : null) as any;
        if (requestedFixtureSize || !api?.nexusIndexPage) {
            const fixture = createNexusFixtureDataset(requestedFixtureSize || 50);
            const entries = forceFixtureAssetIssue && fixture.entries.length > 0
                ? fixture.entries.map((entry, index) => index === 0
                    ? { ...entry, thumbnail: 'data:image/png;base64,not-a-valid-image' }
                    : entry)
                : fixture.entries;
            setCardRecords(fixture.records);
            setIndexEntries(entries);
            setIndexCursor(null);
            setIndexHasMore(false);
            setError(null);
            return;
        }

        setLoading(true);
        setError(null);

        try {
            const reset = opts?.reset === true;
            const cursor = reset ? undefined : indexCursor ?? undefined;
            const pageSize = nexusSettings?.globalPageSize || 120;
            const result = await api.nexusIndexPage({
                coreName: CARD_LIBRARY_CORE_NAME,
                cursor,
                limit: pageSize,
                direction: 'reverse',
            });

            const items = Array.isArray(result?.items) ? result.items : [];
            if (reset) {
                setIndexEntries([]);
                setCardRecords({});
                prefetchedCardIdsRef.current = new Set();
            }
            mergeIndexEntries(items);
            setIndexCursor(typeof result?.nextCursor === 'number' ? result.nextCursor : null);
            setIndexHasMore(!!result?.hasMore);
        } catch (e: any) {
            setError(e?.message || 'Failed to load card index.');
        } finally {
            setLoading(false);
        }
    }, [forceFixtureAssetIssue, indexCursor, mergeIndexEntries, nexusSettings?.globalPageSize, requestedFixtureSize]);

    const ensureCardRecord = React.useCallback(async (cardId?: string) => {
        const id = cardId ? String(cardId) : '';
        if (!id) return;
        if (cardRecords[id]) return;
        if (!window.electronAPI?.p2pRead) return;

        const entry = indexEntries.find((e) => e.cardId === id);
        const coreName = entry?.coreName || id;

        try {
            const records = await window.electronAPI.p2pRead(coreName);
            if (!Array.isArray(records) || records.length === 0) return;

            let latest: any = null;
            for (let i = records.length - 1; i >= 0; i--) {
                const r = records[i];
                try {
                    const parsed = typeof r === 'string' ? JSON.parse(r) : r;
                    if (parsed && typeof parsed === 'object') {
                        latest = parsed;
                        break;
                    }
                } catch {
                    // ignore
                }
            }

            if (!latest) return;
            setCardRecords((prev) => ({ ...prev, [id]: latest }));
        } catch {
            // ignore
        }
    }, [cardRecords, indexEntries]);

    const ensureCardRecordsBatch = React.useCallback(async (ids: string[]) => {
        const api = (typeof window !== 'undefined' ? (window as any).electronAPI : null) as any;
        if (!api?.nexusCardLatestBatch) {
            for (const id of ids) {
                await ensureCardRecord(id);
            }
            return;
        }

        const entries = ids
            .map((id) => {
                const e = indexEntries.find((x) => x.cardId === id);
                return { cardId: id, coreName: e?.coreName || id };
            })
            .filter((e) => !!e.cardId);

        if (entries.length === 0) return;
        try {
            const res = await api.nexusCardLatestBatch({ entries });
            const byId = (res && typeof res === 'object' ? res.recordsById : null) as any;
            if (!byId || typeof byId !== 'object') return;
            setCardRecords((prev) => ({ ...prev, ...byId }));
        } catch {
            // ignore
        }
    }, [ensureCardRecord, indexEntries]);

    const cardsForViewer: CardData[] = React.useMemo(() => {
        return indexEntries.map((e) => ({
            cardId: e.cardId,
            name: e.name,
            mediaKind: e.mediaKind,
            thumbnail: e.thumbnail,
            mediaLocalPath: e.mediaLocalPath,
            parentCardId: e.parentCardId,
            createdAt: e.createdAt,
            cardRecord: cardRecords[e.cardId],
        }));
    }, [indexEntries, cardRecords]);

    React.useEffect(() => {
        loadSettings();
    }, [loadSettings]);

    React.useEffect(() => {
        if (!nexusSettings) return;
        loadIndexPage({ reset: true });
    }, [loadIndexPage, nexusSettings]);

    React.useEffect(() => {
        if (!indexEntries.length) return;

        const candidates = indexEntries
            .slice(0, 120)
            .filter((e) => (e.mediaKind === 'image' || e.mediaKind === 'video'))
            .filter((e) => !e.thumbnail)
            .filter((e) => !cardRecords[e.cardId])
            .map((e) => e.cardId);

        const toPrefetch = candidates
            .filter((id) => !prefetchedCardIdsRef.current.has(id))
            .slice(0, 24);

        if (toPrefetch.length === 0) return;

        for (const id of toPrefetch) {
            prefetchedCardIdsRef.current.add(id);
        }

        (async () => {
            await ensureCardRecordsBatch(toPrefetch);
        })();

        return;
    }, [cardRecords, ensureCardRecordsBatch, indexEntries]);

    React.useEffect(() => {
        ensureCardRecord(focusedCardId);
    }, [ensureCardRecord, focusedCardId]);

    React.useEffect(() => {
        const api = (typeof window !== 'undefined' ? (window as any).electronAPI : null) as any;
        if (!api?.onNexusSearchUpdate) return;

        const unsub = api.onNexusSearchUpdate((evt: any) => {
            const jobId = String(evt?.jobId || '');
            if (!jobId || jobId !== searchJobId) return;

            if (evt?.status === 'done') {
                setSearchLoading(false);
                return;
            }
            if (evt?.status === 'update') {
                const batch = Array.isArray(evt?.results) ? evt.results : [];
                if (batch.length > 0) {
                    mergeIndexEntries(batch);
                }
            }
        });

        return () => {
            if (typeof unsub === 'function') unsub();
        };
    }, [mergeIndexEntries, searchJobId]);

    const startAsyncSearch = React.useCallback(async (query: string) => {
        const api = (typeof window !== 'undefined' ? (window as any).electronAPI : null) as any;
        if (!api?.nexusSearchStart) return;

        const q = String(query || '').trim();
        if (searchJobId && api?.nexusSearchCancel) {
            try {
                await api.nexusSearchCancel({ jobId: searchJobId });
            } catch {
                // ignore
            }
        }

        if (!q) {
            setSearchJobId(null);
            setSearchLoading(false);
            return;
        }

        setSearchLoading(true);
        try {
            const res = await api.nexusSearchStart({
                query: q,
                coreName: CARD_LIBRARY_CORE_NAME,
                limit: nexusSettings?.globalRenderCap || 1000,
            });
            setSearchJobId(String(res?.jobId || ''));
        } catch {
            setSearchLoading(false);
        }
    }, [nexusSettings?.globalRenderCap, searchJobId]);

    const handleCardSelect = React.useCallback((cardId: string) => {
        const next = new URLSearchParams(location.search || '');
        next.set('cardId', String(cardId));
        if (!next.get('from')) next.set('from', from);
        setSearchParams(next);
        ensureCardRecord(cardId);
    }, [ensureCardRecord, from, location.search, setSearchParams]);

    const handleViewerSearchChange = React.useCallback((q: string) => {
        searchQueryRef.current = q;
        startAsyncSearch(q);
    }, [startAsyncSearch]);

    const handleClose = React.useCallback(() => {
        if (navHistory.canGoBack) {
            navHistory.goBack();
            return;
        }
        const dest = from || '/cards';
        const q = new URLSearchParams();
        if (dest === '/cards' && focusedCardId) q.set('cardId', focusedCardId);
        const qs = q.toString();
        navigate(qs ? `${dest}?${qs}` : dest);
    }, [from, focusedCardId, navHistory, navigate]);

    const handleOpenCardInLibrary = React.useCallback((cardId: string) => {
        void ensureCardRecord(cardId);
        const q = new URLSearchParams();
        q.set('cardId', String(cardId));
        navigate(`/cards?${q.toString()}`);
    }, [ensureCardRecord, navigate]);

    const entityForCard = React.useCallback((card: CardData) => ({ schema: 'hapa.entity-ref.v1' as const, kind: 'card' as const, id: card.cardId, label: card.name || card.cardId, availability: 'available' as const, source: '3d-nexus' }), []);
    const handleAddCardToHand = React.useCallback((card: CardData) => {
        const accepted = hand.addCard({ cardId: card.cardId, name: card.name || card.cardId, thumbnail: card.thumbnail, mediaKind: card.mediaKind, createdAt: card.createdAt, source: '3d-nexus' });
        if (!accepted) window.alert('Hand is full. The Nexus card was not removed or changed.');
    }, [hand]);
    const handleAddCardToDeck = React.useCallback((card: CardData) => {
        const deckId = formationControl.handDeck.activeBySurface.overlay;
        if (!deckId) return;
        formationControl.addMemberToCollection(deckId, entityForCard(card));
    }, [entityForCard, formationControl]);
    const handleStageCard = React.useCallback((card: CardData) => {
        if (!formationControl.activeFormationId) return;
        formationControl.addEntityToFormation(formationControl.activeFormationId, entityForCard(card));
    }, [entityForCard, formationControl]);
    const handleRunCardBehavior = React.useCallback((card: CardData) => {
        const adapterId = String((card as any)?.cardRecord?.behavior?.adapterId || (card as any)?.cardRecord?.behaviorAdapterId || '');
        if (adapterId === 'inspect-lineage') { setViewMode('lineage'); return; }
        if (adapterId === 'open-library') handleOpenCardInLibrary(card.cardId);
    }, [handleOpenCardInLibrary, setViewMode]);

    if (error) {
        return (
            <div className="p-6 text-red-300 font-mono">
                <div className="text-lg font-bold">Nexus failed to load</div>
                <div className="mt-2 text-sm text-red-200/70">{error}</div>
            </div>
        );
    }

    if (loading && indexEntries.length === 0) {
        return (
            <div className="fixed inset-0 bg-black flex items-center justify-center">
                <div className="text-center">
                    <div className="text-cyan-400 text-4xl mb-4 animate-pulse">◈</div>
                    <div className="text-cyan-300 font-mono">Loading Nexus...</div>
                </div>
            </div>
        );
    }

    return (
        <Suspense fallback={
            <div className="fixed inset-0 z-50 bg-black flex items-center justify-center">
                <div className="text-center">
                    <div className="text-cyan-400 text-4xl mb-4 animate-pulse">◈</div>
                    <div className="text-cyan-300 font-mono">Loading Card Nexus...</div>
                </div>
            </div>
        }>
            <>
                <Card3DViewer
                    cards={cardsForViewer}
                    focusedCardId={focusedCardId}
                    onCardSelect={handleCardSelect}
                    onClose={handleClose}
                    onOpenCardInLibrary={handleOpenCardInLibrary}
                    onAddCardToHand={handleAddCardToHand}
                    onAddCardToDeck={formationControl.handDeck.activeBySurface.overlay ? handleAddCardToDeck : undefined}
                    onStageCardInFormation={formationControl.activeFormationId ? handleStageCard : undefined}
                    onSendCardToNode={() => setSendToNodeOpen(true)}
                    onRunCardBehavior={handleRunCardBehavior}
                    onOpenCardAction={(card, action) => {
                        if (action === 'wormhole') navigate(`/wormhole?cardId=${encodeURIComponent(card.cardId)}`);
                        else navigate(`/cards?cardId=${encodeURIComponent(card.cardId)}&action=${encodeURIComponent(action)}`);
                    }}
                    onDetachCardFromFormation={formationControl.activeFormationId && formationControl.formations[formationControl.activeFormationId]?.members.some((member) => member.entity.id === effectiveFocusedCardId) ? (card) => formationControl.removeEntityFromFormation(formationControl.activeFormationId!, card.cardId) : undefined}
                    onPromoteSavedConstellation={(item) => {
                        const id = formationControl.promoteNexusConstellation(item);
                        navigate(`/formations?formationId=${encodeURIComponent(id)}`);
                    }}
                    onSearchQueryChange={handleViewerSearchChange}
                    isSearching={searchLoading}
                    onRequestMoreGlobal={() => {
                        if (!indexHasMore) return;
                        loadIndexPage({ reset: false });
                    }}
                />

                <div className="pointer-events-none fixed top-16 right-4 z-50">
                    <div
                        className={`pointer-events-auto flex items-center gap-3 rounded-xl border border-cyan-500/25 bg-gray-950/35 backdrop-blur-md shadow-[0_0_18px_rgba(34,211,238,0.10)] transition-opacity ${hudPaddingClass}`}
                        style={{ opacity: hudOpacity }}
                    >
                        {createPortal(<a className="rounded-md border border-cyan-500/30 px-3 py-1.5 font-mono text-[10px] uppercase text-cyan-200 hover:bg-cyan-500/10" style={{position: 'fixed', right: 16, bottom: 64, zIndex: 2147483000, background: '#050914'}} href="http://127.0.0.1:5198/#/nexus/capabilities">Capabilities Map</a>, document.body)}
                        <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-gray-300 flex items-center gap-2 max-w-[360px]">
                            <span className="text-gray-500">FOCUS:</span>
                            <span
                                className="max-w-[220px] truncate text-cyan-200"
                                title={focusedCardName || (effectiveFocusedCardId ? String(effectiveFocusedCardId) : undefined)}
                            >
                                {focusedCardName
                                    ? focusedCardName
                                    : effectiveFocusedCardId
                                        ? `card:${String(effectiveFocusedCardId).slice(0, 8)}`
                                        : 'unknown'}
                            </span>
                            <span className="text-gray-600">•</span>
                            <span className="text-gray-500">VIEW:</span>
                            <span className="text-gray-300">{viewMode}</span>
                        </div>

                        <button
                            type="button"
                            onClick={() => setSendToNodeOpen(true)}
                            disabled={!effectiveFocusedCardId}
                            className={`rounded-md border font-mono text-[10px] uppercase tracking-[0.22em] transition-all text-purple-200 border-purple-500/30 bg-gray-900/60 hover:bg-purple-500/10 hover:border-purple-300/50 disabled:cursor-not-allowed disabled:opacity-40 ${hudCompact ? 'px-2 py-1' : 'px-3 py-1.5'}`}
                            title="Send focused card to a trusted node"
                            data-p2p-send-focused-card
                        >
                            SEND
                        </button>

                        <button
                            type="button"
                            onClick={() => resetView()}
                            className={`rounded-md border font-mono text-[10px] uppercase tracking-[0.22em] transition-all text-cyan-200 border-cyan-500/30 bg-gray-900/60 hover:bg-cyan-500/10 hover:border-cyan-300/50 ${hudCompact ? 'px-2 py-1' : 'px-3 py-1.5'}`}
                            title="Reset View"
                        >
                            RESET VIEW
                        </button>
                    </div>
                </div>
                <SendToNodeDialog
                    open={sendToNodeOpen && !!effectiveFocusedCardId}
                    onClose={() => setSendToNodeOpen(false)}
                    selection={{ cardIds: effectiveFocusedCardId ? [effectiveFocusedCardId] : [] }}
                    title={`Send ${focusedCardName || 'focused card'} to node`}
                />
            </>
        </Suspense>
    );
};

export default Nexus;
