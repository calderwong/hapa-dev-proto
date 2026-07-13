import type { IpcMain } from 'electron';
import type { SqliteAdapter } from './SqliteAdapter.ts';
import type { CardCreatedPayload, CardDeletedPayload, HypercoreEvent } from './persistence-types.ts';

const DEFAULT_CARD_LIBRARY_CORE_NAME = 'card-library';
const CHECKPOINT_KEY = 'card_library_index_last_seq';
const CHUNK_BLOCKS = 500;
const BATCH_EVENTS = 250;

type CardLibraryProjectionEvent =
  | HypercoreEvent<CardCreatedPayload>
  | HypercoreEvent<CardDeletedPayload>;

type ProjectionAdapter = Pick<SqliteAdapter, 'isReady' | 'applyEvents'>;
export type BuildCardIndexProjectionMetadata = (
  entry: unknown,
  fallbackId?: string,
) => Record<string, unknown>;

export interface CardLibraryProjectionDeps {
  getPersistence: () => ProjectionAdapter | null;
  getCoreLength: (name: string) => Promise<number> | number;
  readCore: (
    name: string,
    options?: { start?: number; end?: number; reverse?: boolean; limit?: number },
  ) => Promise<string[]>;
  getPersistenceMetaValue: (key: string) => string | null;
  setPersistenceMetaValue: (key: string, value: string) => void;
  buildCardIndexProjectionMetadata: BuildCardIndexProjectionMetadata;
  coreName?: string;
}

export interface CardLibraryProjectionResult {
  ok: boolean;
  indexed: number;
  totalBlocks: number;
  error?: string;
}

export interface RegisterCardLibraryIndexRebuildHandlerDeps extends CardLibraryProjectionDeps {
  ipcMain: Pick<IpcMain, 'handle'>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const getString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const getNonEmptyString = (...values: unknown[]): string => {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return '';
};

const getMetadataString = (metadata: Record<string, unknown>, key: string): string | undefined => {
  const value = metadata[key];
  return typeof value === 'string' ? value : undefined;
};

const parseCardIndexRecord = (raw: string): Record<string, unknown> | null => {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const buildCardLibraryProjectionEvent = (
  record: Record<string, unknown>,
  now: string,
  buildMetadata: BuildCardIndexProjectionMetadata,
): CardLibraryProjectionEvent | null => {
  const recordType = getString(record.type)?.trim() || '';
  if (recordType && recordType !== 'card-index') return null;
  if (!recordType && !record.cardId && !record.coreName) return null;

  const id = getNonEmptyString(record.cardId, record.id, record.coreName);
  if (!id) return null;

  const deleted = record.deleted === true || record.isDeleted === true || record.status === 'deleted';
  if (deleted) {
    return {
      type: 'CARD_DELETED',
      payload: {
        id,
        deletedAt: getNonEmptyString(record.deletedAt) || now,
      },
      timestamp: now,
    };
  }

  return {
    type: 'CARD_CREATED',
    payload: buildProjectionEventPayloadFromIndexEntry(record, id, now, buildMetadata),
    timestamp: now,
  };
};

export const buildProjectionEventPayloadFromIndexEntry = (
  parsed: unknown,
  fallbackId: string,
  now: string,
  buildMetadata: BuildCardIndexProjectionMetadata,
): CardCreatedPayload => {
  const record = isRecord(parsed) ? parsed : {};
  const metadata = buildMetadata(record, fallbackId);
  return {
    id: fallbackId,
    type: getString(record.cardType) || 'standard',
    mediaKind: getString(record.mediaKind) || getMetadataString(metadata, 'mediaKind'),
    name: getString(record.name) || getMetadataString(metadata, 'name'),
    tier: typeof record.tier === 'number' ? record.tier : undefined,
    lore: getString(record.lore) || getMetadataString(metadata, 'lore'),
    hellweekRunId: getString(record.runId),
    parentId: getString(record.parentCardId) || getMetadataString(metadata, 'parentCardId'),
    createdAt: getString(record.createdAt) || getMetadataString(metadata, 'createdAt') || now,
    metadata,
  };
};

export async function reconcileCardLibraryIndexProjection(
  deps: CardLibraryProjectionDeps,
  options: { resetCheckpoint?: boolean; start?: number } = {},
): Promise<CardLibraryProjectionResult> {
  const adapter = deps.getPersistence();
  if (!adapter || !adapter.isReady()) {
    return { ok: false, error: 'persistence_not_ready', indexed: 0, totalBlocks: 0 };
  }

  const coreName = deps.coreName || DEFAULT_CARD_LIBRARY_CORE_NAME;
  const lastSeqStr = deps.getPersistenceMetaValue(CHECKPOINT_KEY);
  const lastSeq = lastSeqStr ? Number.parseInt(lastSeqStr, 10) : 0;
  const start =
    typeof options.start === 'number'
      ? options.start
      : Number.isFinite(lastSeq) && lastSeq > 0
        ? lastSeq
        : 0;

  if (options.resetCheckpoint) {
    deps.setPersistenceMetaValue(CHECKPOINT_KEY, '0');
  }

  const len = await deps.getCoreLength(coreName);
  const end = typeof len === 'number' ? len : 0;
  if (end <= start) {
    if (options.resetCheckpoint && end <= 0) {
      deps.setPersistenceMetaValue(CHECKPOINT_KEY, '0');
    }
    return { ok: true, indexed: 0, totalBlocks: 0 };
  }

  let indexed = 0;
  let totalBlocks = 0;
  const batch: CardLibraryProjectionEvent[] = [];

  const flush = async (checkpointValue: number) => {
    if (batch.length > 0) {
      await adapter.applyEvents(batch);
      indexed += batch.length;
      batch.length = 0;
    }
    deps.setPersistenceMetaValue(CHECKPOINT_KEY, String(checkpointValue));
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  };

  for (let cursor = start; cursor < end; cursor += CHUNK_BLOCKS) {
    const chunkEnd = Math.min(end, cursor + CHUNK_BLOCKS);
    const blocks = await deps.readCore(coreName, { start: cursor, end: chunkEnd });
    if (!Array.isArray(blocks) || blocks.length === 0) {
      await flush(chunkEnd);
      continue;
    }

    totalBlocks += blocks.length;

    for (let i = 0; i < blocks.length; i++) {
      const raw = blocks[i];
      if (!raw || typeof raw !== 'string') continue;
      const record = parseCardIndexRecord(raw);
      if (!record) continue;

      const event = buildCardLibraryProjectionEvent(
        record,
        new Date().toISOString(),
        deps.buildCardIndexProjectionMetadata,
      );
      if (event) batch.push(event);

      if (batch.length >= BATCH_EVENTS) {
        await flush(cursor + i + 1);
      }
    }

    await flush(chunkEnd);
  }

  return { ok: true, indexed, totalBlocks };
}

export function registerCardLibraryIndexRebuildHandler(
  deps: RegisterCardLibraryIndexRebuildHandlerDeps,
): void {
  deps.ipcMain.handle('persistence:rebuild-card-library-index', async () => {
    try {
      return await reconcileCardLibraryIndexProjection(deps, { resetCheckpoint: true, start: 0 });
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        indexed: 0,
        totalBlocks: 0,
      };
    }
  });
}
