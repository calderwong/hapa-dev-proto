/**
 * Persistence Layer Singleton
 *
 * Shared module for the SQLite projection engine.
 * Can be imported by main.ts, pipeline.ts, and other electron modules.
 */

import { app } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { SqliteAdapter } from './SqliteAdapter';
import type { HypercoreEvent, CardCreatedPayload, CardDeletedPayload } from './persistence-types';

// Singleton instance
let adapter: SqliteAdapter | null = null;
let initialized = false;

/**
 * Initialize the persistence layer.
 * Safe to call multiple times - only initializes once.
 */
export async function initPersistence(): Promise<void> {
  if (initialized) return;

  try {
    const dbPath = path.join(app.getPath('userData'), 'persistence.db');
    adapter = new SqliteAdapter(dbPath);
    await adapter.initialize();

    const stats = await adapter.getStats();
    console.log('[Persistence] Initialized. Cards:', stats.cardCount, 'Wiki:', stats.wikiNodeCount);
    initialized = true;
  } catch (err) {
    const dbPath = path.join(app.getPath('userData'), 'persistence.db');
    const code = (err as any)?.code ? String((err as any).code) : '';
    const message = (err as any)?.message ? String((err as any).message) : '';
    const isRecoverable = code.includes('SQLITE_IOERR_TRUNCATE') || message.includes('SQLITE_IOERR_TRUNCATE');

    if (isRecoverable) {
      try {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const renameIfExists = (p: string) => {
          if (!fs.existsSync(p)) return;
          const next = `${p}.${stamp}.corrupt`;
          fs.renameSync(p, next);
        };

        renameIfExists(dbPath);
        renameIfExists(`${dbPath}-wal`);
        renameIfExists(`${dbPath}-shm`);

        adapter = new SqliteAdapter(dbPath);
        await adapter.initialize();
        const stats = await adapter.getStats();
        console.log('[Persistence] Initialized. Cards:', stats.cardCount, 'Wiki:', stats.wikiNodeCount);
        initialized = true;
        return;
      } catch (err2) {
        console.error('[Persistence] Failed to recover after DB rename:', err2);
      }
    }

    console.error('[Persistence] Failed to initialize:', err);
    adapter = null;
  }
}

/**
 * Get the persistence adapter.
 * Returns null if not initialized or failed.
 */
export function getPersistence(): SqliteAdapter | null {
  return adapter;
}

export function getPersistenceMetaValue(key: string): string | null {
  const a = adapter as any;
  if (!a || !a.isReady()) return null;
  if (typeof a.getMetaValue !== 'function') return null;
  try {
    return a.getMetaValue(key);
  } catch {
    return null;
  }
}

export function setPersistenceMetaValue(key: string, value: string): void {
  const a = adapter as any;
  if (!a || !a.isReady()) return;
  if (typeof a.setMetaValue !== 'function') return;
  try {
    a.setMetaValue(key, value);
  } catch {
    // ignore
  }
}

/**
 * Check if persistence is ready.
 */
export function isPersistenceReady(): boolean {
  return adapter !== null && adapter.isReady();
}

const pickString = (...values: any[]): string | undefined => {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return undefined;
};

const pickArray = (...values: any[]): any[] | undefined => {
  for (const value of values) {
    if (Array.isArray(value) && value.length > 0) return value;
  }
  return undefined;
};

const inferMediaKindFromValue = (value: any): string | undefined => {
  const raw = pickString(value);
  if (!raw) return undefined;
  const lc = raw.toLowerCase();
  if (lc.startsWith('data:image/')) return 'image';
  if (lc.startsWith('data:video/')) return 'video';
  if (lc.startsWith('data:audio/')) return 'audio';
  const clean = lc.split('?')[0].split('#')[0];
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(clean)) return 'image';
  if (/\.(mp4|mov|m4v|webm|mkv|avi)$/.test(clean)) return 'video';
  if (/\.(mp3|wav|m4a|aac|flac|ogg)$/.test(clean)) return 'audio';
  return undefined;
};

const getDirectMediaKind = (entry: any): string | undefined => {
  const cardRecord = entry?.cardRecord;
  return pickString(
    entry?.mediaKind,
    cardRecord?.mediaKind,
    cardRecord?.video ? 'video' : undefined,
    cardRecord?.audio ? 'audio' : undefined,
    cardRecord?.image ? 'image' : undefined,
    cardRecord?.kind === 'message' || cardRecord?.message ? 'message' : undefined,
    cardRecord?.type === 'pet' ? 'pet' : undefined,
  );
};

const getDirectMediaLocalPath = (entry: any): string | undefined => {
  const cardRecord = entry?.cardRecord;
  return pickString(
    entry?.mediaLocalPath,
    cardRecord?.mediaLocalPath,
    cardRecord?.image?.localPath,
    cardRecord?.video?.localPath,
    cardRecord?.audio?.localPath,
    cardRecord?.mediaPrompts?.generated_image_local,
    cardRecord?.sourceImage?.localPath,
    cardRecord?.sourceImage?.imagePath,
  );
};

export function buildCardIndexProjectionMetadata(entry: any, fallbackId?: string): Record<string, unknown> {
  const id = pickString(entry?.cardId, entry?.id, entry?.coreName, fallbackId) || '';
  const cardRecord = entry?.cardRecord;
  const cardData = entry?.cardData || entry?.card_data || cardRecord?.cardData || cardRecord?.card_data || {};
  const children = Array.isArray(cardRecord?.children) ? cardRecord.children : [];
  const imageChild = children.find((child: any) => pickString(child?.thumbnail, child?.imageUrl, child?.imagePath, child?.localPath));
  const videoChild = children.find((child: any) => pickString(child?.videoPath, child?.localPath, child?.mediaLocalPath));
  const imageSet = entry?.imageSet || cardRecord?.imageSet || cardData?.imageSet || {};
  const imageSetImages = Array.isArray(imageSet?.images) ? imageSet.images : [];
  const skills = pickArray(entry?.skills, cardData?.skills, cardRecord?.skills);
  const lore = pickString(entry?.lore, cardData?.lore, cardRecord?.lore);
  const facetMetadata =
    entry?.masterFacetMetadata && typeof entry.masterFacetMetadata === 'object'
      ? entry.masterFacetMetadata
      : {};

  const directMediaKind = getDirectMediaKind(entry);
  const directMediaLocalPath = getDirectMediaLocalPath(entry);

  const representativeThumbnail = pickString(
    entry?.representativeThumbnail,
    entry?.thumbnail,
    cardRecord?.thumbnail,
    cardRecord?.image?.imageUrl,
    cardRecord?.image?.url,
    cardRecord?.image?.remoteUrl,
    cardRecord?.image?.localPath,
    cardRecord?.mediaPrompts?.generated_image_local,
    cardRecord?.sourceImage?.imagePath,
    cardRecord?.sourceImage?.localPath,
    imageChild?.thumbnail,
    imageChild?.imageUrl,
    imageChild?.imagePath,
    imageChild?.localPath,
  );

  const representativeMediaCandidate = [
    {
      path: pickString(entry?.representativeMediaLocalPath),
      kind: pickString(entry?.representativeMediaKind) || inferMediaKindFromValue(entry?.representativeMediaLocalPath),
    },
    {
      path: pickString(videoChild?.videoPath, videoChild?.localPath, videoChild?.mediaLocalPath),
      kind: 'video',
    },
    {
      path: directMediaLocalPath,
      kind: directMediaKind || inferMediaKindFromValue(directMediaLocalPath),
    },
    {
      path: pickString(imageChild?.localPath, imageChild?.imagePath, imageChild?.mediaLocalPath),
      kind: 'image',
    },
  ].find((candidate) => !!candidate.path);

  const imageCount = imageSetImages.length + (imageChild ? 1 : 0);
  const hasImages =
    directMediaKind === 'image' ||
    representativeMediaCandidate?.kind === 'image' ||
    imageCount > 0 ||
    !!representativeThumbnail ||
    !!pickString(cardData?.image?.localPath, cardData?.image?.imageUrl, cardData?.image?.url);

		  return {
		    coreName: pickString(entry?.coreName, id),
	    coreKey: pickString(entry?.coreKey),
	    coreDiscoveryKey: pickString(entry?.coreDiscoveryKey),
	    masterCardId: pickString(entry?.masterCardId, facetMetadata?.masterCardId),
	    stableKey: pickString(entry?.stableKey, facetMetadata?.stableKey),
	    typeId: pickString(entry?.typeId, entry?.masterTypeId, facetMetadata?.typeId),
	    typeName: pickString(entry?.typeName, entry?.masterTypeName, facetMetadata?.typeName),
	    rawTypeLabels: pickArray(entry?.rawTypeLabels, facetMetadata?.rawTypeLabels),
	    sourceGroups: pickArray(entry?.sourceGroups, facetMetadata?.sourceGroups),
	    sourceRefs: pickArray(entry?.sourceRefs, facetMetadata?.sourceRefs),
	    tags: pickArray(entry?.tags, entry?.keyTerms, facetMetadata?.tags),
	    schemaVersions: pickArray(entry?.schemaVersions, facetMetadata?.schemaVersions),
	    schemaVersion: pickString(entry?.schemaVersion),
	    qualityGrade: pickString(entry?.qualityGrade, entry?.grade, facetMetadata?.qualityGrade),
	    qualityRank:
	      typeof entry?.qualityRank === 'number'
	        ? entry.qualityRank
	        : typeof facetMetadata?.qualityRank === 'number'
	          ? facetMetadata.qualityRank
	          : undefined,
	    validationState: pickString(entry?.validationState, facetMetadata?.validationState),
	    media: entry?.media && typeof entry.media === 'object' ? entry.media : undefined,
	    mediaCounts:
	      entry?.mediaCounts && typeof entry.mediaCounts === 'object'
	        ? entry.mediaCounts
	        : facetMetadata?.mediaCounts && typeof facetMetadata.mediaCounts === 'object'
	          ? facetMetadata.mediaCounts
	          : undefined,
	    relationships:
	      entry?.relationships && typeof entry.relationships === 'object'
	        ? entry.relationships
	        : undefined,
	    relationshipCounts:
	      entry?.relationshipCounts && typeof entry.relationshipCounts === 'object'
	        ? entry.relationshipCounts
	        : facetMetadata?.relationshipCounts && typeof facetMetadata.relationshipCounts === 'object'
	          ? facetMetadata.relationshipCounts
	          : undefined,
	    searchText: pickString(entry?.searchText, facetMetadata?.searchText),
	    provider: pickString(entry?.provider),
	    model: pickString(entry?.model),
	    thumbnail: pickString(entry?.thumbnail, representativeThumbnail),
	    mediaLocalPath: directMediaLocalPath,
	    parentCardId: pickString(entry?.parentCardId, cardRecord?.parentCardId),
	    mediaKind: directMediaKind,
		    name: pickString(entry?.name, cardRecord?.name, cardRecord?.title, cardRecord?.cardData?.name),
		    createdAt: pickString(entry?.createdAt, cardRecord?.createdAt),
		    updatedAt: pickString(entry?.updatedAt, cardRecord?.updatedAt),
		    lore,
		    skills,
		    imageCount,
		    hasImages,
		    mediaPrompts: entry?.mediaPrompts && typeof entry.mediaPrompts === 'object' ? entry.mediaPrompts : undefined,
		    representativeThumbnail,
		    representativeMediaLocalPath: representativeMediaCandidate?.path,
		    representativeMediaKind: representativeMediaCandidate?.kind,
	    memberOfSets: Array.isArray(entry?.memberOfSets) ? entry.memberOfSets : undefined,
	    containedCards: Array.isArray(entry?.containedCards) ? entry.containedCards : undefined,
	    containedCardCount:
	      typeof entry?.containedCardCount === 'number'
	        ? entry.containedCardCount
	        : Array.isArray(entry?.containedCards)
	          ? entry.containedCards.length
	          : undefined,
	  };
	}

/**
 * Emit a card creation/update event to the persistence layer.
 */
export async function emitCardEvent(
  type: 'CARD_CREATED' | 'CARD_UPDATED',
  cardData: Partial<CardCreatedPayload>
): Promise<void> {
  if (!adapter || !adapter.isReady()) return;

  try {
    const event: HypercoreEvent<CardCreatedPayload> = {
      type,
      payload: {
        id: cardData.id || '',
        type: cardData.type || 'standard',
        mediaKind: cardData.mediaKind,
        name: cardData.name,
        tier: cardData.tier,
        hellweekRunId: cardData.hellweekRunId,
        parentId: cardData.parentId,
        contentText: cardData.contentText,
        lore: cardData.lore,
        metadata: cardData.metadata,
        createdAt: cardData.createdAt || new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
    };

    await adapter.applyEvent(event);
  } catch (err) {
    console.error('[Persistence] Event emit failed:', err);
  }
}

/**
 * Emit a batch of card events (more efficient for pipelines).
 */
export async function emitCardEvents(
  cards: Array<{ type: 'CARD_CREATED' | 'CARD_UPDATED'; data: Partial<CardCreatedPayload> }>
): Promise<void> {
  if (!adapter || !adapter.isReady()) return;

  try {
    const events: HypercoreEvent[] = cards.map(({ type, data }) => ({
      type,
      payload: {
        id: data.id || '',
        type: data.type || 'standard',
        mediaKind: data.mediaKind,
        name: data.name,
        tier: data.tier,
        hellweekRunId: data.hellweekRunId,
        parentId: data.parentId,
        contentText: data.contentText,
        lore: data.lore,
        metadata: data.metadata,
        createdAt: data.createdAt || new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
    }));

    await adapter.applyEvents(events);
    console.log(`[Persistence] Batch indexed ${events.length} cards`);
  } catch (err) {
    console.error('[Persistence] Batch event failed:', err);
  }
}

export async function emitCardDeleted(payload: CardDeletedPayload): Promise<void> {
  if (!adapter || !adapter.isReady()) return;

  try {
    const event: HypercoreEvent<CardDeletedPayload> = {
      type: 'CARD_DELETED',
      payload: {
        id: payload.id,
        deletedAt: payload.deletedAt,
      },
      timestamp: new Date().toISOString(),
    };

    await adapter.applyEvent(event);
  } catch (err) {
    console.error('[Persistence] Delete event emit failed:', err);
  }
}
