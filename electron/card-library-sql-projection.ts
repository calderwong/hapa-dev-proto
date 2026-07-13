export type CardLibrarySqlFacetKind =
  | 'type'
  | 'raw-type-label'
  | 'source'
  | 'source-ref'
  | 'tag'
  | 'schema'
  | 'media-kind'
  | 'grade'
  | 'validation';

export type CardLibrarySqlFacetRow = {
  cardId: string;
  facet: CardLibrarySqlFacetKind;
  value: string;
  valueNorm: string;
};

export type CardLibrarySqlSourceRefRow = {
  cardId: string;
  sourceId: string;
  localId?: string;
  rawType?: string;
  path?: string;
  uri?: string;
  observedAt?: string;
};

export type CardLibrarySqlProjectionFields = {
  masterCardId?: string;
  stableKey?: string;
  typeId?: string;
  typeName?: string;
  rawTypeLabels: string[];
  sourceGroups: string[];
  sourceRefs: Omit<CardLibrarySqlSourceRefRow, 'cardId'>[];
  tags: string[];
  schemaVersions: string[];
  mediaKinds: string[];
  qualityGrade?: string;
  qualityRank?: number;
  validationState?: string;
  imageCount: number;
  videoCount: number;
  audioCount: number;
  assetCount: number;
  inboundCount: number;
  outboundCount: number;
  searchText?: string;
};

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

const normalizeFacetText = (value: string): string => value.trim().toLowerCase();

export const normalizeCardLibrarySqlFacetValue = (value: unknown): string | undefined => {
  const text = asString(value);
  return text ? normalizeFacetText(text) : undefined;
};

const pushUnique = (out: string[], seen: Set<string>, value: unknown) => {
  if (Array.isArray(value)) {
    for (const item of value) pushUnique(out, seen, item);
    return;
  }
  if (isRecord(value)) {
    pushUnique(out, seen, value.label);
    pushUnique(out, seen, value.name);
    pushUnique(out, seen, value.title);
    pushUnique(out, seen, value.id);
    return;
  }
  const text = asString(value);
  if (!text) return;
  const key = normalizeFacetText(text);
  if (seen.has(key)) return;
  seen.add(key);
  out.push(text);
};

const normalizeStringList = (...values: unknown[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) pushUnique(out, seen, value);
  return out;
};

const legacyTypeName = (type?: string, mediaKind?: string): string | undefined => {
  if (type === 'set' || type === 'merged-set') return 'Set Card';
  if (mediaKind) return `${mediaKind.slice(0, 1).toUpperCase()}${mediaKind.slice(1)} Card`;
  return type ? `${type.slice(0, 1).toUpperCase()}${type.slice(1)} Card` : undefined;
};

const normalizeSourceRefs = (value: unknown): Omit<CardLibrarySqlSourceRefRow, 'cardId'>[] => {
  if (!Array.isArray(value)) return [];
  const out: Omit<CardLibrarySqlSourceRefRow, 'cardId'>[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isRecord(item)) continue;
    const sourceId = asString(item.sourceId) || asString(item.source) || asString(item.sourceGroup);
    if (!sourceId) continue;
    const ref = {
      sourceId,
      localId: asString(item.localId) || asString(item.id),
      rawType: asString(item.rawType) || asString(item.rawLabel),
      path: asString(item.path),
      uri: asString(item.uri),
      observedAt: asString(item.observedAt) || asString(item.updatedAt) || asString(item.createdAt),
    };
    const key = [ref.sourceId, ref.localId || '', ref.rawType || '', ref.path || '', ref.uri || '']
      .join('\u0000')
      .toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }
  return out;
};

const collectSchemaVersions = (metadata: Record<string, unknown>): string[] => {
  const versions = normalizeStringList(metadata.schemaVersions, metadata.schemaVersion, metadata.masterSchemaVersion, metadata.librarySchemaVersion);
  const seen = new Set(versions.map(normalizeFacetText));
  const overlays = readRecord(metadata, 'overlays');
  for (const overlay of Object.values(overlays)) {
    if (!isRecord(overlay)) continue;
    const sample = readRecord(overlay, 'sample');
    for (const version of normalizeStringList(overlay.schemaVersion, sample.schemaVersion)) {
      const key = normalizeFacetText(version);
      if (seen.has(key)) continue;
      seen.add(key);
      versions.push(version);
    }
  }
  return versions;
};

const readMediaCount = (
  metadata: Record<string, unknown>,
  media: Record<string, unknown>,
  mediaCounts: Record<string, unknown>,
  canonicalKey: string,
  pluralKey: string,
): number =>
  asNumber(media[canonicalKey]) ??
  asNumber(mediaCounts[canonicalKey]) ??
  asNumber(mediaCounts[pluralKey]) ??
  asNumber(metadata[canonicalKey]) ??
  0;

export const extractCardLibrarySqlProjectionFields = (input: {
  id?: unknown;
  type?: unknown;
  mediaKind?: unknown;
  name?: unknown;
  lore?: unknown;
  contentText?: unknown;
  tier?: unknown;
  metadata?: unknown;
}): CardLibrarySqlProjectionFields => {
  const metadata = isRecord(input.metadata) ? input.metadata : {};
  const media = readRecord(metadata, 'media');
  const mediaCounts = readRecord(metadata, 'mediaCounts');
  const relationships = readRecord(metadata, 'relationships');
  const relationshipCounts = readRecord(metadata, 'relationshipCounts');
  const validation = readRecord(metadata, 'validation');
  const qualityEvaluation = readRecord(metadata, 'qualityEvaluation');
  const type = asString(input.type) || asString(metadata.cardType) || asString(metadata.type);
  const mediaKind = asString(input.mediaKind) || asString(metadata.mediaKind) || asString(metadata.representativeMediaKind);

  const imageCount = Math.max(
    readMediaCount(metadata, media, mediaCounts, 'imageCount', 'images'),
    mediaKind === 'image' || metadata.hasImages === true ? 1 : 0,
  );

  const searchText = normalizeStringList(
    metadata.searchText,
    input.name,
    metadata.name,
    metadata.title,
    input.lore,
    metadata.lore,
    input.contentText,
    metadata.summary,
    metadata.excerpt,
    metadata.provider,
    metadata.model,
    metadata.typeName,
    metadata.typeId,
    metadata.tags,
  ).join(' ');

  return {
    masterCardId: asString(metadata.masterCardId),
    stableKey: asString(metadata.stableKey),
    typeId: asString(metadata.typeId) || asString(metadata.masterTypeId) || type || mediaKind,
    typeName: asString(metadata.typeName) || asString(metadata.masterTypeName) || legacyTypeName(type, mediaKind),
    rawTypeLabels: normalizeStringList(metadata.rawTypeLabels, metadata.rawTypeLabel, type),
    sourceGroups: normalizeStringList(metadata.sourceGroups, metadata.sourceGroup, metadata.source, metadata.provider),
    sourceRefs: normalizeSourceRefs(metadata.sourceRefs),
    tags: normalizeStringList(metadata.tags, metadata.keyTerms, metadata.skills),
    schemaVersions: collectSchemaVersions(metadata),
    mediaKinds: normalizeStringList(mediaKind, metadata.representativeMediaKind),
    qualityGrade: asString(metadata.qualityGrade) || asString(qualityEvaluation.grade) || asString(metadata.grade),
    qualityRank: asNumber(metadata.qualityRank) ?? asNumber(qualityEvaluation.rank) ?? asNumber(input.tier),
    validationState: asString(metadata.validationState) || asString(validation.state),
    imageCount,
    videoCount: readMediaCount(metadata, media, mediaCounts, 'videoCount', 'videos'),
    audioCount: readMediaCount(metadata, media, mediaCounts, 'audioCount', 'audio'),
    assetCount: readMediaCount(metadata, media, mediaCounts, 'assetCount', 'assets'),
    inboundCount: asNumber(relationships.inboundCount) ?? asNumber(relationshipCounts.inboundCount) ?? asNumber(relationshipCounts.inbound) ?? 0,
    outboundCount: asNumber(relationships.outboundCount) ?? asNumber(relationshipCounts.outboundCount) ?? asNumber(relationshipCounts.outbound) ?? 0,
    searchText: searchText || undefined,
  };
};

export const buildCardLibrarySqlFacetRows = (
  cardId: string,
  fields: CardLibrarySqlProjectionFields,
): CardLibrarySqlFacetRow[] => {
  const rows: CardLibrarySqlFacetRow[] = [];
  const seen = new Set<string>();
  const add = (facet: CardLibrarySqlFacetKind, value: unknown) => {
    const text = asString(value);
    if (!text) return;
    const valueNorm = normalizeFacetText(text);
    const key = `${facet}\u0000${valueNorm}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ cardId, facet, value: text, valueNorm });
  };

  add('type', fields.typeName || fields.typeId);
  add('type', fields.typeId);
  for (const value of fields.rawTypeLabels) add('raw-type-label', value);
  for (const value of fields.sourceGroups) add('source', value);
  for (const ref of fields.sourceRefs) {
    add('source-ref', ref.sourceId);
    if (ref.localId) add('source-ref', `${ref.sourceId}:${ref.localId}`);
  }
  for (const value of fields.tags) add('tag', value);
  for (const value of fields.schemaVersions) add('schema', value);
  for (const value of fields.mediaKinds) add('media-kind', value);
  add('grade', fields.qualityGrade);
  add('validation', fields.validationState);

  return rows;
};

export const buildCardLibrarySqlSourceRefRows = (
  cardId: string,
  fields: CardLibrarySqlProjectionFields,
): CardLibrarySqlSourceRefRow[] =>
  fields.sourceRefs.map((ref) => ({
    cardId,
    ...ref,
  }));
