export type CardLibraryUxTone = 'ready' | 'loading' | 'degraded' | 'offline' | 'empty' | 'error';

export type CardLibraryUxStateInput = {
  loading?: boolean;
  error?: string | null;
  cardsLength?: number;
  totalLength?: number | null;
  searchBackend?: string;
  cacheState?: string;
  fallbackReason?: string;
  latencyMs?: number;
  indexIncomplete?: boolean;
  activeFilterCount?: number;
};

export type CardLibraryUxAction = 'retry' | 'rebuildProjection' | 'clearFilters' | 'openDiagnostics' | 'useLocalFallback';

export type CardLibraryUxState = {
  tone: CardLibraryUxTone;
  label: string;
  detail: string;
  actions: CardLibraryUxAction[];
};

export const getCardLibraryUxState = (input: CardLibraryUxStateInput): CardLibraryUxState => {
  if (input.loading) {
    return {
      tone: 'loading',
      label: 'Syncing',
      detail: 'Loading the Card Library projection without clearing the current selection.',
      actions: [],
    };
  }

  if (input.error) {
    return {
      tone: 'error',
      label: 'Search Error',
      detail: input.error,
      actions: ['retry', 'useLocalFallback', 'rebuildProjection', 'openDiagnostics'],
    };
  }

  if (input.indexIncomplete || input.fallbackReason === 'sqlite_projection_catching_up') {
    return {
      tone: 'degraded',
      label: 'Projection Catching Up',
      detail: 'Local SQLite is answering while the append log projection catches up.',
      actions: ['rebuildProjection', 'openDiagnostics'],
    };
  }

  if (input.fallbackReason === 'overwind_search_route_pending_local_fallback') {
    const latency = typeof input.latencyMs === 'number' ? ` in ${Math.round(input.latencyMs)}ms` : '';
    return {
      tone: 'ready',
      label: `overwind ${input.cacheState || 'warm'}`,
      detail: `Overwind connected; SQLite search bridge responded${latency}.`,
      actions: [],
    };
  }

  if (input.fallbackReason && input.fallbackReason !== 'local_backend_requested') {
    return {
      tone: input.searchBackend === 'sqlite' || input.searchBackend === 'hypercore' ? 'degraded' : 'offline',
      label: 'Fallback Active',
      detail: input.fallbackReason,
      actions: ['retry', 'useLocalFallback', 'openDiagnostics'],
    };
  }

  if ((input.totalLength === 0 || input.cardsLength === 0) && (input.activeFilterCount || 0) > 0) {
    return {
      tone: 'empty',
      label: 'No Matches',
      detail: 'No cards match the current search and filters.',
      actions: ['clearFilters', 'retry'],
    };
  }

  if (input.totalLength === 0 || input.cardsLength === 0) {
    return {
      tone: 'empty',
      label: 'Memory Core Empty',
      detail: 'No cards are available from the current backend.',
      actions: ['retry', 'useLocalFallback', 'rebuildProjection', 'openDiagnostics'],
    };
  }

  return {
    tone: 'ready',
    label: input.searchBackend ? `${input.searchBackend} ${input.cacheState || 'warm'}` : 'Ready',
    detail: typeof input.latencyMs === 'number' ? `${Math.round(input.latencyMs)}ms response` : 'Card Library ready.',
    actions: [],
  };
};
