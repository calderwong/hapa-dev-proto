import { createHash } from 'crypto';

export type CardLibraryOverlayEditInput = {
  cardId?: string;
  masterCardId?: string;
  stableKey?: string;
  actor?: string;
  reason?: string;
  addTags?: string[];
  removeTags?: string[];
  note?: string;
  hidden?: boolean;
  archived?: boolean;
  gradeOverride?: string;
  originalQualityGrade?: string;
  originalQualityEvaluation?: unknown;
  sourceRefs?: Array<Record<string, unknown>>;
};

export type CardLibraryOverlayRecord = {
  type: 'card-library-local-overlay';
  schemaVersion: 'hapa.card-library.overlay.v1';
  overlayId: string;
  cardId: string;
  masterCardId?: string;
  stableKey?: string;
  actor: string;
  createdAt: string;
  reason?: string;
  edit: {
    tags: {
      add: string[];
      remove: string[];
    };
    note?: string;
    hidden?: boolean;
    archived?: boolean;
    gradeOverride?: {
      grade: string;
      reason: string;
      originalQualityGrade?: string;
      originalQualityEvaluation?: unknown;
    };
  };
  sourceRefs: Array<Record<string, unknown>>;
  writeBoundary: {
    mutatesDevProtoOverlay: true;
    mutatesMasterLedger: false;
    mutatesOverwindCanonical: false;
    replayableFromAppendLog: true;
  };
};

export type CardLibraryBatchOverlaySelection =
  | { mode: 'ids'; cardIds: string[] }
  | { mode: 'query'; searchPayload: Record<string, unknown>; estimatedCount?: number };

export type CardLibraryBatchOverlayPlanInput = {
  selection: CardLibraryBatchOverlaySelection;
  edit: CardLibraryOverlayEditInput;
  chunkSize?: number;
};

export type CardLibraryPromotionInput = {
  cardId?: string;
  masterCardId?: string;
  stableKey?: string;
  title?: string;
  name?: string;
  mediaKind?: string;
  typeId?: string;
  typeName?: string;
  sourceGroups?: string[];
  sourceRefs?: Array<Record<string, unknown>>;
  tags?: string[];
  schemaVersions?: string[];
  qualityGrade?: string;
  qualityRank?: number;
  qualityEvaluation?: unknown;
  actor?: string;
  reason?: string;
};

const cleanString = (value: unknown, max = 400): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, max) : undefined;
};

const cleanList = (values: unknown, maxItems = 100): string[] => {
  if (!Array.isArray(values)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const text = cleanString(value, 160);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
};

const stableDigest = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex');

const chunkIds = (ids: string[], chunkSize: number): string[][] => {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += chunkSize) chunks.push(ids.slice(i, i + chunkSize));
  return chunks;
};

export const buildCardLibraryOverlayRecord = (
  input: CardLibraryOverlayEditInput,
  options: { now?: string; actor?: string } = {},
): CardLibraryOverlayRecord => {
  const cardId = cleanString(input.cardId, 220);
  if (!cardId) throw new Error('cardId is required for a Card Library overlay edit.');
  const createdAt = options.now || new Date().toISOString();
  const actor = cleanString(input.actor, 120) || cleanString(options.actor, 120) || 'hapa-dev-proto';
  const addTags = cleanList(input.addTags, 250);
  const removeTags = cleanList(input.removeTags, 250);
  const reason = cleanString(input.reason, 800);
  const gradeOverride = cleanString(input.gradeOverride, 80);
  const overlayId = `overlay_${stableDigest({
    cardId,
    masterCardId: input.masterCardId,
    stableKey: input.stableKey,
    actor,
    createdAt,
    addTags,
    removeTags,
    note: input.note,
    gradeOverride,
  }).slice(0, 24)}`;

  return {
    type: 'card-library-local-overlay',
    schemaVersion: 'hapa.card-library.overlay.v1',
    overlayId,
    cardId,
    masterCardId: cleanString(input.masterCardId, 220),
    stableKey: cleanString(input.stableKey, 320),
    actor,
    createdAt,
    reason,
    edit: {
      tags: {
        add: addTags,
        remove: removeTags,
      },
      note: cleanString(input.note, 5000),
      hidden: input.hidden === true ? true : undefined,
      archived: input.archived === true ? true : undefined,
      gradeOverride: gradeOverride
        ? {
            grade: gradeOverride,
            reason: reason || 'manual_override',
            originalQualityGrade: cleanString(input.originalQualityGrade, 80),
            originalQualityEvaluation: input.originalQualityEvaluation,
          }
        : undefined,
    },
    sourceRefs: Array.isArray(input.sourceRefs) ? input.sourceRefs.slice(0, 64) : [],
    writeBoundary: {
      mutatesDevProtoOverlay: true,
      mutatesMasterLedger: false,
      mutatesOverwindCanonical: false,
      replayableFromAppendLog: true,
    },
  };
};

export const buildCardLibraryBatchOverlayPlan = (input: CardLibraryBatchOverlayPlanInput) => {
  const chunkSize = Math.min(1000, Math.max(1, Math.floor(input.chunkSize || 250)));
  if (input.selection.mode === 'ids') {
    const cardIds = cleanList(input.selection.cardIds, 100000);
    return {
      mode: 'ids' as const,
      selectedCount: cardIds.length,
      chunkSize,
      chunks: chunkIds(cardIds, chunkSize),
      hydratesFullLibrary: false,
      editPreview: buildCardLibraryOverlayRecord({ ...input.edit, cardId: cardIds[0] || input.edit.cardId || 'preview' }, { now: 'preview' }),
    };
  }

  return {
    mode: 'query' as const,
    selectedCount: typeof input.selection.estimatedCount === 'number' ? input.selection.estimatedCount : null,
    chunkSize,
    searchPayload: input.selection.searchPayload,
    cursorStrategy: 'paged-search-facade',
    hydratesFullLibrary: false,
    editPreview: buildCardLibraryOverlayRecord({ ...input.edit, cardId: input.edit.cardId || 'query-preview' }, { now: 'preview' }),
  };
};

export const buildCardLibraryPromotionIndexRecord = (
  input: CardLibraryPromotionInput,
  options: { now?: string; actor?: string } = {},
) => {
  const masterCardId = cleanString(input.masterCardId || input.cardId, 220);
  if (!masterCardId) throw new Error('masterCardId is required to promote a Card Library card.');
  const createdAt = options.now || new Date().toISOString();
  const actor = cleanString(input.actor, 120) || cleanString(options.actor, 120) || 'hapa-dev-proto';
  const promotedCardId = `devproto_${stableDigest({ masterCardId, stableKey: input.stableKey }).slice(0, 20)}`;
  const sourceRefs = Array.isArray(input.sourceRefs) ? input.sourceRefs.slice(0, 64) : [];
  const hasMasterRef = sourceRefs.some((ref) => cleanString(ref?.sourceId) === 'hapa-master-card-library');
  if (!hasMasterRef) {
    sourceRefs.push({
      sourceId: 'hapa-master-card-library',
      localId: masterCardId,
    });
  }

  return {
    type: 'card-index',
    cardType: 'standard',
    cardId: promotedCardId,
    coreName: promotedCardId,
    name: cleanString(input.title || input.name, 300) || masterCardId,
    createdAt,
    mediaKind: cleanString(input.mediaKind, 40),
    masterCardId,
    stableKey: cleanString(input.stableKey, 320),
    masterTypeId: cleanString(input.typeId, 160),
    masterTypeName: cleanString(input.typeName, 240),
    sourceGroups: cleanList(['hapa-dev-proto', ...(input.sourceGroups || [])], 64),
    sourceRefs,
    tags: cleanList(input.tags, 250),
    schemaVersions: cleanList(input.schemaVersions, 64),
    qualityGrade: cleanString(input.qualityGrade, 80),
    qualityRank: typeof input.qualityRank === 'number' ? input.qualityRank : undefined,
    promotion: {
      promotedFromMasterCardId: masterCardId,
      promotedAt: createdAt,
      actor,
      reason: cleanString(input.reason, 800),
      originalQualityEvaluation: input.qualityEvaluation,
      writeBoundary: {
        mutatesMasterLedger: false,
        mutatesOverwindCanonical: false,
        createsDevProtoCard: true,
      },
    },
  };
};
