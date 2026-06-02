import React from 'react';
import PageContainer from '../components/PageContainer';
import type {
    AtlasAnalysisJob,
    AtlasAssetAnalysis,
    AtlasContextAttribute,
    AtlasEntity,
    AtlasEntityKind,
    AtlasSearchResult,
    AtlasStats,
} from '../types';

const formatBytes = (value?: number) => {
    if (!value || !Number.isFinite(value)) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = value;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit += 1;
    }
    return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
};

const ENTITY_KINDS: Array<AtlasEntityKind | 'all'> = ['all', 'card', 'asset', 'document', 'wiki', 'app', 'node', 'artifact', 'file'];

const safeJsonParse = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return '';
    try {
        return JSON.parse(trimmed);
    } catch {
        return trimmed;
    }
};

const StatTile = ({ icon, label, value }: { icon: string; label: string; value: React.ReactNode }) => (
    <div className="border border-gray-800 bg-gray-950/70 px-3 py-2">
        <div className="flex items-center gap-2 text-[10px] uppercase text-gray-500">
            <rux-icon icon={icon} size="extra-small" className="text-astro-primary"></rux-icon>
            {label}
        </div>
        <div className="mt-1 truncate font-mono text-base text-white">{value}</div>
    </div>
);

const AtlasDashboard: React.FC = () => {
    const [stats, setStats] = React.useState<AtlasStats | null>(null);
    const [search, setSearch] = React.useState<AtlasSearchResult | null>(null);
    const [selected, setSelected] = React.useState<AtlasEntity | null>(null);
    const [attributes, setAttributes] = React.useState<AtlasContextAttribute[]>([]);
    const [analyses, setAnalyses] = React.useState<AtlasAssetAnalysis[]>([]);
    const [analysisJobs, setAnalysisJobs] = React.useState<AtlasAnalysisJob[]>([]);
    const [analysisQueue, setAnalysisQueue] = React.useState<any | null>(null);
    const [orphans, setOrphans] = React.useState<AtlasEntity[]>([]);
    const [queryText, setQueryText] = React.useState('');
    const [kind, setKind] = React.useState<AtlasEntityKind | 'all'>('all');
    const [sql, setSql] = React.useState('SELECT id, kind, subtype, name, path, updated_at FROM atlas_entities ORDER BY updated_at DESC');
    const [sqlRows, setSqlRows] = React.useState<any[]>([]);
    const [contextId, setContextId] = React.useState('playtest.default');
    const [attrKey, setAttrKey] = React.useState('hp');
    const [attrValue, setAttrValue] = React.useState('10');
    const [busy, setBusy] = React.useState<string | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [healSummary, setHealSummary] = React.useState<any | null>(null);

    const loadStats = React.useCallback(async () => {
        if (!window.electronAPI?.atlasGetStats) return;
        const next = await window.electronAPI.atlasGetStats();
        setStats(next);
    }, []);

    const runSearch = React.useCallback(async () => {
        if (!window.electronAPI?.atlasSearch) return;
        setBusy('search');
        setError(null);
        try {
            const result = await window.electronAPI.atlasSearch({
                text: queryText.trim() || undefined,
                kind: kind === 'all' ? undefined : kind,
                limit: 80,
                sort: 'updated_desc',
            });
            setSearch(result);
            setSelected((current) => current || result.items[0] || null);
        } catch (err: any) {
            setError(err?.message || String(err));
        } finally {
            setBusy(null);
        }
    }, [kind, queryText]);

    const loadOrphans = React.useCallback(async () => {
        if (!window.electronAPI?.atlasGetOrphans) return;
        const result = await window.electronAPI.atlasGetOrphans({ limit: 50 });
        setOrphans(result.items || []);
    }, []);

    const loadAnalysisQueue = React.useCallback(async () => {
        if (!window.electronAPI?.atlasGetAnalysisQueue) return;
        const result = await window.electronAPI.atlasGetAnalysisQueue({ limit: 25 });
        setAnalysisQueue(result.stats || null);
        setAnalysisJobs(result.jobs || []);
    }, []);

    React.useEffect(() => {
        loadStats().catch(() => undefined);
        runSearch().catch(() => undefined);
        loadOrphans().catch(() => undefined);
        loadAnalysisQueue().catch(() => undefined);
    }, [loadAnalysisQueue, loadOrphans, loadStats, runSearch]);

    React.useEffect(() => {
        if (!selected?.id) {
            setAttributes([]);
            setAnalyses([]);
            return;
        }
        window.electronAPI?.atlasGetContextAttributes
            ? window.electronAPI
            .atlasGetContextAttributes({ entityId: selected.id, activeOnly: false })
            .then((result) => setAttributes(result.attributes || []))
                .catch(() => setAttributes([]))
            : setAttributes([]);
        window.electronAPI
            ?.atlasGetAssetAnalysis?.({ entityId: selected.id, limit: 20 })
            .then((result) => setAnalyses(result.analyses || []))
            .catch(() => setAnalyses([]));
    }, [selected?.id]);

    const runHeal = async () => {
        if (!window.electronAPI?.atlasHeal) return;
        setBusy('heal');
        setError(null);
        try {
            const result = await window.electronAPI.atlasHeal({ maxFiles: 5000 });
            setHealSummary(result);
            setStats(result.stats || null);
            setOrphans(result.orphanAssets || []);
            setAnalysisQueue(result.analysisQueueStats || null);
            await runSearch();
            await loadAnalysisQueue();
        } catch (err: any) {
            setError(err?.message || String(err));
        } finally {
            setBusy(null);
        }
    };

    const analyzeAssets = async (scope: 'selected' | 'batch', provider: 'local' | 'gemini' = 'local') => {
        if (!window.electronAPI?.atlasAnalyzeAssets) return;
        const busyKey = provider === 'gemini'
            ? scope === 'selected' ? 'semantic-selected' : 'semantic'
            : scope === 'selected' ? 'analyze-selected' : 'analyze';
        setBusy(busyKey);
        setError(null);
        try {
            const result = await window.electronAPI.atlasAnalyzeAssets({
                limit: scope === 'selected' ? 1 : 25,
                entityIds: scope === 'selected' && selected?.id ? [selected.id] : undefined,
                provider,
                force: provider === 'gemini',
            });
            setHealSummary(result);
            setStats(result.stats || null);
            await loadAnalysisQueue();
            if (selected?.id) {
                const next = await window.electronAPI.atlasGetAssetAnalysis?.({ entityId: selected.id, limit: 20 });
                setAnalyses(next?.analyses || []);
            }
        } catch (err: any) {
            setError(err?.message || String(err));
        } finally {
            setBusy(null);
        }
    };

    const runSql = async () => {
        if (!window.electronAPI?.atlasQuery) return;
        setBusy('sql');
        setError(null);
        try {
            const result = await window.electronAPI.atlasQuery({ sql, limit: 200 });
            setSqlRows(result.rows || []);
        } catch (err: any) {
            setError(err?.message || String(err));
            setSqlRows([]);
        } finally {
            setBusy(null);
        }
    };

    const appendAttribute = async () => {
        if (!selected || !window.electronAPI?.atlasAppendContextAttribute) return;
        setBusy('attribute');
        setError(null);
        try {
            await window.electronAPI.atlasAppendContextAttribute({
                entityId: selected.id,
                contextId: contextId.trim() || 'playtest.default',
                namespace: 'hapa.context',
                key: attrKey.trim() || 'attribute',
                value: safeJsonParse(attrValue),
                source: 'atlas-ui',
            });
            const result = await window.electronAPI.atlasGetContextAttributes?.({ entityId: selected.id, activeOnly: false });
            setAttributes(result?.attributes || []);
            await loadStats();
        } catch (err: any) {
            setError(err?.message || String(err));
        } finally {
            setBusy(null);
        }
    };

    const rows = search?.items || [];
    const selectedMetadata = selected ? JSON.stringify(selected.metadata || {}, null, 2) : '';

    return (
        <PageContainer title="Hapa Atlas" icon="storage" noPadding className="bg-[#050914]">
            <div className="flex min-h-0 flex-col" style={{ height: 'calc(100vh - 3.75rem)' }}>
                <div className="flex-none border-b border-gray-800 bg-gray-950/75 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="text-xs uppercase text-astro-primary">Local source of truth</div>
                            <div className="truncate text-xl font-semibold text-white">Media, cards, documents, relationships, and context history</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    loadStats().catch(() => undefined);
                                    runSearch().catch(() => undefined);
                                    loadOrphans().catch(() => undefined);
                                }}
                                className="inline-flex h-10 items-center gap-2 border border-gray-700 bg-gray-900 px-3 text-sm text-white hover:border-astro-primary/50"
                            >
                                <rux-icon icon="refresh" size="extra-small"></rux-icon>
                                Refresh
                            </button>
                            <button
                                type="button"
                                onClick={runHeal}
                                disabled={busy === 'heal'}
                                className="inline-flex h-10 items-center gap-2 border border-astro-primary/45 bg-astro-primary/10 px-3 text-sm text-astro-primary hover:bg-astro-primary/20 disabled:opacity-50"
                            >
                                <rux-icon icon="healing" size="extra-small"></rux-icon>
                                {busy === 'heal' ? 'Healing' : 'Heal'}
                            </button>
                            <button
                                type="button"
                                onClick={() => analyzeAssets('batch')}
                                disabled={busy === 'analyze'}
                                className="inline-flex h-10 items-center gap-2 border border-gray-700 bg-gray-900 px-3 text-sm text-white hover:border-astro-primary/50 disabled:opacity-50"
                            >
                                <rux-icon icon="image-search" size="extra-small"></rux-icon>
                                {busy === 'analyze' ? 'Analyzing' : 'Analyze Assets'}
                            </button>
                            <button
                                type="button"
                                onClick={() => analyzeAssets('batch', 'gemini')}
                                disabled={busy === 'semantic'}
                                className="inline-flex h-10 items-center gap-2 border border-gray-700 bg-gray-900 px-3 text-sm text-white hover:border-astro-primary/50 disabled:opacity-50"
                            >
                                <rux-icon icon="psychology" size="extra-small"></rux-icon>
                                {busy === 'semantic' ? 'Reading' : 'Semantic Analyze'}
                            </button>
                        </div>
                    </div>
                    {error && <div className="mt-3 border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-100">{error}</div>}
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-[minmax(360px,0.9fr)_minmax(0,1.1fr)_320px] overflow-hidden">
                    <section className="min-h-0 border-r border-gray-800 bg-gray-950/45">
                        <div className="grid grid-cols-2 gap-2 border-b border-gray-800 p-3">
                            <StatTile icon="storage" label="Entities" value={stats?.entityCount ?? 0} />
                            <StatTile icon="device-hub" label="Relations" value={stats?.relationshipCount ?? 0} />
                            <StatTile icon="label" label="Context" value={stats?.activeContextAttributeCount ?? 0} />
                            <StatTile icon="sd-storage" label="DB Size" value={formatBytes(stats?.dbSizeBytes)} />
                            <StatTile icon="image-search" label="Analyzed" value={stats?.assetAnalysisCount ?? 0} />
                            <StatTile icon="pending-actions" label="Pending" value={stats?.pendingAnalysisAssetCount ?? 0} />
                        </div>

                        <div className="border-b border-gray-800 p-3">
                            <div className="flex gap-2">
                                <div className="flex min-w-0 flex-1 items-center gap-2 border border-gray-800 bg-black/25 px-3">
                                    <rux-icon icon="search" size="extra-small" className="text-gray-500"></rux-icon>
                                    <input
                                        value={queryText}
                                        onChange={(event) => setQueryText(event.target.value)}
                                        onKeyDown={(event) => {
                                            if (event.key === 'Enter') void runSearch();
                                        }}
                                        className="h-10 min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-gray-600"
                                        placeholder="Search Atlas"
                                    />
                                </div>
                                <select
                                    value={kind}
                                    onChange={(event) => setKind(event.target.value as AtlasEntityKind | 'all')}
                                    className="h-10 border border-gray-800 bg-black/35 px-3 text-sm text-white outline-none"
                                >
                                    {ENTITY_KINDS.map((item) => (
                                        <option key={item} value={item}>
                                            {item}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    onClick={runSearch}
                                    disabled={busy === 'search'}
                                    className="h-10 border border-astro-primary/45 bg-astro-primary/10 px-3 text-sm text-astro-primary hover:bg-astro-primary/20 disabled:opacity-50"
                                >
                                    Go
                                </button>
                            </div>
                        </div>

                        <div className="min-h-0 overflow-auto">
                            {rows.map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setSelected(item)}
                                    className={`block w-full border-b border-gray-900 px-4 py-3 text-left hover:bg-gray-900/70 ${
                                        selected?.id === item.id ? 'bg-astro-primary/10' : ''
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="truncate text-sm font-medium text-white">{item.name || item.id}</div>
                                            <div className="mt-1 truncate font-mono text-[11px] text-gray-500">{item.path || item.uri || item.id}</div>
                                        </div>
                                        <span className="border border-gray-700 px-2 py-1 text-[10px] uppercase text-gray-300">{item.kind}</span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </section>

                    <section className="min-h-0 overflow-auto bg-black/30 p-4">
                        {selected ? (
                            <div className="space-y-4">
                                <div className="border border-gray-800 bg-gray-950/70 p-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <div className="text-xs uppercase text-astro-primary">{selected.kind}{selected.subtype ? ` / ${selected.subtype}` : ''}</div>
                                            <div className="mt-1 truncate text-xl font-semibold text-white">{selected.name || selected.id}</div>
                                            <div className="mt-2 break-all font-mono text-xs text-gray-500">{selected.path || selected.uri}</div>
                                        </div>
                                        <div className="text-right font-mono text-xs text-gray-500">
                                            <div>{formatBytes(selected.sizeBytes)}</div>
                                            <div>{selected.status}</div>
                                        </div>
                                    </div>
                                </div>

                                <div className="border border-gray-800 bg-gray-950/70 p-4">
                                    <div className="mb-3 flex items-center justify-between">
                                        <div className="text-xs uppercase text-gray-400">Context Attributes</div>
                                        <div className="text-xs text-gray-500">{attributes.length}</div>
                                    </div>
                                    <div className="grid grid-cols-[1fr_0.8fr_1fr_auto] gap-2">
                                        <input value={contextId} onChange={(event) => setContextId(event.target.value)} className="h-9 border border-gray-800 bg-black/35 px-2 text-sm text-white outline-none" />
                                        <input value={attrKey} onChange={(event) => setAttrKey(event.target.value)} className="h-9 border border-gray-800 bg-black/35 px-2 text-sm text-white outline-none" />
                                        <input value={attrValue} onChange={(event) => setAttrValue(event.target.value)} className="h-9 border border-gray-800 bg-black/35 px-2 text-sm text-white outline-none" />
                                        <button type="button" onClick={appendAttribute} disabled={busy === 'attribute'} className="h-9 border border-astro-primary/45 bg-astro-primary/10 px-3 text-sm text-astro-primary disabled:opacity-50">
                                            Append
                                        </button>
                                    </div>
                                    <div className="mt-3 max-h-56 overflow-auto border border-gray-900">
                                        {attributes.map((attr) => (
                                            <div key={attr.id} className="grid grid-cols-[1fr_0.7fr_1fr] gap-2 border-b border-gray-900 px-3 py-2 text-xs">
                                                <div className="truncate text-gray-300">{attr.contextId}</div>
                                                <div className="truncate text-astro-primary">{attr.key}</div>
                                                <div className={attr.supersededAt ? 'truncate text-gray-600' : 'truncate text-white'}>{JSON.stringify(attr.value)}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="border border-gray-800 bg-gray-950/70 p-4">
                                    <div className="mb-3 flex items-center justify-between">
                                        <div className="text-xs uppercase text-gray-400">Asset Analysis</div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => analyzeAssets('selected')}
                                                disabled={selected.kind !== 'asset' || busy === 'analyze-selected'}
                                                className="inline-flex h-8 items-center gap-2 border border-gray-700 bg-gray-900 px-3 text-xs text-white hover:border-astro-primary/50 disabled:opacity-40"
                                            >
                                                <rux-icon icon="image-search" size="extra-small"></rux-icon>
                                                {busy === 'analyze-selected' ? 'Running' : 'Local'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => analyzeAssets('selected', 'gemini')}
                                                disabled={selected.kind !== 'asset' || busy === 'semantic-selected'}
                                                className="inline-flex h-8 items-center gap-2 border border-gray-700 bg-gray-900 px-3 text-xs text-white hover:border-astro-primary/50 disabled:opacity-40"
                                            >
                                                <rux-icon icon="psychology" size="extra-small"></rux-icon>
                                                {busy === 'semantic-selected' ? 'Reading' : 'Semantic'}
                                            </button>
                                        </div>
                                    </div>
                                    <div className="max-h-64 overflow-auto border border-gray-900">
                                        {analyses.length === 0 ? (
                                            <div className="px-3 py-4 text-xs text-gray-500">No analysis records.</div>
                                        ) : analyses.map((analysis) => (
                                            <div key={analysis.id} className="border-b border-gray-900 px-3 py-2 text-xs">
                                                <div className="flex items-center justify-between gap-3">
                                                    <span className="truncate text-astro-primary">{analysis.model}</span>
                                                    <span className="font-mono uppercase text-gray-500">{analysis.status}</span>
                                                </div>
                                                <div className="mt-1 text-gray-200">{analysis.description || 'No description.'}</div>
                                                <div className="mt-1 flex flex-wrap gap-1">
                                                    {(analysis.labels || []).slice(0, 8).map((label: any) => (
                                                        <span key={String(label)} className="border border-gray-800 px-1.5 py-0.5 text-[10px] text-gray-400">{String(label)}</span>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="border border-gray-800 bg-gray-950/70 p-4">
                                    <div className="mb-2 text-xs uppercase text-gray-400">Metadata</div>
                                    <pre className="max-h-72 overflow-auto whitespace-pre-wrap bg-black/35 p-3 text-xs text-gray-300">{selectedMetadata}</pre>
                                </div>
                            </div>
                        ) : (
                            <div className="flex h-full items-center justify-center text-sm text-gray-500">No Atlas entity selected.</div>
                        )}
                    </section>

                    <aside className="min-h-0 overflow-auto border-l border-gray-800 bg-gray-950/55 p-3">
                        <div className="border border-gray-800 bg-gray-950/70 p-3">
                            <div className="mb-2 text-xs uppercase text-gray-400">Kind Mix</div>
                            <div className="space-y-2">
                                {(stats?.byKind || []).map((row) => (
                                    <div key={row.kind} className="flex items-center justify-between text-sm">
                                        <span className="text-gray-300">{row.kind}</span>
                                        <span className="font-mono text-white">{row.count}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="mt-3 border border-gray-800 bg-gray-950/70 p-3">
                            <div className="mb-2 flex items-center justify-between">
                                <div className="text-xs uppercase text-gray-400">Analysis Queue</div>
                                <button type="button" onClick={() => loadAnalysisQueue()} className="text-xs text-astro-primary hover:text-white">Refresh</button>
                            </div>
                            <div className="space-y-1">
                                {(analysisQueue?.byStatus || []).map((row: any) => (
                                    <div key={row.status} className="flex items-center justify-between text-sm">
                                        <span className="text-gray-300">{row.status}</span>
                                        <span className="font-mono text-white">{row.count}</span>
                                    </div>
                                ))}
                                <div className="flex items-center justify-between border-t border-gray-900 pt-1 text-sm">
                                    <span className="text-gray-500">pending assets</span>
                                    <span className="font-mono text-white">{analysisQueue?.pendingAssets ?? stats?.pendingAnalysisAssetCount ?? 0}</span>
                                </div>
                            </div>
                            <div className="mt-2 max-h-36 overflow-auto border border-gray-900">
                                {analysisJobs.map((job) => (
                                    <button key={job.id} type="button" onClick={() => setSelected(search?.items.find((item) => item.id === job.entityId) || selected)} className="block w-full border-b border-gray-900 px-2 py-1.5 text-left text-[11px] text-gray-300 hover:text-white">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate">{job.modality}</span>
                                            <span className="font-mono text-gray-500">{job.status}</span>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="mt-3 border border-gray-800 bg-gray-950/70 p-3">
                            <div className="mb-2 flex items-center justify-between">
                                <div className="text-xs uppercase text-gray-400">Orphan Assets</div>
                                <div className="font-mono text-xs text-gray-500">{stats?.orphanAssetCount ?? 0}</div>
                            </div>
                            <div className="max-h-44 overflow-auto">
                                {orphans.map((item) => (
                                    <button key={item.id} type="button" onClick={() => setSelected(item)} className="block w-full truncate border-b border-gray-900 px-1 py-1.5 text-left text-xs text-gray-300 hover:text-white">
                                        {item.name || item.path || item.id}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="mt-3 border border-gray-800 bg-gray-950/70 p-3">
                            <div className="mb-2 text-xs uppercase text-gray-400">SQL Query</div>
                            <textarea value={sql} onChange={(event) => setSql(event.target.value)} className="h-28 w-full resize-none border border-gray-800 bg-black/35 p-2 font-mono text-xs text-white outline-none" />
                            <button type="button" onClick={runSql} disabled={busy === 'sql'} className="mt-2 h-9 w-full border border-gray-700 bg-gray-900 text-sm text-white hover:border-astro-primary/50 disabled:opacity-50">
                                Run
                            </button>
                            <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap bg-black/35 p-2 text-[11px] text-gray-300">{JSON.stringify(sqlRows, null, 2)}</pre>
                        </div>

                        {healSummary && (
                            <div className="mt-3 border border-gray-800 bg-gray-950/70 p-3">
                                <div className="mb-2 text-xs uppercase text-gray-400">Last Heal</div>
                                <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-[11px] text-gray-300">{JSON.stringify(healSummary, null, 2)}</pre>
                            </div>
                        )}
                    </aside>
                </div>
            </div>
        </PageContainer>
    );
};

export default AtlasDashboard;
