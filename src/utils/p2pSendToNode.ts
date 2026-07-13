import type { P2PStatsSnapshot, P2PTransferJobRecord, P2PTransferPayload } from '../types';

export type P2PSendSelection = {
    cardIds?: string[];
    setIds?: string[];
    includeLibrary?: boolean;
    includeSetMembers?: boolean;
};

export type P2PSendDestination = {
    nodeId: string;
    displayName: string;
    trust: string;
    availability: string;
    compatibility: string;
    connected: boolean;
    transport: string;
    advertisedLibraries: number;
    recentResult?: string;
    sendable: boolean;
    reason?: string;
};

export const buildP2PSendDestinations = (stats: P2PStatsSnapshot | null | undefined, jobs: P2PTransferJobRecord[] = []): P2PSendDestination[] => {
    const peers = Array.isArray(stats?.peerList) ? stats.peerList : [];
    const nodes = Array.isArray(stats?.nodeDirectory?.nodes) ? stats.nodeDirectory.nodes : [];
    const localNodeId = String(stats?.nodeDirectory?.localNode?.nodeId || '');
    return nodes
        .filter((node) => node && node.nodeId && node.nodeId !== localNodeId)
        .map((node) => {
            const peer = peers.find((item) => item?.nodeId === node.nodeId && !item.disconnectedAt);
            const recent = jobs
                .filter((job) => job?.direction === 'outbound' && job?.manifest?.recipientNodeId === node.nodeId)
                .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
            const trust = String(node.trust || 'unknown');
            const availability = String(node.availability || 'offline');
            const compatibility = node.compatible === false || availability === 'incompatible' ? 'incompatible' : 'compatible';
            const connected = !!peer;
            let reason: string | undefined;
            if (trust !== 'trusted') reason = trust === 'blocked' ? 'Node is blocked' : 'Trust this node before sending';
            else if (compatibility === 'incompatible' || availability === 'incompatible') reason = 'Protocol is incompatible';
            else if (!connected) reason = 'Node is not connected';
            return {
                nodeId: node.nodeId,
                displayName: String(node.displayName || `node:${String(node.nodeId).slice(0, 8)}`),
                trust,
                availability,
                compatibility,
                connected,
                transport: String(peer ? stats?.connectivity?.profile || 'connected' : node.transportProfiles?.[0] || 'unknown'),
                advertisedLibraries: Array.isArray(node.advertisedLibraries) ? node.advertisedLibraries.length : 0,
                recentResult: recent?.status,
                sendable: !reason,
                reason,
            };
        })
        .sort((a: P2PSendDestination, b: P2PSendDestination) => Number(b.sendable) - Number(a.sendable) || a.displayName.localeCompare(b.displayName));
};

export const buildP2PSendPreflight = (payload: P2PTransferPayload | null | undefined, selection: P2PSendSelection) => {
    const items = Array.isArray(payload?.items) ? payload.items : [];
    const missingKeys = Array.isArray(payload?.summary?.missingKeys) ? payload.summary.missingKeys : [];
    const uniqueCores = new Set(items.map((item) => String(item?.coreName || '')).filter(Boolean));
    return {
        itemCount: items.length,
        coreCount: uniqueCores.size,
        cardCount: items.filter((item) => item?.type === 'card').length,
        setCount: items.filter((item) => item?.type === 'set').length,
        libraryCount: items.filter((item) => item?.type === 'library').length,
        missingKeys,
        canSend: items.length > 0 && missingKeys.length === 0,
        includesNestedMembers: selection.includeSetMembers !== false && (selection.setIds?.length || 0) > 0,
        receiverBehavior: 'Receiver stages and verifies every item before index mutation; name/key conflicts are quarantined.',
    };
};

export const summarizeP2PTransferJob = (job: P2PTransferJobRecord | null | undefined) => {
    const status = String(job?.status || 'created');
    const requested = Array.isArray(job?.manifest?.items) ? job.manifest.items.length : 0;
    const receipts = Array.isArray(job?.receipts) ? job.receipts : [];
    const accepted = receipts.filter((receipt) => ['accepted', 'duplicate'].includes(receipt?.status)).length;
    const failed = receipts.filter((receipt) => ['quarantined', 'rejected'].includes(receipt?.status)).length;
    return {
        status,
        requested,
        acknowledged: receipts.length,
        accepted,
        failed,
        terminal: ['complete', 'partial', 'cancelled', 'failed'].includes(status),
    };
};
