import Hypercore from 'hypercore';
import Hyperswarm from 'hyperswarm';
import * as b4a from 'b4a';
import * as path from 'path';
import * as fs from 'fs';

import { normalizeWikiAppendProjectionEvent } from './persistence-append-projection';
import { captureDevProtoCardAppend, recordDevProtoOverwindRepair } from './card-overwind-origin';
import { classifyCardLibraryAppend } from './card-library-append-semantics';
import { buildCardIndexProjectionMetadata, emitCardDeleted, emitCardEvent, getPersistence } from './persistence';
import { upsertAtlasCardFromIndex } from './atlas';
import {
    attachP2PNodePresenceChannel,
    P2PNodeDirectory,
    type P2PNodeDirectorySnapshot,
    type P2PPresenceChannel,
} from './p2p-node-directory';
import type { P2PNodeTrustState, P2PTransportProfile } from './p2p-v2-protocol';
import {
    P2PConnectivitySupervisor,
    resolveP2PConnectivityProfile,
    runP2PShutdownCleanup,
    type P2PConnectivitySnapshot,
    type P2PReconnectPolicy,
} from './p2p-connectivity';
import {
    attachP2PTransferJobChannel,
    P2PTransferJobService,
    P2PTransferJobStore,
    type P2PLegacyTransferPayload,
    type P2PTransferJobChannel,
} from './p2p-transfer-jobs';
import type { P2PTransferManifestItem } from './p2p-v2-protocol';
import {
    P2PObservabilityStore,
    type P2PCoreProgress,
    type P2PMetricSample,
    type P2PObservabilityEvent,
    type P2PObservabilityEventType,
    type P2PObservabilitySnapshot,
} from './p2p-observability';

export type P2PCoreOrigin = 'local' | 'remote' | 'discovery-only';

export type P2PConfig = {
    profile: P2PTransportProfile;
    lanOnly: boolean;
    bootstrap?: string[];
    explicitPeers: string[];
    peerAllowlist: string[];
    maxPeers: number;
    reconnect: P2PReconnectPolicy;
    configFilePresent: boolean;
};

export type P2PCoreSnapshot = {
    ok: true;
    name: string;
    key?: string;
    discoveryKey?: string;
    origin: P2PCoreOrigin;
    storagePath?: string;
    writable?: boolean;
    length?: number;
    contiguousLength?: number;
    byteLength?: number;
    remoteContiguousLength?: number;
    joinedDiscovery: boolean;
    syncing: boolean;
    openedAt: string;
    lastAccessedAt: string;
    peerCount: number;
    peers: Array<{
        publicKey?: string;
        remoteLength?: number;
        length?: number;
        byteLength?: number;
    }>;
    errors: Array<{
        at: string;
        peerId?: string;
        message: string;
    }>;
    telemetry: P2PCoreProgress;
};

export type P2PStatsSnapshot = {
    peers: number;
    publicKey?: string;
    config: P2PConfig;
    peerList: Array<{
        id: string;
        nodeId?: string;
        displayName?: string;
        trust?: P2PNodeTrustState;
        availability?: string;
        publicKey?: string;
        topics: string[];
        connectedAt: string;
        disconnectedAt?: string;
        bytesRead: number;
        bytesWritten: number;
        errors: string[];
        telemetry: P2PMetricSample;
    }>;
    topics: Array<{
        discoveryKey: string;
        coreName?: string;
        joinedAt: string;
        origin: P2PCoreOrigin;
    }>;
    cores: P2PCoreSnapshot[];
    io: {
        bytesRead: number;
        bytesWritten: number;
    };
    nodeDirectory: P2PNodeDirectorySnapshot;
    connectivity: P2PConnectivitySnapshot;
    observability: P2PObservabilitySnapshot;
};

type CoreRegistryEntry = {
    name: string;
    key?: string;
    discoveryKey?: string;
    origin: P2PCoreOrigin;
    storagePath?: string;
    openedAt: number;
    lastAccessedAt: number;
    joinedDiscovery: boolean;
};

type TopicRegistryEntry = {
    discoveryKey: string;
    coreName?: string;
    joinedAt: number;
    origin: P2PCoreOrigin;
};

type PeerTelemetry = {
    id: string;
    nodeId?: string;
    publicKey?: string;
    topics: Set<string>;
    connectedAt: number;
    disconnectedAt?: number;
    bytesRead: number;
    bytesWritten: number;
    errors: string[];
    conn?: any;
};

const CARD_LIBRARY_CORE_NAME = 'card-library';
const cores = new Map<string, any>();
const coreRegistry = new Map<string, CoreRegistryEntry>();
const topicRegistry = new Map<string, TopicRegistryEntry>();
const coreErrors = new Map<string, Array<{ at: number; peerId?: string; message: string }>>();
const peerTelemetry = new Map<string, PeerTelemetry>();
const connectionIds = new WeakMap<any, string>();
const replicatedCoresByConnection = new WeakMap<any, Set<string>>();
const presenceChannels = new WeakMap<any, P2PPresenceChannel>();
const activePresenceChannels = new Set<P2PPresenceChannel>();
const transferChannelsByNodeId = new Map<string, P2PTransferJobChannel>();
const activeTransferChannels = new Set<P2PTransferJobChannel>();
const activeJobCoreNames = new Map<string, Set<string>>();
let swarm: any;
let swarmInitialized = false;
let connectivitySupervisor: P2PConnectivitySupervisor | null = null;
const joinedTopics = new Set<string>();
const activeDownloads = new Map<string, any>();
const coreLastAccess = new Map<string, number>();
const coreBusyCounts = new Map<string, number>();
const pinnedCoreNames = new Set<string>([
    'card-library',
    'card-sets',
    'card-image-queue-tasks',
    'card-image-queue-acks',
    'card-loop-queue-tasks',
    'card-loop-queue-acks',
    'card-ingest-queue-tasks',
	'card-ingest-queue-acks',
]);
const JOIN_ALL_CORE_DISCOVERY = /^(1|true|yes)$/i.test(String(process.env.HAPA_JOIN_ALL_CORES || ''));
const MAX_OPEN_CORES = (() => {
	const raw = Number.parseInt(String(process.env.HAPA_MAX_OPEN_CORES || ''), 10);
	return Number.isFinite(raw) && raw >= 16 ? raw : 96;
})();
const TARGET_OPEN_CORES = Math.max(12, Math.floor(MAX_OPEN_CORES * 0.75));
let prunePromise: Promise<void> | null = null;
let p2pConfig: P2PConfig | null = null;
let nodeDirectoryPromise: Promise<P2PNodeDirectory> | null = null;
let transferJobServicePromise: Promise<P2PTransferJobService> | null = null;
let observabilityPromise: Promise<P2PObservabilityStore> | null = null;

let storageDir = path.resolve(process.cwd(), 'storage');

const nowIso = (value: number = Date.now()) => new Date(value).toISOString();

const getObservability = async (): Promise<P2PObservabilityStore> => {
    if (!observabilityPromise) {
        observabilityPromise = new P2PObservabilityStore(path.join(storageDir, '.p2p-v2'), { historyLimit: 256 }).init();
    }
    return observabilityPromise;
};

const observe = (
    type: P2PObservabilityEventType,
    fields: Partial<Pick<P2PObservabilityEvent, 'nodeId' | 'peerId' | 'coreName' | 'transferId'>> & {
        payload?: Record<string, unknown>;
    } = {},
): void => {
    void getObservability().then((store) => store.record({ type, ...fields })).catch(() => undefined);
};

export async function getP2PObservabilitySnapshot(sinceSequence = 0): Promise<P2PObservabilitySnapshot> {
    return (await getObservability()).snapshot(sinceSequence);
}

export function subscribeP2PObservability(listener: (event: P2PObservabilityEvent) => void): () => void {
    let unsubscribe: (() => void) | null = null;
    let active = true;
    void getObservability().then((store) => {
        if (active) unsubscribe = store.subscribe(listener);
    });
    return () => {
        active = false;
        unsubscribe?.();
    };
}

const getNodeDirectory = async (): Promise<P2PNodeDirectory> => {
    if (!nodeDirectoryPromise) {
        nodeDirectoryPromise = new P2PNodeDirectory(path.join(storageDir, '.p2p-v2'))
            .init({ displayName: process.env.HAPA_P2P_NODE_NAME });
    }
    return nodeDirectoryPromise;
};

const getTransportProfiles = (): P2PTransportProfile[] => {
    const config = getP2PConfig();
    if (config.lanOnly) return ['lan-only'];
    if (Array.isArray(config.bootstrap) && config.bootstrap.length > 0) return ['custom-bootstrap'];
    return ['dht'];
};

const getAdvertisedLibraries = () => {
    const libraries: Array<{
        id: string;
        name: string;
        coreName: string;
        coreKey?: string;
        discoveryKey?: string;
        writable?: boolean;
    }> = [];
    const entry = coreRegistry.get(CARD_LIBRARY_CORE_NAME);
    if (entry?.key) {
        libraries.push({
            id: CARD_LIBRARY_CORE_NAME,
            name: 'Card Library',
            coreName: CARD_LIBRARY_CORE_NAME,
            coreKey: entry.key,
            discoveryKey: entry.discoveryKey,
            writable: true,
        });
    }
    return libraries;
};

export async function getP2PNodeDirectorySnapshot(): Promise<P2PNodeDirectorySnapshot> {
    return (await getNodeDirectory()).snapshot();
}

export async function setP2PNodeTrust(nodeId: string, trust: Exclude<P2PNodeTrustState, 'self'>) {
    return (await getNodeDirectory()).setTrust(String(nodeId || '').trim(), trust);
}

const coreHasP2PImportEvidence = async (coreName: string, manifestDigest: string, itemId: string): Promise<boolean> => {
    const records = await readCore(coreName).catch(() => []);
    for (const raw of records) {
        try {
            const parsed = JSON.parse(raw);
            if (parsed?.p2pV2?.manifestDigest === manifestDigest && parsed?.p2pV2?.itemId === itemId) return true;
        } catch {
            // Ignore unrelated append-only records.
        }
    }
    return false;
};

const findP2PImportEvidence = async (manifestDigest: string, item: P2PTransferManifestItem): Promise<boolean> => {
    if (item.type === 'library') return false;
    const hasIndex = await coreHasP2PImportEvidence('card-library', manifestDigest, item.id);
    if (!hasIndex) return false;
    return item.type !== 'set' || coreHasP2PImportEvidence('card-sets', manifestDigest, item.id);
};

const waitForP2PCoreContent = async (coreName: string, expectedLength?: number): Promise<void> => {
    if (!expectedLength || expectedLength <= 0) return;
    const timeoutMs = Math.max(1_000, Number.parseInt(String(process.env.HAPA_P2P_TRANSFER_TIMEOUT_MS || '30000'), 10) || 30_000);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const status = await getCoreStatus(coreName);
        if (status.ok && (status.contiguousLength || 0) >= expectedLength) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`P2P core sync timeout (${coreName}, expected contiguous length ${expectedLength})`);
};

const getSetRecordId = (record: unknown): string => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) return '';
    const value = record as Record<string, unknown>;
    return String(value.setId || value.mergedSetId || value.cardId || value.id || '').trim();
};

const getTransferJobService = async (): Promise<P2PTransferJobService> => {
    if (!transferJobServicePromise) {
        transferJobServicePromise = (async () => {
            const directory = await getNodeDirectory();
            return new P2PTransferJobService({
                identity: directory.getIdentity(),
                directory,
                store: new P2PTransferJobStore(path.join(storageDir, '.p2p-v2', 'transfers')),
                runtime: {
                    hasImportEvidence: findP2PImportEvidence,
                    importItem: async (manifest, item) => {
                        if (await findP2PImportEvidence(manifest.digest, item)) {
                            return { status: 'duplicate', coreName: item.coreName, reason: 'durable_import_evidence_exists' };
                        }
                        let openedName = item.coreName;
                        try {
                            await startSyncCoreByKey(openedName, item.coreKey);
                        } catch (error: any) {
                            if (!/different key/i.test(error?.message || String(error))) throw error;
                            openedName = `${item.id.replace(/[^a-z0-9._-]+/gi, '-').slice(0, 80)}-remote-${item.coreKey.slice(0, 12)}`;
                            await startSyncCoreByKey(openedName, item.coreKey);
                            const active = activeJobCoreNames.get(manifest.manifestId) || new Set<string>();
                            active.add(openedName);
                            activeJobCoreNames.set(manifest.manifestId, active);
                            return { status: 'quarantined', coreName: openedName, reason: 'core_name_key_conflict' };
                        }

                        const active = activeJobCoreNames.get(manifest.manifestId) || new Set<string>();
                        active.add(openedName);
                        activeJobCoreNames.set(manifest.manifestId, active);
                        await waitForP2PCoreContent(openedName, item.contentLength);
                        const marker = {
                            manifestId: manifest.manifestId,
                            manifestDigest: manifest.digest,
                            itemId: item.id,
                            senderNodeId: manifest.senderNodeId,
                            receiverNodeId: manifest.recipientNodeId,
                            importedAt: new Date().toISOString(),
                        };
                        const hasIndexEvidence = item.type === 'library'
                            ? true
                            : await coreHasP2PImportEvidence('card-library', manifest.digest, item.id);
                        if (manifest.options.appendIndexEntries && item.type !== 'library' && !hasIndexEvidence) {
                            await appendToCore('card-library', JSON.stringify({
                                ...(item.metadata || {}),
                                type: 'card-index',
                                cardId: item.id,
                                coreName: openedName,
                                coreKey: item.coreKey,
                                coreDiscoveryKey: item.coreDiscoveryKey,
                                p2pV2: marker,
                            }));
                        }
                        if (item.type === 'set') {
                            const setRecord = manifest.setRecords.find((record) => getSetRecordId(record) === item.id);
                            const hasSetEvidence = await coreHasP2PImportEvidence('card-sets', manifest.digest, item.id);
                            if (setRecord && typeof setRecord === 'object' && !hasSetEvidence) {
                                await appendToCore('card-sets', JSON.stringify({ ...(setRecord as Record<string, unknown>), p2pV2: marker }));
                            }
                        }
                        return { status: 'accepted', coreName: openedName };
                    },
                    cancelItem: async (manifest) => {
                        const names = activeJobCoreNames.get(manifest.manifestId) || new Set<string>();
                        for (const name of names) await stopSyncCore(name).catch(() => undefined);
                        activeJobCoreNames.delete(manifest.manifestId);
                    },
                },
            });
        })();
    }
    return transferJobServicePromise;
};

export async function sendP2PTransferPayloadToNode(
    recipientNodeId: string,
    payload: P2PLegacyTransferPayload,
    options: { includeSetMembers?: boolean; appendIndexEntries?: boolean } = {},
) {
    const channel = transferChannelsByNodeId.get(String(recipientNodeId || '').trim());
    if (!channel) throw new Error(`P2P destination is not connected: ${recipientNodeId}`);
    const job = await (await getTransferJobService()).createOutboundManifest(recipientNodeId, payload, options);
    observe('transfer.created', {
        nodeId: recipientNodeId,
        transferId: job.manifest.manifestId,
        payload: { direction: 'outbound', itemCount: job.manifest.items.length, status: job.status },
    });
    channel.sendManifest(job.manifest);
    return job;
}

export async function listP2PTransferJobs(direction?: 'outbound' | 'inbound') {
    return (await getTransferJobService()).listJobs(direction);
}

export async function getP2PTransferJob(direction: 'outbound' | 'inbound', manifestId: string) {
    return (await getTransferJobService()).getJob(direction, manifestId);
}

export async function cancelP2PTransferJob(direction: 'outbound' | 'inbound', manifestId: string) {
    const service = await getTransferJobService();
    if (direction === 'inbound') return service.cancelInbound(manifestId);
    const job = await service.getJob('outbound', manifestId);
    if (!job) throw new Error(`Unknown outbound P2P transfer: ${manifestId}`);
    const channel = transferChannelsByNodeId.get(job.manifest.recipientNodeId);
    if (!channel) throw new Error(`P2P destination is not connected: ${job.manifest.recipientNodeId}`);
    channel.sendCancel(manifestId);
    observe('transfer.cancelled', { nodeId: job.manifest.recipientNodeId, transferId: manifestId, payload: { direction } });
    return { ok: true, manifestId, status: 'cancellation_requested' };
}

export async function retryP2PTransferJob(manifestId: string) {
    const service = await getTransferJobService();
    const job = await service.getJob('outbound', String(manifestId || '').trim());
    if (!job) throw new Error(`Unknown outbound P2P transfer: ${manifestId}`);
    const channel = transferChannelsByNodeId.get(job.manifest.recipientNodeId);
    if (!channel) throw new Error(`P2P destination is not connected: ${job.manifest.recipientNodeId}`);
    channel.sendManifest(job.manifest);
    observe('transfer.progress', {
        nodeId: job.manifest.recipientNodeId,
        transferId: job.manifest.manifestId,
        payload: { direction: 'outbound', status: 'retry_requested', receiptCount: job.receipts.length, itemCount: job.manifest.items.length },
    });
    return { ...job, retryRequestedAt: new Date().toISOString() };
}

const parseBoolean = (value: unknown): boolean | null => {
    if (typeof value !== 'string') return null;
    if (/^(1|true|yes|on)$/i.test(value.trim())) return true;
    if (/^(0|false|no|off)$/i.test(value.trim())) return false;
    return null;
};

const parseStringList = (value: unknown): string[] | undefined => {
    if (Array.isArray(value)) {
        return value.map((item) => String(item).trim()).filter(Boolean);
    }
    if (typeof value !== 'string') return undefined;
    return value.split(',').map((item) => item.trim()).filter(Boolean);
};

const parsePositiveInt = (value: unknown): number | undefined => {
    const parsed = Number.parseInt(String(value ?? ''), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

const readConfigFile = (): any => {
    const configPath = path.join(storageDir, 'p2p-config.json');
    try {
        if (!fs.existsSync(configPath)) return {};
        const raw = fs.readFileSync(configPath, 'utf8');
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (err: any) {
        console.warn('[P2P] Could not read p2p-config.json:', err?.message || err);
        return {};
    }
};

export function getP2PConfig(): P2PConfig {
    if (p2pConfig) return p2pConfig;

    const fileConfig = readConfigFile();
    const envLanOnly = parseBoolean(process.env.HAPA_P2P_LAN_ONLY);
    const lanOnly = envLanOnly ?? !!fileConfig.lanOnly;
    const profileCandidate = String(process.env.HAPA_P2P_PROFILE || fileConfig.profile || '').trim();
    const profile = ['lan-only', 'dht', 'custom-bootstrap', 'explicit-peer'].includes(profileCandidate)
        ? profileCandidate as P2PTransportProfile
        : undefined;
    const envBootstrap = parseStringList(process.env.HAPA_P2P_BOOTSTRAP);
    const fileBootstrap = parseStringList(fileConfig.bootstrap);
    const envExplicitPeers = parseStringList(process.env.HAPA_P2P_EXPLICIT_PEERS);
    const fileExplicitPeers = parseStringList(fileConfig.explicitPeers || fileConfig.peers);
    const envAllowlist = parseStringList(process.env.HAPA_P2P_PEER_ALLOWLIST);
    const fileAllowlist = parseStringList(fileConfig.peerAllowlist || fileConfig.allowlist);
    const resolution = resolveP2PConnectivityProfile({
        profile,
        lanOnly,
        bootstrap: envBootstrap ?? fileBootstrap,
        explicitPeers: envExplicitPeers ?? fileExplicitPeers,
        maxPeers: parsePositiveInt(process.env.HAPA_P2P_MAX_PEERS) ?? parsePositiveInt(fileConfig.maxPeers),
        reconnect: fileConfig.reconnect,
    });

    p2pConfig = {
        profile: resolution.profile,
        lanOnly: resolution.profile === 'lan-only',
        bootstrap: resolution.bootstrap,
        explicitPeers: resolution.explicitPeers,
        peerAllowlist: envAllowlist ?? fileAllowlist ?? [],
        maxPeers: resolution.maxPeers,
        reconnect: resolution.reconnect,
        configFilePresent: fs.existsSync(path.join(storageDir, 'p2p-config.json')),
    };

    return p2pConfig;
}

const getSafeCorePath = (name: string): string => {
    const safeName = String(name || '').trim();
    if (!safeName) throw new Error('Core name is required');

    const base = path.resolve(storageDir);
    const resolved = path.resolve(base, safeName);
    if (resolved !== base && !resolved.startsWith(`${base}${path.sep}`)) {
        throw new Error(`Unsafe core name: ${safeName}`);
    }
    return resolved;
};

const formatBytesFromConnection = (conn: any, prop: 'bytesRead' | 'bytesWritten'): number => {
    const candidates = [
        conn?.[prop],
        conn?.rawStream?.[prop],
        conn?.stream?.[prop],
        conn?.socket?.[prop],
    ];
    for (const candidate of candidates) {
        if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate;
    }
    return 0;
};

const recordCoreError = (name: string, message: string, peerId?: string): void => {
    const list = coreErrors.get(name) || [];
    list.push({ at: Date.now(), peerId, message });
    coreErrors.set(name, list.slice(-20));
    observe('core.error', { coreName: name, peerId, payload: { message } });
};

const registerDiscoveryTopic = (
    discoveryKey: string,
    options: { coreName?: string; origin: P2PCoreOrigin },
): void => {
    const existing = topicRegistry.get(discoveryKey);
    topicRegistry.set(discoveryKey, {
        discoveryKey,
        coreName: options.coreName || existing?.coreName,
        joinedAt: existing?.joinedAt || Date.now(),
        origin: options.origin,
    });
};

const updateRegistryForCore = async (name: string, core: any, origin: P2PCoreOrigin): Promise<CoreRegistryEntry> => {
    await core.ready();
    const key = b4a.toString(core.key, 'hex');
    const discoveryKey = b4a.toString(core.discoveryKey, 'hex');
    const existing = coreRegistry.get(name);
    const now = Date.now();
    const entry: CoreRegistryEntry = {
        name,
        key,
        discoveryKey,
        origin,
        storagePath: getSafeCorePath(name),
        openedAt: existing?.openedAt || now,
        lastAccessedAt: now,
        joinedDiscovery: existing?.joinedDiscovery || joinedTopics.has(discoveryKey),
    };
    coreRegistry.set(name, entry);
    return entry;
};

const getCachedCore = (name: string): any | null => {
    const core = cores.get(name);
    if (!core) return null;
    if (core.closed === true || core.closing === true) {
        cores.delete(name);
        coreLastAccess.delete(name);
        coreBusyCounts.delete(name);
        coreRegistry.delete(name);
        return null;
    }
    return core;
};

const touchCore = (name: string): void => {
    const now = Date.now();
    coreLastAccess.set(name, now);
    const entry = coreRegistry.get(name);
    if (entry) entry.lastAccessedAt = now;
};

const beginCoreUse = (name: string): void => {
    coreBusyCounts.set(name, (coreBusyCounts.get(name) || 0) + 1);
    touchCore(name);
};

const endCoreUse = (name: string): void => {
    const next = (coreBusyCounts.get(name) || 0) - 1;
    if (next > 0) {
        coreBusyCounts.set(name, next);
    } else {
        coreBusyCounts.delete(name);
    }
    touchCore(name);
};

const isProtectedCore = (name: string): boolean => {
    return pinnedCoreNames.has(name) || activeDownloads.has(name) || (coreBusyCounts.get(name) || 0) > 0;
};

const pruneOpenCoresToTarget = async (targetSize: number): Promise<void> => {
	if (cores.size <= targetSize) return;
	if (prunePromise) {
		await prunePromise;
		return;
	}

	prunePromise = (async () => {
        const candidates = Array.from(cores.entries())
            .map(([name, core]) => ({
                name,
                core,
                lastAccess: coreLastAccess.get(name) || 0,
            }))
            .sort((a, b) => a.lastAccess - b.lastAccess);

		for (const candidate of candidates) {
			if (cores.size <= targetSize) break;
			if (isProtectedCore(candidate.name)) continue;
			if (cores.get(candidate.name) !== candidate.core) continue;

            try {
                if (typeof candidate.core.close === 'function') {
                    await candidate.core.close();
                }
            } catch {
                continue;
            }

            if (cores.get(candidate.name) === candidate.core) {
                cores.delete(candidate.name);
            }
            coreLastAccess.delete(candidate.name);
            coreBusyCounts.delete(candidate.name);
            coreRegistry.delete(candidate.name);
        }
    })().finally(() => {
        prunePromise = null;
    });

	await prunePromise;
};

const pruneOpenCoresIfNeeded = async (): Promise<void> => {
	if (cores.size <= MAX_OPEN_CORES) return;
	await pruneOpenCoresToTarget(TARGET_OPEN_CORES);
};

const pruneOpenCoresBeforeOpen = async (): Promise<void> => {
	if (cores.size < MAX_OPEN_CORES) return;
	await pruneOpenCoresToTarget(TARGET_OPEN_CORES);
};

const shouldJoinDiscovery = (name: string): boolean => JOIN_ALL_CORE_DISCOVERY || pinnedCoreNames.has(name);

const joinCoreDiscovery = (name: string, core: any, options?: { force?: boolean }): void => {
	if (!swarm) return;
	if (!options?.force && !shouldJoinDiscovery(name)) return;

	const topicHex = b4a.toString(core.discoveryKey, 'hex');
	if (!joinedTopics.has(topicHex)) {
		swarm.join(core.discoveryKey, { client: true, server: true });
		joinedTopics.add(topicHex);
		// Do not await flush; let discovery happen in background
		swarm.flush().catch((err: any) => console.error('Swarm flush error:', err));
	}
    registerDiscoveryTopic(topicHex, {
        coreName: name,
        origin: coreRegistry.get(name)?.origin || 'local',
    });
    const entry = coreRegistry.get(name);
    if (entry) entry.joinedDiscovery = true;
    observe('core.discovery_joined', { coreName: name, payload: { discoveryKey: topicHex } });
};

const refreshPeerBytes = (peer: PeerTelemetry): void => {
    if (!peer.conn) return;
    peer.bytesRead = formatBytesFromConnection(peer.conn, 'bytesRead');
    peer.bytesWritten = formatBytesFromConnection(peer.conn, 'bytesWritten');
};

const getConnectionId = (conn: any, info?: any): string => {
    const existing = connectionIds.get(conn);
    if (existing) return existing;

    const publicKey = info?.publicKey ? b4a.toString(info.publicKey, 'hex') : undefined;
    const id = `${publicKey || 'peer'}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    connectionIds.set(conn, id);
    return id;
};

const registerPeerConnection = (conn: any, info: any): PeerTelemetry => {
    const id = getConnectionId(conn, info);
    const publicKey = info?.publicKey ? b4a.toString(info.publicKey, 'hex') : undefined;
    const topics = Array.isArray(info?.topics)
        ? info.topics.map((topic: Buffer) => b4a.toString(topic, 'hex'))
        : [];

    const peer: PeerTelemetry = {
        id,
        publicKey,
        topics: new Set(topics),
        connectedAt: Date.now(),
        bytesRead: 0,
        bytesWritten: 0,
        errors: [],
        conn,
    };
    peerTelemetry.set(id, peer);

    conn.on('error', (err: any) => {
        const message = err?.message || String(err);
        peer.errors.push(message);
        peer.errors = peer.errors.slice(-10);
        observe('peer.error', { peerId: id, payload: { message } });
    });

    conn.once('close', () => {
        refreshPeerBytes(peer);
        peer.disconnectedAt = Date.now();
        peer.conn = undefined;
        observe('peer.disconnected', {
            nodeId: peer.nodeId,
            peerId: id,
            payload: { publicKey: peer.publicKey, bytesRead: peer.bytesRead, bytesWritten: peer.bytesWritten },
        });
    });

    return peer;
};

const replicateCoreWithConnection = (name: string, core: any, conn: any, peerId: string): void => {
    let replicated = replicatedCoresByConnection.get(conn);
    if (!replicated) {
        replicated = new Set<string>();
        replicatedCoresByConnection.set(conn, replicated);
    }

    const coreKey = core?.key ? b4a.toString(core.key, 'hex') : name;
    if (replicated.has(coreKey)) return;
    replicated.add(coreKey);

    try {
        const stream = core.replicate(conn);
        touchCore(name);
        if (stream && typeof stream.on === 'function') {
            stream.on('error', (err: any) => {
                const msg = err?.message || String(err);
                recordCoreError(name, msg, peerId);
                console.error('[P2P] Replication error:', { coreName: name, peerId, error: msg });
            });
        }
    } catch (err: any) {
        const msg = err?.message || String(err);
        recordCoreError(name, msg, peerId);
        console.error('[P2P] Failed to start replication:', { coreName: name, peerId, error: msg });
    }
};

const replicateCoreWithActiveConnections = (name: string, core: any): void => {
    if (!swarm?.connections) return;
    for (const conn of swarm.connections) {
        const peerId = connectionIds.get(conn) || getConnectionId(conn);
        replicateCoreWithConnection(name, core, conn, peerId);
    }
};

export function setStorageDir(nextDir: string, options?: { force?: boolean }) {
    const resolved = path.resolve(nextDir);

    const legacy = path.resolve(process.cwd(), 'storage');
    const legacyCardLibrary = path.join(legacy, CARD_LIBRARY_CORE_NAME);
    const nextCardLibrary = path.join(resolved, CARD_LIBRARY_CORE_NAME);

    const safeDirSize = (p: string): number => {
        try {
            if (!fs.existsSync(p)) return -1;
            const stat = fs.statSync(p);
            if (!stat.isDirectory()) return stat.size;
            let total = 0;
            const entries = fs.readdirSync(p);
            for (const name of entries) {
                const child = path.join(p, name);
                total += safeDirSize(child);
            }
            return total;
        } catch {
            return -1;
        }
    };

    const legacyHas = fs.existsSync(legacyCardLibrary);
    const nextHas = fs.existsSync(nextCardLibrary);

    if (options?.force) {
        storageDir = resolved;
    } else {
        if (legacyHas && nextHas) {
            const legacySize = safeDirSize(legacyCardLibrary);
            const nextSize = safeDirSize(nextCardLibrary);
            storageDir = legacySize > nextSize ? legacy : resolved;
        } else if (legacyHas) {
            storageDir = legacy;
        } else {
            storageDir = resolved;
        }
    }

    p2pConfig = null;
    nodeDirectoryPromise = null;
    transferJobServicePromise = null;
    observabilityPromise = null;

    try {
        fs.mkdirSync(storageDir, { recursive: true });
    } catch {
        // ignore
    }
}

export function getStorageDir() {
    return storageDir;
}

export function initP2P() {
    if (swarmInitialized) return;

    const config = getP2PConfig();
    const resolution = resolveP2PConnectivityProfile(config);
    const allowlist = config.peerAllowlist.map((key) => key.toLowerCase());
    const swarmOptions: any = {
        maxPeers: config.maxPeers,
        firewall: (remotePublicKey: Buffer) => {
            if (allowlist.length === 0) return false;
            return !allowlist.includes(b4a.toString(remotePublicKey, 'hex').toLowerCase());
        },
    };
    if (Array.isArray(config.bootstrap)) {
        swarmOptions.bootstrap = config.bootstrap;
    }

    swarm = new Hyperswarm(swarmOptions);
    connectivitySupervisor = new P2PConnectivitySupervisor(resolution, {
        onReconnect: async () => {
            if (!swarm || swarm.destroyed) return false;
            await swarm.resume().catch(() => undefined);
            await swarm.flush();
            return (swarm.connections?.size || 0) > 0;
        },
    });
    connectivitySupervisor.start();
    connectivitySupervisor.setDiscoveryState(swarm.connecting || 0);

    for (const peerKey of resolution.explicitPeers) {
        try {
            swarm.joinPeer(Buffer.from(peerKey, 'hex'));
        } catch (error: any) {
            connectivitySupervisor.recordError(error);
        }
    }

    swarm.on('update', () => {
        connectivitySupervisor?.setDiscoveryState(swarm?.connecting || 0);
    });
    swarm.on('error', (error: any) => {
        connectivitySupervisor?.recordError(error);
        observe('runtime.error', { payload: { message: error?.message || String(error) } });
    });

    swarm.on('connection', (conn: any, info: any) => {
        const peer = registerPeerConnection(conn, info);
        observe('peer.connected', {
            peerId: peer.id,
            payload: { publicKey: peer.publicKey, transportProfile: config.profile, topics: Array.from(peer.topics) },
        });
        if (allowlist.length > 0) {
            const publicKey = peer.publicKey?.toLowerCase();
            if (!publicKey || !allowlist.includes(publicKey)) {
                peer.errors.push('peer_not_in_allowlist');
                try {
                    conn.destroy();
                } catch {
                    // ignore
                }
                return;
            }
        }
        connectivitySupervisor?.connectionOpened(swarm.connections?.size || 1);

        void (async () => {
            try {
                const directory = await getNodeDirectory();
                const localPresence = directory.createPresence({
                    advertisedLibraries: getAdvertisedLibraries(),
                    transportProfiles: getTransportProfiles(),
                });
                const channel = attachP2PNodePresenceChannel(conn, {
                    directory,
                    localPresence,
                    observedTransportPublicKey: peer.publicKey,
                    onPresence: (record) => {
                        peer.nodeId = record.nodeId;
                        observe('peer.identified', {
                            nodeId: record.nodeId,
                            peerId: peer.id,
                            payload: { displayName: record.displayName, availability: record.availability, protocolVersion: record.protocolVersion },
                        });
                        void getTransferJobService()
                            .then((service) => {
                                if (transferChannelsByNodeId.has(record.nodeId)) return;
                                const transferChannel = attachP2PTransferJobChannel(conn, {
                                    service,
                                    localNodeId: directory.getIdentity().nodeId,
                                    expectedRemoteNodeId: record.nodeId,
                                    onError: (error) => {
                                        peer.errors.push(`transfer: ${error.message}`);
                                        peer.errors = peer.errors.slice(-10);
                                        observe('peer.error', { nodeId: record.nodeId, peerId: peer.id, payload: { subsystem: 'transfer', message: error.message } });
                                    },
                                    onJob: (job) => {
                                        observe('transfer.progress', {
                                            nodeId: record.nodeId,
                                            transferId: job.manifest.manifestId,
                                            payload: { direction: job.direction, status: job.status, receiptCount: job.receipts.length, itemCount: job.manifest.items.length },
                                        });
                                    },
                                });
                                if (transferChannel) {
                                    transferChannelsByNodeId.set(record.nodeId, transferChannel);
                                    activeTransferChannels.add(transferChannel);
                                }
                            })
                            .catch((error: any) => {
                                peer.errors.push(`transfer_setup: ${error?.message || String(error)}`);
                                peer.errors = peer.errors.slice(-10);
                            });
                    },
                    onError: (error) => {
                        peer.errors.push(`presence: ${error.message}`);
                        peer.errors = peer.errors.slice(-10);
                    },
                });
                if (channel) {
                    presenceChannels.set(conn, channel);
                    activePresenceChannels.add(channel);
                }
            } catch (error: any) {
                peer.errors.push(`presence_setup: ${error?.message || String(error)}`);
                peer.errors = peer.errors.slice(-10);
            }
        })();

        conn.once('close', () => {
            const channel = presenceChannels.get(conn);
            channel?.close();
            if (channel) activePresenceChannels.delete(channel);
            if (peer.nodeId) {
                const transferChannel = transferChannelsByNodeId.get(peer.nodeId);
                transferChannel?.close();
                if (transferChannel) activeTransferChannels.delete(transferChannel);
                transferChannelsByNodeId.delete(peer.nodeId);
            }
            connectivitySupervisor?.connectionClosed(swarm?.connections?.size || 0);
            if (peer.publicKey) {
                void getNodeDirectory()
                    .then((directory) => directory.markTransportDisconnected(peer.publicKey!))
                    .catch(() => undefined);
            }
        });

        console.log('[P2P] Connection established', {
            peerPublicKey: peer.publicKey,
            topics: Array.from(peer.topics),
        });

        for (const [name, core] of cores.entries()) {
            replicateCoreWithConnection(name, core, conn, peer.id);
        }
    });

    swarmInitialized = true;
    observe('runtime.started', { payload: { profile: config.profile, ready: resolution.ready, reason: resolution.reason } });
    console.log('[P2P] Initialized', {
        profile: config.profile,
        profileReady: resolution.ready,
        profileReason: resolution.reason,
        bootstrap: config.bootstrap,
        explicitPeerCount: config.explicitPeers.length,
        allowlistSize: config.peerAllowlist.length,
        maxPeers: config.maxPeers,
        configFilePresent: config.configFilePresent,
    });
}

export async function shutdownP2P(): Promise<{
    ok: boolean;
    stoppedDownloads: number;
    closedPresenceChannels: number;
    closedCores: number;
    destroyedConnections: number;
    errors: string[];
}> {
    await (await getObservability()).record({ type: 'runtime.stopped', payload: { reason: 'application_shutdown' } });
    const cleanup = await runP2PShutdownCleanup({
        stopSupervisor: connectivitySupervisor ? () => connectivitySupervisor!.stop() : undefined,
        downloads: activeDownloads.entries(),
        presenceChannels: [...activePresenceChannels, ...activeTransferChannels],
        swarm,
        cores: cores.entries(),
    });
    activeDownloads.clear();
    activePresenceChannels.clear();
    activeTransferChannels.clear();
    transferChannelsByNodeId.clear();
    activeJobCoreNames.clear();
    cores.clear();
    coreRegistry.clear();
    topicRegistry.clear();
    coreErrors.clear();
    peerTelemetry.clear();
    joinedTopics.clear();
    coreLastAccess.clear();
    coreBusyCounts.clear();
    swarm = null;
    swarmInitialized = false;
    connectivitySupervisor = null;
    transferJobServicePromise = null;

    return cleanup;
}

export async function createCore(name: string) {
    if (!swarm) {
        throw new Error('P2P swarm not initialized. Call initP2P() first.');
    }

	let core = getCachedCore(name);
	if (!core) {
		await pruneOpenCoresBeforeOpen();
		try {
			fs.mkdirSync(storageDir, { recursive: true });
		} catch {
            // ignore
        }
        core = new Hypercore(getSafeCorePath(name));
        cores.set(name, core);
    }

    try {
        await core.ready();
    } catch (err: any) {
        if (cores.get(name) === core) {
            cores.delete(name);
        }
        coreLastAccess.delete(name);
        coreBusyCounts.delete(name);
        const msg = err?.message || String(err);
        throw new Error(`[createCore] Failed (core=${name}, storageDir=${storageDir}): ${msg}`);
	}
	touchCore(name);

	const entry = await updateRegistryForCore(name, core, 'local');
	const topicHex = entry.discoveryKey || b4a.toString(core.discoveryKey, 'hex');
	joinCoreDiscovery(name, core);
    replicateCoreWithActiveConnections(name, core);
    observe('core.opened', { coreName: name, payload: { origin: 'local', length: core.length, writable: core.writable } });

	return {
        key: entry.key || b4a.toString(core.key, 'hex'),
        discoveryKey: topicHex,
        length: core.length,
    };
}

const isValidHexKey = (value: string): boolean => {
    return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value.trim());
};

export async function openCoreByKey(
    name: string,
    keyHex: string,
    options?: { joinDiscovery?: boolean; origin?: P2PCoreOrigin },
) {
    if (!swarm) {
        throw new Error('P2P swarm not initialized. Call initP2P() first.');
    }

    const safeName = typeof name === 'string' ? name.trim() : '';
    const safeKeyHex = typeof keyHex === 'string' ? keyHex.trim().toLowerCase() : '';

    if (!safeName) {
        throw new Error('openCoreByKey requires a core name');
    }

    if (!isValidHexKey(safeKeyHex)) {
        throw new Error(`openCoreByKey requires a 64-char hex key (core=${safeName})`);
    }

    let core = getCachedCore(safeName);
    if (core) {
        await core.ready();
        const existingKey = b4a.toString(core.key, 'hex');
        if (existingKey !== safeKeyHex) {
            throw new Error(`Core ${safeName} already open with different key (existing=${existingKey}, requested=${safeKeyHex})`);
        }
	} else {
		await pruneOpenCoresBeforeOpen();
		try {
			fs.mkdirSync(storageDir, { recursive: true });
        } catch {
            // ignore
        }

        try {
            const keyBuf = Buffer.from(safeKeyHex, 'hex');
            core = new Hypercore(getSafeCorePath(safeName), keyBuf);
            cores.set(safeName, core);
            await core.ready();
        } catch (err: any) {
            cores.delete(safeName);
            const msg = err?.message || String(err);
            throw new Error(`[openCoreByKey] Failed (core=${safeName}, storageDir=${storageDir}): ${msg}`);
        }
	}
	touchCore(safeName);

	const entry = await updateRegistryForCore(safeName, core, options?.origin || 'remote');
	const topicHex = entry.discoveryKey || b4a.toString(core.discoveryKey, 'hex');
	joinCoreDiscovery(safeName, core, { force: options?.joinDiscovery === true });
    replicateCoreWithActiveConnections(safeName, core);
    observe('core.opened', { coreName: safeName, payload: { origin: entry.origin, length: core.length, writable: core.writable } });

    return {
        key: entry.key || b4a.toString(core.key, 'hex'),
        discoveryKey: topicHex,
        length: core.length,
    };
}

export async function openCoreByDiscoveryKey(discoveryKeyHex: string, label?: string) {
    if (!swarm) {
        throw new Error('P2P swarm not initialized. Call initP2P() first.');
    }

    const safeDiscoveryKey = typeof discoveryKeyHex === 'string'
        ? discoveryKeyHex.trim().toLowerCase()
        : '';
    if (!isValidHexKey(safeDiscoveryKey)) {
        throw new Error('openCoreByDiscoveryKey requires a 64-char discovery key');
    }

    const topicBuffer = Buffer.from(safeDiscoveryKey, 'hex');
    if (!joinedTopics.has(safeDiscoveryKey)) {
        swarm.join(topicBuffer, { client: true, server: true });
        joinedTopics.add(safeDiscoveryKey);
        swarm.flush().catch((err: any) => console.error('Swarm flush error:', err));
    }
    registerDiscoveryTopic(safeDiscoveryKey, { coreName: label, origin: 'discovery-only' });

    return {
        discoveryKey: safeDiscoveryKey,
        label,
        joined: true,
        note: 'Discovery topics can find peers, but a core key is still required to read data.',
    };
}

export async function startSyncCoreByKey(name: string, keyHex: string) {
    const safeName = typeof name === 'string' ? name.trim() : '';
	const info = await openCoreByKey(safeName, keyHex, { joinDiscovery: true, origin: 'remote' });
    const core = getCachedCore(safeName);
    if (!core) {
        throw new Error(`Core ${safeName} not found after openCoreByKey`);
    }

    if (activeDownloads.has(safeName)) {
        return {
            ...info,
            syncing: true,
            alreadySyncing: true,
        };
    }

    try {
        if (typeof core.setActive === 'function') {
            core.setActive(true);
        }
    } catch {
        // ignore
    }

    try {
        const range = core.download({ start: 0, end: -1 });
        activeDownloads.set(safeName, range);
        touchCore(safeName);
        observe('core.sync_started', { coreName: safeName, payload: { expectedRemote: true } });

        try {
            range.done().catch((err: any) => {
                const msg = err?.message || String(err);
                recordCoreError(safeName, msg);
                console.error('[P2P] download range error:', err);
            });
        } catch {
            // ignore
        }
    } catch (err: any) {
        const msg = err?.message || String(err);
        recordCoreError(safeName, msg);
    }

    return {
        ...info,
        syncing: activeDownloads.has(safeName),
        alreadySyncing: false,
    };
}

export async function stopSyncCore(name: string) {
    const safeName = typeof name === 'string' ? name.trim() : '';
    const range = activeDownloads.get(safeName);
    if (range) {
        try {
            range.destroy();
        } catch {
            // ignore
        }
        activeDownloads.delete(safeName);
    }

    const core = cores.get(safeName);
    if (core) {
        try {
            if (typeof core.setActive === 'function') {
                core.setActive(false);
            }
        } catch {
            // ignore
        }
    }

    touchCore(safeName);
    await pruneOpenCoresIfNeeded();
    observe('core.sync_stopped', { coreName: safeName, payload: { stopped: !!range } });

    return {
        stopped: !!range,
    };
}

const peerSnapshotForCore = (core: any): P2PCoreSnapshot['peers'] => {
    const peers = Array.isArray(core?.peers) ? core.peers : [];
    return peers.map((peer: any) => ({
        publicKey: peer?.remotePublicKey ? b4a.toString(peer.remotePublicKey, 'hex') : undefined,
        remoteLength: typeof peer?.remoteLength === 'number' ? peer.remoteLength : undefined,
        length: typeof peer?.length === 'number' ? peer.length : undefined,
        byteLength: typeof peer?.byteLength === 'number' ? peer.byteLength : undefined,
    }));
};

export async function getCoreStatus(name: string) {
    const safeName = typeof name === 'string' ? name.trim() : '';
    const core = getCachedCore(safeName);
    if (!core) {
        return {
            ok: false,
            name: safeName,
            error: 'core_not_open',
        };
    }

    await core.ready();
    const entry = await updateRegistryForCore(safeName, core, coreRegistry.get(safeName)?.origin || 'local');
    const peers = peerSnapshotForCore(core);
    const remoteLengths = peers
        .map((peer) => peer.remoteLength)
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const remoteLength = typeof core.remoteContiguousLength === 'number'
        ? core.remoteContiguousLength
        : remoteLengths.length > 0
            ? Math.max(...remoteLengths)
            : undefined;
    const telemetry = (await getObservability()).sampleCore(safeName, {
        localLength: typeof core.contiguousLength === 'number' ? core.contiguousLength : core.length,
        remoteLength,
        syncing: activeDownloads.has(safeName),
        peerCount: peers.length,
        hasError: (coreErrors.get(safeName)?.length || 0) > 0,
    });

    return {
        ok: true,
        name: safeName,
        key: entry.key || b4a.toString(core.key, 'hex'),
        discoveryKey: entry.discoveryKey || b4a.toString(core.discoveryKey, 'hex'),
        origin: entry.origin,
        storagePath: entry.storagePath,
        writable: typeof core.writable === 'boolean' ? core.writable : undefined,
        length: core.length,
        contiguousLength: core.contiguousLength,
        byteLength: typeof core.byteLength === 'number' ? core.byteLength : undefined,
        remoteContiguousLength: core.remoteContiguousLength,
        joinedDiscovery: entry.joinedDiscovery,
        syncing: activeDownloads.has(safeName),
        openedAt: nowIso(entry.openedAt),
        lastAccessedAt: nowIso(entry.lastAccessedAt),
        peerCount: peers.length,
        peers,
        errors: (coreErrors.get(safeName) || []).map((err) => ({
            at: nowIso(err.at),
            peerId: err.peerId,
            message: err.message,
        })),
        telemetry,
    };
}

export async function syncCardCoresFromIndex(options: { indexCoreName?: string; maxCores?: number } = {}) {
    const indexCoreName = typeof options.indexCoreName === 'string' && options.indexCoreName.trim().length > 0
        ? options.indexCoreName.trim()
        : 'card-library';
    const maxCores = typeof options.maxCores === 'number' && options.maxCores > 0
        ? options.maxCores
        : 500;

    const indexCore = cores.get(indexCoreName);
    if (!indexCore) {
        throw new Error(`Index core not open: ${indexCoreName}. Start sync for it first.`);
    }

    const records = await readCore(indexCoreName);
    const discovered = new Map<string, string>();
    let missingKey = 0;

    for (const raw of records) {
        if (!raw || typeof raw !== 'string') continue;
        try {
            const parsed = JSON.parse(raw);
            if (!parsed || parsed.type !== 'card-index') continue;
            const coreName = typeof parsed.coreName === 'string' && parsed.coreName.trim().length > 0
                ? parsed.coreName.trim()
                : typeof parsed.cardId === 'string' && parsed.cardId.trim().length > 0
                    ? parsed.cardId.trim()
                    : '';
            const coreKey = typeof parsed.coreKey === 'string' && parsed.coreKey.trim().length > 0
                ? parsed.coreKey.trim()
                : '';

            if (!coreName) continue;
            if (!coreKey) {
                missingKey += 1;
                continue;
            }
            if (!discovered.has(coreName)) {
                discovered.set(coreName, coreKey);
            }
        } catch {
            // ignore
        }
    }

    let started = 0;
    let alreadySyncing = 0;
    const errors: string[] = [];
    let requested = 0;

    for (const [coreName, coreKey] of discovered.entries()) {
        if (requested >= maxCores) break;
        requested += 1;
        try {
            const res: any = await startSyncCoreByKey(coreName, coreKey);
            if (res && res.alreadySyncing) {
                alreadySyncing += 1;
            } else {
                started += 1;
            }
        } catch (err: any) {
            errors.push(`${coreName}: ${err?.message || String(err)}`);
        }
    }

    return {
        indexCoreName,
        totalIndexRecords: Array.isArray(records) ? records.length : 0,
        discovered: discovered.size,
        requested,
        started,
        alreadySyncing,
        missingKey,
        errors,
    };
}

export async function appendToCore(name: string, data: string) {
    let core = getCachedCore(name);
    if (!core) {
        const info = await createCore(name);
        core = getCachedCore(name);
        if (!core) {
            throw new Error(`Core ${name} not found after create (key=${info?.key})`);
        }
    }

    beginCoreUse(name);
    try {
        await core.append(data);
    } catch (err: any) {
        const code = err?.code || err?.errno;
        const msg = err?.message || String(err);
        recordCoreError(name, msg);
        throw new Error(`[appendToCore] Failed (core=${name}, storageDir=${storageDir}, code=${code}): ${msg}`);
    } finally {
        endCoreUse(name);
    }

    // Every native Card Library append is durably spooled for Overwind. The
    // Hypercore append remains origin truth; queued is not reported as replicated.
    if (name === 'card-library' && typeof data === 'string' && data.trim()) {
        try {
            const parsed = JSON.parse(data);
            const appendKind = classifyCardLibraryAppend(parsed);
            if (appendKind === 'card' || appendKind === 'tombstone') captureDevProtoCardAppend({
                storageDir,
                coreName: name,
                coreKey: core?.key ? b4a.toString(core.key, 'hex') : undefined,
                coreLength: core.length,
                data,
            });
        } catch (err: any) {
            try {
                recordDevProtoOverwindRepair({
                    storageDir,
                    sourceFingerprint: `${name}:${core.length}`,
                    reason: 'hypercore_append_without_overwind_outbox',
                    detail: err?.message || String(err),
                });
            } catch {
                // The primary failure remains visible in the Electron log.
            }
            console.error('[OverwindOrigin] Card append requires repair:', err?.message || String(err));
        }
    }

    // Project card-library index updates into local persistence.
    // This runs at the Hypercore append layer so pipeline/recovery writes are captured.
    try {
        if (name === 'card-library' && typeof data === 'string' && data.trim().length > 0) {
            let parsed: any = null;
            try {
                parsed = JSON.parse(data);
            } catch {
                parsed = null;
            }

            if (parsed && ['card','tombstone'].includes(classifyCardLibraryAppend(parsed))) {
                const id = String(parsed.cardId || parsed.id || parsed.coreName || '').trim();
                if (id) {
                    await upsertAtlasCardFromIndex(parsed).catch(() => undefined);
                    const deleted = parsed.deleted === true || parsed.isDeleted === true || parsed.status === 'deleted';
                    if (deleted) {
                        await emitCardDeleted({
                            id,
                            deletedAt: parsed.deletedAt || new Date().toISOString(),
                        } as any);
                    } else {
                        const metadata = buildCardIndexProjectionMetadata(parsed, id);
                        await emitCardEvent('CARD_CREATED', {
                            id,
                            type: typeof parsed.cardType === 'string' ? parsed.cardType : 'standard',
                            mediaKind:
                                typeof parsed.mediaKind === 'string'
                                    ? parsed.mediaKind
                                    : typeof (metadata as any)?.mediaKind === 'string'
                                        ? (metadata as any).mediaKind
                                        : undefined,
                            name:
                                typeof parsed.name === 'string'
                                    ? parsed.name
                                    : typeof (metadata as any)?.name === 'string'
                                        ? (metadata as any).name
                                        : undefined,
                            tier: typeof parsed.tier === 'number' ? parsed.tier : undefined,
                            hellweekRunId: typeof parsed.runId === 'string' ? parsed.runId : undefined,
                            parentId:
                                typeof parsed.parentCardId === 'string'
                                    ? parsed.parentCardId
                                    : typeof (metadata as any)?.parentCardId === 'string'
                                        ? (metadata as any).parentCardId
                                        : undefined,
                            createdAt:
                                typeof parsed.createdAt === 'string'
                                    ? parsed.createdAt
                                    : typeof (metadata as any)?.createdAt === 'string'
                                        ? (metadata as any).createdAt
                                        : new Date().toISOString(),
                            metadata,
                        } as any);
                    }
                }
            }
        }
    } catch {
        // ignore
    }

    // Project wiki records into the local persistence graph from the same append layer.
    try {
        const wikiProjectionEvent = normalizeWikiAppendProjectionEvent(name, data);
        if (wikiProjectionEvent) {
            const persistence = getPersistence();
            if (persistence && persistence.isReady()) {
                await persistence.applyEvent(wikiProjectionEvent);
            }
        }
    } catch {
        // ignore
    }

    const nextLength = core.length;
    await updateRegistryForCore(name, core, coreRegistry.get(name)?.origin || 'local');
    observe('core.progress', {
        coreName: name,
        payload: { localLength: nextLength, contiguousLength: core.contiguousLength, operation: 'append' },
    });
    await pruneOpenCoresIfNeeded();

    return { length: nextLength };
}

const getCorePath = (name: string): string => {
    return getSafeCorePath(name);
};

const coreExistsOnDisk = (name: string): boolean => {
    try {
        return fs.existsSync(getCorePath(name));
    } catch {
        return false;
    }
};

export async function getCoreLength(name: string) {
    let core = getCachedCore(name);
    if (!core) {
        if (!coreExistsOnDisk(name)) return 0;
        const info = await createCore(name);
        core = getCachedCore(name);
        if (!core) {
            throw new Error(`Core ${name} not found after create (key=${info?.key})`);
        }
    }
    beginCoreUse(name);
    try {
        return core.length;
    } finally {
        endCoreUse(name);
        await pruneOpenCoresIfNeeded();
    }
}

export async function readCore(name: string, options: { start?: number; end?: number; reverse?: boolean; limit?: number } = {}) {
    let core = getCachedCore(name);
    if (!core) {
        if (!coreExistsOnDisk(name)) return [];
        // Lazily open or create the core using the same path and swarm wiring as createCore.
        const info = await createCore(name);
        core = getCachedCore(name);
        if (!core) {
            throw new Error(`Core ${name} not found after create (key=${info?.key})`);
        }
    }

    beginCoreUse(name);
    const length = core.length;
    let { start, end } = options;
    const { reverse, limit } = options;

    // If limit is provided but no end, calculate end
    if (limit !== undefined && end === undefined) {
        if (reverse) {
            // Reading backwards
            // If start is not provided, start from end (length)
            const from = start !== undefined ? start : length;
            const to = Math.max(0, from - limit);
            start = to;
            end = from;
        } else {
            // Reading forwards
            const from = start !== undefined ? start : 0;
            end = from + limit;
            start = from;
        }
    }

    const stream = core.createReadStream({
        start,
        end,
        reverse
    });

    try {
        const entries: string[] = [];
        for await (const block of stream) {
            entries.push(b4a.toString(block));
        }

        return entries;
    } finally {
        endCoreUse(name);
        await pruneOpenCoresIfNeeded();
    }
}

export async function listCores(): Promise<P2PCoreSnapshot[]> {
    const names = new Set<string>([...coreRegistry.keys(), ...cores.keys()]);
    const snapshots: P2PCoreSnapshot[] = [];
    for (const name of names) {
        const snapshot = await getCoreStatus(name);
        if (snapshot && snapshot.ok === true) {
            snapshots.push(snapshot as P2PCoreSnapshot);
        }
    }
    snapshots.sort((a, b) => a.name.localeCompare(b.name));
    return snapshots;
}

export async function getP2PStats(): Promise<P2PStatsSnapshot> {
    const nodeDirectory = await getP2PNodeDirectorySnapshot();
    const directoryByNodeId = new Map(nodeDirectory.nodes.map((node) => [node.nodeId, node]));
    const connectivity = connectivitySupervisor
        ? connectivitySupervisor.snapshot({
            activeConnections: swarm?.connections?.size || 0,
            connecting: swarm?.connecting || 0,
            joinedTopics: joinedTopics.size,
            openCores: cores.size,
            activeDownloads: activeDownloads.size,
            presenceChannels: activePresenceChannels.size + activeTransferChannels.size,
        })
        : new P2PConnectivitySupervisor(resolveP2PConnectivityProfile(getP2PConfig()), { onReconnect: async () => false })
            .snapshot({ joinedTopics: joinedTopics.size, openCores: cores.size, activeDownloads: activeDownloads.size, presenceChannels: activePresenceChannels.size + activeTransferChannels.size });
    const observabilityStore = await getObservability();
    const observability = observabilityStore.snapshot();
    if (!swarm) {
        return {
            peers: 0,
            publicKey: undefined,
            config: getP2PConfig(),
            peerList: [],
            topics: [],
            cores: [],
            io: { bytesRead: 0, bytesWritten: 0 },
            nodeDirectory,
            connectivity,
            observability,
        };
    }

    // Try to get key from card-library core if available
    let publicKey: string | undefined;
    const core = getCachedCore(CARD_LIBRARY_CORE_NAME);
    if (core) {
        await core.ready();
        publicKey = b4a.toString(core.key, 'hex');
    }

    for (const peer of peerTelemetry.values()) {
        refreshPeerBytes(peer);
    }

    const peerList = Array.from(peerTelemetry.values())
        .map((peer) => {
            const node = peer.nodeId ? directoryByNodeId.get(peer.nodeId) : undefined;
            const telemetry = observabilityStore.samplePeer(peer.id, {
                bytesRead: peer.bytesRead,
                bytesWritten: peer.bytesWritten,
            });
            return {
                id: peer.id,
                nodeId: peer.nodeId,
                displayName: node?.displayName,
                trust: node?.trust,
                availability: node?.availability,
                publicKey: peer.publicKey,
                topics: Array.from(peer.topics),
                connectedAt: nowIso(peer.connectedAt),
                disconnectedAt: peer.disconnectedAt ? nowIso(peer.disconnectedAt) : undefined,
                bytesRead: peer.bytesRead,
                bytesWritten: peer.bytesWritten,
                errors: peer.errors,
                telemetry,
            };
        })
        .sort((a, b) => b.connectedAt.localeCompare(a.connectedAt))
        .slice(0, 50);

    const io = peerList.reduce(
        (acc, peer) => ({
            bytesRead: acc.bytesRead + peer.bytesRead,
            bytesWritten: acc.bytesWritten + peer.bytesWritten,
        }),
        { bytesRead: 0, bytesWritten: 0 },
    );

    return {
        peers: swarm.connections?.size || 0,
        publicKey,
        config: getP2PConfig(),
        peerList,
        topics: Array.from(topicRegistry.values()).map((topic) => ({
            discoveryKey: topic.discoveryKey,
            coreName: topic.coreName,
            joinedAt: nowIso(topic.joinedAt),
            origin: topic.origin,
        })),
        cores: await listCores(),
        io,
        nodeDirectory,
        connectivity,
        observability: observabilityStore.snapshot(),
    };
}
