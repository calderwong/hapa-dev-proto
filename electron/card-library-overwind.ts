import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export type CardLibraryOverwindMode = 'auto' | 'overwind' | 'local' | 'off';
export type CardLibrarySearchBackend = 'overwind' | 'sqlite' | 'hypercore';
export type CardLibraryCacheState = 'hot' | 'warm' | 'cold' | 'local' | 'disabled' | 'unknown';

export type CardLibraryOverwindConfig = {
  mode: CardLibraryOverwindMode;
  baseUrl: string;
  tokenConfigured: boolean;
  timeoutMs: number;
};

export type CardLibraryOverwindEndpointStatus = {
  ok: boolean;
  skipped?: boolean;
  statusCode?: number;
  durationMs: number;
  url: string;
  body?: unknown;
  error?: string;
};

export type CardLibraryBackendStatus = {
  ok: boolean;
  checkedAt: string;
  mode: CardLibraryOverwindMode;
  activeBackend: CardLibrarySearchBackend;
  searchBackend: CardLibrarySearchBackend;
  cacheState: CardLibraryCacheState;
  fallbackReason?: string;
  latencyMs: number;
  config: CardLibraryOverwindConfig;
  overwind: {
    configured: boolean;
    tokenConfigured: boolean;
    reachable: boolean;
    available: boolean;
    health: CardLibraryOverwindEndpointStatus;
    capabilities: CardLibraryOverwindEndpointStatus;
    services: {
      postgres: CardLibraryOverwindEndpointStatus;
      elasticsearch: CardLibraryOverwindEndpointStatus;
      redis: CardLibraryOverwindEndpointStatus;
    };
  };
  local: {
    sqliteReady: boolean;
    hypercoreAvailable: boolean;
  };
};

type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  headers?: { get?: (name: string) => string | null };
  text: () => Promise<string>;
}>;

export type CardLibraryBackendStatusOptions = {
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  fetchImpl?: FetchLike;
  now?: () => number;
  localSqliteReady?: boolean;
  hypercoreAvailable?: boolean;
};

export type CardLibraryOverwindSearchInput = {
  query?: string;
  cursor?: number;
  limit?: number;
  sortBy?: string;
  filters?: { types?: string[]; sources?: string[]; tags?: string[]; validationStates?: string[] };
};

export type CardLibraryOverwindSearchPage = {
  items: Record<string, unknown>[];
  total: number;
  nextOffset: number;
  hasMore: boolean;
  facets: Record<string, Record<string, number>>;
  metadata: {
    asOfWatermark: number;
    originWatermark: number;
    projectionWatermarks: Record<string, number | null>;
    consistencyState: string;
    servingBackend: string;
    degraded?: unknown;
  };
};

const DEFAULT_OVERWIND_URL = 'http://127.0.0.1:8788';
const DEFAULT_TIMEOUT_MS = 250;
const MIN_TIMEOUT_MS = 50;
const MAX_TIMEOUT_MS = 1000;

const normalizeMode = (value: unknown): CardLibraryOverwindMode => {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (raw === 'off' || raw === 'disabled' || raw === 'false' || raw === '0') return 'off';
  if (raw === 'local' || raw === 'sqlite') return 'local';
  if (raw === 'overwind' || raw === 'remote' || raw === 'on' || raw === 'true' || raw === '1') return 'overwind';
  return 'auto';
};

const firstEnv = (env: NodeJS.ProcessEnv | Record<string, string | undefined>, keys: string[]): string | undefined => {
  for (const key of keys) {
    const value = env[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
};

const normalizeBaseUrl = (value: unknown): string => {
  const raw = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_OVERWIND_URL;
  try {
    const url = new URL(raw);
    url.hash = '';
    url.search = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return DEFAULT_OVERWIND_URL;
  }
};

const normalizeTimeoutMs = (value: unknown): number => {
  const parsed = typeof value === 'string' && value.trim() ? Number.parseInt(value, 10) : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_TIMEOUT_MS;
  return Math.max(MIN_TIMEOUT_MS, Math.min(MAX_TIMEOUT_MS, parsed));
};

export const getCardLibraryOverwindToken = (
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): string | undefined => {
  const configured = firstEnv(env, ['HAPA_CARD_LIBRARY_OVERWIND_TOKEN', 'HAPA_OVERWIND_TOKEN', 'OVERWIND_TOKEN']);
  if (configured) return configured;
  if (env !== process.env) return undefined;
  const tokenPaths = [firstEnv(env, ['HAPA_OVERWIND_TOKEN_FILE']), path.join(os.homedir(), '.hapa-overwind', 'identities', 'hapa-dev-proto.token'), path.join(os.homedir(), '.hapa-overwind', '.node_token')].filter(Boolean) as string[];
  for (const tokenPath of tokenPaths) { try { const value=fs.readFileSync(tokenPath,'utf8').trim();if(value)return value; } catch {} }
  return undefined;
};

export const getCardLibraryOverwindConfig = (
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): CardLibraryOverwindConfig => {
  const baseUrl = normalizeBaseUrl(firstEnv(env, ['HAPA_CARD_LIBRARY_OVERWIND_URL', 'HAPA_OVERWIND_URL']));
  const timeoutMs = normalizeTimeoutMs(firstEnv(env, ['HAPA_CARD_LIBRARY_OVERWIND_TIMEOUT_MS', 'HAPA_OVERWIND_TIMEOUT_MS']));
  const token = getCardLibraryOverwindToken(env);
  return {
    mode: normalizeMode(firstEnv(env, ['HAPA_CARD_LIBRARY_OVERWIND_MODE', 'HAPA_OVERWIND_MODE'])),
    baseUrl,
    tokenConfigured: !!token,
    timeoutMs,
  };
};

const skippedEndpoint = (url: string, now: () => number, startedAt: number, error: string): CardLibraryOverwindEndpointStatus => ({
  ok: false,
  skipped: true,
  durationMs: Math.max(0, now() - startedAt),
  url,
  error,
});

const parseJsonBody = (text: string): unknown => {
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 4000);
  }
};

const isBodyOk = (body: unknown): boolean => {
  if (!body || typeof body !== 'object') return true;
  const maybe = body as { ok?: unknown; status?: unknown; healthy?: unknown; available?: unknown };
  if (typeof maybe.ok === 'boolean') return maybe.ok;
  if (typeof maybe.healthy === 'boolean') return maybe.healthy;
  if (typeof maybe.available === 'boolean') return maybe.available;
  if (typeof maybe.status === 'string') {
    return ['ok', 'healthy', 'running', 'available', 'ready'].includes(maybe.status.toLowerCase());
  }
  return true;
};

const fetchEndpoint = async (
  fetchImpl: FetchLike | undefined,
  url: string,
  config: CardLibraryOverwindConfig,
  token: string | undefined,
  now: () => number,
): Promise<CardLibraryOverwindEndpointStatus> => {
  const startedAt = now();
  if (!fetchImpl) return skippedEndpoint(url, now, startedAt, 'fetch_unavailable');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetchImpl(url, { method: 'GET', headers, signal: controller.signal });
    const text = await response.text();
    const body = parseJsonBody(text);
    return {
      ok: response.ok && isBodyOk(body),
      statusCode: response.status,
      durationMs: Math.max(0, now() - startedAt),
      url,
      body,
      error: response.ok ? undefined : `http_${response.status}`,
    };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    return {
      ok: false,
      durationMs: Math.max(0, now() - startedAt),
      url,
      error: name === 'AbortError' ? 'timeout' : error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
};

const endpointUrl = (baseUrl: string, path: string): string => `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

const chooseFallbackReason = (
  config: CardLibraryOverwindConfig,
  health: CardLibraryOverwindEndpointStatus,
  capabilities: CardLibraryOverwindEndpointStatus,
  postgres: CardLibraryOverwindEndpointStatus,
  elasticsearch: CardLibraryOverwindEndpointStatus,
): string | undefined => {
  if (config.mode === 'off') return 'overwind_disabled';
  if (config.mode === 'local') return 'local_backend_forced';
  if (!config.tokenConfigured && [capabilities, postgres, elasticsearch].some((endpoint) => endpoint.statusCode === 401 || endpoint.statusCode === 403)) {
    return 'overwind_token_missing';
  }
  const serviceReachable = health.ok || capabilities.ok || postgres.ok || elasticsearch.ok;
  if (!serviceReachable) return health.error === 'timeout' ? 'overwind_health_timeout' : 'overwind_health_unavailable';
  if (!capabilities.ok) return capabilities.error || 'overwind_capabilities_unavailable';
  if (!postgres.ok) return postgres.error || 'overwind_postgres_unavailable';
  // Redis and Elasticsearch are accelerators. The authoritative Card API can
  // explicitly fall back to Postgres, so their outage must not silently route
  // normal reads to an app-local store.
  return undefined;
};

const endpointResponded = (endpoint: CardLibraryOverwindEndpointStatus): boolean =>
  endpoint.ok || typeof endpoint.statusCode === 'number';

const overwindSearchCursors = new Map<string, string>();

const stableSearchKey = (input: CardLibraryOverwindSearchInput): string => JSON.stringify({
  query: input.query || '',
  limit: Math.max(1, Math.min(200, Number(input.limit) || 120)),
  sortBy: input.sortBy || 'newest',
  filters: input.filters || {},
});

const overwindSort = (value: string | undefined): string => {
  const raw = String(value || '').toLowerCase();
  if (['oldest', 'created-oldest'].includes(raw)) return 'updated_at,card_id';
  if (['name-az', 'title-asc', 'name_asc'].includes(raw)) return 'title,card_id';
  if (['name-za', 'title-desc', 'name_desc'].includes(raw)) return '-title,card_id';
  if (['type', 'type-az'].includes(raw)) return 'card_type,title,card_id';
  return '-updated_at,card_id';
};

export const searchCardLibraryOverwind = async (
  input: CardLibraryOverwindSearchInput,
  options: { env?: NodeJS.ProcessEnv | Record<string, string | undefined>; fetchImpl?: FetchLike } = {},
): Promise<CardLibraryOverwindSearchPage> => {
  const env = options.env || process.env;
  const config = getCardLibraryOverwindConfig(env);
  const token = getCardLibraryOverwindToken(env);
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? (fetch as unknown as FetchLike) : undefined);
  if (!fetchImpl) throw new Error('overwind_fetch_unavailable');
  const offset = Math.max(0, Number(input.cursor) || 0);
  const limit = Math.max(1, Math.min(200, Number(input.limit) || 120));
  const key = stableSearchKey({ ...input, limit });
  const opaqueCursor = offset > 0 ? overwindSearchCursors.get(`${key}:${offset}`) : undefined;
  if (offset > 0 && !opaqueCursor) throw new Error('overwind_cursor_unavailable_restart_required');
  const params = new URLSearchParams({ q: input.query || '', limit: String(limit), sort: overwindSort(input.sortBy) });
  const append = (name: string, values: string[] | undefined) => { if (values?.length) params.set(name, values.join(',')); };
  append('types', input.filters?.types); append('sources', input.filters?.sources); append('tags', input.filters?.tags); append('statuses', input.filters?.validationStates);
  if (opaqueCursor) params.set('cursor', opaqueCursor);
  const result = await fetchEndpoint(fetchImpl, endpointUrl(config.baseUrl, `/v1/cards/search?${params}`), { ...config, timeoutMs: Math.max(config.timeoutMs, 1000) }, token, Date.now);
  if (!result.ok || !result.body || typeof result.body !== 'object') throw new Error(result.error || 'overwind_search_failed');
  const body = result.body as any;
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (body.authorization_filtered === true && rawItems.length === 0 && Number(body.origin_watermark) > 0) {
    throw new Error('overwind_authorization_filtered_empty_page');
  }
  const items = rawItems.map((item: any) => ({
    id: item.card_id, cardId: item.card_id, masterCardId: item.card_id, name: item.title || item.card_id,
    title: item.title || '', summary: item.summary || '', cardType: item.card_type || 'unknown', masterTypeName: item.card_type || 'unknown',
    source: item.source, sourceGroups: item.source ? [item.source] : [], tags: Array.isArray(item.tags) ? item.tags : [],
    validationState: item.status || 'active', status: item.status || 'active', updatedAt: item.updated_at,
    revision: item.revision, eventId: item.event_id, eventDigest: item.event_digest, ledgerPosition: item.ledger_position,
    parentIds: item.parent_ids || [], ancestorIds: item.ancestor_ids || [], provenance: item.provenance || {},
    overwind: { asOfWatermark: body.as_of_watermark, originWatermark: body.origin_watermark, consistencyState: body.consistency_state, servingBackend: body.serving_backend },
  }));
  const nextOffset = offset + items.length;
  if (body.next_cursor) overwindSearchCursors.set(`${key}:${nextOffset}`, String(body.next_cursor));
  return {
    items, total: Number(body.total) || 0, nextOffset, hasMore: !!body.next_cursor,
    facets: body.facets && typeof body.facets === 'object' ? body.facets : {},
    metadata: {
      asOfWatermark: Number(body.as_of_watermark) || 0, originWatermark: Number(body.origin_watermark) || 0,
      projectionWatermarks: body.projection_watermarks || {}, consistencyState: String(body.consistency_state || 'unknown'),
      servingBackend: String(body.serving_backend || 'unknown'), degraded: body.degraded || undefined,
    },
  };
};

export const getCardLibraryLocalFallbackReason = (
  config: CardLibraryOverwindConfig = getCardLibraryOverwindConfig(),
): string | undefined => {
  if (config.mode === 'off') return 'overwind_disabled';
  if (config.mode === 'local') return 'local_backend_forced';
  return 'overwind_search_not_active_for_nexus_index_page';
};

export const makeCardLibraryQueryBackendFields = (input: {
  searchBackend: CardLibrarySearchBackend;
  cacheState?: CardLibraryCacheState;
  fallbackReason?: string;
  startedAt?: number;
  now?: () => number;
}): {
  searchBackend: CardLibrarySearchBackend;
  cacheState: CardLibraryCacheState;
  fallbackReason?: string;
  latencyMs: number;
} => {
  const now = input.now || Date.now;
  const latencyMs = Math.max(0, now() - (typeof input.startedAt === 'number' ? input.startedAt : now()));
  return {
    searchBackend: input.searchBackend,
    cacheState: input.cacheState || (input.searchBackend === 'overwind' ? 'warm' : 'local'),
    fallbackReason: input.fallbackReason,
    latencyMs,
  };
};

export const getCardLibraryBackendStatus = async (
  options: CardLibraryBackendStatusOptions = {},
): Promise<CardLibraryBackendStatus> => {
  const env = options.env || process.env;
  const now = options.now || Date.now;
  const startedAt = now();
  const checkedAt = new Date().toISOString();
  const config = getCardLibraryOverwindConfig(env);
  const token = getCardLibraryOverwindToken(env);
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? (fetch as unknown as FetchLike) : undefined);

  const healthUrl = endpointUrl(config.baseUrl, '/health');
  const capabilitiesUrl = endpointUrl(config.baseUrl, '/capabilities');
  const postgresUrl = endpointUrl(config.baseUrl, '/v1/postgres/status');
  const elasticsearchUrl = endpointUrl(config.baseUrl, '/v1/elasticsearch/status');
  const redisUrl = endpointUrl(config.baseUrl, '/v1/redis/status');

  if (config.mode === 'off' || config.mode === 'local') {
    const localReason = getCardLibraryLocalFallbackReason(config);
    return {
      ok: true,
      checkedAt,
      mode: config.mode,
      activeBackend: 'sqlite',
      searchBackend: 'sqlite',
      cacheState: config.mode === 'off' ? 'disabled' : 'local',
      fallbackReason: localReason,
      latencyMs: Math.max(0, now() - startedAt),
      config,
      overwind: {
        configured: false,
        tokenConfigured: config.tokenConfigured,
        reachable: false,
        available: false,
        health: skippedEndpoint(healthUrl, now, startedAt, localReason || 'local_backend_forced'),
        capabilities: skippedEndpoint(capabilitiesUrl, now, startedAt, localReason || 'local_backend_forced'),
        services: {
          postgres: skippedEndpoint(postgresUrl, now, startedAt, localReason || 'local_backend_forced'),
          elasticsearch: skippedEndpoint(elasticsearchUrl, now, startedAt, localReason || 'local_backend_forced'),
          redis: skippedEndpoint(redisUrl, now, startedAt, localReason || 'local_backend_forced'),
        },
      },
      local: {
        sqliteReady: options.localSqliteReady !== false,
        hypercoreAvailable: options.hypercoreAvailable !== false,
      },
    };
  }

  const healthPromise = Promise.resolve(skippedEndpoint(healthUrl, now, startedAt, 'health_probe_deferred'));
  const authed = [
    fetchEndpoint(fetchImpl, capabilitiesUrl, config, token, now),
    fetchEndpoint(fetchImpl, postgresUrl, config, token, now),
    fetchEndpoint(fetchImpl, elasticsearchUrl, config, token, now),
    fetchEndpoint(fetchImpl, redisUrl, config, token, now),
  ];

  const [health, capabilities, postgres, elasticsearch, redis] = await Promise.all([healthPromise, ...authed]);
  const fallbackReason = chooseFallbackReason(config, health, capabilities, postgres, elasticsearch);
  const available = !fallbackReason;
  const activeBackend: CardLibrarySearchBackend = available ? 'overwind' : 'sqlite';

  return {
    ok: true,
    checkedAt,
    mode: config.mode,
    activeBackend,
    searchBackend: activeBackend,
    cacheState: available ? (redis.ok && elasticsearch.ok ? 'hot' : 'warm') : 'local',
    fallbackReason,
    latencyMs: Math.max(0, now() - startedAt),
    config,
    overwind: {
      configured: true,
      tokenConfigured: config.tokenConfigured,
      reachable:
        endpointResponded(health) ||
        endpointResponded(capabilities) ||
        endpointResponded(postgres) ||
        endpointResponded(elasticsearch) ||
        endpointResponded(redis),
      available,
      health,
      capabilities,
      services: {
        postgres,
        elasticsearch,
        redis,
      },
    },
    local: {
      sqliteReady: options.localSqliteReady !== false,
      hypercoreAvailable: options.hypercoreAvailable !== false,
    },
  };
};
