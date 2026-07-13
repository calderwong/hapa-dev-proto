import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import type { CardCreatedPayload, CardDeletedPayload, HypercoreEvent } from './persistence-types.ts';
import {
  buildCardLibrarySqlFacetRows,
  buildCardLibrarySqlSourceRefRows,
  extractCardLibrarySqlProjectionFields,
} from './card-library-sql-projection.ts';

export const DEFAULT_MASTER_LEDGER_ARTIFACT_PATH = path.join(
  process.env.HAPA_MASTER_CARD_LIBRARY_ROOT || path.join(process.env.HOME || '', 'Documents', 'Codex', '2026-06-27', 'can-2', 'outputs', 'hapa-card-input-standard-app', 'data'),
  'hapa-master-card-library.json',
);

export type CardLibraryMasterImportAction = 'dry-run' | 'import' | 'clear';

export type CardLibraryMasterImportRequest = {
  artifactPath?: string;
  action?: CardLibraryMasterImportAction;
  dryRun?: boolean;
  limit?: number;
  batchSize?: number;
  clearImportedFirst?: boolean;
  includeOverlays?: boolean;
};

export type CardLibraryMasterImportDeps = {
  persistence?: {
    isReady: () => boolean;
    applyEvents: (events: HypercoreEvent[]) => Promise<void> | void;
    clearMasterLedgerProjectionImport?: (params?: { artifactDigest?: string }) => { deleted: number };
  } | null;
  now?: () => string;
};

export type CardLibraryMasterImportConflictSample = {
  key: string;
  firstMasterCardId?: string;
  nextMasterCardId?: string;
  label?: string;
};

export type CardLibraryMasterImportReport = {
  ok: boolean;
  dryRun: boolean;
  action: CardLibraryMasterImportAction;
  artifactPath: string;
  artifactDigest?: string;
  artifactBytes?: number;
  schemaVersion?: string;
  generatedAt?: string;
  totalCards: number;
  scannedCards: number;
  importedCards: number;
  appliedEvents: number;
  batches: number;
  clearedRows: number;
  estimatedIndexBytes: number;
  projectedRows: {
    cards: number;
    facetValues: number;
    sourceRefs: number;
  };
  counts: {
    sources: Record<string, number>;
    grades: Record<string, number>;
    types: Record<string, number>;
    validationStates: Record<string, number>;
  };
  mediaBearingCards: number;
  conflicts: {
    duplicateMasterCardIds: number;
    duplicateSourceLocalIds: number;
    duplicateMediaPaths: number;
    similarTitleTypeCollisions: number;
    samples: {
      masterCardIds: CardLibraryMasterImportConflictSample[];
      sourceLocalIds: CardLibraryMasterImportConflictSample[];
      mediaPaths: CardLibraryMasterImportConflictSample[];
      titleTypes: CardLibraryMasterImportConflictSample[];
    };
  };
  error?: string;
};

type LoadedMasterLedger = {
  artifactPath: string;
  artifactDigest: string;
  artifactBytes: number;
  schemaVersion?: string;
  generatedAt?: string;
  cards: Record<string, unknown>[];
};

const SAMPLE_LIMIT = 25;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const asString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
};

const asNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const readRecord = (record: Record<string, unknown>, key: string): Record<string, unknown> =>
  isRecord(record[key]) ? record[key] : {};

const readArray = (record: Record<string, unknown>, key: string): unknown[] =>
  Array.isArray(record[key]) ? record[key] : [];

const increment = (counts: Record<string, number>, value: unknown, fallback = 'unknown') => {
  const text = asString(value) || fallback;
  counts[text] = (counts[text] || 0) + 1;
};

const normalizeKey = (value: unknown): string | undefined => {
  const text = asString(value);
  return text ? text.toLowerCase().replace(/\s+/g, ' ').trim() : undefined;
};

const pushConflictSample = (
  samples: CardLibraryMasterImportConflictSample[],
  sample: CardLibraryMasterImportConflictSample,
) => {
  if (samples.length >= SAMPLE_LIMIT) return;
  samples.push(sample);
};

const loadMasterLedgerArtifact = (artifactPathInput?: string): LoadedMasterLedger => {
  const artifactPath = path.resolve(artifactPathInput || DEFAULT_MASTER_LEDGER_ARTIFACT_PATH);
  const raw = fs.readFileSync(artifactPath);
  const artifactDigest = crypto.createHash('sha256').update(raw).digest('hex');
  const parsed = JSON.parse(raw.toString('utf8')) as unknown;
  const root = isRecord(parsed) ? parsed : {};
  const cardsValue = Array.isArray(parsed)
    ? parsed
    : Array.isArray(root.cards)
      ? root.cards
      : Array.isArray(root.masterCards)
        ? root.masterCards
        : Array.isArray(root.records)
          ? root.records
          : [];
  const cards = cardsValue.filter(isRecord);

  return {
    artifactPath,
    artifactDigest,
    artifactBytes: raw.byteLength,
    schemaVersion: asString(root.schemaVersion),
    generatedAt: asString(root.generatedAt),
    cards,
  };
};

const getSourceGroups = (card: Record<string, unknown>): string[] => {
  const groups = readArray(card, 'sourceGroups')
    .map(asString)
    .filter((value): value is string => !!value);
  if (groups.length > 0) return groups;
  return readArray(card, 'sourceRefs')
    .filter(isRecord)
    .map((ref) => asString(ref.sourceId) || asString(ref.source))
    .filter((value): value is string => !!value);
};

const getMediaPaths = (card: Record<string, unknown>): string[] => {
  const media = readRecord(card, 'media');
  const paths = [
    asString(card.primaryPath),
    asString(media.primaryPath),
    ...readArray(media, 'samples')
      .slice(0, 8)
      .filter(isRecord)
      .map((sample) => asString(sample.path)),
  ].filter((value): value is string => !!value);
  return Array.from(new Set(paths));
};

const getMediaCounts = (card: Record<string, unknown>): { images: number; videos: number; audio: number; assets: number } => {
  const media = readRecord(card, 'media');
  const mediaCounts = readRecord(card, 'mediaCounts');
  return {
    images: asNumber(media.imageCount) ?? asNumber(mediaCounts.images) ?? asNumber(mediaCounts.imageCount) ?? 0,
    videos: asNumber(media.videoCount) ?? asNumber(mediaCounts.videos) ?? asNumber(mediaCounts.videoCount) ?? 0,
    audio: asNumber(media.audioCount) ?? asNumber(mediaCounts.audio) ?? asNumber(mediaCounts.audioCount) ?? 0,
    assets: asNumber(media.assetCount) ?? asNumber(mediaCounts.assets) ?? asNumber(mediaCounts.assetCount) ?? 0,
  };
};

export const analyzeMasterLedgerCards = (
  loaded: LoadedMasterLedger,
  request: Pick<CardLibraryMasterImportRequest, 'limit'> = {},
): CardLibraryMasterImportReport => {
  const limit =
    typeof request.limit === 'number' && Number.isFinite(request.limit) && request.limit > 0
      ? Math.min(loaded.cards.length, Math.floor(request.limit))
      : loaded.cards.length;
  const cards = loaded.cards.slice(0, limit);
  const counts = {
    sources: {} as Record<string, number>,
    grades: {} as Record<string, number>,
    types: {} as Record<string, number>,
    validationStates: {} as Record<string, number>,
  };
  const conflicts = {
    duplicateMasterCardIds: 0,
    duplicateSourceLocalIds: 0,
    duplicateMediaPaths: 0,
    similarTitleTypeCollisions: 0,
    samples: {
      masterCardIds: [] as CardLibraryMasterImportConflictSample[],
      sourceLocalIds: [] as CardLibraryMasterImportConflictSample[],
      mediaPaths: [] as CardLibraryMasterImportConflictSample[],
      titleTypes: [] as CardLibraryMasterImportConflictSample[],
    },
  };
  const seenMasterIds = new Map<string, string>();
  const seenSourceLocalIds = new Map<string, string>();
  const seenMediaPaths = new Map<string, string>();
  const seenTitleTypes = new Map<string, string>();
  let mediaBearingCards = 0;
  let facetValues = 0;
  let sourceRefs = 0;

  for (const card of cards) {
    const masterCardId = asString(card.masterCardId) || asString(card.id) || asString(card.stableKey);
    const title = asString(card.title) || asString(card.name) || masterCardId || 'Untitled';
    const type = asString(card.typeName) || asString(card.typeId) || 'Unknown Card';
    const titleTypeKey = `${normalizeKey(title) || ''}\u0000${normalizeKey(type) || ''}`;

    for (const source of getSourceGroups(card)) increment(counts.sources, source);
    increment(counts.grades, card.qualityGrade || readRecord(card, 'qualityEvaluation').grade);
    increment(counts.types, type);
    increment(counts.validationStates, card.validationState || readRecord(card, 'validation').state);

    const mediaCounts = getMediaCounts(card);
    if (mediaCounts.images + mediaCounts.videos + mediaCounts.audio + mediaCounts.assets > 0) mediaBearingCards += 1;

    const fields = extractCardLibrarySqlProjectionFields({
      id: masterCardId,
      type: card.typeId,
      mediaKind: mediaCounts.videos > 0 ? 'video' : mediaCounts.images > 0 ? 'image' : undefined,
      name: title,
      lore: card.summary,
      contentText: card.searchText,
      tier: card.qualityRank,
      metadata: card,
    });
    facetValues += buildCardLibrarySqlFacetRows(masterCardId || title, fields).length;
    sourceRefs += buildCardLibrarySqlSourceRefRows(masterCardId || title, fields).length;

    if (masterCardId) {
      const existing = seenMasterIds.get(masterCardId);
      if (existing) {
        conflicts.duplicateMasterCardIds += 1;
        pushConflictSample(conflicts.samples.masterCardIds, {
          key: masterCardId,
          firstMasterCardId: existing,
          nextMasterCardId: masterCardId,
          label: title,
        });
      } else {
        seenMasterIds.set(masterCardId, masterCardId);
      }
    }

    for (const ref of readArray(card, 'sourceRefs').filter(isRecord)) {
      const sourceId = asString(ref.sourceId) || asString(ref.source);
      const localId = asString(ref.localId) || asString(ref.id);
      if (!sourceId || !localId) continue;
      const key = `${sourceId}:${localId}`.toLowerCase();
      const existing = seenSourceLocalIds.get(key);
      if (existing && existing !== masterCardId) {
        conflicts.duplicateSourceLocalIds += 1;
        pushConflictSample(conflicts.samples.sourceLocalIds, { key, firstMasterCardId: existing, nextMasterCardId: masterCardId, label: title });
      } else {
        seenSourceLocalIds.set(key, masterCardId || title);
      }
    }

    for (const mediaPath of getMediaPaths(card)) {
      const key = mediaPath.toLowerCase();
      const existing = seenMediaPaths.get(key);
      if (existing && existing !== masterCardId) {
        conflicts.duplicateMediaPaths += 1;
        pushConflictSample(conflicts.samples.mediaPaths, { key: mediaPath, firstMasterCardId: existing, nextMasterCardId: masterCardId, label: title });
      } else {
        seenMediaPaths.set(key, masterCardId || title);
      }
    }

    if (titleTypeKey.trim()) {
      const existing = seenTitleTypes.get(titleTypeKey);
      if (existing && existing !== masterCardId) {
        conflicts.similarTitleTypeCollisions += 1;
        pushConflictSample(conflicts.samples.titleTypes, { key: `${title} / ${type}`, firstMasterCardId: existing, nextMasterCardId: masterCardId, label: title });
      } else {
        seenTitleTypes.set(titleTypeKey, masterCardId || title);
      }
    }
  }

  return {
    ok: true,
    dryRun: true,
    action: 'dry-run',
    artifactPath: loaded.artifactPath,
    artifactDigest: loaded.artifactDigest,
    artifactBytes: loaded.artifactBytes,
    schemaVersion: loaded.schemaVersion,
    generatedAt: loaded.generatedAt,
    totalCards: loaded.cards.length,
    scannedCards: cards.length,
    importedCards: 0,
    appliedEvents: 0,
    batches: 0,
    clearedRows: 0,
    estimatedIndexBytes: loaded.artifactBytes + cards.length * 512 + facetValues * 96 + sourceRefs * 192,
    projectedRows: {
      cards: cards.length,
      facetValues,
      sourceRefs,
    },
    counts,
    mediaBearingCards,
    conflicts,
  };
};

const inferMediaKind = (card: Record<string, unknown>): string | undefined => {
  const mediaCounts = getMediaCounts(card);
  if (mediaCounts.videos > 0) return 'video';
  if (mediaCounts.images > 0) return 'image';
  if (mediaCounts.audio > 0) return 'audio';
  const primaryPath = asString(card.primaryPath) || asString(readRecord(card, 'media').primaryPath);
  if (!primaryPath) return undefined;
  const clean = primaryPath.toLowerCase().split('?')[0].split('#')[0];
  if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(clean)) return 'image';
  if (/\.(mp4|mov|m4v|webm|mkv|avi)$/.test(clean)) return 'video';
  if (/\.(mp3|wav|m4a|aac|flac|ogg)$/.test(clean)) return 'audio';
  return undefined;
};

export const buildMasterLedgerProjectionEvent = (
  card: Record<string, unknown>,
  context: {
    artifactPath: string;
    artifactDigest: string;
    generatedAt?: string;
    importedAt: string;
    includeOverlays?: boolean;
  },
): HypercoreEvent<CardCreatedPayload> | null => {
  const masterCardId = asString(card.masterCardId) || asString(card.id);
  if (!masterCardId) return null;
  const media = readRecord(card, 'media');
  const relationshipCounts = readRecord(card, 'relationshipCounts');
  const relationships = readRecord(card, 'relationships');
  const metadata: Record<string, unknown> = {
    masterCardId,
    stableKey: asString(card.stableKey),
    typeId: asString(card.typeId),
    typeName: asString(card.typeName),
    rawTypeLabels: readArray(card, 'rawTypeLabels'),
    sourceGroups: getSourceGroups(card),
    sourceRefs: readArray(card, 'sourceRefs'),
    tags: readArray(card, 'tags'),
    schemaVersion: asString(card.schemaVersion),
    masterSchemaVersion: asString(card.masterSchemaVersion),
    librarySchemaVersion: asString(card.librarySchemaVersion),
    qualityGrade: asString(card.qualityGrade),
    qualityRank: asNumber(card.qualityRank),
    validationState: asString(card.validationState) || asString(readRecord(card, 'validation').state),
    status: asString(card.status),
    summary: asString(card.summary),
    excerpt: asString(card.excerpt),
    media: isRecord(card.media) ? card.media : undefined,
    mediaCounts: readRecord(card, 'mediaCounts'),
    relationships: isRecord(card.relationships) ? card.relationships : undefined,
    relationshipCounts: Object.keys(relationshipCounts).length > 0
      ? relationshipCounts
      : {
          inboundCount: asNumber(relationships.inboundCount) || 0,
          outboundCount: asNumber(relationships.outboundCount) || 0,
        },
    searchText: asString(card.searchText),
    representativeMediaKind: inferMediaKind(card),
    representativeMediaLocalPath: asString(card.primaryPath) || asString(media.primaryPath),
    primaryPath: asString(card.primaryPath) || asString(media.primaryPath),
    stableKeyDigest: asString(card.stableKeyDigest),
    masterLedgerImport: {
      artifactPath: context.artifactPath,
      artifactDigest: context.artifactDigest,
      generatedAt: context.generatedAt,
      importedAt: context.importedAt,
      projectionOnly: true,
      readOnly: true,
    },
  };
  if (context.includeOverlays && isRecord(card.overlays)) metadata.overlays = card.overlays;

  return {
    type: 'CARD_CREATED',
    payload: {
      id: masterCardId,
      type: asString(card.typeId) || 'master-card',
      mediaKind: inferMediaKind(card),
      name: asString(card.title) || asString(card.name) || masterCardId,
      tier: asNumber(card.qualityRank),
      contentText: asString(card.searchText) || asString(card.summary),
      lore: asString(card.summary) || asString(card.excerpt),
      createdAt: asString(card.createdAt) || context.generatedAt || context.importedAt,
      metadata,
    },
    timestamp: context.importedAt,
  };
};

export const runCardLibraryMasterImport = async (
  request: CardLibraryMasterImportRequest = {},
  deps: CardLibraryMasterImportDeps = {},
): Promise<CardLibraryMasterImportReport> => {
  try {
    const loaded = loadMasterLedgerArtifact(request.artifactPath);
    const report = analyzeMasterLedgerCards(loaded, request);
    const dryRun = request.dryRun !== false && request.action !== 'import' && request.action !== 'clear';
    const action: CardLibraryMasterImportAction = dryRun ? 'dry-run' : request.action || 'import';
    report.dryRun = dryRun;
    report.action = action;

    const persistence = deps.persistence || null;
    if (action === 'clear') {
      if (!persistence || !persistence.isReady() || typeof persistence.clearMasterLedgerProjectionImport !== 'function') {
        return { ...report, ok: false, error: 'persistence_clear_not_available' };
      }
      const cleared = persistence.clearMasterLedgerProjectionImport({ artifactDigest: loaded.artifactDigest });
      return { ...report, dryRun: false, action, clearedRows: cleared.deleted };
    }

    if (dryRun) return report;
    if (!persistence || !persistence.isReady()) {
      return { ...report, ok: false, error: 'persistence_not_ready' };
    }

    let clearedRows = 0;
    if (request.clearImportedFirst && typeof persistence.clearMasterLedgerProjectionImport === 'function') {
      clearedRows = persistence.clearMasterLedgerProjectionImport({ artifactDigest: loaded.artifactDigest }).deleted;
    }

    const importedAt = deps.now ? deps.now() : new Date().toISOString();
    const batchSize =
      typeof request.batchSize === 'number' && Number.isFinite(request.batchSize) && request.batchSize > 0
        ? Math.min(1000, Math.floor(request.batchSize))
        : 250;
    const cards = loaded.cards.slice(0, report.scannedCards);
    const batch: HypercoreEvent<CardCreatedPayload | CardDeletedPayload>[] = [];
    let appliedEvents = 0;
    let batches = 0;
    const flush = async () => {
      if (batch.length === 0) return;
      await persistence.applyEvents(batch);
      appliedEvents += batch.length;
      batches += 1;
      batch.length = 0;
    };

    for (const card of cards) {
      const event = buildMasterLedgerProjectionEvent(card, {
        artifactPath: loaded.artifactPath,
        artifactDigest: loaded.artifactDigest,
        generatedAt: loaded.generatedAt,
        importedAt,
        includeOverlays: request.includeOverlays === true,
      });
      if (!event) continue;
      batch.push(event);
      if (batch.length >= batchSize) await flush();
    }
    await flush();

    return {
      ...report,
      dryRun: false,
      action,
      importedCards: appliedEvents,
      appliedEvents,
      batches,
      clearedRows,
    };
  } catch (error) {
    return {
      ok: false,
      dryRun: request.dryRun !== false,
      action: request.action || 'dry-run',
      artifactPath: path.resolve(request.artifactPath || DEFAULT_MASTER_LEDGER_ARTIFACT_PATH),
      totalCards: 0,
      scannedCards: 0,
      importedCards: 0,
      appliedEvents: 0,
      batches: 0,
      clearedRows: 0,
      estimatedIndexBytes: 0,
      projectedRows: { cards: 0, facetValues: 0, sourceRefs: 0 },
      counts: { sources: {}, grades: {}, types: {}, validationStates: {} },
      mediaBearingCards: 0,
      conflicts: {
        duplicateMasterCardIds: 0,
        duplicateSourceLocalIds: 0,
        duplicateMediaPaths: 0,
        similarTitleTypeCollisions: 0,
        samples: { masterCardIds: [], sourceLocalIds: [], mediaPaths: [], titleTypes: [] },
      },
      error: error instanceof Error ? error.message : String(error),
    };
  }
};
