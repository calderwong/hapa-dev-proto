export const P2P_TRANSFER_SCHEMA = 'hapa.p2p.transfer.v1';

export type P2PTransferItemType = 'card' | 'set' | 'library' | 'formation' | 'deck';
export const P2P_TRANSFER_ITEM_TYPES: ReadonlySet<P2PTransferItemType> = new Set(['card', 'set', 'library', 'formation', 'deck']);

type UnknownRecord = Record<string, unknown>;

export type P2PTransferItem = {
  type: P2PTransferItemType;
  id: string;
  coreName: string;
  coreKey: string;
  coreDiscoveryKey?: string;
  contentLength?: number;
  contentByteLength?: number;
  indexEntry?: UnknownRecord;
};

export type P2PTransferPayload = {
  schema: typeof P2P_TRANSFER_SCHEMA;
  createdAt: string;
  source: {
    storageDir: string;
    cardLibraryKey?: string;
    cardLibraryDiscoveryKey?: string;
    peerCount?: number;
  };
  items: P2PTransferItem[];
  setRecords: unknown[];
  summary: {
    cards: number;
    sets: number;
    libraries: number;
    formations?: number;
    decks?: number;
    missingKeys: Array<{ id: string; coreName: string; reason: string }>;
  };
};

export type P2PExportSelectionParams = {
  cardIds?: string[];
  setIds?: string[];
  includeLibrary?: boolean;
  includeSetMembers?: boolean;
};

export type P2PImportSelectionOptions = {
  appendIndexEntries?: boolean;
  startSync?: boolean;
  renameConflicts?: boolean;
  dedupeItems?: boolean;
  signal?: AbortSignal | { aborted?: boolean };
  onProgress?: (event: P2PTransferProgressEvent) => void | Promise<void>;
};

export type P2PTransferProgressEvent = {
  phase: 'validate' | 'open' | 'imported' | 'append-index' | 'append-set' | 'duplicate' | 'error' | 'cleanup' | 'cancelled' | 'done';
  id?: string;
  coreName?: string;
  index?: number;
  total?: number;
  message?: string;
};

export type P2PImportSelectionResult = {
  ok: boolean;
  imported: Array<{
    id: string;
    type: P2PTransferItemType;
    coreName: string;
    originalCoreName: string;
    coreKey: string;
    coreDiscoveryKey?: string;
    renamed: boolean;
    syncing: boolean;
  }>;
  importedSetRecords: string[];
  errors: Array<{ id: string; coreName?: string; error: string }>;
  skippedDuplicates: Array<{ id: string; coreName: string; duplicateOf: string }>;
  cleanup: {
    stoppedSyncCores: string[];
    errors: Array<{ coreName: string; error: string }>;
  };
  cancelled: boolean;
  summary: {
    requestedItems: number;
    importedItems: number;
    importedSetRecords: number;
    errors: number;
    skippedDuplicates: number;
    stoppedSyncCores: number;
    cancelled: boolean;
  };
};

export type P2PTransferRuntimeDeps = {
  createCore: (name: string) => Promise<unknown>;
  appendToCore: (name: string, data: string) => Promise<unknown>;
  openCoreByKey: (
    name: string,
    keyHex: string,
    options?: { joinDiscovery?: boolean; origin?: 'local' | 'remote' | 'discovery-only' },
  ) => Promise<{ discoveryKey?: string; syncing?: boolean }>;
  startSyncCoreByKey: (name: string, keyHex: string) => Promise<{ discoveryKey?: string; syncing?: boolean }>;
  stopSyncCore: (name: string) => Promise<unknown>;
  now: () => string;
};

const CARD_LIBRARY_CORE_NAME = 'card-library';
const CARD_SETS_CORE_NAME = 'card-sets';

const isValidTransferHexKey = (value: unknown): boolean =>
  typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value.trim());

const asRecord = (value: unknown): UnknownRecord | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as UnknownRecord;
};

const getRecordString = (record: unknown, keys: string[]): string => {
  const obj = asRecord(record);
  if (!obj) return '';
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
};

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  return String(error);
};

const getTransferItemIdentity = (item: P2PTransferItem): string => [
  item.type || 'unknown',
  item.id || '',
  item.coreName || '',
  item.coreKey || '',
].join(':');

const emitTransferProgress = async (
  options: P2PImportSelectionOptions,
  event: P2PTransferProgressEvent,
): Promise<void> => {
  if (typeof options.onProgress !== 'function') return;
  await options.onProgress(event);
};

const isTransferCancelled = (options: P2PImportSelectionOptions): boolean => options.signal?.aborted === true;

const getSetRecordId = (record: unknown): string => getRecordString(record, ['setId', 'mergedSetId', 'cardId', 'id']);

const conflictNameForItem = (item: P2PTransferItem): string => {
  const id = String(item.id || item.coreName || item.type || 'core').replace(/[^a-z0-9_.-]+/gi, '-').slice(0, 80);
  return `${id || item.type}-remote-${item.coreKey.slice(0, 12)}`;
};

const importCoreItem = async (
  item: P2PTransferItem,
  options: P2PImportSelectionOptions,
  deps: P2PTransferRuntimeDeps,
): Promise<{ openedName: string; info: { discoveryKey?: string; syncing?: boolean }; renamed: boolean }> => {
  const requestedName =
    item.type === 'library' && item.coreName === CARD_LIBRARY_CORE_NAME
      ? conflictNameForItem(item)
      : item.coreName;

  const open = async (name: string) => {
    if (options.startSync === false) {
      return deps.openCoreByKey(name, item.coreKey, { joinDiscovery: true, origin: 'remote' });
    }
    return deps.startSyncCoreByKey(name, item.coreKey);
  };

  try {
    return { openedName: requestedName, info: await open(requestedName), renamed: requestedName !== item.coreName };
  } catch (err: unknown) {
    const canRename = options.renameConflicts !== false && /different key/i.test(getErrorMessage(err));
    if (!canRename) throw err;

    const renamed = conflictNameForItem(item);
    return { openedName: renamed, info: await open(renamed), renamed: true };
  }
};

const validateP2PTransferItem = (
  value: unknown,
  index: number,
): { item: P2PTransferItem | null; errors: Array<{ id: string; coreName?: string; error: string }> } => {
  const errors: Array<{ id: string; coreName?: string; error: string }> = [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { item: null, errors: [{ id: `item-${index}`, error: 'item_must_be_object' }] };
  }

  const item = value as Partial<P2PTransferItem>;
  const id = String(item.id || item.coreName || `item-${index}`).trim();
  const coreName = String(item.coreName || '').trim();
  const coreKey = String(item.coreKey || '').trim().toLowerCase();
  const coreDiscoveryKey = item.coreDiscoveryKey ? String(item.coreDiscoveryKey).trim().toLowerCase() : undefined;
  const contentLength = item.contentLength === undefined ? undefined : Number(item.contentLength);
  const contentByteLength = item.contentByteLength === undefined ? undefined : Number(item.contentByteLength);
  const type = String(item.type || '').trim() as P2PTransferItemType;

  if (!P2P_TRANSFER_ITEM_TYPES.has(type)) {
    errors.push({ id, coreName, error: 'invalid_item_type' });
  }
  if (!id) {
    errors.push({ id: `item-${index}`, coreName, error: 'missing_id' });
  }
  if (!coreName) {
    errors.push({ id, error: 'missing_core_name' });
  }
  if (!isValidTransferHexKey(coreKey)) {
    errors.push({ id, coreName, error: 'invalid_core_key' });
  }
  if (coreDiscoveryKey && !isValidTransferHexKey(coreDiscoveryKey)) {
    errors.push({ id, coreName, error: 'invalid_discovery_key' });
  }
  if (contentLength !== undefined && (!Number.isSafeInteger(contentLength) || contentLength < 0)) errors.push({ id, coreName, error: 'invalid_content_length' });
  if (contentByteLength !== undefined && (!Number.isSafeInteger(contentByteLength) || contentByteLength < 0)) errors.push({ id, coreName, error: 'invalid_content_byte_length' });

  if (errors.length > 0) {
    return { item: null, errors };
  }

  return {
    item: {
      type,
      id,
      coreName,
      coreKey,
      coreDiscoveryKey,
      contentLength,
      contentByteLength,
      indexEntry: asRecord(item.indexEntry) || undefined,
    },
    errors,
  };
};

export function validateP2PTransferPayload(payload: unknown): {
  ok: boolean;
  errors: Array<{ id: string; coreName?: string; error: string }>;
  itemCount: number;
} {
  const errors: Array<{ id: string; coreName?: string; error: string }> = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, errors: [{ id: 'payload', error: 'payload_must_be_object' }], itemCount: 0 };
  }

  const candidate = payload as Partial<P2PTransferPayload>;
  if (candidate.schema !== P2P_TRANSFER_SCHEMA) {
    errors.push({ id: 'payload', error: 'invalid_schema' });
  }
  if (!Array.isArray(candidate.items)) {
    errors.push({ id: 'payload', error: 'items_must_be_array' });
  }
  if (candidate.setRecords !== undefined && !Array.isArray(candidate.setRecords)) {
    errors.push({ id: 'payload', error: 'set_records_must_be_array' });
  }

  if (Array.isArray(candidate.items)) {
    candidate.items.forEach((item, index) => {
      errors.push(...validateP2PTransferItem(item, index).errors);
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    itemCount: Array.isArray(candidate.items) ? candidate.items.length : 0,
  };
}

export async function importP2PSelectionWithDeps(
  payload: P2PTransferPayload,
  options: P2PImportSelectionOptions = {},
  deps: P2PTransferRuntimeDeps,
): Promise<P2PImportSelectionResult> {
  if (!payload || payload.schema !== P2P_TRANSFER_SCHEMA || !Array.isArray(payload.items)) {
    throw new Error('Invalid P2P transfer payload');
  }

  await emitTransferProgress(options, { phase: 'validate', total: payload.items.length });
  await deps.createCore(CARD_LIBRARY_CORE_NAME);

  const imported: P2PImportSelectionResult['imported'] = [];
  const errors: Array<{ id: string; coreName?: string; error: string }> = [];
  const skippedDuplicates: Array<{ id: string; coreName: string; duplicateOf: string }> = [];
  const appendIndexEntries = options.appendIndexEntries !== false;
  const seenItems = new Map<string, string>();
  const openedSyncCoreNames: string[] = [];
  let cancelled = isTransferCancelled(options);

  const cleanup = {
    stoppedSyncCores: [] as string[],
    errors: [] as Array<{ coreName: string; error: string }>,
  };

  const cleanupImportedSyncs = async (): Promise<void> => {
    const uniqueNames = Array.from(new Set(openedSyncCoreNames));
    for (const coreName of uniqueNames) {
      await emitTransferProgress(options, { phase: 'cleanup', coreName });
      try {
        await deps.stopSyncCore(coreName);
        cleanup.stoppedSyncCores.push(coreName);
      } catch (err: unknown) {
        cleanup.errors.push({ coreName, error: getErrorMessage(err) });
      }
    }
  };

  for (let index = 0; index < payload.items.length; index += 1) {
    if (isTransferCancelled(options)) {
      cancelled = true;
      break;
    }

    const validation = validateP2PTransferItem(payload.items[index], index);
    if (!validation.item) {
      errors.push(...validation.errors);
      for (const error of validation.errors) {
        await emitTransferProgress(options, { phase: 'error', id: error.id, coreName: error.coreName, index, total: payload.items.length, message: error.error });
      }
      continue;
    }

    const item = validation.item;
    const identity = getTransferItemIdentity(item);
    if (options.dedupeItems !== false && seenItems.has(identity)) {
      const duplicateOf = seenItems.get(identity) || item.id;
      skippedDuplicates.push({ id: item.id, coreName: item.coreName, duplicateOf });
      await emitTransferProgress(options, { phase: 'duplicate', id: item.id, coreName: item.coreName, index, total: payload.items.length });
      continue;
    }
    seenItems.set(identity, item.id);

    try {
      await emitTransferProgress(options, { phase: 'open', id: item.id, coreName: item.coreName, index, total: payload.items.length });
      const opened = await importCoreItem(item, options, deps);
      imported.push({
        id: item.id,
        type: item.type,
        coreName: opened.openedName,
        originalCoreName: item.coreName,
        coreKey: item.coreKey,
        coreDiscoveryKey: opened.info?.discoveryKey || item.coreDiscoveryKey,
        renamed: opened.renamed,
        syncing: opened.info?.syncing === true,
      });
      if (opened.info?.syncing === true) {
        openedSyncCoreNames.push(opened.openedName);
      }
      await emitTransferProgress(options, { phase: 'imported', id: item.id, coreName: opened.openedName, index, total: payload.items.length });

      if (appendIndexEntries && item.type !== 'library' && item.indexEntry) {
        const indexEntry = {
          ...item.indexEntry,
          type: 'card-index',
          cardId: item.indexEntry.cardId || item.id,
          coreName: opened.openedName,
          coreKey: item.coreKey,
          coreDiscoveryKey: opened.info?.discoveryKey || item.coreDiscoveryKey,
          importedAt: deps.now(),
          importedFrom: payload.source,
        };
        await deps.appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(indexEntry));
        await emitTransferProgress(options, { phase: 'append-index', id: item.id, coreName: opened.openedName, index, total: payload.items.length });
      }
    } catch (err: unknown) {
      const error = {
        id: String(item.id || item.coreName),
        coreName: item.coreName,
        error: getErrorMessage(err),
      };
      errors.push(error);
      await emitTransferProgress(options, { phase: 'error', id: error.id, coreName: error.coreName, index, total: payload.items.length, message: error.error });
    }
  }

  const importedSetRecords: string[] = [];
  if (!cancelled && Array.isArray(payload.setRecords) && payload.setRecords.length > 0) {
    await deps.createCore(CARD_SETS_CORE_NAME);
    for (const setRecord of payload.setRecords) {
      if (isTransferCancelled(options)) {
        cancelled = true;
        break;
      }
      try {
        const setId = getSetRecordId(setRecord);
        await deps.appendToCore(
          CARD_SETS_CORE_NAME,
          JSON.stringify({
            ...(asRecord(setRecord) || {}),
            importedAt: deps.now(),
            importedFrom: payload.source,
          }),
        );
        if (setId) importedSetRecords.push(setId);
        await emitTransferProgress(options, { phase: 'append-set', id: setId || 'set-record', coreName: CARD_SETS_CORE_NAME });
      } catch (err: unknown) {
        errors.push({
          id: getSetRecordId(setRecord) || 'set-record',
          coreName: CARD_SETS_CORE_NAME,
          error: getErrorMessage(err),
        });
      }
    }
  }

  if (cancelled) {
    await emitTransferProgress(options, { phase: 'cancelled', message: 'Import cancelled; stopping started syncs.' });
    await cleanupImportedSyncs();
  }

  await emitTransferProgress(options, { phase: 'done', total: payload.items.length });

  return {
    ok: !cancelled && errors.length === 0,
    imported,
    importedSetRecords,
    errors,
    skippedDuplicates,
    cleanup,
    cancelled,
    summary: {
      requestedItems: payload.items.length,
      importedItems: imported.length,
      importedSetRecords: importedSetRecords.length,
      errors: errors.length,
      skippedDuplicates: skippedDuplicates.length,
      stoppedSyncCores: cleanup.stoppedSyncCores.length,
      cancelled,
    },
  };
}
