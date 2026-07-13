import {
  type CardLibraryCacheState,
  type CardLibrarySearchBackend,
  getCardLibraryBackendStatus,
  makeCardLibraryQueryBackendFields,
  type CardLibraryOverwindSearchPage,
} from './card-library-overwind.ts';

export type CardLibraryGroupBy = 'none' | 'type' | 'source' | 'tag' | 'grade' | 'schema' | 'validation' | 'mediaKind' | 'relationshipClass';
export type CardLibraryBackendPreference = 'auto' | 'overwind' | 'sqlite' | 'local';

export type CardLibraryFacetBucket = {
  id: string;
  label: string;
  count: number;
};

export type CardLibraryFacetResponse = {
  types: CardLibraryFacetBucket[];
  sources: CardLibraryFacetBucket[];
  tags: CardLibraryFacetBucket[];
  grades: CardLibraryFacetBucket[];
  schemas: CardLibraryFacetBucket[];
  validationStates: CardLibraryFacetBucket[];
  mediaKinds: CardLibraryFacetBucket[];
};

export type CardLibraryGroupBucket = {
  id: string;
  label: string;
  count: number;
  itemIds: string[];
};

export type CardLibrarySearchFilters = {
  types: string[];
  filterTypes: string[];
  mediaKinds: string[];
  sources: string[];
  tags: string[];
  grades: string[];
  schemas: string[];
  validationStates: string[];
  contentProfile: 'all' | 'complete';
};

export type CardLibrarySearchRequest = {
  coreName: string;
  query?: string;
  search?: string;
  cursor?: number | string | null;
  limit: number;
  sortBy?: string;
  sort?: string;
  filters: CardLibrarySearchFilters;
  groupBy: CardLibraryGroupBy;
  includeFacets: boolean;
  backend: CardLibraryBackendPreference;
};

export type CardLibrarySearchInput = Partial<Omit<CardLibrarySearchRequest, 'filters'>> & {
  filters?: Partial<CardLibrarySearchFilters>;
  filterTypes?: string[];
  contentProfile?: 'all' | 'complete';
};

export type CardLibraryLocalSearchParams = {
  coreName: string;
  offset: number;
  limit: number;
  search?: string;
  sortBy?: string;
  filterTypes?: string[];
  contentProfile?: 'all' | 'complete';
  typeIds?: string[];
  mediaKinds?: string[];
  sourceGroups?: string[];
  tags?: string[];
  qualityGrades?: string[];
  schemaVersions?: string[];
  validationStates?: string[];
};

export type CardLibraryLocalSearchResult = {
  items: Record<string, unknown>[];
  total: number;
};

export type CardLibrarySearchResponse = {
  items: Record<string, unknown>[];
  nextCursor: number;
  hasMore: boolean;
  totalLength: number;
  facets: CardLibraryFacetResponse;
  groups: CardLibraryGroupBucket[];
  groupBy: CardLibraryGroupBy;
  backend: CardLibrarySearchBackend;
  searchBackend: CardLibrarySearchBackend;
  cacheState: CardLibraryCacheState;
  fallbackReason?: string;
  latencyMs: number;
  truthState: 'overwind-acknowledged' | 'local-stale';
  offline: boolean;
  staleAsOf?: string;
  asOfWatermark?: number;
  originWatermark?: number;
  projectionWatermarks?: Record<string, number | null>;
  consistencyState?: string;
  servingBackend?: string;
  fallbackPolicy?: { bounded: boolean; maxStaleSeconds: number; reversible: boolean };
};

export type CardLibrarySearchDeps = {
  localSearch: (params: CardLibraryLocalSearchParams) => Promise<CardLibraryLocalSearchResult> | CardLibraryLocalSearchResult;
  backendStatus?: () => Promise<{ activeBackend?: CardLibrarySearchBackend; cacheState?: CardLibraryCacheState; fallbackReason?: string }>;
  overwindSearch?: (input: CardLibrarySearchRequest) => Promise<CardLibraryOverwindSearchPage>;
  now?: () => number;
};

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 120;

const asString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
};

const normalizeStrings = (...values: unknown[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      visit(record.id);
      visit(record.value);
      visit(record.name);
      visit(record.label);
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

const normalizeLimit = (value: unknown): number => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseInt(value, 10) : Number.NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_LIMIT;
  return Math.max(1, Math.min(MAX_LIMIT, parsed));
};

const normalizeCursor = (value: unknown): number => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseInt(value, 10) : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
};

const normalizeBackend = (value: unknown): CardLibraryBackendPreference => {
  const raw = asString(value)?.toLowerCase();
  if (raw === 'overwind') return 'overwind';
  if (raw === 'sqlite') return 'sqlite';
  if (raw === 'local') return 'local';
  return 'auto';
};

const normalizeGroupBy = (value: unknown): CardLibraryGroupBy => {
  const raw = asString(value)?.toLowerCase();
  if (raw === 'type') return 'type';
  if (raw === 'source') return 'source';
  if (raw === 'tag') return 'tag';
  if (raw === 'grade') return 'grade';
  if (raw === 'schema') return 'schema';
  if (raw === 'validation') return 'validation';
  if (raw === 'mediakind' || raw === 'media-kind' || raw === 'mediaKind') return 'mediaKind';
  if (raw === 'relationshipclass' || raw === 'relationship-class' || raw === 'relation' || raw === 'relationship') return 'relationshipClass';
  return 'none';
};

export const normalizeCardLibrarySearchInput = (input: CardLibrarySearchInput | undefined): CardLibrarySearchRequest => {
  const filters = input?.filters || {};
  const query = asString(input?.query) || asString(input?.search);
  const filterTypes = normalizeStrings(input?.filterTypes, filters.filterTypes);
  const mediaKinds = normalizeStrings(filters.mediaKinds);
  return {
    coreName: asString(input?.coreName) || 'card-library',
    query,
    search: query,
    cursor: normalizeCursor(input?.cursor),
    limit: normalizeLimit(input?.limit),
    sortBy: asString(input?.sortBy) || asString(input?.sort) || 'newest',
    filters: {
      types: normalizeStrings(filters.types),
      filterTypes,
      mediaKinds,
      sources: normalizeStrings(filters.sources),
      tags: normalizeStrings(filters.tags),
      grades: normalizeStrings(filters.grades),
      schemas: normalizeStrings(filters.schemas),
      validationStates: normalizeStrings(filters.validationStates),
      contentProfile: filters.contentProfile === 'complete' || input?.contentProfile === 'complete' ? 'complete' : 'all',
    },
    groupBy: normalizeGroupBy(input?.groupBy),
    includeFacets: input?.includeFacets !== false,
    backend: normalizeBackend(input?.backend),
  };
};

const emptyFacets = (): CardLibraryFacetResponse => ({
  types: [],
  sources: [],
  tags: [],
  grades: [],
  schemas: [],
  validationStates: [],
  mediaKinds: [],
});

const addBucketValue = (map: Map<string, CardLibraryFacetBucket>, value: unknown) => {
  const text = asString(value);
  if (!text) return;
  const id = text.toLowerCase();
  const current = map.get(id);
  if (current) {
    current.count += 1;
  } else {
    map.set(id, { id, label: text, count: 1 });
  }
};

const toBucketList = (map: Map<string, CardLibraryFacetBucket>): CardLibraryFacetBucket[] =>
  Array.from(map.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

const listField = (item: Record<string, unknown>, key: string): string[] => normalizeStrings(item[key]);

const firstList = (item: Record<string, unknown>, ...keys: string[]): string[] => {
  for (const key of keys) {
    const values = listField(item, key);
    if (values.length > 0) return values;
  }
  return [];
};

const firstString = (...values: unknown[]): string[] => {
  const normalized = normalizeStrings(...values);
  return normalized.length > 0 ? [normalized[0]] : [];
};

const valuesForGroup = (item: Record<string, unknown>, groupBy: CardLibraryGroupBy): string[] => {
  switch (groupBy) {
    case 'type':
      return firstString(item.masterTypeName, item.typeName, item.cardType, item.masterTypeId, item.typeId);
    case 'source':
      return firstList(item, 'sourceGroups', 'sources');
    case 'tag':
      return listField(item, 'tags');
    case 'grade':
      return normalizeStrings(item.qualityGrade, item.grade, typeof item.tier === 'number' ? `tier-${item.tier}` : undefined);
    case 'schema':
      return firstList(item, 'schemaVersions', 'schemas');
    case 'validation':
      return normalizeStrings(item.validationState);
    case 'mediaKind':
      return normalizeStrings(item.mediaKind, item.representativeMediaKind);
    case 'relationshipClass':
      return firstList(item, 'relationshipClasses', 'relationClasses');
    case 'none':
    default:
      return [];
  }
};

export const buildCardLibraryFacets = (items: Record<string, unknown>[]): CardLibraryFacetResponse => {
  const types = new Map<string, CardLibraryFacetBucket>();
  const sources = new Map<string, CardLibraryFacetBucket>();
  const tags = new Map<string, CardLibraryFacetBucket>();
  const grades = new Map<string, CardLibraryFacetBucket>();
  const schemas = new Map<string, CardLibraryFacetBucket>();
  const validationStates = new Map<string, CardLibraryFacetBucket>();
  const mediaKinds = new Map<string, CardLibraryFacetBucket>();

  for (const item of items) {
    for (const value of firstString(item.masterTypeName, item.typeName, item.cardType, item.masterTypeId, item.typeId)) addBucketValue(types, value);
    for (const value of firstList(item, 'sourceGroups', 'sources')) addBucketValue(sources, value);
    for (const value of listField(item, 'tags')) addBucketValue(tags, value);
    for (const value of normalizeStrings(item.qualityGrade, item.grade, typeof item.tier === 'number' ? `tier-${item.tier}` : undefined)) addBucketValue(grades, value);
    for (const value of firstList(item, 'schemaVersions', 'schemas')) addBucketValue(schemas, value);
    addBucketValue(validationStates, item.validationState);
    addBucketValue(mediaKinds, item.mediaKind);
    addBucketValue(mediaKinds, item.representativeMediaKind);
  }

  return {
    types: toBucketList(types),
    sources: toBucketList(sources),
    tags: toBucketList(tags),
    grades: toBucketList(grades),
    schemas: toBucketList(schemas),
    validationStates: toBucketList(validationStates),
    mediaKinds: toBucketList(mediaKinds),
  };
};

export const buildCardLibraryGroups = (
  items: Record<string, unknown>[],
  groupBy: CardLibraryGroupBy,
): CardLibraryGroupBucket[] => {
  if (groupBy === 'none') return [];
  const groups = new Map<string, CardLibraryGroupBucket>();
  for (const item of items) {
    const values = valuesForGroup(item, groupBy);
    const labels = values.length > 0 ? values : ['Ungrouped'];
    for (const label of labels) {
      const id = label.toLowerCase();
      const cardId = asString(item.cardId) || asString(item.masterCardId) || asString(item.id) || '';
      const group = groups.get(id) || { id, label, count: 0, itemIds: [] };
      group.count += 1;
      if (cardId && !group.itemIds.includes(cardId)) group.itemIds.push(cardId);
      groups.set(id, group);
    }
  }
  return Array.from(groups.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
};

export const runCardLibrarySearch = async (
  input: CardLibrarySearchInput | undefined,
  deps: CardLibrarySearchDeps,
): Promise<CardLibrarySearchResponse> => {
  const now = deps.now || Date.now;
  const startedAt = now();
  const request = normalizeCardLibrarySearchInput(input);
  const status = deps.backendStatus ? await deps.backendStatus() : await getCardLibraryBackendStatus();
  const shouldUseOverwind = (request.backend === 'auto' || request.backend === 'overwind') && status.activeBackend === 'overwind';
  let remoteFailure: string | undefined;
  if (shouldUseOverwind) {
    try {
      if (!deps.overwindSearch) throw new Error('overwind_search_dependency_unavailable');
      const remote = await deps.overwindSearch(request);
      const buckets = (values: Record<string, number> | undefined): CardLibraryFacetBucket[] =>
        Object.entries(values || {}).map(([label, count]) => ({ id: label.toLowerCase(), label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
      const facets: CardLibraryFacetResponse = request.includeFacets ? {
        ...emptyFacets(), types: buckets(remote.facets.card_type), sources: buckets(remote.facets.source), tags: buckets(remote.facets.tags),
        validationStates: buckets(remote.facets.status),
      } : emptyFacets();
      const groups = buildCardLibraryGroups(remote.items, request.groupBy);
      const globalGroup = request.groupBy === 'type' ? facets.types : request.groupBy === 'source' ? facets.sources : request.groupBy === 'tag' ? facets.tags : null;
      if (globalGroup) for (const group of groups) group.count = globalGroup.find((item) => item.id === group.id)?.count || group.count;
      return {
        items: remote.items, nextCursor: remote.nextOffset, hasMore: remote.hasMore, totalLength: remote.total,
        facets, groups, groupBy: request.groupBy, backend: 'overwind', searchBackend: 'overwind', cacheState: status.cacheState || 'warm',
        latencyMs: Math.max(0, now() - startedAt), truthState: 'overwind-acknowledged', offline: false,
        asOfWatermark: remote.metadata.asOfWatermark, originWatermark: remote.metadata.originWatermark,
        projectionWatermarks: remote.metadata.projectionWatermarks, consistencyState: remote.metadata.consistencyState, servingBackend: remote.metadata.servingBackend,
      };
    } catch (error) {
      remoteFailure = error instanceof Error ? error.message : String(error);
    }
  }
  const fallbackReason = remoteFailure
    ? `overwind_unavailable_bounded_local_fallback:${remoteFailure}`
    : status.fallbackReason || (request.backend === 'sqlite' || request.backend === 'local' ? 'local_backend_requested' : 'overwind_unavailable_bounded_local_fallback');

  const localPage = await deps.localSearch({
    coreName: request.coreName,
    offset: normalizeCursor(request.cursor),
    limit: request.limit,
    search: request.query,
    sortBy: request.sortBy,
    filterTypes: request.filters.filterTypes,
    contentProfile: request.filters.contentProfile,
    typeIds: request.filters.types,
    mediaKinds: request.filters.mediaKinds,
    sourceGroups: request.filters.sources,
    tags: request.filters.tags,
    qualityGrades: request.filters.grades,
    schemaVersions: request.filters.schemas,
    validationStates: request.filters.validationStates,
  });

  const items = Array.isArray(localPage.items) ? localPage.items : [];
  const totalLength = typeof localPage.total === 'number' && Number.isFinite(localPage.total) ? localPage.total : items.length;
  const nextCursor = normalizeCursor(request.cursor) + items.length;
  const backendFields = makeCardLibraryQueryBackendFields({
    searchBackend: 'sqlite',
    cacheState: shouldUseOverwind ? status.cacheState || 'warm' : 'local',
    fallbackReason,
    startedAt,
    now,
  });

  return {
    items,
    nextCursor,
    hasMore: nextCursor < totalLength,
    totalLength,
    facets: request.includeFacets ? buildCardLibraryFacets(items) : emptyFacets(),
    groups: buildCardLibraryGroups(items, request.groupBy),
    groupBy: request.groupBy,
    backend: backendFields.searchBackend,
    searchBackend: backendFields.searchBackend,
    cacheState: backendFields.cacheState,
    fallbackReason: backendFields.fallbackReason,
    latencyMs: backendFields.latencyMs,
    truthState: 'local-stale',
    offline: true,
    staleAsOf: new Date().toISOString(),
    consistencyState: 'bounded_stale_local_fallback',
    servingBackend: 'sqlite',
    fallbackPolicy: { bounded: true, maxStaleSeconds: 86400, reversible: true },
  };
};
