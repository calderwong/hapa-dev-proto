import {
  appendToCore,
  createCore,
  getCoreStatus,
  getP2PStats,
  getStorageDir,
  openCoreByKey,
  readCore,
  startSyncCoreByKey,
  stopSyncCore,
} from './p2p';
import {
  importP2PSelectionWithDeps,
  P2P_TRANSFER_SCHEMA,
  type P2PExportSelectionParams,
  type P2PImportSelectionOptions,
  type P2PImportSelectionResult,
  type P2PTransferItem,
  type P2PTransferItemType,
  type P2PTransferPayload,
} from './p2p-transfer-policy';

export {
  importP2PSelectionWithDeps,
  P2P_TRANSFER_ITEM_TYPES,
  P2P_TRANSFER_SCHEMA,
  validateP2PTransferPayload,
} from './p2p-transfer-policy';

export type {
  P2PExportSelectionParams,
  P2PImportSelectionOptions,
  P2PImportSelectionResult,
  P2PTransferItem,
  P2PTransferItemType,
  P2PTransferPayload,
  P2PTransferProgressEvent,
  P2PTransferRuntimeDeps,
} from './p2p-transfer-policy';

const CARD_LIBRARY_CORE_NAME = 'card-library';
const CARD_SETS_CORE_NAME = 'card-sets';

const uniqueStrings = (values: unknown): string[] => {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .map((value) => String(value || '').trim())
        .filter(Boolean),
    ),
  );
};

const parseJsonRecord = (raw: string): any | null => {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

const getCardIdFromIndex = (entry: any): string => {
  return String(entry?.cardId || entry?.id || entry?.coreName || '').trim();
};

const getCoreNameFromIndex = (entry: any, fallbackId: string): string => {
  return String(entry?.coreName || entry?.cardId || fallbackId || '').trim();
};

const getCoreKeyFromIndex = (entry: any): string => {
  return String(
    entry?.coreKey ||
      entry?.hypercoreKey ||
      entry?.core?.key ||
      entry?.key ||
      '',
  ).trim();
};

const getDiscoveryKeyFromIndex = (entry: any): string => {
  return String(
    entry?.coreDiscoveryKey ||
      entry?.discoveryKey ||
      entry?.core?.discoveryKey ||
      '',
  ).trim();
};

const getSetRecordId = (record: any): string => {
  return String(record?.setId || record?.mergedSetId || record?.cardId || record?.id || '').trim();
};

const getCardIdsFromSetRecord = (record: any): string[] => {
  const ids = new Set<string>();
  if (Array.isArray(record?.cardIds)) {
    for (const cardId of record.cardIds) {
      const id = String(cardId || '').trim();
      if (id) ids.add(id);
    }
  }
  if (Array.isArray(record?.containedCards)) {
    for (const item of record.containedCards) {
      const id = String(item?.cardId || '').trim();
      if (id) ids.add(id);
    }
  }
  return Array.from(ids);
};

const getSourceSetIds = (record: any): string[] => {
  if (!Array.isArray(record?.sourceSetIds)) return [];
  return record.sourceSetIds.map((id: unknown) => String(id || '').trim()).filter(Boolean);
};

const readLatestCardIndex = async (): Promise<Map<string, any>> => {
  await createCore(CARD_LIBRARY_CORE_NAME);
  const records = await readCore(CARD_LIBRARY_CORE_NAME);
  const latest = new Map<string, any>();

  for (const raw of records) {
    const parsed = parseJsonRecord(raw);
    if (!parsed) continue;

    const recordType = typeof parsed.type === 'string' ? parsed.type.trim() : '';
    if (recordType && recordType !== 'card-index') continue;

    const cardId = getCardIdFromIndex(parsed);
    if (!cardId) continue;
    latest.set(cardId, parsed);
  }

  return latest;
};

const readSetRecords = async (): Promise<Map<string, any>> => {
  const setRecords = new Map<string, any>();
  try {
    await createCore(CARD_SETS_CORE_NAME);
    const records = await readCore(CARD_SETS_CORE_NAME);
    for (const raw of records) {
      const parsed = parseJsonRecord(raw);
      if (!parsed) continue;
      if (parsed.type !== 'card-set' && parsed.type !== 'merged-set' && !parsed.setId && !parsed.mergedSetId) {
        continue;
      }
      const setId = getSetRecordId(parsed);
      if (setId) setRecords.set(setId, parsed);
    }
  } catch {
    // Set transfer can still proceed with card-library Set Card entries.
  }
  return setRecords;
};

const resolveCoreInfo = async (entry: any, fallbackId: string) => {
  const coreName = getCoreNameFromIndex(entry, fallbackId);
  let coreKey = getCoreKeyFromIndex(entry);
  let coreDiscoveryKey = getDiscoveryKeyFromIndex(entry);

  if (!coreName) {
    return { coreName: '', coreKey: '', coreDiscoveryKey: '' };
  }

  if (!coreKey || !coreDiscoveryKey) {
    const existingStatus = await getCoreStatus(coreName).catch(() => null);
    if (existingStatus?.ok && existingStatus.key) coreKey = coreKey || existingStatus.key;
    if (existingStatus?.ok && existingStatus.discoveryKey) coreDiscoveryKey = coreDiscoveryKey || existingStatus.discoveryKey;
  }

  if (!coreKey || !coreDiscoveryKey) {
    try {
      const info = await createCore(coreName);
      coreKey = coreKey || info.key;
      coreDiscoveryKey = coreDiscoveryKey || info.discoveryKey;
    } catch {
      // Missing keys are reported by the caller.
    }
  }

  return { coreName, coreKey, coreDiscoveryKey };
};

export async function exportP2PSelection(params: P2PExportSelectionParams = {}): Promise<P2PTransferPayload> {
  const includeSetMembers = params.includeSetMembers !== false;
  const selectedCardIds = new Set(uniqueStrings(params.cardIds));
  const requestedSetIds = uniqueStrings(params.setIds);
  const latestIndex = await readLatestCardIndex();
  const setRecordsById = await readSetRecords();
  const selectedSetRecords = new Map<string, any>();

  const resolveSet = (setId: string, visited: Set<string>): void => {
    if (!setId || visited.has(setId)) return;
    visited.add(setId);

    const record = setRecordsById.get(setId);
    if (record) {
      selectedSetRecords.set(setId, record);
      if (includeSetMembers) {
        for (const cardId of getCardIdsFromSetRecord(record)) selectedCardIds.add(cardId);
        for (const sourceSetId of getSourceSetIds(record)) resolveSet(sourceSetId, visited);
      }
    }

    selectedCardIds.add(setId);
  };

  for (const setId of requestedSetIds) {
    resolveSet(setId, new Set<string>());
  }

  const items: P2PTransferItem[] = [];
  const missingKeys: Array<{ id: string; coreName: string; reason: string }> = [];

  if (params.includeLibrary) {
    const libraryInfo = await createCore(CARD_LIBRARY_CORE_NAME);
    items.push({
      type: 'library',
      id: CARD_LIBRARY_CORE_NAME,
      coreName: CARD_LIBRARY_CORE_NAME,
      coreKey: libraryInfo.key,
      coreDiscoveryKey: libraryInfo.discoveryKey,
    });
  }

  for (const cardId of selectedCardIds) {
    const entry = latestIndex.get(cardId);
    if (!entry) {
      missingKeys.push({ id: cardId, coreName: cardId, reason: 'card_index_entry_not_found' });
      continue;
    }

    const { coreName, coreKey, coreDiscoveryKey } = await resolveCoreInfo(entry, cardId);
    if (!coreName || !coreKey) {
      missingKeys.push({ id: cardId, coreName: coreName || cardId, reason: 'core_key_not_found' });
      continue;
    }

    const type: P2PTransferItemType = entry.cardType === 'set' || requestedSetIds.includes(cardId) ? 'set' : 'card';
    const status = await getCoreStatus(coreName).catch(() => null);
    items.push({
      type,
      id: cardId,
      coreName,
      coreKey,
      coreDiscoveryKey,
      contentLength: status?.ok ? status.length : undefined,
      contentByteLength: status?.ok ? status.byteLength : undefined,
      indexEntry: {
        ...entry,
        type: 'card-index',
        cardId,
        coreName,
        coreKey,
        coreDiscoveryKey,
      },
    });
  }

  const cardLibraryStatus = await getCoreStatus(CARD_LIBRARY_CORE_NAME).catch(() => null);
  const p2pStats = await getP2PStats().catch(() => null);

  return {
    schema: P2P_TRANSFER_SCHEMA,
    createdAt: new Date().toISOString(),
    source: {
      storageDir: getStorageDir(),
      cardLibraryKey: cardLibraryStatus?.ok ? cardLibraryStatus.key : undefined,
      cardLibraryDiscoveryKey: cardLibraryStatus?.ok ? cardLibraryStatus.discoveryKey : undefined,
      peerCount: p2pStats?.peers,
    },
    items,
    setRecords: Array.from(selectedSetRecords.values()),
    summary: {
      cards: items.filter((item) => item.type === 'card').length,
      sets: items.filter((item) => item.type === 'set').length,
      libraries: items.filter((item) => item.type === 'library').length,
      formations: items.filter((item) => item.type === 'formation').length,
      decks: items.filter((item) => item.type === 'deck').length,
      missingKeys,
    },
  };
}

export async function importP2PSelection(
  payload: P2PTransferPayload,
  options: P2PImportSelectionOptions = {},
): Promise<P2PImportSelectionResult> {
  return importP2PSelectionWithDeps(payload, options, {
    createCore,
    appendToCore,
    openCoreByKey,
    startSyncCoreByKey,
    stopSyncCore,
    now: () => new Date().toISOString(),
  });
}
