import { buildNexusAtlasSnapshot } from './nexusAtlasSnapshot';
import type { NexusLayoutWorkerRequest, NexusLayoutWorkerResponse } from './nexusLayoutWorkerTypes';

const cancelledRequests = new Set<string>();

const post = (message: NexusLayoutWorkerResponse) => {
    self.postMessage(message);
};

self.onmessage = (event: MessageEvent<NexusLayoutWorkerRequest>) => {
    const message = event.data;

    if (message.kind === 'cancel') {
        cancelledRequests.add(message.requestId);
        return;
    }

    const { requestId } = message;
    cancelledRequests.delete(requestId);

    try {
        post({
            kind: 'progress',
            requestId,
            phase: 'received',
            message: `Received ${message.cards.length} cards`,
        });
        if (cancelledRequests.has(requestId)) return;

        post({
            kind: 'progress',
            requestId,
            phase: 'normalizing',
            message: 'Normalizing NexusGraph',
        });
        if (cancelledRequests.has(requestId)) return;

        post({
            kind: 'progress',
            requestId,
            phase: 'layout',
            message: 'Preparing Atlas layout',
        });
        const snapshot = buildNexusAtlasSnapshot(message.cards, {
            focusedCardId: message.focusedCardId,
            searchQuery: message.searchQuery,
        });
        if (cancelledRequests.has(requestId)) return;

        post({
            kind: 'progress',
            requestId,
            phase: 'snapshot',
            message: `Ready ${snapshot.nodeCount} nodes / ${snapshot.edgeCount} edges`,
        });
        post({
            kind: 'complete',
            requestId,
            snapshot,
        });
    } catch (error) {
        post({
            kind: 'error',
            requestId,
            message: error instanceof Error ? error.message : 'Unable to build Nexus layout snapshot',
        });
    } finally {
        cancelledRequests.delete(requestId);
    }
};
