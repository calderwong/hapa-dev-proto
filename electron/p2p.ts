import Hypercore from 'hypercore';
import Hyperswarm from 'hyperswarm';
import * as b4a from 'b4a';
import * as path from 'path';
import * as fs from 'fs';

import { buildCardIndexProjectionMetadata, emitCardDeleted, emitCardEvent } from './persistence';
import { upsertAtlasCardFromIndex } from './atlas';

const cores = new Map<string, any>();
let swarm: any;
let swarmInitialized = false;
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

let storageDir = path.resolve(process.cwd(), 'storage');

const getCachedCore = (name: string): any | null => {
    const core = cores.get(name);
    if (!core) return null;
    if (core.closed === true || core.closing === true) {
        cores.delete(name);
        coreLastAccess.delete(name);
        coreBusyCounts.delete(name);
        return null;
    }
    return core;
};

const touchCore = (name: string): void => {
    coreLastAccess.set(name, Date.now());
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
		swarm.join(core.discoveryKey);
		joinedTopics.add(topicHex);
		// Do not await flush; let discovery happen in background
		swarm.flush().catch((err: any) => console.error('Swarm flush error:', err));
	}
};

export function setStorageDir(nextDir: string, options?: { force?: boolean }) {
    const resolved = path.resolve(nextDir);

    const legacy = path.resolve(process.cwd(), 'storage');
    const legacyCardLibrary = path.join(legacy, 'card-library');
    const nextCardLibrary = path.join(resolved, 'card-library');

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

    swarm = new Hyperswarm();

    swarm.on('connection', (conn: any, info: any) => {
        try {
            const peerKey = (info && info.publicKey)
                ? b4a.toString(info.publicKey, 'hex')
                : undefined;
            const topics = (info && Array.isArray(info.topics))
                ? info.topics.map((t: Buffer) => b4a.toString(t, 'hex'))
                : undefined;

            console.log('P2P connection established', {
                peerPublicKey: peerKey,
                topics,
            });
        } catch {
            // Logging only; ignore errors here
        }

        for (const core of cores.values()) {
            const stream = core.replicate(conn);
            stream.on('error', (err: any) => console.error('Replication error:', err));
        }
    });

    swarmInitialized = true;
    console.log('P2P initialized');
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
        core = new Hypercore(path.join(storageDir, name));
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

	const topicHex = b4a.toString(core.discoveryKey, 'hex');
	joinCoreDiscovery(name, core);

	return {
        key: b4a.toString(core.key, 'hex'),
        discoveryKey: topicHex,
        length: core.length,
    };
}

const isValidHexKey = (value: string): boolean => {
    return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value.trim());
};

export async function openCoreByKey(name: string, keyHex: string, options?: { joinDiscovery?: boolean }) {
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
            core = new Hypercore(path.join(storageDir, safeName), keyBuf);
            cores.set(safeName, core);
            await core.ready();
        } catch (err: any) {
            cores.delete(safeName);
            const msg = err?.message || String(err);
            throw new Error(`[openCoreByKey] Failed (core=${safeName}, storageDir=${storageDir}): ${msg}`);
        }
	}
	touchCore(safeName);

	const topicHex = b4a.toString(core.discoveryKey, 'hex');
	joinCoreDiscovery(safeName, core, { force: options?.joinDiscovery === true });

    return {
        key: b4a.toString(core.key, 'hex'),
        discoveryKey: topicHex,
        length: core.length,
    };
}

export async function startSyncCoreByKey(name: string, keyHex: string) {
	const info = await openCoreByKey(name, keyHex, { joinDiscovery: true });
    const core = getCachedCore(name);
    if (!core) {
        throw new Error(`Core ${name} not found after openCoreByKey`);
    }

    if (activeDownloads.has(name)) {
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

    const range = core.download({ start: 0, end: -1 });
    activeDownloads.set(name, range);
    touchCore(name);

    try {
        range.done().catch((err: any) => console.error('[P2P] download range error:', err));
    } catch {
        // ignore
    }

    return {
        ...info,
        syncing: true,
        alreadySyncing: false,
    };
}

export async function stopSyncCore(name: string) {
    const range = activeDownloads.get(name);
    if (range) {
        try {
            range.destroy();
        } catch {
            // ignore
        }
        activeDownloads.delete(name);
    }

    const core = cores.get(name);
    if (core) {
        try {
            if (typeof core.setActive === 'function') {
                core.setActive(false);
            }
        } catch {
            // ignore
        }
    }

    touchCore(name);
    await pruneOpenCoresIfNeeded();

    return {
        stopped: !!range,
    };
}

export async function getCoreStatus(name: string) {
    const core = cores.get(name);
    if (!core) {
        return {
            ok: false,
            error: 'core_not_open',
        };
    }

    await core.ready();

    return {
        ok: true,
        name,
        key: b4a.toString(core.key, 'hex'),
        discoveryKey: b4a.toString(core.discoveryKey, 'hex'),
        length: core.length,
        contiguousLength: core.contiguousLength,
        remoteContiguousLength: core.remoteContiguousLength,
        syncing: activeDownloads.has(name),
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
        throw new Error(`[appendToCore] Failed (core=${name}, storageDir=${storageDir}, code=${code}): ${msg}`);
    } finally {
        endCoreUse(name);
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

            if (parsed && (parsed.type === 'card-index' || parsed.cardId || parsed.coreName)) {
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

    const nextLength = core.length;
    await pruneOpenCoresIfNeeded();

    return { length: nextLength };
}

const getCorePath = (name: string): string => {
    return path.join(storageDir, name);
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
    let { start, end, reverse, limit } = options;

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

export async function getP2PStats() {
    if (!swarm) return { peers: 0, publicKey: undefined };

    // Try to get key from card-library core if available
    let publicKey: string | undefined;
    const core = cores.get('card-library');
    if (core) {
        publicKey = b4a.toString(core.key, 'hex');
    }

    return {
        peers: swarm.connections.size,
        publicKey
    };
}
