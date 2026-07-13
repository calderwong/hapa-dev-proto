import React from 'react';
import { createPortal } from 'react-dom';
import type { P2PStatsSnapshot, P2PTransferJobRecord, P2PTransferPayload } from '../../types';
import {
    buildP2PSendDestinations,
    buildP2PSendPreflight,
    summarizeP2PTransferJob,
    type P2PSendSelection,
} from '../../utils/p2pSendToNode';

type Props = {
    open: boolean;
    onClose: () => void;
    selection: P2PSendSelection;
    title?: string;
};

export const SendToNodeDialog: React.FC<Props> = ({ open, onClose, selection, title = 'Send to node' }) => {
    const [stats, setStats] = React.useState<P2PStatsSnapshot | null>(null);
    const [payload, setPayload] = React.useState<P2PTransferPayload | null>(null);
    const [jobs, setJobs] = React.useState<P2PTransferJobRecord[]>([]);
    const [destinationId, setDestinationId] = React.useState('');
    const [job, setJob] = React.useState<P2PTransferJobRecord | null>(null);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState('');
    const jobIdRef = React.useRef('');
    const selectionKey = JSON.stringify(selection);
    const selectionSnapshot = React.useMemo<P2PSendSelection>(() => JSON.parse(selectionKey), [selectionKey]);

    React.useEffect(() => {
        jobIdRef.current = job?.manifest?.manifestId || '';
    }, [job?.manifest?.manifestId]);

    const refresh = React.useCallback(async () => {
        const api = window.electronAPI;
        if (!api) return;
        const [nextStats, nextJobs] = await Promise.all([
            api.p2pGetStats?.(),
            api.p2pListTransferJobs?.({ direction: 'outbound' }),
        ]);
        setStats(nextStats || null);
        setJobs(Array.isArray(nextJobs) ? nextJobs : []);
        if (jobIdRef.current) {
            const refreshed = await api.p2pGetTransferJob?.({ direction: 'outbound', manifestId: jobIdRef.current });
            if (refreshed) setJob(refreshed);
        }
    }, []);

    React.useEffect(() => {
        if (!open) return;
        setError('');
        setJob(null);
        setDestinationId('');
        setBusy(true);
        Promise.all([
            window.electronAPI?.p2pExportSelection?.(selectionSnapshot),
            refresh(),
        ]).then(([nextPayload]) => setPayload(nextPayload || null))
            .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
            .finally(() => setBusy(false));
    }, [open, refresh, selectionSnapshot]);

    React.useEffect(() => {
        if (!open) return;
        return window.electronAPI?.onP2PEvent?.((event) => {
            if (event.type.startsWith('peer.') || event.type.startsWith('transfer.')) void refresh();
        });
    }, [open, refresh]);

    const destinations = React.useMemo(() => buildP2PSendDestinations(stats, jobs), [jobs, stats]);
    const destination = destinations.find((item) => item.nodeId === destinationId);
    const preflight = React.useMemo(() => buildP2PSendPreflight(payload, selectionSnapshot), [payload, selectionSnapshot]);
    const progress = React.useMemo(() => summarizeP2PTransferJob(job), [job]);

    if (!open) return null;

    const send = async () => {
        if (!destination?.sendable || !preflight.canSend) return;
        setBusy(true);
        setError('');
        try {
            const created = await window.electronAPI?.p2pSendSelectionToNode?.({
                recipientNodeId: destination.nodeId,
                selection: selectionSnapshot,
                appendIndexEntries: true,
            });
            setJob(created || null);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : String(reason));
        } finally {
            setBusy(false);
        }
    };

    const cancel = async () => {
        if (!job?.manifest?.manifestId) return;
        setBusy(true);
        try {
            await window.electronAPI?.p2pCancelTransferJob?.({ direction: 'outbound', manifestId: job.manifest.manifestId });
            await refresh();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : String(reason));
        } finally { setBusy(false); }
    };

    const retry = async () => {
        if (!job?.manifest?.manifestId) return;
        setBusy(true);
        try {
            const updated = await window.electronAPI?.p2pRetryTransferJob?.({ manifestId: job.manifest.manifestId });
            if (updated) setJob(updated);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : String(reason));
        } finally { setBusy(false); }
    };

    return createPortal((
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label={title} data-p2p-send-dialog>
            <div className="w-full max-w-3xl rounded-xl border border-cyan-500/30 bg-gray-950 p-5 text-gray-100 shadow-2xl">
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <div className="text-lg font-bold text-white">{title}</div>
                        <div className="mt-1 text-xs text-gray-400">Choose a trusted connected node, review the transfer, then send.</div>
                    </div>
                    <button type="button" onClick={onClose} className="rounded border border-gray-700 px-3 py-1 text-xs hover:border-gray-500">Close</button>
                </div>

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <section>
                        <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-cyan-300">1 · Destination</div>
                        <div className="max-h-64 space-y-2 overflow-y-auto">
                            {destinations.length === 0 && <div className="rounded border border-gray-800 p-4 text-xs text-gray-500">No known nodes. Connect, identify, and trust a peer first.</div>}
                            {destinations.map((node) => (
                                <button
                                    key={node.nodeId}
                                    type="button"
                                    disabled={!node.sendable}
                                    onClick={() => setDestinationId(node.nodeId)}
                                    className={`w-full rounded border p-3 text-left text-xs ${destinationId === node.nodeId ? 'border-cyan-400 bg-cyan-950/30' : 'border-gray-800 bg-black/20'} disabled:cursor-not-allowed disabled:opacity-50`}
                                    data-p2p-destination={node.nodeId}
                                >
                                    <div className="flex justify-between gap-3"><span className="font-bold text-white">{node.displayName}</span><span>{node.connected ? 'ONLINE' : node.availability.toUpperCase()}</span></div>
                                    <div className="mt-1 text-[10px] text-gray-400">{node.trust} · {node.compatibility} · {node.transport} · {node.advertisedLibraries} libraries</div>
                                    <div className="mt-1 text-[10px] text-gray-500">Recent: {node.recentResult || 'none'}{node.reason ? ` · ${node.reason}` : ''}</div>
                                </button>
                            ))}
                        </div>
                    </section>

                    <section>
                        <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-cyan-300">2 · Preflight</div>
                        <div className="rounded border border-gray-800 bg-black/20 p-3 text-xs space-y-2" data-p2p-preflight>
                            <div className="flex justify-between"><span>Items / cores</span><span>{preflight.itemCount} / {preflight.coreCount}</span></div>
                            <div className="flex justify-between"><span>Cards / sets / libraries</span><span>{preflight.cardCount} / {preflight.setCount} / {preflight.libraryCount}</span></div>
                            <div className="flex justify-between"><span>Nested set members</span><span>{preflight.includesNestedMembers ? 'included' : 'n/a'}</span></div>
                            <div className={`flex justify-between ${preflight.missingKeys.length ? 'text-red-300' : 'text-green-300'}`}><span>Missing keys</span><span>{preflight.missingKeys.length}</span></div>
                            <div className="border-t border-gray-800 pt-2 text-[10px] leading-relaxed text-gray-400">{preflight.receiverBehavior}</div>
                            <div className="text-[10px] text-gray-500">Permission: receiver must remain trusted, compatible, addressed, and within manifest limits.</div>
                        </div>
                    </section>
                </div>

                {job && (
                    <div className="mt-4 rounded border border-purple-700/40 bg-purple-950/20 p-3 text-xs" data-p2p-job-status={progress.status}>
                        <div className="flex justify-between"><span className="font-bold uppercase tracking-wider">{progress.status}</span><span>{progress.acknowledged}/{progress.requested} acknowledged</span></div>
                        <div className="mt-2 h-2 overflow-hidden rounded bg-gray-800"><div className="h-full bg-cyan-400" style={{ width: `${progress.requested ? Math.min(100, (progress.acknowledged / progress.requested) * 100) : 0}%` }} /></div>
                        <div className="mt-2 text-[10px] text-gray-400">Accepted/duplicate: {progress.accepted} · quarantined/rejected: {progress.failed} · manifest {job.manifest.manifestId}</div>
                        <div className="mt-3 max-h-32 space-y-1 overflow-y-auto border-t border-purple-900/50 pt-2">
                            {job.manifest.items.map((item) => {
                                const receipt = job.receipts.find((entry) => entry.itemId === item.id);
                                const core = stats?.cores?.find((entry) => entry.name === item.coreName || entry.key === item.coreKey);
                                return (
                                    <div key={`${item.type}:${item.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-[10px] text-gray-400" data-p2p-job-item={item.id}>
                                        <span className="truncate"><span className="text-gray-500">{item.type}</span> {item.id}</span>
                                        <span>{receipt?.status || (core?.syncing ? 'syncing' : 'pending')} · {core?.telemetry?.localLength ?? core?.length ?? '?'} / {core?.telemetry?.remoteLength ?? '?'} blocks · lag {core?.telemetry?.lag ?? '?'} · {item.contentByteLength ?? '?'} bytes</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
                {error && <div className="mt-4 rounded border border-red-700 bg-red-950/30 p-3 text-xs text-red-200">{error}</div>}

                <div className="mt-5 flex flex-wrap justify-end gap-2">
                    {job && !progress.terminal && <button type="button" disabled={busy} onClick={cancel} className="rounded border border-red-700 px-4 py-2 text-xs text-red-200">Safe cancel</button>}
                    {job && !['complete', 'cancelled'].includes(progress.status) && <button type="button" disabled={busy} onClick={retry} className="rounded border border-amber-600 px-4 py-2 text-xs text-amber-200">Retry / resume</button>}
                    {!job && <button type="button" disabled={busy || !destination?.sendable || !preflight.canSend} onClick={send} className="rounded border border-cyan-500 bg-cyan-950/40 px-5 py-2 text-xs font-bold text-cyan-100 disabled:cursor-not-allowed disabled:opacity-40">{busy ? 'Preparing…' : 'Send and require acknowledgement'}</button>}
                </div>
            </div>
        </div>
    ), document.body);
};
