import type {
  CardLibrarySearchPayload,
  CardLibrarySearchResult,
  CardLibrarySearchGroupBy,
} from '../types.d.ts';

type CardLibraryApi = {
  cardLibrarySearch?: (payload: CardLibrarySearchPayload) => Promise<CardLibrarySearchResult>;
  cardLibraryBackendStatus?: () => Promise<{
    activeBackend?: CardLibrarySearchResult['searchBackend'];
    searchBackend?: CardLibrarySearchResult['searchBackend'];
    cacheState?: CardLibrarySearchResult['cacheState'];
    fallbackReason?: string;
    latencyMs?: number;
    overwind?: {
      available?: boolean;
    };
  }>;
  nexusIndexPage?: (payload: {
    coreName?: string;
    cursor?: number;
    limit?: number;
    direction?: 'reverse' | 'forward';
    search?: string;
    sortBy?: string;
    filterTypes?: string[];
    contentProfile?: 'all' | 'complete';
  }) => Promise<{
    items: unknown[];
    nextCursor: number;
    hasMore: boolean;
    totalLength: number;
    searchBackend?: CardLibrarySearchResult['searchBackend'];
    cacheState?: CardLibrarySearchResult['cacheState'];
    fallbackReason?: string;
    latencyMs?: number;
  }>;
};

const emptyFacets = (): CardLibrarySearchResult['facets'] => ({
  types: [],
  sources: [],
  tags: [],
  grades: [],
  schemas: [],
  validationStates: [],
  mediaKinds: [],
});

const shouldUseLegacyNexusFallback = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error || '');
  return (
    /requires the SQLite projection/i.test(message) ||
    /nexus:index-page/i.test(message) ||
    /No handler registered.*card-library:search/i.test(message)
  );
};

const legacyFallbackReasonForError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error || '');
  if (/requires the SQLite projection/i.test(message)) return 'card_library_search_projection_unavailable_legacy_fallback';
  if (/No handler registered.*card-library:search/i.test(message)) return 'card_library_search_handler_missing_legacy_fallback';
  return 'card_library_search_facade_failed_legacy_fallback';
};

const fetchLegacyNexusIndexPage = async (
  api: CardLibraryApi,
  payload: CardLibrarySearchPayload,
  fallbackReason?: string,
): Promise<CardLibrarySearchResult> => {
  if (typeof api.nexusIndexPage !== 'function') {
    throw new Error('Card Library requires the Electron backend.');
  }

  const legacyPayload: {
    coreName?: string;
    cursor?: number;
    limit?: number;
    direction?: 'reverse' | 'forward';
    search?: string;
    sortBy?: string;
    filterTypes?: string[];
    contentProfile?: 'all' | 'complete';
  } = {
    coreName: payload.coreName,
    limit: payload.limit,
    direction: 'reverse',
    search: payload.query || payload.search,
    sortBy: payload.sortBy || payload.sort,
    filterTypes: payload.filters?.filterTypes,
    contentProfile: payload.filters?.contentProfile,
  };
  if (typeof payload.cursor === 'number') legacyPayload.cursor = payload.cursor;

  const res = await api.nexusIndexPage(legacyPayload);
  const backendStatus = typeof api.cardLibraryBackendStatus === 'function'
    ? await api.cardLibraryBackendStatus().catch(() => null)
    : null;
  const overwindConnected =
    backendStatus?.activeBackend === 'overwind' ||
    backendStatus?.searchBackend === 'overwind' ||
    backendStatus?.overwind?.available === true;

  return {
    items: Array.isArray(res?.items) ? res.items : [],
    nextCursor: typeof res?.nextCursor === 'number' ? res.nextCursor : 0,
    hasMore: !!res?.hasMore,
    totalLength: typeof res?.totalLength === 'number' ? res.totalLength : 0,
    facets: emptyFacets(),
    groups: [],
    groupBy: payload.groupBy || 'none',
    backend: res?.searchBackend || 'hypercore',
    searchBackend: res?.searchBackend || 'hypercore',
    cacheState: overwindConnected ? backendStatus?.cacheState || 'hot' : res?.cacheState || 'local',
    fallbackReason: overwindConnected
      ? 'overwind_search_route_pending_local_fallback'
      : fallbackReason || res?.fallbackReason || 'legacy_nexus_index_page_fallback',
    latencyMs: typeof res?.latencyMs === 'number'
      ? res.latencyMs + (typeof backendStatus?.latencyMs === 'number' ? backendStatus.latencyMs : 0)
      : typeof backendStatus?.latencyMs === 'number'
        ? backendStatus.latencyMs
        : 0,
  };
};

export const buildCardLibrarySearchPayload = (input: {
  coreName?: string;
  cursor?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  filterTypes?: string[];
  filters?: CardLibrarySearchPayload['filters'];
  contentProfile?: 'all' | 'complete';
  groupBy?: CardLibrarySearchGroupBy;
  includeFacets?: boolean;
  backend?: CardLibrarySearchPayload['backend'];
}): CardLibrarySearchPayload => ({
  coreName: input.coreName || 'card-library',
  query: input.search,
  cursor: input.cursor,
  limit: input.limit,
  sortBy: input.sortBy,
  groupBy: input.groupBy || 'none',
  includeFacets: input.includeFacets !== false,
  backend: input.backend || 'auto',
  filters: {
    ...(input.filters || {}),
    filterTypes: input.filterTypes || input.filters?.filterTypes || [],
    contentProfile: input.contentProfile || input.filters?.contentProfile || 'all',
  },
});

export const fetchCardLibrarySearchPage = async (
  api: CardLibraryApi,
  payload: CardLibrarySearchPayload,
): Promise<CardLibrarySearchResult> => {
  if (typeof api.cardLibrarySearch === 'function') {
    try {
      return await api.cardLibrarySearch(payload);
    } catch (error) {
      if (typeof api.nexusIndexPage !== 'function' || !shouldUseLegacyNexusFallback(error)) {
        throw error;
      }
      return fetchLegacyNexusIndexPage(api, payload, legacyFallbackReasonForError(error));
    }
  }

  return fetchLegacyNexusIndexPage(api, payload);
};
