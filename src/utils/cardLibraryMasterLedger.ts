import type {
  CardLibraryFacetMetadata,
  MasterCardLibraryRecord,
  MasterCardMediaSummary,
  MasterCardRelationshipSummary,
  MasterCardSourceRef,
} from '../types/masterCardLibrary.ts';
import type { CardIndexEntry } from '../types/cardIndexEntry.ts';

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

const pushUnique = (out: string[], seen: Set<string>, value: unknown) => {
  const text = asString(value);
  if (!text) return;
  const key = text.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  out.push(text);
};

export const normalizeFacetStringList = (...values: unknown[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (isRecord(value)) {
      pushUnique(out, seen, value.name);
      pushUnique(out, seen, value.label);
      pushUnique(out, seen, value.title);
      pushUnique(out, seen, value.id);
      return;
    }
    pushUnique(out, seen, value);
  };
  for (const value of values) visit(value);
  return out;
};

const normalizeSourceRefs = (value: unknown): MasterCardSourceRef[] => {
  if (!Array.isArray(value)) return [];
  const refs: MasterCardSourceRef[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const sourceId = asString(item.sourceId) || asString(item.source) || asString(item.sourceGroup);
    if (!sourceId) continue;
    refs.push({
      sourceId,
      localId: asString(item.localId) || asString(item.id),
      rawType: asString(item.rawType) || asString(item.rawLabel),
      path: asString(item.path),
      uri: asString(item.uri),
      observedAt: asString(item.observedAt) || asString(item.updatedAt) || asString(item.createdAt),
    });
  }
  return refs;
};

const emptyMediaCounts = (): MasterCardMediaSummary => ({
  imageCount: 0,
  videoCount: 0,
  audioCount: 0,
  assetCount: 0,
});

const normalizeMediaSummary = (value: unknown, fallback: Record<string, unknown> = {}): MasterCardMediaSummary => {
  const media = isRecord(value) ? value : {};
  const mediaCounts = readRecord(fallback, 'mediaCounts');
  const summary = emptyMediaCounts();
  summary.imageCount = asNumber(media.imageCount) ?? asNumber(mediaCounts.images) ?? asNumber(mediaCounts.imageCount) ?? 0;
  summary.videoCount = asNumber(media.videoCount) ?? asNumber(mediaCounts.videos) ?? asNumber(mediaCounts.videoCount) ?? 0;
  summary.audioCount = asNumber(media.audioCount) ?? asNumber(mediaCounts.audio) ?? asNumber(mediaCounts.audioCount) ?? 0;
  summary.assetCount = asNumber(media.assetCount) ?? asNumber(mediaCounts.assets) ?? asNumber(mediaCounts.assetCount) ?? 0;
  summary.weightBytes = asNumber(media.weightBytes);
  summary.imageWeightBytes = asNumber(media.imageWeightBytes);
  summary.videoWeightBytes = asNumber(media.videoWeightBytes);
  summary.audioWeightBytes = asNumber(media.audioWeightBytes);
  summary.assetWeightBytes = asNumber(media.assetWeightBytes);
  summary.primaryPath = asString(media.primaryPath) || asString(fallback.primaryPath);
  const samples = readArray(media, 'samples')
    .filter(isRecord)
    .map((sample) => ({
      kind: asString(sample.kind),
      path: asString(sample.path),
      mime: asString(sample.mime),
      bytes: asNumber(sample.bytes),
    }))
    .filter((sample) => sample.kind || sample.path || sample.mime || typeof sample.bytes === 'number');
  if (samples.length > 0) summary.samples = samples;
  return summary;
};

const normalizeRelationshipSummary = (value: unknown, fallback: Record<string, unknown> = {}): MasterCardRelationshipSummary => {
  const relationships = isRecord(value) ? value : {};
  const relationshipCounts = readRecord(fallback, 'relationshipCounts');
  return {
    inboundCount: asNumber(relationships.inboundCount) ?? asNumber(relationshipCounts.inbound) ?? asNumber(relationshipCounts.inboundCount) ?? 0,
    outboundCount: asNumber(relationships.outboundCount) ?? asNumber(relationshipCounts.outbound) ?? asNumber(relationshipCounts.outboundCount) ?? 0,
    byRelation: isRecord(relationships.byRelation) ? (relationships.byRelation as Record<string, number>) : undefined,
    byClass: isRecord(relationships.byClass) ? (relationships.byClass as Record<string, number>) : undefined,
    samples: readArray(relationships, 'samples').filter(isRecord).map((sample) => ({
      from: asString(sample.from),
      fromTitle: asString(sample.fromTitle),
      relation: asString(sample.relation),
      relationClass: asString(sample.relationClass),
      to: asString(sample.to),
      toTitle: asString(sample.toTitle),
      sourceId: asString(sample.sourceId),
    })),
  };
};

const collectSchemaVersions = (record: Record<string, unknown>): string[] => {
  const versions = normalizeFacetStringList(record.schemaVersion, record.masterSchemaVersion, record.librarySchemaVersion);
  const seen = new Set(versions.map((value) => value.toLowerCase()));
  const overlays = readRecord(record, 'overlays');
  for (const overlay of Object.values(overlays)) {
    if (!isRecord(overlay)) continue;
    const sample = readRecord(overlay, 'sample');
    for (const value of normalizeFacetStringList(overlay.schemaVersion, sample.schemaVersion)) {
      const key = value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      versions.push(value);
    }
  }
  return versions;
};

export const isMasterCardLibraryRecord = (value: unknown): value is Record<string, unknown> =>
  isRecord(value) && !!asString(value.masterCardId);

export const normalizeMasterCardLibraryRecord = (value: unknown): MasterCardLibraryRecord | null => {
  if (!isMasterCardLibraryRecord(value)) return null;
  const media = normalizeMediaSummary(value.media, value);
  const relationships = normalizeRelationshipSummary(value.relationships, value);
  const validation = readRecord(value, 'validation');
  return {
    masterCardId: asString(value.masterCardId) as string,
    stableKey: asString(value.stableKey),
    title: asString(value.title) || asString(value.name),
    typeId: asString(value.typeId),
    typeName: asString(value.typeName),
    qualityGrade: asString(value.qualityGrade),
    qualityRank: asNumber(value.qualityRank),
    status: asString(value.status),
    summary: asString(value.summary),
    excerpt: asString(value.excerpt),
    tags: normalizeFacetStringList(value.tags),
    rawTypeLabels: normalizeFacetStringList(value.rawTypeLabels),
    sourceGroups: normalizeFacetStringList(value.sourceGroups),
    sourceRefs: normalizeSourceRefs(value.sourceRefs),
    media,
    relationships,
    overlays: isRecord(value.overlays) ? value.overlays : undefined,
    validation: {
      state: asString(validation.state) || asString(value.validationState),
      missing: normalizeFacetStringList(validation.missing),
      warnings: normalizeFacetStringList(validation.warnings),
    },
    qualityEvaluation: isRecord(value.qualityEvaluation) ? value.qualityEvaluation : undefined,
    createdAt: asString(value.createdAt),
    updatedAt: asString(value.updatedAt),
    searchText: asString(value.searchText),
    stableKeyDigest: asString(value.stableKeyDigest),
    raw: value,
  };
};

const legacyTypeName = (record: Record<string, unknown>): string | undefined => {
  const cardType = asString(record.cardType);
  if (cardType === 'set' || cardType === 'merged-set') return 'Set Card';
  const mediaKind = asString(record.mediaKind);
  if (mediaKind) return `${mediaKind.slice(0, 1).toUpperCase()}${mediaKind.slice(1)} Card`;
  return cardType ? `${cardType.slice(0, 1).toUpperCase()}${cardType.slice(1)} Card` : undefined;
};

export const extractCardLibraryFacetMetadata = (value: unknown): CardLibraryFacetMetadata => {
  const record = isRecord(value) ? value : {};
  const master = normalizeMasterCardLibraryRecord(record);
  if (master) {
    return {
      masterCardId: master.masterCardId,
      stableKey: master.stableKey,
      typeId: master.typeId,
      typeName: master.typeName,
      rawTypeLabels: master.rawTypeLabels || [],
      sourceGroups: master.sourceGroups || [],
      sourceRefs: master.sourceRefs || [],
      tags: master.tags || [],
      schemaVersions: collectSchemaVersions(record),
      qualityGrade: master.qualityGrade,
      qualityRank: master.qualityRank,
      validationState: master.validation?.state,
      mediaCounts: {
        imageCount: master.media?.imageCount || 0,
        videoCount: master.media?.videoCount || 0,
        audioCount: master.media?.audioCount || 0,
        assetCount: master.media?.assetCount || 0,
      },
      relationshipCounts: {
        inboundCount: master.relationships?.inboundCount || 0,
        outboundCount: master.relationships?.outboundCount || 0,
      },
      searchText: master.searchText,
    };
  }

  const cardRecord = readRecord(record, 'cardRecord');
  const cardData = readRecord(record, 'cardData');
  const raw = readRecord(record, 'raw');
  const media = normalizeMediaSummary(record.media, record);
  const sourceGroups = normalizeFacetStringList(record.sourceGroups, record.source, record.provider, 'hapa-dev-proto');
  return {
    masterCardId: asString(record.masterCardId),
    stableKey: asString(record.stableKey),
    typeId: asString(record.typeId) || asString(record.cardType) || asString(record.mediaKind),
    typeName: asString(record.typeName) || legacyTypeName(record),
    rawTypeLabels: normalizeFacetStringList(record.rawTypeLabels, record.cardType, record.subType),
    sourceGroups,
    sourceRefs: normalizeSourceRefs(record.sourceRefs),
    tags: normalizeFacetStringList(
      record.tags,
      record.keyTerms,
      record.skills,
      cardRecord.tags,
      cardRecord.keyTerms,
      cardRecord.skills,
      cardData.tags,
      raw.tags,
    ),
    schemaVersions: collectSchemaVersions(record),
    qualityGrade: asString(record.qualityGrade) || asString(record.grade),
    qualityRank: asNumber(record.qualityRank),
    validationState: asString(record.validationState) || asString(readRecord(record, 'validation').state),
    mediaCounts: {
      imageCount: media.imageCount,
      videoCount: media.videoCount,
      audioCount: media.audioCount,
      assetCount: media.assetCount,
    },
    relationshipCounts: normalizeRelationshipSummary(record.relationships, record).byRelation
      ? normalizeRelationshipSummary(record.relationships, record)
      : {
          inboundCount: asNumber(record.inboundCount) || 0,
          outboundCount: asNumber(record.outboundCount) || 0,
        },
    searchText: asString(record.searchText),
  };
};

export const applyCardLibraryFacetMetadata = <T extends CardIndexEntry>(entry: T, source: unknown = entry): T => {
  const facets = extractCardLibraryFacetMetadata(source);
  return {
    ...entry,
    masterCardId: facets.masterCardId,
    stableKey: facets.stableKey,
    masterTypeId: facets.typeId,
    masterTypeName: facets.typeName,
    rawTypeLabels: facets.rawTypeLabels,
    sourceGroups: facets.sourceGroups,
    sourceRefs: facets.sourceRefs,
    tags: facets.tags,
    schemaVersions: facets.schemaVersions,
    qualityGrade: facets.qualityGrade,
    qualityRank: facets.qualityRank,
    validationState: facets.validationState,
    mediaCounts: facets.mediaCounts,
    relationshipCounts: facets.relationshipCounts,
    searchText: facets.searchText,
    masterFacetMetadata: facets,
  };
};
