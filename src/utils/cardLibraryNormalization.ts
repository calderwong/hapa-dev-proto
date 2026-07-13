import type { CardIndexEntry } from '../types/cardIndexEntry.ts';
import {
  applyCardLibraryFacetMetadata,
  extractCardLibraryFacetMetadata,
} from './cardLibraryMasterLedger.ts';

export const CARD_LIBRARY_DEFAULT_PAGE_SIZE = 120;
export const CARD_LIBRARY_HYDRATION_BATCH_SIZE = 120;

const REDACTED_VALUE = '[redacted]';
const REDACTED_DATA_URL = '[redacted-data-url]';

const BLOCKED_PAYLOAD_KEYS = new Set([
  'apiKey',
  'accessToken',
  'authorization',
  'base64',
  'bytesBase64',
  'data',
  'dataUrl',
  'password',
  'refreshToken',
  'secret',
  'token',
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const firstArray = (...values: unknown[]): unknown[] | undefined => {
  for (const value of values) {
    if (Array.isArray(value) && value.length > 0) return value;
  }
  return undefined;
};

const firstString = (...values: unknown[]): string | undefined => {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return undefined;
};

const stringField = (record: Record<string, unknown>, key: string): string | undefined =>
  typeof record[key] === 'string' ? record[key] : undefined;

const numberField = (record: Record<string, unknown>, key: string): number | undefined =>
  typeof record[key] === 'number' ? record[key] : undefined;

const arrayField = (record: Record<string, unknown>, key: string): unknown[] | undefined =>
  Array.isArray(record[key]) ? record[key] : undefined;

const readNestedRecord = (record: Record<string, unknown>, key: string): Record<string, unknown> =>
  isRecord(record[key]) ? record[key] : {};

const firstNonEmptyRecord = (...records: Record<string, unknown>[]): Record<string, unknown> => {
  for (const record of records) {
    if (Object.keys(record).length > 0) return record;
  }
  return {};
};

export const toFileUrl = (pathValue: string): string => {
  if (!pathValue) return '';
  const normalized = String(pathValue).trim().replace(/\\/g, '/');
  if (normalized.startsWith('data:') || /^https?:\/\//i.test(normalized)) return normalized;
  if (/^file:\/\//i.test(normalized)) {
    return normalized.replace(/^file:\/{4,}/i, 'file:///');
  }
  if (normalized.startsWith('/')) return `file://${normalized}`;
  return `file:///${normalized}`;
};

export const toRenderableSrc = (pathValue?: string | null): string | null => {
  if (!pathValue) return null;
  const value = String(pathValue).trim();
  if (value.startsWith('data:') || /^https?:\/\//i.test(value)) return value;
  return toFileUrl(value);
};

export const hasRenderableImagePath = (...values: unknown[]): boolean =>
  values.some((value) => {
    if (typeof value !== 'string') return false;
    const raw = value.trim();
    if (!raw) return false;
    if (raw.startsWith('data:image/')) return true;
    return /\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i.test(raw);
  });

export const hasCompleteCardContent = (card: CardIndexEntry): boolean => {
  const raw = isRecord(card.raw) ? card.raw : {};
  const rec = isRecord(card.cardRecord) ? card.cardRecord : {};
  const rawCardData = readNestedRecord(raw, 'cardData');
  const rawSnakeCardData = readNestedRecord(raw, 'card_data');
  const recCardData = readNestedRecord(rec, 'cardData');
  const recSnakeCardData = readNestedRecord(rec, 'card_data');
  const cardData = firstNonEmptyRecord(rawCardData, rawSnakeCardData, recCardData, recSnakeCardData);
  const mediaPrompts = firstNonEmptyRecord(
    readNestedRecord(raw, 'mediaPrompts'),
    readNestedRecord(rec, 'mediaPrompts'),
    readNestedRecord(cardData, 'mediaPrompts'),
  );
  const imageSet = firstNonEmptyRecord(
    readNestedRecord(raw, 'imageSet'),
    readNestedRecord(rec, 'imageSet'),
    readNestedRecord(cardData, 'imageSet'),
  );
  const rawChildren = arrayField(raw, 'children');
  const recChildren = arrayField(rec, 'children');
  const children = recChildren || rawChildren || [];

  const hasLore = !!firstString(card.lore, raw.lore, rec.lore, cardData.lore);
  const hasSkills = !!firstArray(card.skills, raw.skills, rec.skills, cardData.skills);
  const imageSetImages = arrayField(imageSet, 'images') || [];
  const hasImages =
    card.hasImages === true ||
    raw.hasImages === true ||
    (typeof card.imageCount === 'number' && card.imageCount > 0) ||
    (typeof raw.imageCount === 'number' && raw.imageCount > 0) ||
    card.mediaKind === 'image' ||
    card.representativeMediaKind === 'image' ||
    imageSetImages.length > 0 ||
    children.some((child) => {
      if (!isRecord(child)) return false;
      return child.type === 'image' || hasRenderableImagePath(child.thumbnail, child.imageUrl, child.imagePath, child.localPath);
    }) ||
    hasRenderableImagePath(
      card.thumbnail,
      card.mediaLocalPath,
      card.representativeThumbnail,
      card.representativeMediaLocalPath,
      raw.thumbnail,
      raw.mediaLocalPath,
      rec.thumbnail,
      readNestedRecord(rec, 'image').localPath,
      readNestedRecord(rec, 'image').imageUrl,
      readNestedRecord(cardData, 'image').localPath,
      readNestedRecord(cardData, 'image').imageUrl,
      mediaPrompts.generated_image_local,
    );

  return hasLore && hasSkills && hasImages;
};

export const sanitizeCardRecordForInspector = (record: unknown): unknown => {
  if (Array.isArray(record)) return record.map((item) => sanitizeCardRecordForInspector(item));
  if (!isRecord(record)) {
    if (typeof record === 'string' && /^data:[^,]+;base64,/i.test(record)) return REDACTED_DATA_URL;
    return record;
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (BLOCKED_PAYLOAD_KEYS.has(key)) {
      out[key] = REDACTED_VALUE;
      continue;
    }
    out[key] = sanitizeCardRecordForInspector(value);
  }
  return out;
};

export const mapIndexItemsToCardEntries = (items: unknown[]): CardIndexEntry[] =>
  items
    .map((item) => {
      if (!isRecord(item)) return null;
      const cardId = firstString(item.cardId, item.masterCardId, item.stableKey);
      if (!cardId) return null;
      const media = readNestedRecord(item, 'media');
      const facets = extractCardLibraryFacetMetadata(item);
      const thumbnail = firstString(item.thumbnail, media.primaryPath);
      const mediaRemoteUrl = firstString(item.mediaRemoteUrl);
      const representativeThumbnail = firstString(item.representativeThumbnail);
      const inferredMediaKind =
        firstString(item.mediaKind) ||
        (facets.mediaCounts.videoCount > 0
          ? 'video'
          : facets.mediaCounts.audioCount > 0
            ? 'audio'
            : facets.mediaCounts.imageCount > 0
              ? 'image'
              : undefined);
      return applyCardLibraryFacetMetadata({
        cardId,
        cardType: stringField(item, 'cardType') as CardIndexEntry['cardType'],
        name: firstString(item.name, item.title),
        createdAt: firstString(item.createdAt, item.updatedAt) || '',
        coreName: stringField(item, 'coreName') || cardId,
        coreKey: stringField(item, 'coreKey'),
        coreDiscoveryKey: stringField(item, 'coreDiscoveryKey'),
        thumbnail: thumbnail ? toRenderableSrc(thumbnail) || undefined : undefined,
        mediaKind: inferredMediaKind as CardIndexEntry['mediaKind'],
        mediaLocalPath: firstString(item.mediaLocalPath, media.primaryPath),
        mediaRemoteUrl: mediaRemoteUrl ? toRenderableSrc(mediaRemoteUrl) || undefined : undefined,
        mediaMimeType: stringField(item, 'mediaMimeType'),
        representativeThumbnail: representativeThumbnail ? toRenderableSrc(representativeThumbnail) || undefined : undefined,
        representativeMediaLocalPath: firstString(item.representativeMediaLocalPath, media.primaryPath),
        representativeMediaKind: stringField(item, 'representativeMediaKind') as CardIndexEntry['representativeMediaKind'],
        lore: stringField(item, 'lore'),
        skills: arrayField(item, 'skills') as CardIndexEntry['skills'],
        imageCount: numberField(item, 'imageCount') ?? facets.mediaCounts.imageCount,
        hasImages: item.hasImages === true || facets.mediaCounts.imageCount > 0,
        parentCardId: stringField(item, 'parentCardId'),
        provider: stringField(item, 'provider'),
        model: stringField(item, 'model'),
        tier: numberField(item, 'tier'),
        memberOfSets: arrayField(item, 'memberOfSets') as CardIndexEntry['memberOfSets'],
        containedCards: arrayField(item, 'containedCards') as CardIndexEntry['containedCards'],
        containedCardCount: numberField(item, 'containedCardCount'),
        raw: item,
      } as CardIndexEntry, item);
    })
    .filter((entry): entry is CardIndexEntry => Boolean(entry));
