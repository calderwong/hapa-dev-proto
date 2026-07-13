import * as fs from 'fs';
import * as path from 'path';

export type P2PObservabilityEventType =
    | 'runtime.started'
    | 'runtime.stopped'
    | 'runtime.error'
    | 'peer.connected'
    | 'peer.identified'
    | 'peer.disconnected'
    | 'peer.error'
    | 'core.opened'
    | 'core.discovery_joined'
    | 'core.sync_started'
    | 'core.progress'
    | 'core.sync_stopped'
    | 'core.error'
    | 'transfer.created'
    | 'transfer.progress'
    | 'transfer.cancelled';

export type P2PObservabilityEvent = {
    version: 1;
    sequence: number;
    at: string;
    type: P2PObservabilityEventType;
    nodeId?: string;
    peerId?: string;
    coreName?: string;
    transferId?: string;
    payload: Record<string, unknown>;
};

export type P2PObservabilitySnapshot = {
    version: 1;
    generatedAt: string;
    checkpoint: number;
    droppedBeforeSequence: number;
    historyLimit: number;
    events: P2PObservabilityEvent[];
};

export type P2PMetricSample = {
    bytesRead: number;
    bytesWritten: number;
    readBytesPerSecond: number | null;
    writeBytesPerSecond: number | null;
    sampledAt: string;
};

export type P2PCoreProgress = P2PMetricSample & {
    localLength: number | null;
    remoteLength: number | null;
    lag: number | null;
    syncState: 'unknown' | 'idle' | 'syncing' | 'lagging' | 'synced' | 'error';
    lastProgressAt: string | null;
};

type PersistedState = {
    version: 1;
    checkpoint: number;
    droppedBeforeSequence: number;
    events: P2PObservabilityEvent[];
};

type MetricState = {
    at: number;
    bytesRead: number;
    bytesWritten: number;
    localLength?: number;
    remoteLength?: number;
    lastProgressAt?: number;
};

const REDACTED_KEYS = /(?:authorization|cookie|content|data|pass(?:word)?|private.?key|raw|secret|seed|storage.?path|token)$/i;
const ABSOLUTE_PATH = /(?:^|\s)(?:\/[\w.@+-][^\s]*)/g;

const finiteNonNegative = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;

const sanitizeString = (value: string): string => value
    .replace(ABSOLUTE_PATH, (match) => match.startsWith(' ') ? ' <path>' : '<path>')
    .slice(0, 1_000);

export const redactP2PObservabilityValue = (value: unknown, depth = 0): unknown => {
    if (depth > 8) return '[truncated]';
    if (typeof value === 'string') return sanitizeString(value);
    if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
    if (Array.isArray(value)) return value.slice(0, 100).map((item) => redactP2PObservabilityValue(item, depth + 1));
    if (!value || typeof value !== 'object') return String(value ?? '');
    const output: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 100)) {
        if (REDACTED_KEYS.test(key)) {
            output[key] = '[redacted]';
        } else {
            output[key] = redactP2PObservabilityValue(item, depth + 1);
        }
    }
    return output;
};

export class P2PObservabilityStore {
    private readonly filePath: string;
    private readonly historyLimit: number;
    private initialized = false;
    private initPromise: Promise<void> | null = null;
    private checkpoint = 0;
    private droppedBeforeSequence = 0;
    private events: P2PObservabilityEvent[] = [];
    private writeQueue = Promise.resolve();
    private readonly listeners = new Set<(event: P2PObservabilityEvent) => void>();
    private readonly peerMetrics = new Map<string, MetricState>();
    private readonly coreMetrics = new Map<string, MetricState>();

    constructor(directory: string, options: { historyLimit?: number } = {}) {
        this.filePath = path.join(directory, 'observability.json');
        this.historyLimit = Math.max(16, Math.min(2_000, options.historyLimit || 256));
    }

    async init(): Promise<this> {
        if (this.initialized) return this;
        if (!this.initPromise) {
            this.initPromise = (async () => {
                try {
                    const parsed = JSON.parse(await fs.promises.readFile(this.filePath, 'utf8')) as PersistedState;
                    if (parsed?.version === 1 && Array.isArray(parsed.events)) {
                        this.checkpoint = finiteNonNegative(parsed.checkpoint);
                        this.droppedBeforeSequence = finiteNonNegative(parsed.droppedBeforeSequence);
                        this.events = parsed.events.slice(-this.historyLimit);
                    }
                } catch (error: unknown) {
                    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') this.events = [];
                }
                this.initialized = true;
            })();
        }
        await this.initPromise;
        return this;
    }

    subscribe(listener: (event: P2PObservabilityEvent) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    async record(input: Omit<P2PObservabilityEvent, 'version' | 'sequence' | 'at' | 'payload'> & {
        at?: string;
        payload?: Record<string, unknown>;
    }): Promise<P2PObservabilityEvent> {
        await this.init();
        const event: P2PObservabilityEvent = {
            version: 1,
            sequence: ++this.checkpoint,
            at: input.at || new Date().toISOString(),
            type: input.type,
            nodeId: input.nodeId,
            peerId: input.peerId,
            coreName: input.coreName,
            transferId: input.transferId,
            payload: redactP2PObservabilityValue(input.payload || {}) as Record<string, unknown>,
        };
        this.events.push(event);
        if (this.events.length > this.historyLimit) {
            const removed = this.events.splice(0, this.events.length - this.historyLimit);
            this.droppedBeforeSequence = removed[removed.length - 1]?.sequence || this.droppedBeforeSequence;
        }
        await this.persist();
        for (const listener of this.listeners) {
            try { listener(event); } catch { /* observers cannot break the P2P runtime */ }
        }
        return event;
    }

    snapshot(sinceSequence = 0): P2PObservabilitySnapshot {
        const since = finiteNonNegative(sinceSequence);
        return {
            version: 1,
            generatedAt: new Date().toISOString(),
            checkpoint: this.checkpoint,
            droppedBeforeSequence: this.droppedBeforeSequence,
            historyLimit: this.historyLimit,
            events: this.events.filter((event) => event.sequence > since),
        };
    }

    samplePeer(peerId: string, sample: { at?: number; bytesRead?: number; bytesWritten?: number }): P2PMetricSample {
        const now = sample.at || Date.now();
        const current = {
            at: now,
            bytesRead: finiteNonNegative(sample.bytesRead),
            bytesWritten: finiteNonNegative(sample.bytesWritten),
        };
        const previous = this.peerMetrics.get(peerId);
        this.peerMetrics.set(peerId, current);
        const seconds = previous ? Math.max(0, (now - previous.at) / 1_000) : 0;
        return {
            bytesRead: current.bytesRead,
            bytesWritten: current.bytesWritten,
            readBytesPerSecond: seconds > 0 ? Math.max(0, current.bytesRead - previous!.bytesRead) / seconds : null,
            writeBytesPerSecond: seconds > 0 ? Math.max(0, current.bytesWritten - previous!.bytesWritten) / seconds : null,
            sampledAt: new Date(now).toISOString(),
        };
    }

    sampleCore(coreName: string, sample: {
        at?: number;
        bytesRead?: number;
        bytesWritten?: number;
        localLength?: number;
        remoteLength?: number;
        syncing?: boolean;
        peerCount?: number;
        hasError?: boolean;
    }): P2PCoreProgress {
        const now = sample.at || Date.now();
        const localLength = typeof sample.localLength === 'number' && Number.isFinite(sample.localLength) ? sample.localLength : undefined;
        const remoteLength = typeof sample.remoteLength === 'number' && Number.isFinite(sample.remoteLength) ? sample.remoteLength : undefined;
        const current: MetricState = {
            at: now,
            bytesRead: finiteNonNegative(sample.bytesRead),
            bytesWritten: finiteNonNegative(sample.bytesWritten),
            localLength,
            remoteLength,
        };
        const previous = this.coreMetrics.get(coreName);
        const progressed = !!previous && (
            current.bytesRead > previous.bytesRead
            || current.bytesWritten > previous.bytesWritten
            || (localLength ?? -1) > (previous.localLength ?? -1)
        );
        current.lastProgressAt = progressed ? now : previous?.lastProgressAt;
        this.coreMetrics.set(coreName, current);
        const seconds = previous ? Math.max(0, (now - previous.at) / 1_000) : 0;
        const lag = localLength === undefined || remoteLength === undefined ? null : Math.max(0, remoteLength - localLength);
        let syncState: P2PCoreProgress['syncState'] = 'unknown';
        if (sample.hasError) syncState = 'error';
        else if (sample.syncing && lag !== 0) syncState = 'syncing';
        else if (lag !== null && lag > 0) syncState = 'lagging';
        else if (lag === 0 && (sample.peerCount || 0) > 0) syncState = 'synced';
        else if (!sample.syncing && (sample.peerCount || 0) === 0) syncState = 'idle';
        return {
            localLength: localLength ?? null,
            remoteLength: remoteLength ?? null,
            lag,
            syncState,
            bytesRead: current.bytesRead,
            bytesWritten: current.bytesWritten,
            readBytesPerSecond: seconds > 0 ? Math.max(0, current.bytesRead - previous!.bytesRead) / seconds : null,
            writeBytesPerSecond: seconds > 0 ? Math.max(0, current.bytesWritten - previous!.bytesWritten) / seconds : null,
            sampledAt: new Date(now).toISOString(),
            lastProgressAt: current.lastProgressAt ? new Date(current.lastProgressAt).toISOString() : null,
        };
    }

    private async persist(): Promise<void> {
        const state: PersistedState = {
            version: 1,
            checkpoint: this.checkpoint,
            droppedBeforeSequence: this.droppedBeforeSequence,
            events: this.events,
        };
        this.writeQueue = this.writeQueue.then(async () => {
            await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
            const temporary = `${this.filePath}.${process.pid}.tmp`;
            await fs.promises.writeFile(temporary, `${JSON.stringify(state)}\n`, { encoding: 'utf8', mode: 0o600 });
            await fs.promises.rename(temporary, this.filePath);
        });
        await this.writeQueue;
    }
}
