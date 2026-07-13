import * as THREE from 'three';

const MAX_CONCURRENT_TEXTURE_LOADS = 4;

type TextureEntry = {
    texture?: THREE.Texture;
    promise?: Promise<THREE.Texture>;
    refs: number;
};

export type NexusTextureHandle = {
    texture: THREE.Texture;
    release: () => void;
};

const resolvedUrlCache = new Map<string, Promise<string>>();
const textureCache = new Map<string, TextureEntry>();
const loadQueue: Array<() => void> = [];
let activeLoads = 0;

const runQueuedTextureWork = () => {
    if (activeLoads >= MAX_CONCURRENT_TEXTURE_LOADS) return;
    const next = loadQueue.shift();
    if (next) next();
};

const scheduleTextureWork = <T,>(work: () => Promise<T>): Promise<T> => {
    return new Promise((resolve, reject) => {
        const run = () => {
            activeLoads += 1;
            work()
                .then(resolve, reject)
                .finally(() => {
                    activeLoads = Math.max(0, activeLoads - 1);
                    runQueuedTextureWork();
                });
        };

        if (activeLoads < MAX_CONCURRENT_TEXTURE_LOADS) {
            run();
            return;
        }

        loadQueue.push(run);
    });
};

const normalizeLocalThumbnailPath = (value: string): string => {
    const decoded = (() => {
        try {
            return decodeURI(value);
        } catch {
            return value;
        }
    })();

    if (!decoded.startsWith('file://')) return decoded;

    try {
        return decodeURIComponent(new URL(decoded).pathname);
    } catch {
        return decoded.replace(/^file:(\/\/)?/i, '');
    }
};

const guessMimeType = (path: string): string => {
    const lower = path.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    return 'application/octet-stream';
};

const resolveTextureSourceUncached = async (sourceUrl: string): Promise<string> => {
    const raw = String(sourceUrl || '');
    if (!raw) throw new Error('Texture source is empty');
    if (raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('http://') || raw.startsWith('https://')) {
        return raw;
    }

    const api = (typeof window !== 'undefined' ? (window as any).electronAPI : null) as any;
    const isWindowsPath = /^[A-Za-z]:[\\/]/.test(raw);
    const isUncPath = raw.startsWith('\\\\');
    const isUnixPath = raw.startsWith('/');

    if ((raw.startsWith('file://') || isWindowsPath || isUncPath || isUnixPath) && api?.readFileAsBase64) {
        const localPath = normalizeLocalThumbnailPath(raw);
        const result: any = await scheduleTextureWork(() => api.readFileAsBase64(localPath));

        if (typeof result === 'string' && result) {
            return `data:${guessMimeType(localPath)};base64,${result}`;
        }

        if (result?.base64) {
            return `data:${result.mimeType || guessMimeType(localPath)};base64,${result.base64}`;
        }

        throw new Error('No texture bytes available');
    }

    return raw;
};

export const resolveTextureSource = (sourceUrl: string): Promise<string> => {
    const key = String(sourceUrl || '');
    const cached = resolvedUrlCache.get(key);
    if (cached) return cached;

    const promise = resolveTextureSourceUncached(key).catch((error) => {
        resolvedUrlCache.delete(key);
        throw error;
    });
    resolvedUrlCache.set(key, promise);
    return promise;
};

const loadTexture = async (resolvedUrl: string): Promise<THREE.Texture> => {
    const loader = new THREE.TextureLoader();
    return scheduleTextureWork(() => new Promise<THREE.Texture>((resolve, reject) => {
        loader.load(
            resolvedUrl,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                texture.minFilter = THREE.LinearFilter;
                texture.magFilter = THREE.LinearFilter;
                texture.generateMipmaps = false;
                texture.needsUpdate = true;
                resolve(texture);
            },
            undefined,
            reject,
        );
    }));
};

export const acquireNexusTexture = async (resolvedUrl: string): Promise<NexusTextureHandle> => {
    const key = String(resolvedUrl || '');
    if (!key) throw new Error('Texture URL is empty');

    let entry = textureCache.get(key);
    if (!entry) {
        entry = { refs: 0 };
        textureCache.set(key, entry);
    }

    entry.refs += 1;

    try {
        if (!entry.texture) {
            if (!entry.promise) {
                entry.promise = loadTexture(key).then((texture) => {
                    entry!.texture = texture;
                    return texture;
                }).catch((error) => {
                    textureCache.delete(key);
                    throw error;
                });
            }
            await entry.promise;
        }

        return {
            texture: entry.texture!,
            release: () => releaseNexusTexture(key),
        };
    } catch (error) {
        releaseNexusTexture(key);
        throw error;
    }
};

export const releaseNexusTexture = (resolvedUrl: string) => {
    const key = String(resolvedUrl || '');
    const entry = textureCache.get(key);
    if (!entry) return;

    entry.refs = Math.max(0, entry.refs - 1);
    if (entry.refs > 0) return;

    entry.texture?.dispose();
    textureCache.delete(key);
};

export const getNexusTextureCacheStats = () => ({
    resolvedUrls: resolvedUrlCache.size,
    textures: textureCache.size,
    activeLoads,
    queuedLoads: loadQueue.length,
});
