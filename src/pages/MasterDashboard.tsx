import React from 'react';
import { useNavigate } from 'react-router-dom';
import PageContainer from '../components/PageContainer';
import type {
    CardImageQueueStatus,
    CardLoopQueueStatus,
    CardLoopQueueTelemetry,
    HapaMasterControlAction,
    HapaMasterNodeEntry,
    HapaMasterNodeStatus,
    HapaMasterSnapshot,
    SystemStats,
} from '../types';

const formatBytes = (value?: number) => {
    if (value === undefined || value === null || !Number.isFinite(value)) return '...';
    if (value === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = value;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit += 1;
    }
    return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
};

const formatTime = (value?: string) => {
    if (!value) return 'Never';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const statusTone: Record<HapaMasterNodeStatus, string> = {
    running: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200',
    offline: 'border-gray-600 bg-gray-800/70 text-gray-300',
    unknown: 'border-amber-400/35 bg-amber-500/10 text-amber-200',
    error: 'border-rose-400/40 bg-rose-500/10 text-rose-200',
};

const statusDot: Record<HapaMasterNodeStatus, string> = {
    running: 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.7)]',
    offline: 'bg-gray-500',
    unknown: 'bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.5)]',
    error: 'bg-rose-400 shadow-[0_0_12px_rgba(251,113,133,0.6)]',
};

const panelClass = 'border border-gray-800 bg-gray-950/70';
const SAFE_NODE_ICONS = new Set([
    'apps',
    'assignment',
    'blur-on',
    'build',
    'call-split',
    'cloud-download',
    'dashboard',
    'device-hub',
    'enhanced-encryption',
    'face',
    'image',
    'library-books',
    'memory',
    'movie',
    'photo-library',
    'public',
    'router',
    'satellite',
    'security',
    'show-chart',
    'storage',
    'table-chart',
    'visibility',
    'vpn-key',
    'whatshot',
]);

const getNodeIcon = (node?: Pick<HapaMasterNodeEntry, 'icon' | 'category' | 'kind'> | null) => {
    if (node?.icon && SAFE_NODE_ICONS.has(node.icon)) return node.icon;
    if (node?.kind === 'app') return 'apps';
    if (node?.category === 'Security') return 'security';
    if (node?.category === 'Knowledge') return 'library-books';
    if (node?.category === 'Media' || node?.category === 'Media Node') return 'movie';
    if (node?.category === 'AI Runtime') return 'memory';
    if (node?.category === 'Operations') return 'device-hub';
    return 'apps';
};

const StatPill = ({ icon, label, value }: { icon: string; label: string; value: React.ReactNode }) => (
    <div className="flex min-w-0 items-center gap-3 border border-gray-800 bg-gray-950/70 px-3 py-2">
        <rux-icon icon={icon} size="small" className="text-astro-primary"></rux-icon>
        <div className="min-w-0">
            <div className="text-[10px] uppercase text-gray-500">{label}</div>
            <div className="truncate font-mono text-sm text-white">{value}</div>
        </div>
    </div>
);

const NodeStatus = ({ status }: { status: HapaMasterNodeStatus }) => (
    <span className={`inline-flex items-center gap-2 border px-2 py-1 text-[11px] uppercase ${statusTone[status]}`}>
        <span className={`h-2 w-2 ${statusDot[status]}`}></span>
        {status}
    </span>
);

const NodeThumbnail = ({ node, size = 'sm' }: { node?: HapaMasterNodeEntry | null; size?: 'sm' | 'md' | 'lg' }) => {
    const src = node?.thumbnail || node?.iconSet?.badge || node?.iconSet?.card;
    const boxSize = size === 'lg' ? 'h-16 w-16' : size === 'md' ? 'h-12 w-12' : 'h-10 w-10';
    const iconSize = size === 'lg' ? 'large' : 'small';
    return (
        <span className={`${boxSize} inline-flex flex-none items-center justify-center overflow-hidden border border-astro-primary/30 bg-black/35 shadow-[0_0_24px_rgba(94,231,255,0.14)]`}>
            {src ? (
                <img src={src} alt="" className="h-full w-full object-contain p-1" loading="lazy" draggable={false} aria-hidden="true" />
            ) : (
                <rux-icon icon={getNodeIcon(node)} size={iconSize} className="text-astro-primary"></rux-icon>
            )}
        </span>
    );
};

const QueueTile = ({
    label,
    running,
    pending,
    active,
    errors,
}: {
    label: string;
    running?: boolean;
    pending?: number;
    active?: number;
    errors?: number;
}) => (
    <div className="border border-gray-800 bg-gray-950/70 p-3">
        <div className="mb-2 flex items-center justify-between gap-3">
            <div className="text-xs uppercase text-gray-400">{label}</div>
            <span className={`h-2.5 w-2.5 ${running ? statusDot.running : statusDot.offline}`}></span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center font-mono text-sm">
            <div>
                <div className="text-lg text-white">{pending ?? 0}</div>
                <div className="text-[10px] uppercase text-gray-500">Pending</div>
            </div>
            <div>
                <div className="text-lg text-white">{active ?? 0}</div>
                <div className="text-[10px] uppercase text-gray-500">Active</div>
            </div>
            <div>
                <div className={errors ? 'text-lg text-rose-200' : 'text-lg text-white'}>{errors ?? 0}</div>
                <div className="text-[10px] uppercase text-gray-500">Errors</div>
            </div>
        </div>
    </div>
);

const HealthJson = ({ value }: { value: any }) => {
    if (!value) {
        return <div className="text-sm text-gray-500">No health payload.</div>;
    }

    return (
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap border border-gray-800 bg-black/40 p-3 text-xs leading-relaxed text-gray-300">
            {JSON.stringify(value, null, 2)}
        </pre>
    );
};

const MasterDashboard: React.FC = () => {
    const navigate = useNavigate();
    const [snapshot, setSnapshot] = React.useState<HapaMasterSnapshot | null>(null);
    const [systemStats, setSystemStats] = React.useState<SystemStats | null>(null);
    const [diagnostics, setDiagnostics] = React.useState<any | null>(null);
    const [persistenceStats, setPersistenceStats] = React.useState<any | null>(null);
    const [imageQueue, setImageQueue] = React.useState<CardImageQueueStatus | null>(null);
    const [loopQueue, setLoopQueue] = React.useState<CardLoopQueueStatus | null>(null);
    const [loopTelemetry, setLoopTelemetry] = React.useState<CardLoopQueueTelemetry | null>(null);
    const [ingestQueue, setIngestQueue] = React.useState<any | null>(null);
    const [selectedId, setSelectedId] = React.useState<string | null>(null);
    const [query, setQuery] = React.useState('');
    const [category, setCategory] = React.useState('All');
    const [loading, setLoading] = React.useState(false);
    const [actionBusy, setActionBusy] = React.useState<string | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [embedNonce, setEmbedNonce] = React.useState(0);
    const lastFullStatsAtRef = React.useRef(0);

    const loadDashboard = React.useCallback(async (silent = false) => {
        const api = window.electronAPI;
        if (!api?.hapaMasterSnapshot) {
            setError('Master dashboard IPC is not available in this renderer.');
            return;
        }

        if (!silent) setLoading(true);
        setError(null);

        try {
            const nextSnapshot = await api.hapaMasterSnapshot();
            setSnapshot(nextSnapshot);
            setSelectedId((current) => {
                if (current && nextSnapshot.nodes.some((node) => node.id === current)) return current;
                return nextSnapshot.nodes.find((node) => node.id === 'app-chat')?.id || nextSnapshot.nodes[0]?.id || null;
            });
            if (!silent) setLoading(false);

            const now = Date.now();
            const includeFullStats = !lastFullStatsAtRef.current || now - lastFullStatsAtRef.current > 60_000;
            if (includeFullStats) lastFullStatsAtRef.current = now;

            const [
                nextSystemStats,
                nextDiagnostics,
                nextPersistence,
                nextImageQueue,
                nextLoopQueue,
                nextLoopTelemetry,
                nextIngestQueue,
            ] = await Promise.allSettled([
                includeFullStats ? api.getSystemStats?.() : Promise.resolve(null),
                api.getDiagnosticsSnapshot?.(),
                api.getPersistenceStats?.(),
                api.cardImageQueueStatus?.(),
                api.cardLoopQueueStatus?.(),
                api.cardLoopQueueTelemetry?.(),
                api.cardIngestQueueStatus?.(),
            ]);

            if (nextSystemStats.status === 'fulfilled' && nextSystemStats.value) setSystemStats(nextSystemStats.value);
            if (nextDiagnostics.status === 'fulfilled' && nextDiagnostics.value) setDiagnostics(nextDiagnostics.value);
            if (nextPersistence.status === 'fulfilled' && nextPersistence.value) setPersistenceStats(nextPersistence.value);
            if (nextImageQueue.status === 'fulfilled' && nextImageQueue.value) setImageQueue(nextImageQueue.value);
            if (nextLoopQueue.status === 'fulfilled' && nextLoopQueue.value) setLoopQueue(nextLoopQueue.value);
            if (nextLoopTelemetry.status === 'fulfilled' && nextLoopTelemetry.value) setLoopTelemetry(nextLoopTelemetry.value);
            if (nextIngestQueue.status === 'fulfilled' && nextIngestQueue.value) setIngestQueue(nextIngestQueue.value);
        } catch (err: any) {
            setError(err?.message || String(err));
        } finally {
            if (!silent) setLoading(false);
        }
    }, []);

    React.useEffect(() => {
        loadDashboard();
        const timer = window.setInterval(() => {
            loadDashboard(true);
        }, 8000);
        return () => window.clearInterval(timer);
    }, [loadDashboard]);

    const nodes = snapshot?.nodes || [];
    const categories = React.useMemo(() => ['All', ...Array.from(new Set(nodes.map((node) => node.category))).sort()], [nodes]);
    const selected = React.useMemo(
        () => nodes.find((node) => node.id === selectedId) || nodes[0] || null,
        [nodes, selectedId],
    );

    const filteredNodes = React.useMemo(() => {
        const text = query.trim().toLowerCase();
        return nodes.filter((node) => {
            if (category !== 'All' && node.category !== category) return false;
            if (!text) return true;
            return [
                node.label,
                node.category,
                node.description,
                node.id,
                node.baseUrl,
                node.route,
                node.protocol?.standard,
                node.board?.projectId,
                ...(node.links || []).map((link) => link.label),
            ]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(text));
        });
    }, [nodes, category, query]);

    const runNodeAction = React.useCallback(
        async (node: HapaMasterNodeEntry | null, action: HapaMasterControlAction) => {
            if (!node || !window.electronAPI?.hapaMasterControlNode) return;
            setActionBusy(`${node.id}:${action}`);
            setError(null);
            try {
                const result = await window.electronAPI.hapaMasterControlNode({ id: node.id, action });
                setSnapshot((current) => {
                    if (!current) return current;
                    return {
                        ...current,
                        nodes: current.nodes.map((entry) => (entry.id === node.id ? result.node : entry)),
                    };
                });
            } catch (err: any) {
                setError(err?.message || String(err));
            } finally {
                setActionBusy(null);
                loadDashboard(true);
            }
        },
        [loadDashboard],
    );

    const spawnNode = React.useCallback(async (node: HapaMasterNodeEntry | null) => {
        if (!node || !window.electronAPI?.hapaMasterSpawnSubApp) return;
        setActionBusy(`${node.id}:spawn`);
        setError(null);
        try {
            await window.electronAPI.hapaMasterSpawnSubApp({ id: node.id });
        } catch (err: any) {
            setError(err?.message || String(err));
        } finally {
            setActionBusy(null);
        }
    }, []);

    const bootAndOpenNode = React.useCallback(
        async (node: HapaMasterNodeEntry | null) => {
            if (!node || !window.electronAPI?.hapaMasterControlNode || !window.electronAPI?.hapaMasterSpawnSubApp) return;
            setActionBusy(`${node.id}:boot-open`);
            setError(null);
            try {
                const result = await window.electronAPI.hapaMasterControlNode({ id: node.id, action: 'start' });
                setSnapshot((current) => {
                    if (!current) return current;
                    return {
                        ...current,
                        nodes: current.nodes.map((entry) => (entry.id === node.id ? result.node : entry)),
                    };
                });
                await window.electronAPI.hapaMasterSpawnSubApp({ id: node.id });
            } catch (err: any) {
                setError(err?.message || String(err));
            } finally {
                setActionBusy(null);
                loadDashboard(true);
            }
        },
        [loadDashboard],
    );

    const openExternal = React.useCallback(async (node: HapaMasterNodeEntry | null) => {
        if (!node || !window.electronAPI?.hapaMasterOpenUrl) return;
        setActionBusy(`${node.id}:open`);
        setError(null);
        try {
            await window.electronAPI.hapaMasterOpenUrl({ id: node.id });
        } catch (err: any) {
            setError(err?.message || String(err));
        } finally {
            setActionBusy(null);
        }
    }, []);

    const embedSrc = selected?.embedUrl || selected?.uiUrl || selected?.baseUrl;
    const canEmbed = Boolean(embedSrc) && (selected?.kind === 'app' || selected?.status === 'running');
    const preloadPath = selected?.webviewPreloadPath || snapshot?.app?.preloadPath;

    return (
        <PageContainer title="Master Hapa Dashboard" icon="dashboard" noPadding className="bg-[#050914]">
            <div className="flex min-h-0 flex-col" style={{ height: 'calc(100vh - 3.75rem)' }}>
                <div className="flex-none border-b border-gray-800 bg-gray-950/75 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="text-xs uppercase text-astro-primary">Hapa control room</div>
                            <div className="truncate text-xl font-semibold text-white">Node registry, embedded apps, and live telemetry</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <StatPill icon="apps" label="Surfaces" value={snapshot?.summary.total ?? 0} />
                            <StatPill icon="check-circle" label="Running" value={snapshot?.summary.running ?? 0} />
                            <StatPill icon="storage" label="Cards" value={systemStats?.cardCount ?? snapshot?.telemetry?.cardCount ?? 0} />
                            <button
                                type="button"
                                onClick={() => loadDashboard()}
                                className="inline-flex h-10 items-center gap-2 border border-astro-primary/40 bg-astro-primary/10 px-3 text-sm text-astro-primary hover:bg-astro-primary/20"
                            >
                                <rux-icon icon="refresh" size="extra-small"></rux-icon>
                                {loading ? 'Refreshing' : 'Refresh'}
                            </button>
                        </div>
                    </div>
                    {error && (
                        <div className="mt-3 border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-100">
                            {error}
                        </div>
                    )}
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-[240px_minmax(0,1fr)_260px] overflow-hidden">
                    <aside className="min-h-0 border-r border-gray-800 bg-gray-950/55">
                        <div className="border-b border-gray-800 p-3">
                            <div className="flex items-center gap-2 border border-gray-800 bg-black/25 px-3">
                                <rux-icon icon="search" size="extra-small" className="text-gray-500"></rux-icon>
                                <input
                                    value={query}
                                    onChange={(event) => setQuery(event.target.value)}
                                    className="h-10 min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-gray-600"
                                    placeholder="Search nodes"
                                />
                            </div>
                            <select
                                value={category}
                                onChange={(event) => setCategory(event.target.value)}
                                className="mt-2 h-10 w-full border border-gray-800 bg-black/35 px-3 text-sm text-white outline-none"
                            >
                                {categories.map((item) => (
                                    <option key={item} value={item}>
                                        {item}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="h-full min-h-0 space-y-2 overflow-y-auto p-3 pb-24">
                            {filteredNodes.map((node) => (
                                <button
                                    key={node.id}
                                    type="button"
                                    onClick={() => setSelectedId(node.id)}
                                    className={`w-full border p-3 text-left transition ${
                                        selected?.id === node.id
                                            ? 'border-astro-primary/60 bg-astro-primary/10'
                                            : 'border-gray-800 bg-gray-950/70 hover:border-gray-700 hover:bg-gray-900/80'
                                    }`}
                                >
                                    <div className="mb-2 flex items-start justify-between gap-2">
                                        <div className="flex min-w-0 items-center gap-3">
                                            <NodeThumbnail node={node} />
                                            <div className="min-w-0 truncate font-medium text-white">{node.label}</div>
                                        </div>
                                        <span className={`mt-1 h-2 w-2 flex-none ${statusDot[node.status]}`}></span>
                                    </div>
                                    <div className="line-clamp-2 text-xs leading-5 text-gray-400">{node.description}</div>
                                    <div className="mt-3 flex flex-wrap items-center gap-2">
                                        <span className="border border-gray-700 bg-black/25 px-2 py-1 text-[10px] uppercase text-gray-400">
                                            {node.category}
                                        </span>
                                        {node.route && <span className="font-mono text-[10px] text-gray-500">{node.route}</span>}
                                        {node.baseUrl && <span className="truncate font-mono text-[10px] text-gray-500">{node.baseUrl}</span>}
                                    </div>
                                </button>
                            ))}
                        </div>
                    </aside>

                    <main className="min-h-0 bg-black/25 p-4">
                        <div className={`${panelClass} flex h-full min-h-0 flex-col`}>
                            <div className="flex flex-none flex-wrap items-center justify-between gap-3 border-b border-gray-800 px-4 py-3">
                                <div className="flex min-w-0 items-center gap-3">
                                    {selected && <NodeThumbnail node={selected} size="md" />}
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-3">
                                            <h2 className="truncate text-lg font-semibold text-white">{selected?.label || 'No node selected'}</h2>
                                            {selected && <NodeStatus status={selected.status} />}
                                            {selected?.process?.pid && (
                                                <span className="font-mono text-xs text-gray-500">pid {selected.process.pid}</span>
                                            )}
                                        </div>
                                        <div className="mt-1 truncate text-sm text-gray-400">
                                            {selected?.route || selected?.uiUrl || selected?.baseUrl || selected?.id}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {selected?.route && (
                                        <button
                                            type="button"
                                            onClick={() => navigate(selected.route || '/')}
                                            className="inline-flex h-9 items-center gap-2 border border-gray-700 bg-gray-900 px-3 text-sm text-white hover:border-astro-primary/50"
                                        >
                                            <rux-icon icon="input" size="extra-small"></rux-icon>
                                            Main
                                        </button>
                                    )}
                                    {selected?.capabilities?.canStart && selected?.capabilities?.canSpawn && selected.status !== 'running' && (
                                        <button
                                            type="button"
                                            onClick={() => bootAndOpenNode(selected)}
                                            disabled={actionBusy === `${selected.id}:boot-open`}
                                            className="inline-flex h-9 items-center gap-2 border border-astro-primary/45 bg-astro-primary/10 px-3 text-sm text-astro-primary hover:bg-astro-primary/20 disabled:opacity-50"
                                        >
                                            <rux-icon icon="power-settings-new" size="extra-small"></rux-icon>
                                            Boot & Open
                                        </button>
                                    )}
                                    {selected?.capabilities?.canStart && selected.status !== 'running' && (
                                        <button
                                            type="button"
                                            onClick={() => runNodeAction(selected, 'start')}
                                            disabled={actionBusy === `${selected.id}:start`}
                                            className="inline-flex h-9 items-center gap-2 border border-emerald-400/35 bg-emerald-500/10 px-3 text-sm text-emerald-100 hover:bg-emerald-500/20 disabled:opacity-50"
                                        >
                                            <rux-icon icon="play-arrow" size="extra-small"></rux-icon>
                                            Start
                                        </button>
                                    )}
                                    {selected?.capabilities?.canStop && (
                                        <button
                                            type="button"
                                            onClick={() => runNodeAction(selected, 'stop')}
                                            disabled={actionBusy === `${selected.id}:stop`}
                                            className="inline-flex h-9 items-center gap-2 border border-rose-400/35 bg-rose-500/10 px-3 text-sm text-rose-100 hover:bg-rose-500/20 disabled:opacity-50"
                                        >
                                            <rux-icon icon="stop" size="extra-small"></rux-icon>
                                            Stop
                                        </button>
                                    )}
                                    {selected?.capabilities?.canSpawn && (
                                        <button
                                            type="button"
                                            onClick={() => spawnNode(selected)}
                                            disabled={actionBusy === `${selected.id}:spawn`}
                                            className="inline-flex h-9 items-center gap-2 border border-astro-primary/45 bg-astro-primary/10 px-3 text-sm text-astro-primary hover:bg-astro-primary/20 disabled:opacity-50"
                                        >
                                            <rux-icon icon="open-in-new" size="extra-small"></rux-icon>
                                            Spawn
                                        </button>
                                    )}
                                    {(selected?.uiUrl || selected?.baseUrl || selected?.repoPath) && (
                                        <button
                                            type="button"
                                            onClick={() => openExternal(selected)}
                                            disabled={actionBusy === `${selected?.id}:open`}
                                            className="inline-flex h-9 items-center gap-2 border border-gray-700 bg-gray-900 px-3 text-sm text-white hover:border-astro-primary/50 disabled:opacity-50"
                                        >
                                            <rux-icon icon="launch" size="extra-small"></rux-icon>
                                            {selected?.repoPath && !selected?.uiUrl && !selected?.baseUrl ? 'Folder' : 'Browser'}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setEmbedNonce((value) => value + 1)}
                                        className="inline-flex h-9 items-center justify-center border border-gray-700 bg-gray-900 px-3 text-white hover:border-astro-primary/50"
                                        title="Reload embedded surface"
                                    >
                                        <rux-icon icon="replay" size="extra-small"></rux-icon>
                                    </button>
                                </div>
                            </div>

                            <div className="relative min-h-0 flex-1 bg-black">
                                {canEmbed && embedSrc ? (
                                    <div className="absolute inset-0" data-hapa-master-webview-frame="true">
                                        {React.createElement('webview', {
                                            key: `${selected?.id || 'node'}-${embedNonce}`,
                                            src: embedSrc,
                                            preload: preloadPath,
                                            allowpopups: 'true',
                                            className: 'border-0 bg-black',
                                            style: { display: 'block', width: '100%', height: '100%' },
                                        })}
                                    </div>
                                ) : (
                                    <div className="flex h-full items-center justify-center p-8 text-center">
                                        <div className="max-w-md">
                                            <rux-icon
                                                icon={selected?.status === 'offline' ? 'power-settings-new' : 'apps'}
                                                size="large"
                                                className="text-gray-600"
                                            ></rux-icon>
                                            <div className="mt-4 text-lg font-medium text-white">
                                                {selected ? `${selected.label} is not currently embeddable` : 'Select a node'}
                                            </div>
                                            <div className="mt-2 text-sm leading-6 text-gray-400">
                                                {selected?.health?.error ||
                                                    selected?.health?.statusCode ||
                                                    'This surface will appear here when it has a live route or node UI.'}
                                            </div>
                                            {selected?.capabilities?.canStart && (
                                                <button
                                                    type="button"
                                                    onClick={() => bootAndOpenNode(selected)}
                                                    disabled={actionBusy === `${selected.id}:boot-open`}
                                                    className="mt-5 inline-flex h-10 items-center gap-2 border border-astro-primary/45 bg-astro-primary/10 px-4 text-sm text-astro-primary hover:bg-astro-primary/20 disabled:opacity-50"
                                                >
                                                    <rux-icon icon="power-settings-new" size="extra-small"></rux-icon>
                                                    Boot & Open
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </main>

                    <aside className="min-h-0 overflow-y-auto border-l border-gray-800 bg-gray-950/65 p-4">
                        <div className="space-y-4">
                            <section className={panelClass}>
                                <div className="border-b border-gray-800 px-3 py-2 text-xs uppercase text-gray-400">Selected Node</div>
                                <div className="space-y-3 p-3">
                                    {selected && (
                                        <>
                                            <div className="flex items-center gap-3">
                                                <NodeThumbnail node={selected} size="lg" />
                                                <div className="min-w-0">
                                                    <div className="truncate text-sm font-medium text-white">{selected.label}</div>
                                                    <div className="truncate font-mono text-[11px] text-gray-500">
                                                        {selected.iconSet?.slug || selected.id}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <StatPill icon="category" label="Kind" value={selected.kind} />
                                                <StatPill icon="dns" label="Repo" value={selected.repoExists === false ? 'Missing' : 'Ready'} />
                                            </div>
                                            <HealthJson value={selected.health} />
                                        </>
                                    )}
                                </div>
                            </section>

                            {selected && (selected.protocol || selected.board || selected.links?.length || selected.sourceFiles?.length) && (
                                <section className={panelClass}>
                                    <div className="border-b border-gray-800 px-3 py-2 text-xs uppercase text-gray-400">Hapa Bridge</div>
                                    <div className="space-y-3 p-3">
                                        {selected.protocol?.standard && (
                                            <div>
                                                <div className="text-[10px] uppercase text-gray-500">Protocol</div>
                                                <div className="break-words font-mono text-xs text-astro-primary">{selected.protocol.standard}</div>
                                            </div>
                                        )}
                                        {selected.protocol?.mcpLoopbackUrl && (
                                            <div>
                                                <div className="text-[10px] uppercase text-gray-500">MCP</div>
                                                <div className="break-words font-mono text-xs text-gray-300">{selected.protocol.mcpLoopbackUrl}</div>
                                            </div>
                                        )}
                                        {selected.board?.projectId && (
                                            <div>
                                                <div className="text-[10px] uppercase text-gray-500">Board</div>
                                                <div className="break-words font-mono text-xs text-gray-300">{selected.board.projectId}</div>
                                            </div>
                                        )}
                                        {!!selected.links?.length && (
                                            <div className="space-y-2">
                                                {selected.links.map((link) => (
                                                    <div key={`${link.label}-${link.href}`} className="border border-gray-800 bg-black/25 px-3 py-2">
                                                        <div className="text-xs text-white">{link.label}</div>
                                                        <div className="break-words font-mono text-[11px] text-gray-500">{link.href}</div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        {!!selected.sourceFiles?.length && (
                                            <div>
                                                <div className="text-[10px] uppercase text-gray-500">Source</div>
                                                <div className="space-y-1">
                                                    {selected.sourceFiles.slice(0, 4).map((file) => (
                                                        <div key={file} className="break-words font-mono text-[11px] text-gray-500">{file}</div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </section>
                            )}

                            <section className={panelClass}>
                                <div className="border-b border-gray-800 px-3 py-2 text-xs uppercase text-gray-400">Library Health</div>
                                <div className="grid grid-cols-2 gap-2 p-3">
                                    <StatPill icon="photo-library" label="Cards" value={systemStats?.cardCount ?? diagnostics?.cardLibrary?.hypercoreLength ?? 0} />
                                    <StatPill icon="library-books" label="Wiki" value={systemStats?.wikiEntryCount ?? diagnostics?.wiki?.hypercoreLength ?? 0} />
                                    <StatPill icon="hub" label="Peers" value={systemStats?.p2pPeers ?? snapshot?.telemetry?.p2p?.peers ?? 0} />
                                    <StatPill
                                        icon="storage"
                                        label="SQLite"
                                        value={diagnostics?.cardLibrary?.sqlite?.caughtUp ? 'Caught up' : 'Checking'}
                                    />
                                </div>
                                <div className="px-3 pb-3">
                                    <div className="truncate font-mono text-xs text-gray-500">{systemStats?.storageDir || snapshot?.telemetry?.storageDir}</div>
                                    <div className="mt-2 h-2 overflow-hidden bg-gray-800">
                                        <div
                                            className="h-full bg-astro-primary"
                                            style={{
                                                width: `${Math.min(
                                                    100,
                                                    systemStats?.storageTotalBytes
                                                        ? ((systemStats.storageUsageBytes || 0) / systemStats.storageTotalBytes) * 100
                                                        : 0,
                                                )}%`,
                                            }}
                                        ></div>
                                    </div>
                                    <div className="mt-1 flex justify-between font-mono text-[11px] text-gray-500">
                                        <span>{formatBytes(systemStats?.storageUsageBytes)}</span>
                                        <span>{formatBytes(systemStats?.storageFreeBytes)} free</span>
                                    </div>
                                </div>
                            </section>

                            <section className={panelClass}>
                                <div className="border-b border-gray-800 px-3 py-2 text-xs uppercase text-gray-400">Queues</div>
                                <div className="space-y-2 p-3">
                                    <QueueTile
                                        label="Image"
                                        running={imageQueue?.running}
                                        pending={imageQueue?.pending}
                                        active={imageQueue?.activeTask ? 1 : 0}
                                        errors={imageQueue?.errors}
                                    />
                                    <QueueTile
                                        label="Loop Video"
                                        running={loopQueue?.running}
                                        pending={loopQueue?.pending ?? loopQueue?.queued}
                                        active={loopQueue?.runningTasks || (loopQueue?.activeTask ? 1 : 0)}
                                        errors={loopQueue?.errors}
                                    />
                                    <QueueTile
                                        label="Ingest"
                                        running={ingestQueue?.running}
                                        pending={ingestQueue?.pending}
                                        active={ingestQueue?.activeTask ? 1 : 0}
                                        errors={ingestQueue?.errors}
                                    />
                                </div>
                            </section>

                            <section className={panelClass}>
                                <div className="border-b border-gray-800 px-3 py-2 text-xs uppercase text-gray-400">Media Providers</div>
                                <div className="space-y-2 p-3">
                                    {(loopTelemetry?.providers || []).map((provider) => (
                                        <div key={provider.id} className="flex items-center justify-between gap-3 border border-gray-800 bg-black/25 px-3 py-2">
                                            <div className="min-w-0">
                                                <div className="truncate text-sm text-white">{provider.label}</div>
                                                <div className="truncate font-mono text-[11px] text-gray-500">{provider.baseUrl || provider.kind}</div>
                                            </div>
                                            <span className={`h-2.5 w-2.5 ${provider.ok ? statusDot.running : statusDot.offline}`}></span>
                                        </div>
                                    ))}
                                    {loopTelemetry?.updatedAt && (
                                        <div className="text-right font-mono text-[11px] text-gray-500">
                                            {formatTime(loopTelemetry.updatedAt)}
                                        </div>
                                    )}
                                </div>
                            </section>

                            <section className={panelClass}>
                                <div className="border-b border-gray-800 px-3 py-2 text-xs uppercase text-gray-400">Process</div>
                                <div className="grid grid-cols-2 gap-2 p-3">
                                    <StatPill icon="memory" label="RSS" value={formatBytes(snapshot?.telemetry?.memory?.rss)} />
                                    <StatPill icon="tab" label="Windows" value={snapshot?.telemetry?.windows ?? 0} />
                                    <StatPill icon="storage" label="DB" value={formatBytes(persistenceStats?.dbSizeBytes)} />
                                    <StatPill icon="schedule" label="Updated" value={formatTime(snapshot?.generatedAt)} />
                                </div>
                            </section>
                        </div>
                    </aside>
                </div>
            </div>
        </PageContainer>
    );
};

export default MasterDashboard;
