export const DATA_MANAGEMENT_EXPORT_SCHEMA = 'hapa-dev-proto.data-management.browser-storage-export.v1';
export const DATA_MANAGEMENT_CONFIRM_PHRASE = 'CLEAR LOCAL STORAGE';

export type DataManagementStorageScope = 'localStorage' | 'sessionStorage';

export type DataManagementStorageLike = {
    length: number;
    key: (index: number) => string | null;
    getItem: (key: string) => string | null;
    removeItem: (key: string) => void;
};

export type DataManagementStorageRecord = {
    key: string;
    value: string;
    bytes: number;
    preservedOnDefaultClear: boolean;
    preserveReason?: string;
};

export type DataManagementExportPayload = {
    schema: typeof DATA_MANAGEMENT_EXPORT_SCHEMA;
    appId: 'hapa-dev-proto';
    exportedAt: string;
    boundaries: {
        included: string[];
        excluded: string[];
        clearPolicy: string;
    };
    localStorage: DataManagementStorageRecord[];
    sessionStorage: DataManagementStorageRecord[];
    totals: {
        records: number;
        bytes: number;
        secretLikeRecords: number;
    };
};

export type DataManagementClearResult = {
    removed: Array<{ scope: DataManagementStorageScope; key: string }>;
    preserved: Array<{ scope: DataManagementStorageScope; key: string; reason: string }>;
    errors: Array<{ scope: DataManagementStorageScope; key: string; error: string }>;
    removedCount: number;
    preservedCount: number;
    errorCount: number;
};

type StorageBundle = Partial<Record<DataManagementStorageScope, DataManagementStorageLike | null | undefined>>;

const SECRET_LIKE_KEY_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
    { pattern: /api[-_. ]?key/i, reason: 'key resembles an API key setting' },
    { pattern: /token/i, reason: 'key resembles an auth token' },
    { pattern: /secret/i, reason: 'key resembles a secret' },
    { pattern: /password/i, reason: 'key resembles a password' },
    { pattern: /credential/i, reason: 'key resembles credentials' },
    { pattern: /\bauth\b/i, reason: 'key resembles auth state' },
    { pattern: /firebase/i, reason: 'key resembles Firebase/provider config' },
    { pattern: /gemini|openai|xai|openrouter|aimlapi|vertex/i, reason: 'key resembles provider configuration' },
];

const textBytes = (value: string): number => {
    try {
        return new TextEncoder().encode(value).length;
    } catch {
        return value.length;
    }
};

export const getDataManagementSecretLikeReason = (key: string): string | null => {
    for (const { pattern, reason } of SECRET_LIKE_KEY_PATTERNS) {
        if (pattern.test(key)) return reason;
    }
    return null;
};

const listStorageKeys = (storage: DataManagementStorageLike | null | undefined): string[] => {
    if (!storage) return [];
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (typeof key === 'string' && key.length > 0) keys.push(key);
    }
    return Array.from(new Set(keys)).sort((a, b) => a.localeCompare(b));
};

export const collectDataManagementStorageRecords = (
    storage: DataManagementStorageLike | null | undefined,
): DataManagementStorageRecord[] => {
    return listStorageKeys(storage).map((key) => {
        const value = storage?.getItem(key) ?? '';
        const preserveReason = getDataManagementSecretLikeReason(key) || undefined;
        return {
            key,
            value,
            bytes: textBytes(value),
            preservedOnDefaultClear: !!preserveReason,
            preserveReason,
        };
    });
};

export const buildDataManagementExportPayload = (
    stores: StorageBundle,
    options: { now?: Date } = {},
): DataManagementExportPayload => {
    const localRecords = collectDataManagementStorageRecords(stores.localStorage);
    const sessionRecords = collectDataManagementStorageRecords(stores.sessionStorage);
    const allRecords = [...localRecords, ...sessionRecords];

    return {
        schema: DATA_MANAGEMENT_EXPORT_SCHEMA,
        appId: 'hapa-dev-proto',
        exportedAt: (options.now || new Date()).toISOString(),
        boundaries: {
            included: [
                'Browser localStorage key/value records',
                'Browser sessionStorage key/value records',
                'Per-record byte counts and secret-like preservation flags',
            ],
            excluded: [
                'Electron Store provider settings and API keys',
                'SQLite projections and runtime databases',
                'Hypercore/P2P storage directories',
                'Generated media, profile images, model weights, and cache folders',
                'Operating-system keychain or external Hapa node secrets',
            ],
            clearPolicy: 'Clear removes browser storage only. Secret-like keys are preserved unless the operator explicitly includes them.',
        },
        localStorage: localRecords,
        sessionStorage: sessionRecords,
        totals: {
            records: allRecords.length,
            bytes: allRecords.reduce((sum, record) => sum + record.bytes, 0),
            secretLikeRecords: allRecords.filter((record) => record.preservedOnDefaultClear).length,
        },
    };
};

export const createDataManagementExportFilename = (now: Date = new Date()): string => {
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    return `hapa-dev-proto-browser-storage-export-${stamp}.json`;
};

export const clearDataManagementBrowserStorage = (
    stores: StorageBundle,
    options: { includeSecretLikeKeys?: boolean } = {},
): DataManagementClearResult => {
    const includeSecretLikeKeys = options.includeSecretLikeKeys === true;
    const removed: DataManagementClearResult['removed'] = [];
    const preserved: DataManagementClearResult['preserved'] = [];
    const errors: DataManagementClearResult['errors'] = [];

    const clearScope = (scope: DataManagementStorageScope, storage: DataManagementStorageLike | null | undefined) => {
        for (const key of listStorageKeys(storage)) {
            const reason = getDataManagementSecretLikeReason(key);
            if (reason && !includeSecretLikeKeys) {
                preserved.push({ scope, key, reason });
                continue;
            }

            try {
                storage?.removeItem(key);
                removed.push({ scope, key });
            } catch (err) {
                errors.push({
                    scope,
                    key,
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        }
    };

    clearScope('localStorage', stores.localStorage);
    clearScope('sessionStorage', stores.sessionStorage);

    return {
        removed,
        preserved,
        errors,
        removedCount: removed.length,
        preservedCount: preserved.length,
        errorCount: errors.length,
    };
};
