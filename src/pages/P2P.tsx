// @ts-nocheck
import React, { useEffect, useMemo, useRef, useState } from 'react';
import PageContainer from '../components/PageContainer';
import { formatProviderErrorForOperator, normalizeProviderErrorForRenderer } from '../utils/providerErrors';
import { SendToNodeDialog } from '../components/p2p/SendToNodeDialog';
import { describeFormationNode } from '../utils/formationNodeCapability';

const parseIds = (value: string): string[] =>
    value
        .split(/[\s,]+/g)
        .map((item) => item.trim())
        .filter(Boolean);

const formatBytes = (value: number | undefined): string => {
    const bytes = typeof value === 'number' && Number.isFinite(value) ? value : 0;
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const summarizeImportResult = (result: any) => {
    const summary = result?.summary || {};
    const errors = Array.isArray(result?.errors) ? result.errors : [];
    const skippedDuplicates = Array.isArray(result?.skippedDuplicates) ? result.skippedDuplicates : [];
    const cleanup = result?.cleanup || {};
    return {
        phase: 'import',
        status: result?.ok ? 'complete' : result?.cancelled ? 'cancelled' : errors.length > 0 ? 'partial' : 'done',
        message: `${summary.importedItems ?? 0}/${summary.requestedItems ?? 0} imported · ${summary.errors ?? 0} errors · ${summary.skippedDuplicates ?? skippedDuplicates.length} duplicates`,
        errors: errors.slice(0, 5),
        cleanup,
    };
};

const P2P: React.FC = () => {
    const [coreName, setCoreName] = useState('');
    const [coreInfo, setCoreInfo] = useState<any>(null);
    const [remoteKeyHex, setRemoteKeyHex] = useState('');
    const [coreStatus, setCoreStatus] = useState<any>(null);
    const [lastError, setLastError] = useState<string | null>(null);
    const [rebuildResult, setRebuildResult] = useState<any>(null);
    const [isRebuilding, setIsRebuilding] = useState(false);
    const [maxCores, setMaxCores] = useState('200');
    const [cardCoresSyncResult, setCardCoresSyncResult] = useState<any>(null);
    const [data, setData] = useState('');
    const [logs, setLogs] = useState<string[]>([]);
    const [isConnecting, setIsConnecting] = useState(false);
    const [isSyncing, setIsSyncing] = useState(false);
    const [isSyncingCards, setIsSyncingCards] = useState(false);
    const [stats, setStats] = useState<any>(null);
    const [cores, setCores] = useState<any[]>([]);
    const [selectionIds, setSelectionIds] = useState('');
    const [setIds, setSetIds] = useState('');
    const [includeLibrary, setIncludeLibrary] = useState(false);
    const [transferPayload, setTransferPayload] = useState('');
    const [importResult, setImportResult] = useState<any>(null);
    const [discoveryKeyHex, setDiscoveryKeyHex] = useState('');
    const [transferActivity, setTransferActivity] = useState<any>(null);
    const [sendToNodeOpen, setSendToNodeOpen] = useState(false);
    const observabilityCheckpoint = useRef(0);

    const refreshNode = async () => {
        if (!window.electronAPI) return;
        try {
            const [nextStats, nextCores] = await Promise.all([
                window.electronAPI.p2pGetStats?.(),
                window.electronAPI.p2pListCores?.(),
            ]);
            if (nextStats) setStats(nextStats);
            if (Array.isArray(nextCores)) setCores(nextCores);
        } catch (e) {
            console.error(e);
            setLastError((e as any)?.message || String(e));
        }
    };

    useEffect(() => {
        let refreshTimer: number | null = null;
        const scheduleRefresh = () => {
            if (refreshTimer !== null) return;
            refreshTimer = window.setTimeout(() => {
                refreshTimer = null;
                void refreshNode();
            }, 150);
        };
        void window.electronAPI?.p2pGetObservability?.().then((snapshot) => {
            observabilityCheckpoint.current = snapshot.checkpoint;
        });
        void refreshNode();
        const unsubscribe = window.electronAPI?.onP2PEvent?.((event) => {
            const expected = observabilityCheckpoint.current + 1;
            if (observabilityCheckpoint.current > 0 && event.sequence > expected) {
                void window.electronAPI?.p2pGetObservability?.({ sinceSequence: observabilityCheckpoint.current })
                    .then((snapshot) => { observabilityCheckpoint.current = snapshot.checkpoint; });
            } else {
                observabilityCheckpoint.current = Math.max(observabilityCheckpoint.current, event.sequence);
            }
            scheduleRefresh();
        });
        const fallbackTimer = window.setInterval(refreshNode, 30000);
        return () => {
            unsubscribe?.();
            window.clearInterval(fallbackTimer);
            if (refreshTimer !== null) window.clearTimeout(refreshTimer);
        };
    }, []);

    const coreRows = useMemo(() => cores.slice(0, 12), [cores]);
    const runtimeError = lastError
        ? formatProviderErrorForOperator(normalizeProviderErrorForRenderer(lastError, { provider: 'unknown', model: 'p2p-runtime' }))
        : null;

    const handleCreate = async () => {
        if (!coreName) return;
        setLastError(null);
        setIsConnecting(true);
        if (window.electronAPI) {
            try {
                const keyProvided = typeof remoteKeyHex === 'string' && remoteKeyHex.trim().length > 0;
                if (keyProvided) {
                    const ok = window.confirm(
                        `Remote key is filled in. "Connect" will create/open a LOCAL core named "${coreName}" and can block syncing by key if it creates a different key.\n\nIf you are migrating, click Cancel and use "Sync" instead.`,
                    );
                    if (!ok) return;
                }
                const info = await window.electronAPI.p2pCreateCore(coreName);
                setCoreInfo(info);
                loadLogs();
                refreshStatus();
                refreshNode();
            } catch (e) {
                console.error(e);
                setLastError((e as any)?.message || String(e));
            } finally {
                setIsConnecting(false);
            }
        }
    };

    const handleSyncByKey = async () => {
        if (!coreName || !remoteKeyHex) return;
        setLastError(null);
        const trimmedKey = String(remoteKeyHex || '').trim().toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(trimmedKey)) {
            setLastError('Remote core key must be a 64-character hex string.');
            return;
        }
        setIsSyncing(true);
        if (window.electronAPI?.p2pSyncCoreByKey) {
            try {
                const info = await window.electronAPI.p2pSyncCoreByKey({ name: coreName, keyHex: trimmedKey });
                setCoreInfo(info);
                loadLogs();
                refreshStatus();
                refreshNode();
            } catch (e) {
                console.error(e);
                setLastError((e as any)?.message || String(e));
            } finally {
                setIsSyncing(false);
            }
        } else {
            setIsSyncing(false);
        }
    };

    const handleStopSync = async () => {
        if (!coreName) return;
        setLastError(null);
        if (window.electronAPI?.p2pStopSyncCore) {
            try {
                await window.electronAPI.p2pStopSyncCore({ name: coreName });
                refreshStatus();
                refreshNode();
            } catch (e) {
                console.error(e);
                setLastError((e as any)?.message || String(e));
            }
        }
    };

    const handleNodeTrust = async (nodeId: string, trust: 'trusted' | 'unknown' | 'blocked') => {
        if (!window.electronAPI?.p2pSetNodeTrust) return;
        setLastError(null);
        try {
            await window.electronAPI.p2pSetNodeTrust({ nodeId, trust });
            await refreshNode();
        } catch (e) {
            setLastError((e as any)?.message || String(e));
        }
    };

    const refreshStatus = async () => {
        if (!coreName) return;
        setLastError(null);
        if (window.electronAPI?.p2pCoreStatus) {
            try {
                const status = await window.electronAPI.p2pCoreStatus({ name: coreName });
                setCoreStatus(status);
                refreshNode();
            } catch (e) {
                console.error(e);
                setLastError((e as any)?.message || String(e));
            }
        }
    };

    const handleSyncCardCoresFromIndex = async () => {
        if (window.electronAPI?.p2pSyncCardCoresFromIndex) {
            setLastError(null);
            setIsSyncingCards(true);
            try {
                const parsed = Number.parseInt(String(maxCores || '').trim(), 10);
                const res = await window.electronAPI.p2pSyncCardCoresFromIndex({
                    indexCoreName: 'card-library',
                    maxCores: Number.isFinite(parsed) && parsed > 0 ? parsed : undefined,
                });
                setCardCoresSyncResult(res);
                refreshNode();
            } catch (e) {
                console.error(e);
                setLastError((e as any)?.message || String(e));
            } finally {
                setIsSyncingCards(false);
            }
        }
    };

    const handleJoinDiscovery = async () => {
        if (!discoveryKeyHex || !window.electronAPI?.p2pOpenCoreByDiscoveryKey) return;
        setLastError(null);
        const trimmed = String(discoveryKeyHex || '').trim().toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(trimmed)) {
            setLastError('Discovery key must be a 64-character hex string.');
            return;
        }
        try {
            await window.electronAPI.p2pOpenCoreByDiscoveryKey({
                discoveryKeyHex: trimmed,
                label: coreName || undefined,
            });
            refreshNode();
        } catch (e) {
            console.error(e);
            setLastError((e as any)?.message || String(e));
        }
    };

    const handleExportSelection = async () => {
        if (!window.electronAPI?.p2pExportSelection) return;
        setLastError(null);
        setTransferActivity({ phase: 'export', status: 'running', message: 'Building transfer payload...' });
        try {
            const payload = await window.electronAPI.p2pExportSelection({
                cardIds: parseIds(selectionIds),
                setIds: parseIds(setIds),
                includeLibrary,
                includeSetMembers: true,
            });
            setTransferPayload(JSON.stringify(payload, null, 2));
            setImportResult(null);
            setTransferActivity({
                phase: 'export',
                status: payload.summary?.missingKeys?.length ? 'partial' : 'ready',
                message: `${payload.items?.length || 0} transfer items · ${payload.summary?.missingKeys?.length || 0} missing keys`,
                errors: (payload.summary?.missingKeys || []).slice(0, 5).map((item: any) => ({
                    id: item.id,
                    coreName: item.coreName,
                    error: item.reason,
                })),
            });
            refreshNode();
        } catch (e) {
            console.error(e);
            const message = (e as any)?.message || String(e);
            setLastError(message);
            setTransferActivity({
                phase: 'export',
                status: 'error',
                message,
                runtimeError: formatProviderErrorForOperator(normalizeProviderErrorForRenderer(message, { provider: 'unknown', model: 'p2p-transfer' })),
            });
        }
    };

    const handleImportSelection = async () => {
        if (!transferPayload || !window.electronAPI?.p2pImportSelection) return;
        setLastError(null);
        setTransferActivity({ phase: 'import', status: 'running', message: 'Opening remote cores and applying index records...' });
        try {
            const parsed = JSON.parse(transferPayload);
            const result = await window.electronAPI.p2pImportSelection(parsed, {
                appendIndexEntries: true,
                startSync: true,
                renameConflicts: true,
            });
            setImportResult(result);
            setTransferActivity(summarizeImportResult(result));
            refreshNode();
        } catch (e) {
            console.error(e);
            const message = (e as any)?.message || String(e);
            setLastError(message);
            setTransferActivity({
                phase: 'import',
                status: 'error',
                message,
                runtimeError: formatProviderErrorForOperator(normalizeProviderErrorForRenderer(message, { provider: 'unknown', model: 'p2p-transfer' })),
            });
        }
    };

    const handleRebuildIndex = async () => {
        if (!window.electronAPI?.persistenceRebuildCardLibraryIndex) {
            setLastError('persistenceRebuildCardLibraryIndex not available');
            return;
        }
        setLastError(null);
        setRebuildResult(null);
        setIsRebuilding(true);
        try {
            const res = await window.electronAPI.persistenceRebuildCardLibraryIndex();
            setRebuildResult(res);
            refreshNode();
        } catch (e) {
            console.error(e);
            setLastError((e as any)?.message || String(e));
        } finally {
            setIsRebuilding(false);
        }
    };

    const handleAppend = async () => {
        if (!coreName || !data) return;
        if (window.electronAPI) {
            setLastError(null);
            try {
                await window.electronAPI.p2pAppend({ name: coreName, data });
                setData('');
                loadLogs();
                refreshNode();
            } catch (e) {
                console.error(e);
                setLastError((e as any)?.message || String(e));
            }
        }
    };

    const loadLogs = async () => {
        if (!coreName) return;
        if (window.electronAPI) {
            setLastError(null);
            try {
                const items = await window.electronAPI.p2pRead(coreName);
                setLogs(items);
            } catch (e) {
                console.error(e);
                setLastError((e as any)?.message || String(e));
            }
        }
    };

    return (
        <PageContainer>
            <style>{`
                .glass-panel {
                    background: rgba(17, 24, 39, 0.6);
                    backdrop-filter: blur(12px);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
                }
                .glass-panel:hover {
                    border-color: rgba(255, 255, 255, 0.15);
                }
                .section-label {
                    font-size: 0.7rem;
                    letter-spacing: 0.1em;
                    text-transform: uppercase;
                    color: rgba(156, 163, 175, 0.8);
                    font-family: monospace;
                    margin-bottom: 0.5rem;
                }
                .input-base {
                    background: rgba(17, 24, 39, 0.4);
                    border: 1px solid rgba(75, 85, 99, 0.5);
                    color: white;
                    transition: all 0.2s;
                }
                .input-base:focus {
                    border-color: rgba(59, 130, 246, 0.5);
                    box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.1);
                    outline: none;
                }
                .btn-primary {
                    background: rgba(59, 130, 246, 0.2);
                    border: 1px solid rgba(59, 130, 246, 0.4);
                    color: #60a5fa;
                    transition: all 0.2s;
                }
                .btn-primary:hover {
                    background: rgba(59, 130, 246, 0.3);
                    border-color: rgba(59, 130, 246, 0.6);
                    color: #93c5fd;
                }
                .btn-success {
                    background: rgba(16, 185, 129, 0.2);
                    border: 1px solid rgba(16, 185, 129, 0.4);
                    color: #34d399;
                    transition: all 0.2s;
                }
                .btn-success:hover {
                    background: rgba(16, 185, 129, 0.3);
                    border-color: rgba(16, 185, 129, 0.6);
                    color: #6ee7b7;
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
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: rgba(255, 255, 255, 0.2);
                }
            `}</style>

            <div className="w-full max-w-[1600px] mx-auto pb-24">
                {/* Header */}
                <div className="flex items-end justify-between border-b border-gray-800 pb-6 mb-8">
                    <div>
                        <h2 className="text-3xl font-bold text-white tracking-tight flex items-center gap-3">
                            <rux-icon icon="hub" size="large"></rux-icon>
                            P2P MANAGER <span className="text-green-400 text-lg font-mono font-normal opacity-80">// HYPERCORE SWARM</span>
                        </h2>
                        <p className="text-gray-400 mt-2 font-mono text-xs tracking-wide pl-12">
                            DECENTRALIZED DATA REPLICATION AND SYNC
                        </p>
                    </div>
                </div>

                <div className="glass-panel p-5 rounded-xl mb-8">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                        <div>
                            <div className="section-label">Local node identity</div>
                            <div className="text-white font-semibold">{stats?.nodeDirectory?.localNode?.displayName || 'Initializing identity…'}</div>
                            <div className="text-[11px] font-mono text-gray-400 break-all">{stats?.nodeDirectory?.localNode?.nodeId || '—'}</div>
                        </div>
                        <div className="text-right">
                            <div className={`text-xs uppercase font-mono ${stats?.connectivity?.state === 'online' ? 'text-green-400' : stats?.connectivity?.state === 'misconfigured' || stats?.connectivity?.state === 'offline' ? 'text-red-400' : 'text-amber-300'}`}>
                                {stats?.connectivity?.profile || 'dht'} · {stats?.connectivity?.state || 'idle'}
                            </div>
                            <div className="text-[10px] text-gray-500">{stats?.connectivity?.reason || 'Waiting for runtime'}</div>
                            <div className="text-xs text-gray-400 mt-1">
                                {stats?.nodeDirectory?.directoryRecordCount || 0} known node{stats?.nodeDirectory?.directoryRecordCount === 1 ? '' : 's'}
                            </div>
                        </div>
                    </div>
                    {stats?.connectivity && (
                        <div className="grid grid-cols-3 md:grid-cols-6 gap-2 mb-4 text-center">
                            {[
                                ['Peers', stats.connectivity.activeConnections],
                                ['Connecting', stats.connectivity.connecting],
                                ['Topics', stats.connectivity.joinedTopics],
                                ['Cores', stats.connectivity.openCores],
                                ['Downloads', stats.connectivity.activeDownloads],
                                ['Retry', stats.connectivity.reconnectAttempt],
                            ].map(([label, value]) => (
                                <div key={label as string} className="rounded border border-gray-800 bg-black/20 p-2">
                                    <div className="text-sm text-white font-mono">{value}</div>
                                    <div className="text-[9px] uppercase text-gray-500">{label}</div>
                                </div>
                            ))}
                        </div>
                    )}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                        {(stats?.nodeDirectory?.nodes || []).slice(0, 8).map((node: any) => (
                            <div key={node.nodeId} className="border border-gray-800 rounded-lg p-3 bg-black/20">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="text-sm font-semibold text-white truncate">{node.displayName}</div>
                                        <div className="text-[10px] font-mono text-gray-500 truncate">{node.nodeId}</div>
                                    </div>
                                    <span className={`text-[10px] uppercase font-mono ${node.availability === 'online' ? 'text-green-400' : node.availability === 'blocked' ? 'text-red-400' : 'text-amber-300'}`}>
                                        {node.availability}
                                    </span>
                                </div>
                                <div className="mt-2 text-[11px] text-gray-400">
                                    {node.trust} · {node.compatible ? 'v2 compatible' : `missing ${node.missingRequiredCapabilities?.join(', ') || 'protocol'}`} · {node.advertisedLibraries?.length || 0} libraries
                                </div>
                                <div className={`mt-1 text-[10px] font-mono ${describeFormationNode(node).canActivate ? 'text-emerald-300' : describeFormationNode(node).canHost ? 'text-amber-300' : 'text-gray-500'}`} title={describeFormationNode(node).explanation} data-formation-node-capability={describeFormationNode(node).state}>
                                    FORMATION · {describeFormationNode(node).state} · authorization {describeFormationNode(node).authorized ? 'granted' : 'not granted'}
                                </div>
                                <div className="mt-3 flex gap-2">
                                    <button className="px-2 py-1 rounded text-[10px] btn-success" onClick={() => handleNodeTrust(node.nodeId, 'trusted')}>Trust</button>
                                    <button className="px-2 py-1 rounded text-[10px] input-base" onClick={() => handleNodeTrust(node.nodeId, 'unknown')}>Reset</button>
                                    <button className="px-2 py-1 rounded text-[10px] border border-red-500/40 text-red-300" onClick={() => handleNodeTrust(node.nodeId, 'blocked')}>Block</button>
                                </div>
                            </div>
                        ))}
                        {(!stats?.nodeDirectory?.nodes || stats.nodeDirectory.nodes.length === 0) && (
                            <div className="text-xs text-gray-500">No signed remote presence received yet. Connect another P2P v2 node to populate this directory.</div>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Left Column: Controls */}
                    <div className="space-y-8">
                        {/* Connection */}
                        <div className="space-y-6">
                            <div className="flex items-center gap-2 text-green-400 font-bold tracking-widest text-xs uppercase mb-2">
                                <rux-icon icon="wifi-tethering" size="extra-small"></rux-icon>
                                Neural Uplink
                            </div>

                            <div className="glass-panel p-6 rounded-xl relative overflow-hidden group">
                                <div className="absolute top-0 left-0 w-1 h-full bg-green-500 opacity-60 group-hover:opacity-100 transition-opacity"></div>
                                <div className="flex items-center justify-between mb-4">
                                    <h4 className="text-lg font-bold text-white flex items-center gap-2">
                                        Core Connection
                                    </h4>
                                    <rux-icon icon="dns" size="small" className="text-green-400 opacity-50"></rux-icon>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <label className="section-label">Core Name / Key</label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={coreName}
                                                onChange={(e) => setCoreName(e.target.value)}
                                                className="flex-1 rounded-lg px-4 py-2.5 input-base font-mono text-sm"
                                                placeholder="Enter Core Name"
                                            />
                                            <button
                                                onClick={handleCreate}
                                                disabled={isConnecting}
                                                className="btn-success px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2"
                                            >
                                                {isConnecting ? '...' : 'Connect'}
                                            </button>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="section-label">Remote Core Key (hex)</label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={remoteKeyHex}
                                                onChange={(e) => setRemoteKeyHex(e.target.value)}
                                                className="flex-1 rounded-lg px-4 py-2.5 input-base font-mono text-sm"
                                                placeholder="64-char hex key"
                                            />
                                            <button
                                                onClick={handleSyncByKey}
                                                disabled={isSyncing}
                                                className="btn-primary px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2"
                                            >
                                                {isSyncing ? '...' : 'Sync'}
                                            </button>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="section-label">Discovery Topic (hex)</label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={discoveryKeyHex}
                                                onChange={(e) => setDiscoveryKeyHex(e.target.value)}
                                                className="flex-1 rounded-lg px-4 py-2.5 input-base font-mono text-sm"
                                                placeholder="64-char discovery key"
                                            />
                                            <button
                                                onClick={handleJoinDiscovery}
                                                className="btn-primary px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2"
                                            >
                                                Join
                                            </button>
                                        </div>
                                    </div>

                                    <div className="flex gap-2">
                                        <button
                                            onClick={refreshStatus}
                                            className="btn-primary px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider"
                                        >
                                            Status
                                        </button>
                                        <button
                                            onClick={handleStopSync}
                                            className="btn-primary px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider"
                                        >
                                            Stop
                                        </button>
                                    </div>

                                    {runtimeError && (
                                        <div className="bg-red-900/20 border border-red-800 text-red-200 rounded-lg p-3 font-mono text-xs break-words space-y-1">
                                            <div className="font-bold text-red-100">{runtimeError.title}</div>
                                            <div>{runtimeError.message}</div>
                                            <div className="text-red-100">Next: {runtimeError.action}</div>
                                            <div className="text-red-300/70">{runtimeError.meta}</div>
                                        </div>
                                    )}

                                    {coreInfo && (
                                        <div className="bg-black/40 rounded-lg p-4 font-mono text-[10px] text-gray-400 border border-gray-800 space-y-2">
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">KEY:</span>
                                                <span className="text-green-400 select-all">{coreInfo.key}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">DISCOVERY:</span>
                                                <span className="text-blue-400 select-all">{coreInfo.discoveryKey}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">LENGTH:</span>
                                                <span className="text-white">{coreInfo.length} BLOCKS</span>
                                            </div>
                                        </div>
                                    )}

                                    {coreStatus && (
                                        <div className="bg-black/40 rounded-lg p-4 font-mono text-[10px] text-gray-400 border border-gray-800 space-y-2">
                                            {coreStatus.ok ? (
                                                <>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">SYNCING:</span>
                                                        <span className="text-white">{coreStatus.syncing ? 'YES' : 'NO'}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">LENGTH:</span>
                                                        <span className="text-white">{coreStatus.length}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">CONTIG:</span>
                                                        <span className="text-white">{coreStatus.contiguousLength}</span>
                                                    </div>
                                                    <div className="flex justify-between">
                                                        <span className="text-gray-500">REMOTE CONTIG:</span>
                                                        <span className="text-white">{coreStatus.remoteContiguousLength}</span>
                                                    </div>
                                                </>
                                            ) : (
                                                <div className="flex justify-between">
                                                    <span className="text-gray-500">STATUS:</span>
                                                    <span className="text-white">{coreStatus.error || 'unknown'}</span>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Append Data */}
                        <div className="space-y-6">
                            <div className="flex items-center gap-2 text-blue-400 font-bold tracking-widest text-xs uppercase mb-2">
                                <rux-icon icon="input" size="extra-small"></rux-icon>
                                Data Injection
                            </div>

                            <div className="glass-panel p-6 rounded-xl relative overflow-hidden group">
                                <div className="absolute top-0 left-0 w-1 h-full bg-blue-500 opacity-60 group-hover:opacity-100 transition-opacity"></div>
                                <div className="flex items-center justify-between mb-4">
                                    <h4 className="text-lg font-bold text-white flex items-center gap-2">
                                        Append Data
                                    </h4>
                                    <rux-icon icon="playlist-add" size="small" className="text-blue-400 opacity-50"></rux-icon>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <label className="section-label">Payload</label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={data}
                                                onChange={(e) => setData(e.target.value)}
                                                className="flex-1 rounded-lg px-4 py-2.5 input-base font-mono text-sm"
                                                placeholder="Enter data to append..."
                                            />
                                            <button
                                                onClick={handleAppend}
                                                className="btn-primary px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider"
                                            >
                                                Append
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-6">
                            <div className="flex items-center gap-2 text-yellow-400 font-bold tracking-widest text-xs uppercase mb-2">
                                <rux-icon icon="sync" size="extra-small"></rux-icon>
                                Library Hydration
                            </div>

                            <div className="glass-panel p-6 rounded-xl relative overflow-hidden group">
                                <div className="absolute top-0 left-0 w-1 h-full bg-yellow-500 opacity-60 group-hover:opacity-100 transition-opacity"></div>
                                <div className="flex items-center justify-between mb-4">
                                    <h4 className="text-lg font-bold text-white flex items-center gap-2">
                                        Sync Card Cores
                                    </h4>
                                    <rux-icon icon="category" size="small" className="text-yellow-400 opacity-50"></rux-icon>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <label className="section-label">Max Cores</label>
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={maxCores}
                                                onChange={(e) => setMaxCores(e.target.value)}
                                                className="flex-1 rounded-lg px-4 py-2.5 input-base font-mono text-sm"
                                                placeholder="200"
                                            />
                                            <button
                                                onClick={handleSyncCardCoresFromIndex}
                                                disabled={isSyncingCards}
                                                className="btn-success px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider"
                                            >
                                                {isSyncingCards ? '...' : 'Sync Cores'}
                                            </button>
                                            <button
                                                onClick={handleRebuildIndex}
                                                disabled={isRebuilding}
                                                className="btn-primary px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider"
                                            >
                                                {isRebuilding ? '...' : 'Rebuild Index'}
                                            </button>
                                        </div>
                                    </div>

                                    {cardCoresSyncResult && (
                                        <div className="bg-black/40 rounded-lg p-4 font-mono text-[10px] text-gray-400 border border-gray-800 space-y-2">
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">DISCOVERED:</span>
                                                <span className="text-white">{cardCoresSyncResult.discovered}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">STARTED:</span>
                                                <span className="text-white">{cardCoresSyncResult.started}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">ALREADY SYNCING:</span>
                                                <span className="text-white">{cardCoresSyncResult.alreadySyncing}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">MISSING KEY:</span>
                                                <span className="text-white">{cardCoresSyncResult.missingKey}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">ERRORS:</span>
                                                <span className="text-white">{Array.isArray(cardCoresSyncResult.errors) ? cardCoresSyncResult.errors.length : 0}</span>
                                            </div>
                                        </div>
                                    )}

                                    {rebuildResult && (
                                        <div className="bg-black/40 rounded-lg p-4 font-mono text-[10px] text-gray-400 border border-gray-800 space-y-2">
                                            <div className="flex justify-between">
                                                <span className="text-gray-500">REBUILD:</span>
                                                <span className="text-white">{rebuildResult.ok ? 'OK' : 'DONE'}</span>
                                            </div>
                                            {typeof rebuildResult.indexed === 'number' && (
                                                <div className="flex justify-between">
                                                    <span className="text-gray-500">INDEXED:</span>
                                                    <span className="text-white">{rebuildResult.indexed}</span>
                                                </div>
                                            )}
                                            {typeof rebuildResult.totalBlocks === 'number' && (
                                                <div className="flex justify-between">
                                                    <span className="text-gray-500">TOTAL BLOCKS:</span>
                                                    <span className="text-white">{rebuildResult.totalBlocks}</span>
                                                </div>
                                            )}
                                            {rebuildResult.error && (
                                                <div className="flex justify-between">
                                                    <span className="text-gray-500">ERROR:</span>
                                                    <span className="text-white">{String(rebuildResult.error)}</span>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="space-y-6">
                            <div className="flex items-center gap-2 text-cyan-400 font-bold tracking-widest text-xs uppercase mb-2">
                                <rux-icon icon="move-to-folder" size="extra-small"></rux-icon>
                                Card Transfer
                            </div>

                            <div className="glass-panel p-6 rounded-xl relative overflow-hidden group">
                                <div className="absolute top-0 left-0 w-1 h-full bg-cyan-500 opacity-60 group-hover:opacity-100 transition-opacity"></div>
                                <div className="flex items-center justify-between mb-4">
                                    <h4 className="text-lg font-bold text-white flex items-center gap-2">
                                        Export / Import
                                    </h4>
                                    <rux-icon icon="hub" size="small" className="text-cyan-400 opacity-50"></rux-icon>
                                </div>
                                <div className="space-y-4">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="section-label">Card IDs</label>
                                            <textarea
                                                value={selectionIds}
                                                onChange={(e) => setSelectionIds(e.target.value)}
                                                className="w-full rounded-lg px-4 py-3 input-base font-mono text-xs min-h-[84px]"
                                                placeholder="card id, card id..."
                                            />
                                        </div>
                                        <div>
                                            <label className="section-label">Set IDs</label>
                                            <textarea
                                                value={setIds}
                                                onChange={(e) => setSetIds(e.target.value)}
                                                className="w-full rounded-lg px-4 py-3 input-base font-mono text-xs min-h-[84px]"
                                                placeholder="set id, merged set id..."
                                            />
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <label className="flex items-center gap-2 text-xs font-mono text-gray-300">
                                            <input
                                                type="checkbox"
                                                checked={includeLibrary}
                                                onChange={(e) => setIncludeLibrary(e.target.checked)}
                                            />
                                            include library core
                                        </label>
                                        <button
                                            onClick={handleExportSelection}
                                            className="btn-primary px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider"
                                        >
                                            Export
                                        </button>
                                        <button
                                            onClick={() => setSendToNodeOpen(true)}
                                            disabled={parseIds(selectionIds).length === 0 && parseIds(setIds).length === 0 && !includeLibrary}
                                            className="btn-success px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-40"
                                            data-p2p-send-selection
                                        >
                                            Send to node
                                        </button>
                                        <button
                                            onClick={handleImportSelection}
                                            className="btn-success px-6 py-2 rounded-lg font-mono text-xs font-bold uppercase tracking-wider"
                                        >
                                            Import
                                        </button>
                                        {importResult && (
                                            <span className="text-xs font-mono text-cyan-200">
                                                {importResult.summary?.importedItems || 0} imported, {importResult.summary?.errors || 0} errors
                                            </span>
                                        )}
                                    </div>
                                    {transferActivity && (
                                        <div
                                            className={`rounded-lg border p-3 font-mono text-xs space-y-2 ${
                                                transferActivity.status === 'error' || transferActivity.status === 'cancelled'
                                                    ? 'border-red-800 bg-red-950/25 text-red-100'
                                                    : transferActivity.status === 'partial'
                                                        ? 'border-amber-800 bg-amber-950/20 text-amber-100'
                                                        : 'border-cyan-800 bg-cyan-950/20 text-cyan-100'
                                            }`}
                                            data-p2p-transfer-status={transferActivity.status}
                                        >
                                            <div className="flex items-center justify-between gap-3">
                                                <span className="uppercase tracking-widest text-[10px] text-gray-400">{transferActivity.phase}</span>
                                                <span className="uppercase tracking-widest text-[10px]">{transferActivity.status}</span>
                                            </div>
                                            <div>{transferActivity.message}</div>
                                            {transferActivity.runtimeError && (
                                                <div className="space-y-1 text-red-100">
                                                    <div className="font-bold">{transferActivity.runtimeError.title}</div>
                                                    <div>{transferActivity.runtimeError.message}</div>
                                                    <div>Next: {transferActivity.runtimeError.action}</div>
                                                </div>
                                            )}
                                            {Array.isArray(transferActivity.errors) && transferActivity.errors.length > 0 && (
                                                <div className="space-y-1">
                                                    {transferActivity.errors.map((error: any, index: number) => (
                                                        <div key={`${error.id || 'error'}-${index}`} className="text-[10px] text-gray-300">
                                                            <span className="text-gray-500">{error.id || error.coreName || 'item'}:</span> {error.error}
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                            {transferActivity.cleanup?.stoppedSyncCores?.length > 0 && (
                                                <div className="text-[10px] text-gray-300">
                                                    Cleanup stopped syncs: {transferActivity.cleanup.stoppedSyncCores.join(', ')}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    <textarea
                                        value={transferPayload}
                                        onChange={(e) => setTransferPayload(e.target.value)}
                                        className="w-full rounded-lg px-4 py-3 input-base font-mono text-[11px] min-h-[180px]"
                                        placeholder="transfer payload"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Right Column: Data Stream */}
                    <div className="space-y-6 h-full flex flex-col">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="glass-panel rounded-lg p-4">
                                <div className="section-label">Peers</div>
                                <div className="text-2xl font-bold text-white">{stats?.peers || 0}</div>
                            </div>
                            <div className="glass-panel rounded-lg p-4">
                                <div className="section-label">Topics</div>
                                <div className="text-2xl font-bold text-white">{stats?.topics?.length || 0}</div>
                            </div>
                            <div className="glass-panel rounded-lg p-4">
                                <div className="section-label">Cores</div>
                                <div className="text-2xl font-bold text-white">{cores.length}</div>
                            </div>
                            <div className="glass-panel rounded-lg p-4">
                                <div className="section-label">I/O</div>
                                <div className="text-sm font-mono text-cyan-200">{formatBytes(stats?.io?.bytesRead)} / {formatBytes(stats?.io?.bytesWritten)}</div>
                            </div>
                        </div>

                        <div className="glass-panel p-0 rounded-xl relative overflow-hidden">
                            <div className="absolute top-0 left-0 w-1 h-full bg-cyan-500 opacity-60"></div>
                            <div className="p-4 border-b border-gray-800 bg-black/20 flex justify-between items-center">
                                <span className="text-xs font-mono text-gray-400">OPEN CORES</span>
                                <span className="text-[10px] font-mono text-gray-600">{cores.length} CORES</span>
                            </div>
                            <div className="max-h-[280px] overflow-y-auto custom-scrollbar">
                                {coreRows.length === 0 ? (
                                    <div className="p-8 text-center text-gray-600 font-mono text-xs">NO CORES OPEN</div>
                                ) : (
                                    coreRows.map((core) => (
                                        <button
                                            key={`${core.name}-${core.key || core.discoveryKey || ''}`}
                                            onClick={() => {
                                                setCoreName(core.name);
                                                setCoreInfo(core);
                                                setCoreStatus(core);
                                            }}
                                            className="w-full text-left px-4 py-3 border-b border-gray-800/70 hover:bg-white/5 transition-colors"
                                        >
                                            <div className="flex items-center justify-between gap-3">
                                                <span className="text-sm font-mono text-white truncate">{core.name}</span>
                                                <span className="text-[10px] font-mono text-gray-500">{core.length ?? 0} BLOCKS</span>
                                            </div>
                                            <div className="mt-1 flex items-center gap-3 text-[10px] font-mono text-gray-500">
                                                <span>{core.origin}</span>
                                                <span>{core.peerCount || 0} PEERS</span>
                                                {core.syncing ? <span className="text-cyan-300">SYNCING</span> : null}
                                                {core.errors?.length ? <span className="text-amber-300">{core.errors.length} ERRORS</span> : null}
                                            </div>
                                        </button>
                                    ))
                                )}
                            </div>
                        </div>

                        <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2 text-purple-400 font-bold tracking-widest text-xs uppercase">
                                <rux-icon icon="stream" size="extra-small"></rux-icon>
                                Data Stream
                            </div>
                            <button
                                onClick={loadLogs}
                                className="text-gray-400 hover:text-white transition-colors p-1 rounded hover:bg-gray-800"
                                title="Refresh Stream"
                            >
                                <rux-icon icon="refresh" size="small"></rux-icon>
                            </button>
                        </div>

                        <div className="glass-panel p-0 rounded-xl relative overflow-hidden flex-1 flex flex-col min-h-[500px]">
                            <div className="absolute top-0 left-0 w-1 h-full bg-purple-500 opacity-60"></div>
                            <div className="p-4 border-b border-gray-800 bg-black/20 flex justify-between items-center">
                                <span className="text-xs font-mono text-gray-400">LIVE FEED</span>
                                <span className="text-[10px] font-mono text-gray-600">{logs.length} ENTRIES</span>
                            </div>

                            <div className="flex-1 p-4 overflow-y-auto font-mono text-xs space-y-1 custom-scrollbar">
                                {logs.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center text-gray-600 opacity-50">
                                        <rux-icon icon="portable-wifi-off" size="large" className="mb-2"></rux-icon>
                                        <p>NO DATA DETECTED</p>
                                    </div>
                                ) : (
                                    logs.map((log, i) => (
                                        <div key={i} className="group flex gap-3 hover:bg-white/5 p-1 rounded transition-colors border-b border-gray-800/50 last:border-0">
                                            <span className="text-gray-600 select-none w-8 text-right">[{i}]</span>
                                            <span className="text-gray-300 break-all">{log}</span>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <SendToNodeDialog
                open={sendToNodeOpen}
                onClose={() => setSendToNodeOpen(false)}
                selection={{
                    cardIds: parseIds(selectionIds),
                    setIds: parseIds(setIds),
                    includeLibrary,
                    includeSetMembers: true,
                }}
                title="Send cards, sets, or library to node"
            />
        </PageContainer>
    );
};

export default P2P;
