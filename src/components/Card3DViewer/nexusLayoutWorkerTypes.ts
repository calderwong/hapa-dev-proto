import type { NexusAtlasSnapshot } from './nexusAtlasSnapshot';

export type NexusLayoutWorkerRequest =
    | {
        kind: 'build-atlas-snapshot';
        requestId: string;
        cards: any[];
        focusedCardId?: string;
        searchQuery?: string;
    }
    | {
        kind: 'cancel';
        requestId: string;
    };

export type NexusLayoutWorkerResponse =
    | {
        kind: 'progress';
        requestId: string;
        phase: 'received' | 'normalizing' | 'layout' | 'snapshot';
        message: string;
    }
    | {
        kind: 'complete';
        requestId: string;
        snapshot: NexusAtlasSnapshot;
    }
    | {
        kind: 'error';
        requestId: string;
        message: string;
    };
