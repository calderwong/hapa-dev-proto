export const CARD_LIBRARY_ES_INDEX_VERSION = 'hapa-card-library-v1';

export type CardLibraryElasticsearchDocument = {
  id: string;
  masterCardId?: string;
  stableKey?: string;
  title?: string;
  typeId?: string;
  typeName?: string;
  sourceGroups: string[];
  sourceRefs: Array<{ sourceId: string; localId?: string; rawType?: string; path?: string; uri?: string }>;
  tags: string[];
  schemaVersions: string[];
  qualityGrade?: string;
  qualityRank?: number;
  validationState?: string;
  mediaKind?: string;
  mediaCounts: { imageCount: number; videoCount: number; audioCount: number; assetCount: number };
  relationshipClasses: string[];
  relationshipCounts: { inboundCount: number; outboundCount: number };
  paths: string[];
  searchText?: string;
  updatedAt?: string;
};

export type CardLibraryElasticsearchQueryInput = {
  query?: string;
  limit?: number;
  cursor?: number;
  sortBy?: string;
  filters?: {
    types?: string[];
    sources?: string[];
    tags?: string[];
    grades?: string[];
    schemas?: string[];
    validationStates?: string[];
    mediaKinds?: string[];
    relationshipClasses?: string[];
  };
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

const normalizeStrings = (...values: unknown[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (isRecord(value)) {
      visit(value.label);
      visit(value.name);
      visit(value.title);
      visit(value.id);
      return;
    }
    const text = asString(value);
    if (!text) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(text);
  };
  for (const value of values) visit(value);
  return out;
};

const readRecord = (record: Record<string, unknown>, key: string): Record<string, unknown> =>
  isRecord(record[key]) ? record[key] : {};

const readSourceRefs = (value: unknown): CardLibraryElasticsearchDocument['sourceRefs'] => {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((ref) => ({
    sourceId: asString(ref.sourceId) || asString(ref.source) || 'unknown',
    localId: asString(ref.localId) || asString(ref.id),
    rawType: asString(ref.rawType) || asString(ref.rawLabel),
    path: asString(ref.path),
    uri: asString(ref.uri),
  })).filter((ref) => ref.sourceId !== 'unknown' || ref.localId || ref.path || ref.uri);
};

export const buildCardLibraryElasticsearchMapping = () => ({
  index: CARD_LIBRARY_ES_INDEX_VERSION,
  settings: {
    number_of_shards: 1,
    number_of_replicas: 0,
    analysis: {
      analyzer: {
        hapa_card_text: {
          type: 'custom',
          tokenizer: 'standard',
          filter: ['lowercase', 'asciifolding'],
        },
      },
    },
  },
  mappings: {
    dynamic: false,
    properties: {
      id: { type: 'keyword' },
      masterCardId: { type: 'keyword' },
      stableKey: { type: 'keyword' },
      title: { type: 'text', analyzer: 'hapa_card_text', fields: { keyword: { type: 'keyword', ignore_above: 256 } } },
      typeId: { type: 'keyword' },
      typeName: { type: 'keyword' },
      sourceGroups: { type: 'keyword' },
      sourceRefs: {
        type: 'nested',
        properties: {
          sourceId: { type: 'keyword' },
          localId: { type: 'keyword' },
          rawType: { type: 'keyword' },
          path: { type: 'keyword' },
          uri: { type: 'keyword' },
        },
      },
      tags: { type: 'keyword' },
      schemaVersions: { type: 'keyword' },
      qualityGrade: { type: 'keyword' },
      qualityRank: { type: 'integer' },
      validationState: { type: 'keyword' },
      mediaKind: { type: 'keyword' },
      mediaCounts: {
        properties: {
          imageCount: { type: 'integer' },
          videoCount: { type: 'integer' },
          audioCount: { type: 'integer' },
          assetCount: { type: 'integer' },
        },
      },
      relationshipClasses: { type: 'keyword' },
      relationshipCounts: {
        properties: {
          inboundCount: { type: 'integer' },
          outboundCount: { type: 'integer' },
        },
      },
      paths: { type: 'keyword' },
      searchText: { type: 'text', analyzer: 'hapa_card_text' },
      updatedAt: { type: 'date' },
    },
  },
});

export const projectCardLibraryElasticsearchDocument = (input: Record<string, unknown>): CardLibraryElasticsearchDocument => {
  const media = readRecord(input, 'media');
  const mediaCounts = readRecord(input, 'mediaCounts');
  const relationships = readRecord(input, 'relationships');
  const relationshipCounts = readRecord(input, 'relationshipCounts');
  const byClass = readRecord(relationships, 'byClass');
  const paths = normalizeStrings(input.primaryPath, media.primaryPath, input.mediaLocalPath, input.representativeMediaLocalPath);
  return {
    id: asString(input.cardId) || asString(input.id) || asString(input.masterCardId) || asString(input.stableKey) || 'unknown-card',
    masterCardId: asString(input.masterCardId),
    stableKey: asString(input.stableKey),
    title: asString(input.title) || asString(input.name),
    typeId: asString(input.typeId) || asString(input.masterTypeId) || asString(input.cardType),
    typeName: asString(input.typeName) || asString(input.masterTypeName),
    sourceGroups: normalizeStrings(input.sourceGroups, input.source, input.provider),
    sourceRefs: readSourceRefs(input.sourceRefs),
    tags: normalizeStrings(input.tags, input.keyTerms, input.skills),
    schemaVersions: normalizeStrings(input.schemaVersions, input.schemaVersion, input.masterSchemaVersion, input.librarySchemaVersion),
    qualityGrade: asString(input.qualityGrade) || asString(readRecord(input, 'qualityEvaluation').grade),
    qualityRank: asNumber(input.qualityRank) ?? asNumber(readRecord(input, 'qualityEvaluation').rank),
    validationState: asString(input.validationState) || asString(readRecord(input, 'validation').state),
    mediaKind: asString(input.mediaKind) || asString(input.representativeMediaKind),
    mediaCounts: {
      imageCount: asNumber(media.imageCount) ?? asNumber(mediaCounts.imageCount) ?? asNumber(mediaCounts.images) ?? 0,
      videoCount: asNumber(media.videoCount) ?? asNumber(mediaCounts.videoCount) ?? asNumber(mediaCounts.videos) ?? 0,
      audioCount: asNumber(media.audioCount) ?? asNumber(mediaCounts.audioCount) ?? asNumber(mediaCounts.audio) ?? 0,
      assetCount: asNumber(media.assetCount) ?? asNumber(mediaCounts.assetCount) ?? asNumber(mediaCounts.assets) ?? 0,
    },
    relationshipClasses: normalizeStrings(Object.keys(byClass)),
    relationshipCounts: {
      inboundCount: asNumber(relationships.inboundCount) ?? asNumber(relationshipCounts.inboundCount) ?? asNumber(relationshipCounts.inbound) ?? 0,
      outboundCount: asNumber(relationships.outboundCount) ?? asNumber(relationshipCounts.outboundCount) ?? asNumber(relationshipCounts.outbound) ?? 0,
    },
    paths,
    searchText: asString(input.searchText) || normalizeStrings(input.title, input.name, input.summary, input.excerpt, input.tags).join(' '),
    updatedAt: asString(input.updatedAt),
  };
};

const termsFilter = (field: string, values: string[] | undefined) =>
  values && values.length > 0 ? { terms: { [field]: values } } : null;

export const buildCardLibraryElasticsearchQuery = (input: CardLibraryElasticsearchQueryInput = {}) => {
  const filters = [
    termsFilter('typeId', input.filters?.types),
    termsFilter('sourceGroups', input.filters?.sources),
    termsFilter('tags', input.filters?.tags),
    termsFilter('qualityGrade', input.filters?.grades),
    termsFilter('schemaVersions', input.filters?.schemas),
    termsFilter('validationState', input.filters?.validationStates),
    termsFilter('mediaKind', input.filters?.mediaKinds),
    termsFilter('relationshipClasses', input.filters?.relationshipClasses),
  ].filter(Boolean);

  const must = input.query
    ? [{
        multi_match: {
          query: input.query,
          type: 'best_fields',
          fields: [
            'title^5',
            'typeName^3',
            'tags^3',
            'sourceGroups^2',
            'qualityGrade^2',
            'schemaVersions^2',
            'searchText',
            'paths',
            'sourceRefs.localId',
          ],
          fuzziness: 'AUTO',
        },
      }]
    : [{ match_all: {} }];

  const sort = (() => {
    switch (input.sortBy) {
      case 'quality-high':
        return [{ qualityRank: 'desc' }, { updatedAt: 'desc' }, '_score'];
      case 'quality-low':
        return [{ qualityRank: 'asc' }, { updatedAt: 'desc' }, '_score'];
      case 'name-az':
        return [{ 'title.keyword': 'asc' }, '_score'];
      case 'name-za':
        return [{ 'title.keyword': 'desc' }, '_score'];
      case 'oldest':
        return [{ updatedAt: 'asc' }, '_score'];
      case 'newest':
      default:
        return input.query ? ['_score', { updatedAt: 'desc' }] : [{ updatedAt: 'desc' }, '_score'];
    }
  })();

  return {
    index: CARD_LIBRARY_ES_INDEX_VERSION,
    from: Math.max(0, input.cursor || 0),
    size: Math.max(1, Math.min(500, input.limit || 120)),
    track_total_hits: true,
    query: {
      bool: {
        must,
        filter: filters,
      },
    },
    sort,
    _source: ['id', 'masterCardId', 'stableKey', 'title', 'typeId', 'typeName', 'sourceGroups', 'tags', 'qualityGrade', 'qualityRank', 'validationState', 'mediaKind', 'updatedAt'],
    highlight: {
      fields: {
        title: {},
        searchText: {},
      },
    },
  };
};
