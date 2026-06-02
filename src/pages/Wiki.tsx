// @ts-nocheck
import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import PageContainer from '../components/PageContainer';

interface WikiEntryItem {
    wikiId: string;
    term: string;
    kind?: string;
    createdAt?: string;
    sourceCardId?: string;
    raw: any;
}

interface WikiTermMeta {
    term: string;
    slug?: string;
    definition?: string;
    relatedTerms?: string[];
    updatedAt?: string;
    raw: any;
}

const WIKI_CORE_NAME = 'wormhole-wiki-entries';

const Wiki: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [entries, setEntries] = useState<WikiEntryItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [selectedTerm, setSelectedTerm] = useState<string | null>(null);
    const [termMeta, setTermMeta] = useState<Record<string, WikiTermMeta>>({});
    const [definitionDraft, setDefinitionDraft] = useState('');
    const [relatedTermsDraft, setRelatedTermsDraft] = useState('');
    const [progress, setProgress] = useState(0);

    useEffect(() => {
        let isMounted = true;

        const loadEntries = async () => {
            if (typeof window === 'undefined' || !window.electronAPI || !window.electronAPI.wormholeGetWikiIndex) {
                setError('Wiki browser requires the Electron backend with wormholeGetWikiIndex support.');
                return;
            }

            setLoading(true);
            setProgress(0);
            setError(null);
            setEntries([]);
            setTermMeta({});

            try {
                // Fetch all entries at once from the backend
                const { entryList, metaMap } = await window.electronAPI.wormholeGetWikiIndex();

                if (isMounted) {
                    setEntries(entryList || []);
                    setTermMeta(metaMap || {});
                    setLoading(false);
                    setProgress(100);
                }
            } catch (e: any) {
                if (isMounted) {
                    setError(e?.message || 'Failed to load Wiki entries');
                    setLoading(false);
                }
            }
        };

        loadEntries();
        return () => { isMounted = false; };
    }, []);

    const filteredEntries = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return entries;
        return entries.filter((entry) => {
            const term = entry.term.toLowerCase();
            const wikiId = entry.wikiId.toLowerCase();
            return term.includes(q) || wikiId.includes(q);
        });
    }, [entries, search]);

    const termGroups = useMemo<{
        term: string;
        entries: WikiEntryItem[];
    }[]>(() => {
        const map = new Map<string, { term: string; entries: WikiEntryItem[] }>();
        for (const entry of filteredEntries) {
            const rawTerm = (entry.term || '').trim() || '(untitled term)';
            const key = rawTerm.toLowerCase();
            const existing = map.get(key);
            if (existing) {
                existing.entries.push(entry);
            } else {
                map.set(key, { term: rawTerm, entries: [entry] });
            }
        }

        const groups = Array.from(map.values());
        groups.sort((a, b) => a.term.localeCompare(b.term));
        return groups;
    }, [filteredEntries]);

    const selectedGroup = useMemo(() => {
        if (!selectedTerm) return null;
        const key = selectedTerm.trim().toLowerCase();
        return (
            termGroups.find((g) => g.term.trim().toLowerCase() === key) || null
        );
    }, [selectedTerm, termGroups]);

    const archiveStats = useMemo(() => {
        const sourceCards = new Set<string>();
        const kinds = new Set<string>();
        for (const entry of entries) {
            if (entry.sourceCardId) sourceCards.add(entry.sourceCardId);
            if (entry.kind) kinds.add(entry.kind);
        }
        const definedTerms = Object.values(termMeta).filter((meta) => (meta.definition || '').trim()).length;
        return {
            entries: entries.length,
            terms: termGroups.length,
            sources: sourceCards.size,
            kinds: kinds.size,
            definitions: definedTerms,
        };
    }, [entries, termGroups.length, termMeta]);

    useEffect(() => {
        if (!selectedGroup) {
            setDefinitionDraft('');
            setRelatedTermsDraft('');
            return;
        }

        const key = selectedGroup.term.trim().toLowerCase();
        const meta = termMeta[key];
        if (!meta) {
            setDefinitionDraft('');
            setRelatedTermsDraft('');
            return;
        }

        setDefinitionDraft(meta.definition || '');
        const related = Array.isArray(meta.relatedTerms) ? meta.relatedTerms : [];
        setRelatedTermsDraft(related.join(', '));
    }, [selectedGroup, termMeta]);

    const handleOpenCard = (cardId: string | undefined) => {
        if (!cardId) return;
        navigate(`/cards?cardId=${encodeURIComponent(cardId)}`);
    };

    const handleOpenNexus = (cardId: string | undefined) => {
        if (!cardId) return;
        const qp = new URLSearchParams();
        qp.set('from', `${location.pathname}${location.search}`);
        qp.set('cardId', String(cardId));
        navigate(`/nexus?${qp.toString()}`);
    };

    const handleSaveMeta = async () => {
        if (!selectedGroup) return;
        if (
            typeof window === 'undefined' ||
            !window.electronAPI ||
            !window.electronAPI.p2pAppend ||
            !window.electronAPI.p2pCreateCore
        ) {
            setError('Saving wiki term metadata requires the Electron P2P backend.');
            return;
        }

        const term = selectedGroup.term;
        const slug = term
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 60);
        const now = new Date().toISOString();

        const relatedTerms = relatedTermsDraft
            .split(',')
            .map((t) => t.trim())
            .filter((t) => t.length > 0);

        const record: any = {
            type: 'wiki-term-meta',
            term,
            slug,
            definition: definitionDraft.trim() || undefined,
            relatedTerms: relatedTerms.length > 0 ? relatedTerms : undefined,
            updatedAt: now,
        };

        try {
            try {
                await window.electronAPI.p2pCreateCore(WIKI_CORE_NAME);
            } catch (inner: any) {
                const msg = inner?.message || '';
                if (!msg.includes('already exists')) {
                    console.error('Failed to ensure wiki core for metadata:', inner);
                }
            }

            await window.electronAPI.p2pAppend({
                name: WIKI_CORE_NAME,
                data: JSON.stringify(record),
            });

            const key = term.trim().toLowerCase();
            setTermMeta((prev) => ({
                ...prev,
                [key]: {
                    term,
                    slug,
                    definition: record.definition,
                    relatedTerms: (record.relatedTerms as string[]) || [],
                    updatedAt: now,
                    raw: record,
                },
            }));
        } catch (e: any) {
            setError(e?.message || 'Failed to save wiki term metadata.');
        }
    };

    return (
        <PageContainer>
            <style>{`
                .wiki-astro {
                    min-height: calc(100vh - 7rem);
                    background:
                        linear-gradient(90deg, rgba(34, 211, 238, 0.035) 1px, transparent 1px),
                        linear-gradient(180deg, rgba(148, 163, 184, 0.035) 1px, transparent 1px),
                        linear-gradient(135deg, rgba(3, 7, 18, 0.98), rgba(8, 13, 30, 0.95) 45%, rgba(4, 8, 17, 0.98));
                    background-size: 44px 44px, 44px 44px, auto;
                    border: 1px solid rgba(34, 211, 238, 0.16);
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 22px 80px rgba(0, 0, 0, 0.42);
                }
                .wiki-astro::before {
                    content: "";
                    position: absolute;
                    inset: 0;
                    pointer-events: none;
                    background:
                        linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.07), transparent),
                        repeating-linear-gradient(180deg, rgba(255, 255, 255, 0.035) 0, rgba(255, 255, 255, 0.035) 1px, transparent 1px, transparent 4px);
                    mix-blend-mode: screen;
                    opacity: 0.35;
                    animation: wiki-scan 7s linear infinite;
                }
                .wiki-astro::after {
                    content: "";
                    position: absolute;
                    left: 0;
                    right: 0;
                    top: 0;
                    height: 1px;
                    pointer-events: none;
                    background: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.9), rgba(217, 70, 239, 0.76), rgba(251, 146, 60, 0.55), transparent);
                    box-shadow: 0 0 22px rgba(34, 211, 238, 0.45);
                }
                @keyframes wiki-scan {
                    0% { background-position: -50% 0, 0 0; }
                    100% { background-position: 150% 0, 0 18px; }
                }
                @keyframes wiki-fade-up {
                    from { opacity: 0; transform: translateY(10px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                @keyframes wiki-live-pulse {
                    0%, 100% { opacity: 0.72; box-shadow: 0 0 8px rgba(34, 211, 238, 0.35); }
                    50% { opacity: 1; box-shadow: 0 0 18px rgba(34, 211, 238, 0.68); }
                }
                .wiki-glass {
                    background: linear-gradient(180deg, rgba(15, 23, 42, 0.76), rgba(2, 6, 23, 0.62));
                    backdrop-filter: blur(16px);
                    border: 1px solid rgba(148, 163, 184, 0.14);
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 16px 48px rgba(0, 0, 0, 0.32);
                }
                .wiki-terminal-label {
                    color: rgba(125, 211, 252, 0.92);
                    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
                    font-size: 0.68rem;
                    letter-spacing: 0.16em;
                    text-transform: uppercase;
                }
                .wiki-stat {
                    background: rgba(15, 23, 42, 0.7);
                    border: 1px solid rgba(34, 211, 238, 0.15);
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
                }
                .wiki-stat strong {
                    color: #e0faff;
                    text-shadow: 0 0 14px rgba(34, 211, 238, 0.34);
                }
                .wiki-grid {
                    display: grid;
                    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
                    gap: 0.85rem;
                }
                .wiki-card {
                    position: relative;
                    animation: wiki-fade-up 280ms ease both;
                    background: linear-gradient(135deg, rgba(15, 23, 42, 0.78), rgba(8, 13, 28, 0.92));
                    border: 1px solid rgba(71, 85, 105, 0.48);
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 12px 28px rgba(0, 0, 0, 0.26);
                }
                .wiki-card::after {
                    content: "";
                    position: absolute;
                    inset: 0;
                    pointer-events: none;
                    border-radius: 0.75rem;
                    background: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.1), transparent);
                    opacity: 0;
                    transform: translateX(-35%);
                    transition: opacity 180ms ease, transform 260ms ease;
                }
                .wiki-card:hover,
                .wiki-card:focus-visible {
                    border-color: rgba(34, 211, 238, 0.54);
                    box-shadow: 0 0 24px rgba(34, 211, 238, 0.16), 0 14px 34px rgba(0, 0, 0, 0.34);
                    transform: translateY(-2px);
                    outline: none;
                }
                .wiki-card:hover::after,
                .wiki-card:focus-visible::after {
                    opacity: 1;
                    transform: translateX(35%);
                }
                .wiki-card.is-selected {
                    border-color: rgba(34, 211, 238, 0.72);
                    box-shadow: 0 0 28px rgba(34, 211, 238, 0.26), inset 4px 0 0 rgba(34, 211, 238, 0.95);
                    background: linear-gradient(135deg, rgba(8, 47, 73, 0.48), rgba(12, 18, 38, 0.96));
                }
                .wiki-kind {
                    background: rgba(251, 146, 60, 0.12);
                    border: 1px solid rgba(251, 146, 60, 0.28);
                    color: #fed7aa;
                }
                .wiki-live-dot {
                    width: 0.48rem;
                    height: 0.48rem;
                    border-radius: 999px;
                    background: #22d3ee;
                    animation: wiki-live-pulse 2.4s ease-in-out infinite;
                }
                .wiki-progress-wrap {
                    width: min(520px, 80vw);
                }
                .custom-scrollbar {
                    scrollbar-width: thin;
                    scrollbar-color: rgba(34, 211, 238, 0.68) rgba(2, 6, 23, 0.7);
                }
                .custom-scrollbar::-webkit-scrollbar {
                    width: 8px;
                    height: 8px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: rgba(2, 6, 23, 0.72);
                    border-radius: 999px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: linear-gradient(180deg, rgba(34, 211, 238, 0.72), rgba(217, 70, 239, 0.62));
                    border: 2px solid rgba(2, 6, 23, 0.92);
                    border-radius: 999px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: linear-gradient(180deg, rgba(125, 211, 252, 0.96), rgba(251, 146, 60, 0.78));
                }
            `}</style>

            <div className="wiki-astro relative w-full text-white h-full flex flex-col max-w-[1800px] mx-auto rounded-2xl overflow-hidden p-5 md:p-6">
                <div className="relative z-10 flex flex-col gap-5 min-h-0 h-full">
                    <div className="wiki-glass rounded-xl p-4 md:p-5">
                        <div className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
                            <div>
                                <div className="wiki-terminal-label flex items-center gap-2 mb-2">
                                    <span className="wiki-live-dot"></span>
                                    Wormhole archive // wiki viewer
                                </div>
                                <h2 className="text-3xl md:text-4xl font-black tracking-tight text-white flex items-center gap-3">
                                    <rux-icon icon="library-books" size="large" className="text-cyan-300"></rux-icon>
                                    HAPA WIKI
                                    <span className="text-cyan-300 text-base md:text-lg font-mono font-normal opacity-90">// NEURAL ARCHIVE</span>
                                </h2>
                                <p className="text-slate-400 mt-1 font-mono text-xs tracking-wide">
                                    KNOWLEDGE GRAPH NODES, DEFINITIONS, SOURCES, AND NEXUS LINKS
                                </p>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                    {[
                                        ['terms', archiveStats.terms],
                                        ['records', archiveStats.entries],
                                        ['sources', archiveStats.sources],
                                        ['types', archiveStats.kinds],
                                        ['defs', archiveStats.definitions],
                                    ].map(([label, value]) => (
                                        <div key={label} className="wiki-stat rounded-lg px-3 py-2 min-w-[5.4rem]">
                                            <strong className="block text-lg font-mono leading-none">{Number(value).toLocaleString()}</strong>
                                            <span className="text-[10px] uppercase tracking-[0.16em] text-slate-500">{label}</span>
                                        </div>
                                    ))}
                                </div>
                                <div className="relative group min-w-[280px]">
                                    <div className="absolute -inset-px bg-gradient-to-r from-cyan-500/45 via-fuchsia-500/25 to-orange-400/30 rounded-lg blur opacity-45 group-focus-within:opacity-80 transition duration-200"></div>
                                    <rux-input
                                        type="text"
                                        value={search}
                                        onInput={(e: any) => setSearch(e.target.value)}
                                        placeholder="Search neural index..."
                                        className="relative w-full"
                                    >
                                        <rux-icon slot="prefix" icon="search" size="small"></rux-icon>
                                    </rux-input>
                                </div>
                            </div>
                        </div>
                    </div>

                    {error && (
                        <div className="wiki-glass rounded-xl p-4 border-red-500/35 flex items-center gap-3 text-red-300">
                            <rux-icon icon="warning" size="small"></rux-icon>
                            <span className="font-mono text-sm">{error}</span>
                        </div>
                    )}

                    {loading && (
                        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-4">
                            <div className="wiki-progress-wrap">
                                <rux-progress value={progress} max={100}></rux-progress>
                            </div>
                            <div className="font-mono text-sm animate-pulse text-cyan-300 tracking-[0.16em]">
                                SCANNING NEURAL PATHWAYS {progress > 0 ? `// ${progress}%` : ''}
                            </div>
                        </div>
                    )}

                    {!loading && termGroups.length === 0 && !error && (
                        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-4">
                            <div className="wiki-glass w-28 h-28 rounded-xl flex items-center justify-center">
                                <rux-icon icon="library-books" size="large" className="text-cyan-300/45"></rux-icon>
                            </div>
                            <div className="text-center">
                                <div className="text-lg font-bold text-slate-200">Archive Empty</div>
                                <div className="text-sm text-slate-500 mt-1 max-w-md">
                                    No knowledge nodes detected. Process cards in the Wormhole to generate wiki entries.
                                </div>
                            </div>
                        </div>
                    )}

                    {!loading && termGroups.length > 0 && (
                        <div className="flex-1 min-h-0 grid grid-cols-1 2xl:grid-cols-[minmax(0,1fr)_460px] gap-5 overflow-hidden">
                            <section className="wiki-glass rounded-xl min-h-0 overflow-hidden flex flex-col">
                                <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-cyan-500/10">
                                    <div>
                                        <div className="wiki-terminal-label">Archive index</div>
                                        <div className="text-xs text-slate-500 font-mono mt-1">
                                            SHOWING {termGroups.length.toLocaleString()} TERMS FROM {filteredEntries.length.toLocaleString()} RECORDS
                                        </div>
                                    </div>
                                    <div className="hidden md:flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300/80">
                                        <span className="h-px w-10 bg-gradient-to-r from-transparent to-cyan-300/70"></span>
                                        live
                                    </div>
                                </div>
                                <div className="flex-1 overflow-y-auto custom-scrollbar p-3 md:p-4">
                                    <div className="wiki-grid pb-2">
                                        {termGroups.map((group) => {
                                            const distinctCardIds = new Set(
                                                group.entries
                                                    .map((e) => e.sourceCardId)
                                                    .filter((id): id is string => typeof id === 'string' && id.length > 0),
                                            );
                                            const totalEntries = group.entries.length;
                                            const first = group.entries[0];
                                            const isSelected =
                                                selectedTerm &&
                                                selectedTerm.trim().toLowerCase() === group.term.trim().toLowerCase();

                                            return (
                                                <div
                                                    key={group.term}
                                                    role="button"
                                                    tabIndex={0}
                                                    aria-pressed={!!isSelected}
                                                    onClick={() => setSelectedTerm(group.term)}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter' || event.key === ' ') {
                                                            event.preventDefault();
                                                            setSelectedTerm(group.term);
                                                        }
                                                    }}
                                                    className={`wiki-card interactive cursor-pointer transition-all duration-200 rounded-xl p-4 flex flex-col gap-3 overflow-hidden group ${isSelected ? 'is-selected' : ''}`}
                                                >
                                                    <div className="flex justify-between items-start gap-2">
                                                        <h3 className={`font-black text-base truncate leading-tight ${isSelected ? 'text-cyan-200' : 'text-slate-100 group-hover:text-white'}`}>
                                                            {group.term}
                                                        </h3>
                                                        {first.kind && (
                                                            <span className="wiki-kind px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider">
                                                                {first.kind}
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="mt-auto grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-500">
                                                        <div className="flex items-center gap-1.5 rounded bg-black/20 border border-slate-700/35 px-2 py-1">
                                                            <rux-icon icon="description" size="extra-small" className="text-cyan-300/70"></rux-icon>
                                                            <span>{totalEntries} NODE{totalEntries !== 1 ? 'S' : ''}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 rounded bg-black/20 border border-slate-700/35 px-2 py-1">
                                                            <rux-icon icon="link" size="extra-small" className="text-fuchsia-300/70"></rux-icon>
                                                            <span>{distinctCardIds.size} SOURCE{distinctCardIds.size !== 1 ? 'S' : ''}</span>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </section>

                            {selectedGroup ? (
                                <aside className="wiki-glass rounded-xl overflow-hidden min-h-[520px] 2xl:min-h-0 flex flex-col border-l-4 border-l-cyan-400/70 animate-in slide-in-from-right-4 duration-300">
                                    <div className="p-5 border-b border-cyan-500/10 bg-slate-950/30">
                                        <div className="flex items-start justify-between mb-4">
                                            <div className="wiki-terminal-label flex items-center gap-2 text-cyan-300">
                                                <rux-icon icon="info" size="extra-small"></rux-icon>
                                                Node inspector
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedTerm(null)}
                                                className="interactive text-slate-500 hover:text-cyan-200 transition-colors p-1 rounded border border-transparent hover:border-cyan-500/30"
                                                aria-label="Close node inspector"
                                            >
                                                <rux-icon icon="close" size="small"></rux-icon>
                                            </button>
                                        </div>
                                        <h2 className="text-2xl font-black text-white mb-3 break-words leading-tight">
                                            {selectedGroup.term}
                                        </h2>
                                        <div className="flex flex-wrap items-center gap-2">
                                            {selectedGroup.entries[0]?.kind && (
                                                <div className="inline-flex items-center gap-2 px-2 py-1 rounded bg-cyan-500/10 border border-cyan-400/25 text-cyan-200 text-xs font-mono">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.7)]"></span>
                                                    {selectedGroup.entries[0].kind}
                                                </div>
                                            )}
                                            <div className="px-2 py-1 rounded bg-fuchsia-500/10 border border-fuchsia-400/20 text-fuchsia-200 text-xs font-mono">
                                                {selectedGroup.entries.length} SOURCE RECORD{selectedGroup.entries.length !== 1 ? 'S' : ''}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex-1 overflow-y-auto custom-scrollbar p-5 space-y-6">
                                        <div className="space-y-2">
                                            <label className="wiki-terminal-label flex items-center gap-2">
                                                <rux-icon icon="description" size="extra-small"></rux-icon>
                                                Definition
                                            </label>
                                            <rux-textarea
                                                value={definitionDraft}
                                                onInput={(e: any) => setDefinitionDraft(e.target.value)}
                                                placeholder="Enter a definition for this term..."
                                                rows={4}
                                                className="w-full"
                                            ></rux-textarea>
                                        </div>

                                        <div className="space-y-2">
                                            <label className="wiki-terminal-label flex items-center gap-2">
                                                <rux-icon icon="share" size="extra-small"></rux-icon>
                                                Related nodes
                                            </label>
                                            <rux-input
                                                value={relatedTermsDraft}
                                                onInput={(e: any) => setRelatedTermsDraft(e.target.value)}
                                                placeholder="Hypercore, Protocol, Network"
                                                className="w-full"
                                                help-text="Comma-separated list of related terms"
                                            ></rux-input>
                                        </div>

                                        <div className="pt-1">
                                            <rux-button
                                                onClick={handleSaveMeta}
                                                className="w-full justify-center"
                                                icon="save"
                                            >
                                                Update Knowledge Node
                                            </rux-button>
                                        </div>

                                        <div className="h-px bg-gradient-to-r from-transparent via-cyan-400/20 to-transparent my-2"></div>

                                        <div className="space-y-3">
                                            <label className="wiki-terminal-label flex items-center gap-2">
                                                <rux-icon icon="layers" size="extra-small"></rux-icon>
                                                Source references
                                            </label>
                                            <div className="space-y-2">
                                                {selectedGroup.entries.map((entry) => (
                                                    <div
                                                        key={entry.wikiId + (entry.createdAt || '') + (entry.sourceCardId || '')}
                                                        className="bg-slate-950/40 border border-slate-700/45 rounded-lg p-3 hover:border-cyan-400/35 transition-colors"
                                                    >
                                                        <div className="flex items-center justify-between gap-3 mb-2">
                                                            <span className="text-[10px] font-mono text-slate-500 truncate max-w-[190px]" title={entry.wikiId}>
                                                                {entry.wikiId}
                                                            </span>
                                                            <span className="text-[10px] text-slate-500 whitespace-nowrap">
                                                                {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : 'Unknown Date'}
                                                            </span>
                                                        </div>
                                                        {entry.sourceCardId && (
                                                            <div className="grid grid-cols-2 gap-2">
                                                                <rux-button
                                                                    size="small"
                                                                    secondary
                                                                    className="justify-center"
                                                                    onClick={() => handleOpenCard(entry.sourceCardId)}
                                                                >
                                                                    Source Card
                                                                </rux-button>
                                                                <rux-button
                                                                    size="small"
                                                                    secondary
                                                                    icon="visibility"
                                                                    className="justify-center"
                                                                    onClick={() => handleOpenNexus(entry.sourceCardId)}
                                                                >
                                                                    Nexus
                                                                </rux-button>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                </aside>
                            ) : (
                                <aside className="wiki-glass rounded-xl hidden 2xl:flex flex-col items-center justify-center text-center px-8 text-slate-500">
                                    <rux-icon icon="touch-app" size="large" className="text-cyan-300/40 mb-4"></rux-icon>
                                    <div className="wiki-terminal-label mb-2">Inspector standby</div>
                                    <p className="text-sm max-w-xs">
                                        Select an archive node to edit its canonical definition and inspect source card links.
                                    </p>
                                </aside>
                                                    )}
                        </div>
                    )}
                </div>
            </div>
        </PageContainer>
    );
};

export default Wiki;
