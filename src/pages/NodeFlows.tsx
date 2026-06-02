import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import mermaid from 'mermaid';
import PageContainer from '../components/PageContainer';
import { SecondaryButton } from '../components/Button';
import type { OverwatchFlowSummary, OverwatchListFlowsResult, OverwatchGetFlowResult } from '../types';

type OverwatchFlow = Extract<OverwatchGetFlowResult, { ok: true }>['flow'];

type ListOk = Extract<OverwatchListFlowsResult, { ok: true }>;

type ListErr = Extract<OverwatchListFlowsResult, { ok: false }>;

type GetErr = Extract<OverwatchGetFlowResult, { ok: false }>;

const normalizeMermaidSource = (src: string): string => src.replace(/\\n/g, '<br/>');

const NodeFlows: React.FC = () => {
    const [flows, setFlows] = useState<OverwatchFlowSummary[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [selectedFlow, setSelectedFlow] = useState<OverwatchFlow | null>(null);

    const [loadingList, setLoadingList] = useState(false);
    const [loadingFlow, setLoadingFlow] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [query, setQuery] = useState('');
    const [showSource, setShowSource] = useState(false);

    const [diagramError, setDiagramError] = useState<string | null>(null);

    const previewRef = useRef<HTMLDivElement | null>(null);
    const diagramId = useRef<string>(`overwatch-mermaid-${Date.now()}`);

    const refreshList = useCallback(async () => {
        if (!window.electronAPI?.overwatchListFlows) {
            // Don't set error immediately - just return empty flows for non-Electron environments
            setFlows([]);
            setSelectedId(null);
            return;
        }

        setLoadingList(true);
        setError(null);

        try {
            const res = await window.electronAPI.overwatchListFlows();
            if (!res || typeof res !== 'object') {
                setError('Unexpected response while listing flows.');
                setFlows([]);
                setSelectedId(null);
                return;
            }

            if (!('ok' in res) || typeof (res as any).ok !== 'boolean') {
                setError('Unexpected response while listing flows.');
                setFlows([]);
                setSelectedId(null);
                return;
            }

            if (res.ok) {
                const okRes = res as ListOk;
                setFlows(Array.isArray(okRes.flows) ? okRes.flows : []);

                setSelectedId((prev) => {
                    const prevId = prev;
                    const available = Array.isArray(okRes.flows)
                        ? okRes.flows.some((f) => f.id === prevId)
                        : false;

                    if (prevId && available) return prevId;
                    const first = Array.isArray(okRes.flows) && okRes.flows.length > 0 ? okRes.flows[0].id : null;
                    return typeof first === 'string' ? first : null;
                });
            } else {
                const errRes = res as ListErr;
                setError(errRes.error || 'Failed to list flows.');
                setFlows([]);
                setSelectedId(null);
            }
        } catch (e: any) {
            setError(e?.message || 'Failed to list flows.');
            setFlows([]);
            setSelectedId(null);
        } finally {
            setLoadingList(false);
        }
    }, []);

    useEffect(() => {
        void refreshList();
    }, [refreshList]);

    useEffect(() => {
        let canceled = false;

        const load = async () => {
            if (!selectedId) {
                setSelectedFlow(null);
                return;
            }
            if (!window.electronAPI?.overwatchGetFlow) {
                // Don't set error for non-Electron environments
                return;
            }

            setLoadingFlow(true);
            setDiagramError(null);
            setError(null);

            try {
                const res = await window.electronAPI.overwatchGetFlow({ id: selectedId });
                if (canceled) return;

                if (!res || typeof res !== 'object') {
                    setError('Unexpected response while loading flow.');
                    setSelectedFlow(null);
                    return;
                }

                if (!('ok' in res) || typeof (res as any).ok !== 'boolean') {
                    setError('Unexpected response while loading flow.');
                    setSelectedFlow(null);
                    return;
                }

                if (res.ok) {
                    const okRes = res as Extract<OverwatchGetFlowResult, { ok: true }>;
                    setSelectedFlow(okRes.flow);
                } else {
                    const errRes = res as GetErr;
                    setError(errRes.error || 'Failed to load flow.');
                    setSelectedFlow(null);
                }
            } catch (e: any) {
                if (canceled) return;
                setError(e?.message || 'Failed to load flow.');
                setSelectedFlow(null);
            } finally {
                if (!canceled) setLoadingFlow(false);
            }
        };

        void load();

        return () => {
            canceled = true;
        };
    }, [selectedId]);

    useEffect(() => {
        if (!previewRef.current) return;

        const code = normalizeMermaidSource(selectedFlow?.mermaid || '');
        if (!code.trim()) {
            previewRef.current.innerHTML = '';
            setDiagramError(null);
            return;
        }

        let canceled = false;

        const render = async () => {
            try {
                mermaid.initialize({
                    startOnLoad: false,
                    theme: 'dark',
                    securityLevel: 'loose',
                    flowchart: { htmlLabels: true },
                    fontFamily: 'JetBrains Mono, monospace',
                });

                if (!previewRef.current) return;
                previewRef.current.innerHTML = '';
                diagramId.current = `overwatch-mermaid-${Date.now()}`;
                const { svg } = await mermaid.render(diagramId.current, code);
                if (canceled || !previewRef.current) return;
                previewRef.current.innerHTML = svg;
                setDiagramError(null);
            } catch (e: any) {
                if (canceled) return;
                setDiagramError(e?.message || 'Failed to render diagram.');
            }
        };

        void render();

        return () => {
            canceled = true;
        };
    }, [selectedFlow?.mermaid]);

    const filteredFlows = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return flows;
        return flows.filter((f) => (f.title || '').toLowerCase().includes(q) || (f.id || '').toLowerCase().includes(q));
    }, [flows, query]);

    const nodeFlows = useMemo(
        () => filteredFlows.filter((f) => f.group === 'node'),
        [filteredFlows],
    );

    const ecosystemFlows = useMemo(
        () => filteredFlows.filter((f) => f.group === 'ecosystem'),
        [filteredFlows],
    );

    const selectedSummary = useMemo(() => {
        if (!selectedId) return null;
        return flows.find((f) => f.id === selectedId) || null;
    }, [flows, selectedId]);

    const renderFlowButton = (flow: OverwatchFlowSummary) => {
        const active = flow.id === selectedId;
        return (
            <button
                key={flow.id}
                onClick={() => setSelectedId(flow.id)}
                className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                    active
                        ? 'border-blue-500/60 bg-blue-500/10 text-white'
                        : 'border-gray-800 bg-gray-950/40 hover:bg-gray-900/60 text-gray-200'
                }`}
            >
                <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{flow.title || flow.id}</div>
                        <div className="text-[11px] text-gray-500 truncate">{flow.sourcePath}</div>
                    </div>
                    <div className="text-[10px] text-gray-500 whitespace-nowrap">
                        {flow.updatedAtMs ? new Date(flow.updatedAtMs).toLocaleDateString() : ''}
                    </div>
                </div>
            </button>
        );
    };

    // Show a message if not in Electron environment
    if (!window.electronAPI) {
        return (
            <PageContainer title="Node Flows" icon="device-hub">
                <div className="flex items-center justify-center h-full">
                    <div className="text-center max-w-md">
                        <div className="text-gray-400 mb-4">
                            <rux-icon icon="info" size="extra-large"></rux-icon>
                        </div>
                        <h2 className="text-xl font-semibold mb-2">Node Flows Requires Electron</h2>
                        <p className="text-gray-400">
                            This feature requires running the application in Electron mode to access local Overwatch documentation.
                        </p>
                        <p className="text-sm text-gray-500 mt-4">
                            Run <code className="bg-gray-800 px-2 py-1 rounded">npm run electron</code> to access Node Flows.
                        </p>
                    </div>
                </div>
            </PageContainer>
        );
    }

    return (
        <PageContainer title="Node Flows" icon="device-hub">
            <div className="flex flex-col gap-4 h-full">
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 w-full">
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search flows..."
                            className="flex-1 rounded-lg px-3 py-2 bg-gray-950/60 border border-gray-800 text-sm text-white placeholder:text-gray-600"
                        />
                        <SecondaryButton onClick={() => void refreshList()} disabled={loadingList}>
                            {loadingList ? 'Refreshing…' : 'Refresh'}
                        </SecondaryButton>
                    </div>
                </div>

                {error && (
                    <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-200">
                        {error}
                    </div>
                )}

                <div className="flex flex-1 gap-4 min-h-0">
                    <div className="w-[360px] flex-none min-h-0 rounded-xl border border-gray-800 bg-gray-950/30 overflow-hidden">
                        <div className="px-4 py-3 border-b border-gray-800 flex items-center justify-between">
                            <div className="text-xs font-mono tracking-widest text-gray-400">LIBRARY</div>
                            <div className="text-xs text-gray-500">{flows.length} total</div>
                        </div>
                        <div className="p-3 flex flex-col gap-2 overflow-y-auto min-h-0 h-full">
                            {ecosystemFlows.length > 0 && (
                                <div className="flex flex-col gap-2">
                                    <div className="text-[11px] font-mono tracking-widest text-gray-500 px-1">ECOSYSTEM</div>
                                    {ecosystemFlows.map(renderFlowButton)}
                                </div>
                            )}

                            {nodeFlows.length > 0 && (
                                <div className="flex flex-col gap-2 pt-2">
                                    <div className="text-[11px] font-mono tracking-widest text-gray-500 px-1">NODES</div>
                                    {nodeFlows.map(renderFlowButton)}
                                </div>
                            )}

                            {ecosystemFlows.length === 0 && nodeFlows.length === 0 && !loadingList && (
                                <div className="text-sm text-gray-500 px-2 py-3">No flows found.</div>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 min-w-0 min-h-0 rounded-xl border border-gray-800 bg-gray-950/30 overflow-hidden flex flex-col">
                        <div className="px-5 py-4 border-b border-gray-800 flex items-start justify-between gap-4">
                            <div className="min-w-0">
                                <div className="text-lg font-semibold text-white truncate">
                                    {selectedFlow?.title || selectedSummary?.title || 'Select a flow'}
                                </div>
                                <div className="text-xs text-gray-500 truncate">
                                    {selectedFlow?.sourcePath || selectedSummary?.sourcePath || ''}
                                </div>
                            </div>
                            <div className="flex items-center gap-2 flex-none">
                                {selectedFlow?.generated && (
                                    <div className="text-[10px] uppercase tracking-widest px-2 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-200">
                                        Generated
                                    </div>
                                )}
                                <SecondaryButton
                                    onClick={() => setShowSource((prev) => !prev)}
                                    disabled={!selectedFlow || !selectedFlow.mermaid}
                                >
                                    {showSource ? 'Hide Source' : 'Show Source'}
                                </SecondaryButton>
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 overflow-y-auto p-5">
                            {loadingFlow && (
                                <div className="text-sm text-gray-400">Loading flow…</div>
                            )}

                            {!loadingFlow && selectedFlow && !selectedFlow.mermaid && (
                                <div className="text-sm text-gray-500">No Mermaid diagram available for this entry.</div>
                            )}

                            {!loadingFlow && selectedFlow && selectedFlow.mermaid && (
                                <div className="flex flex-col gap-4">
                                    <div className="rounded-xl border border-gray-800 bg-gray-900/30 p-4 overflow-auto">
                                        <div ref={previewRef} />
                                    </div>

                                    {diagramError && (
                                        <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-200">
                                            {diagramError}
                                        </div>
                                    )}

                                    {showSource && (
                                        <pre className="rounded-xl border border-gray-800 bg-black/40 p-4 overflow-auto text-xs text-gray-200 whitespace-pre-wrap">
                                            {selectedFlow.mermaid}
                                        </pre>
                                    )}
                                </div>
                            )}

                            {!loadingFlow && !selectedFlow && (
                                <div className="text-sm text-gray-500">Select a flow from the left panel.</div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </PageContainer>
    );
};

export default NodeFlows;
