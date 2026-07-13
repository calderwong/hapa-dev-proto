import { useEffect, useMemo, useRef, useState } from 'react';
import type { NexusAtlasSnapshot } from './nexusAtlasSnapshot';
import type { NexusLayoutWorkerRequest, NexusLayoutWorkerResponse } from './nexusLayoutWorkerTypes';

type AtlasWorkerState = {
    status: 'idle' | 'working' | 'ready' | 'error';
    requestId: string | null;
    progress: string;
    snapshot: NexusAtlasSnapshot | null;
    error: string | null;
};

const makeRequestId = () => `atlas-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

export function useNexusAtlasWorker(options: {
    enabled: boolean;
    cards: any[];
    focusedCardId?: string;
    searchQuery?: string;
}): AtlasWorkerState {
    const { enabled, cards, focusedCardId, searchQuery } = options;
    const workerRef = useRef<Worker | null>(null);
    const [state, setState] = useState<AtlasWorkerState>({
        status: 'idle',
        requestId: null,
        progress: '',
        snapshot: null,
        error: null,
    });

    const requestKey = useMemo(() => {
        if (!enabled) return 'disabled';
        return JSON.stringify({
            ids: cards.map((card) => card?.cardId || '').join('|'),
            focusedCardId: focusedCardId || '',
            searchQuery: searchQuery || '',
        });
    }, [cards, enabled, focusedCardId, searchQuery]);

    useEffect(() => {
        if (!enabled) {
            workerRef.current?.terminate();
            workerRef.current = null;
            setState({
                status: 'idle',
                requestId: null,
                progress: '',
                snapshot: null,
                error: null,
            });
            return;
        }

        const requestId = makeRequestId();
        const worker = new Worker(new URL('./nexusLayout.worker.ts', import.meta.url), { type: 'module' });
        workerRef.current = worker;
        let active = true;

        setState((current) => ({
            status: 'working',
            requestId,
            progress: current.snapshot ? 'Refreshing Atlas layout' : 'Starting Atlas layout worker',
            snapshot: current.snapshot,
            error: null,
        }));

        worker.onmessage = (event: MessageEvent<NexusLayoutWorkerResponse>) => {
            const message = event.data;
            if (!active || message.requestId !== requestId) return;

            if (message.kind === 'progress') {
                setState((current) => ({
                    ...current,
                    status: 'working',
                    requestId,
                    progress: message.message,
                    error: null,
                }));
                return;
            }

            if (message.kind === 'complete') {
                setState({
                    status: 'ready',
                    requestId,
                    progress: 'Atlas layout ready',
                    snapshot: message.snapshot,
                    error: null,
                });
                return;
            }

            setState((current) => ({
                ...current,
                status: 'error',
                requestId,
                progress: '',
                error: message.message,
            }));
        };

        worker.onerror = (event) => {
            if (!active) return;
            setState((current) => ({
                ...current,
                status: 'error',
                requestId,
                progress: '',
                error: event.message || 'Nexus layout worker failed',
            }));
        };

        const request: NexusLayoutWorkerRequest = {
            kind: 'build-atlas-snapshot',
            requestId,
            cards,
            focusedCardId,
            searchQuery,
        };
        worker.postMessage(request);

        return () => {
            active = false;
            const cancel: NexusLayoutWorkerRequest = { kind: 'cancel', requestId };
            try {
                worker.postMessage(cancel);
            } catch {
                // worker may already be torn down
            }
            worker.terminate();
            if (workerRef.current === worker) workerRef.current = null;
        };
    }, [cards, enabled, focusedCardId, requestKey, searchQuery]);

    return state;
}
