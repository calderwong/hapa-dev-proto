import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getCardLibraryBackendStatus,
  getCardLibraryLocalFallbackReason,
  getCardLibraryOverwindConfig,
  makeCardLibraryQueryBackendFields,
  searchCardLibraryOverwind,
} from '../electron/card-library-overwind.ts';

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => 'application/json' },
  text: async () => JSON.stringify(body),
});

const makeFetch = (routes) => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const parsed = new URL(url);
    const route = routes[parsed.pathname];
    if (!route) return jsonResponse({ ok: false, error: 'not_found' }, 404);
    if (route instanceof Error) throw route;
    return typeof route === 'function'
      ? route(url, init)
      : jsonResponse(route.body ?? route, typeof route.status === 'number' ? route.status : 200);
  };
  return { fetchImpl, calls };
};

test('Card Library Overwind config normalizes aliases and safe defaults', () => {
  const config = getCardLibraryOverwindConfig({
    HAPA_CARD_LIBRARY_OVERWIND_MODE: 'on',
    HAPA_CARD_LIBRARY_OVERWIND_URL: 'http://127.0.0.1:8788/',
    HAPA_CARD_LIBRARY_OVERWIND_TOKEN: 'secret-token',
    HAPA_CARD_LIBRARY_OVERWIND_TIMEOUT_MS: '25',
  });

  assert.deepEqual(config, {
    mode: 'overwind',
    baseUrl: 'http://127.0.0.1:8788',
    tokenConfigured: true,
    timeoutMs: 50,
  });

  assert.equal(getCardLibraryOverwindConfig({ HAPA_CARD_LIBRARY_OVERWIND_URL: 'not a url' }).baseUrl, 'http://127.0.0.1:8788');
  assert.equal(getCardLibraryOverwindConfig({ HAPA_OVERWIND_MODE: 'sqlite' }).mode, 'local');
});

test('Card Library backend status skips network work when local mode is forced', async () => {
  const { fetchImpl, calls } = makeFetch({});
  const status = await getCardLibraryBackendStatus({
    env: { HAPA_CARD_LIBRARY_OVERWIND_MODE: 'local', HAPA_CARD_LIBRARY_OVERWIND_TOKEN: 'secret' },
    fetchImpl,
    now: () => 100,
    localSqliteReady: true,
  });

  assert.equal(calls.length, 0);
  assert.equal(status.activeBackend, 'sqlite');
  assert.equal(status.cacheState, 'local');
  assert.equal(status.fallbackReason, 'local_backend_forced');
  assert.equal(status.overwind.health.skipped, true);
  assert.equal(status.local.sqliteReady, true);
});

test('Card Library backend status accepts authless local Overwind when endpoints are healthy', async () => {
  const { fetchImpl, calls } = makeFetch({
    '/health': { ok: true, service: 'hapa-overwind-node' },
    '/capabilities': { ok: true, capabilities: { search: true } },
    '/v1/postgres/status': { ok: true, status: 'healthy' },
    '/v1/elasticsearch/status': { ok: true, status: 'healthy' },
    '/v1/redis/status': { ok: true, status: 'healthy' },
  });
  const status = await getCardLibraryBackendStatus({
    env: {
      HAPA_CARD_LIBRARY_OVERWIND_MODE: 'auto',
      HAPA_CARD_LIBRARY_OVERWIND_URL: 'http://127.0.0.1:8788',
    },
    fetchImpl,
    now: () => 200,
  });

  assert.equal(status.overwind.tokenConfigured, false);
  assert.equal(status.overwind.reachable, true);
  assert.equal(status.overwind.available, true);
  assert.equal(status.activeBackend, 'overwind');
  assert.equal(status.cacheState, 'hot');
  assert.equal(status.fallbackReason, undefined);
  assert.equal(status.overwind.health.skipped, true);
  assert.equal(status.overwind.health.error, 'health_probe_deferred');
  assert.equal(calls.every((call) => !call.init.headers.authorization), true);
});

test('Card Library backend status does not block Overwind when health is slow but services are healthy', async () => {
  const { fetchImpl } = makeFetch({
    '/health': new Error('socket hang up'),
    '/capabilities': { ok: true, capabilities: { search: true } },
    '/v1/postgres/status': { ok: true, status: 'healthy' },
    '/v1/elasticsearch/status': { ok: true, status: 'healthy' },
    '/v1/redis/status': { ok: true, status: 'healthy' },
  });
  const status = await getCardLibraryBackendStatus({
    env: {
      HAPA_CARD_LIBRARY_OVERWIND_MODE: 'auto',
      HAPA_CARD_LIBRARY_OVERWIND_URL: 'http://127.0.0.1:8788',
    },
    fetchImpl,
    now: () => 250,
  });

  assert.equal(status.overwind.health.ok, false);
  assert.equal(status.overwind.reachable, true);
  assert.equal(status.overwind.available, true);
  assert.equal(status.activeBackend, 'overwind');
  assert.equal(status.fallbackReason, undefined);
  assert.equal(status.overwind.health.skipped, true);
});

test('Card Library backend status falls back to SQLite when missing token is rejected', async () => {
  const { fetchImpl, calls } = makeFetch({
    '/health': { ok: true, service: 'hapa-overwind-node' },
    '/capabilities': { ok: false, error: 'unauthorized', status: 401 },
    '/v1/postgres/status': { ok: false, error: 'unauthorized', status: 401 },
    '/v1/elasticsearch/status': { ok: false, error: 'unauthorized', status: 401 },
    '/v1/redis/status': { ok: false, error: 'unauthorized', status: 401 },
  });
  const status = await getCardLibraryBackendStatus({
    env: {
      HAPA_CARD_LIBRARY_OVERWIND_MODE: 'auto',
      HAPA_CARD_LIBRARY_OVERWIND_URL: 'http://127.0.0.1:8788',
    },
    fetchImpl,
    now: () => 200,
  });

  assert.deepEqual(
    calls.map((call) => new URL(call.url).pathname).sort(),
    ['/capabilities', '/v1/elasticsearch/status', '/v1/postgres/status', '/v1/redis/status'].sort(),
  );
  assert.equal(status.overwind.reachable, true);
  assert.equal(status.overwind.available, false);
  assert.equal(status.activeBackend, 'sqlite');
  assert.equal(status.fallbackReason, 'overwind_token_missing');
  assert.equal(status.overwind.capabilities.error, 'http_401');
});

test('Card Library backend status selects Overwind when API, SQL, Elasticsearch, and Redis are healthy', async () => {
  const { fetchImpl, calls } = makeFetch({
    '/health': { ok: true, service: 'hapa-overwind-node' },
    '/capabilities': { ok: true, capabilities: { search: true } },
    '/v1/postgres/status': { ok: true, status: 'healthy' },
    '/v1/elasticsearch/status': { ok: true, status: 'healthy' },
    '/v1/redis/status': { ok: true, status: 'healthy' },
  });
  const status = await getCardLibraryBackendStatus({
    env: {
      HAPA_CARD_LIBRARY_OVERWIND_MODE: 'auto',
      HAPA_CARD_LIBRARY_OVERWIND_TOKEN: 'secret-token',
      HAPA_CARD_LIBRARY_OVERWIND_URL: 'http://127.0.0.1:8788',
      HAPA_CARD_LIBRARY_OVERWIND_TIMEOUT_MS: '100',
    },
    fetchImpl,
    now: () => 300,
  });

  assert.equal(status.activeBackend, 'overwind');
  assert.equal(status.searchBackend, 'overwind');
  assert.equal(status.cacheState, 'hot');
  assert.equal(status.fallbackReason, undefined);
  assert.deepEqual(
    calls.map((call) => new URL(call.url).pathname).sort(),
    ['/capabilities', '/v1/elasticsearch/status', '/v1/postgres/status', '/v1/redis/status'].sort(),
  );
  const authedCalls = calls.filter((call) => new URL(call.url).pathname !== '/health');
  assert.ok(authedCalls.every((call) => call.init.headers.authorization === 'Bearer secret-token'));
});

test('Card Library keeps Overwind authoritative with warm Postgres fallback when Elasticsearch is unavailable', async () => {
  const { fetchImpl } = makeFetch({
    '/health': { ok: true },
    '/capabilities': { ok: true },
    '/v1/postgres/status': { ok: true },
    '/v1/elasticsearch/status': { ok: false, status: 'red' },
    '/v1/redis/status': { ok: true },
  });
  const status = await getCardLibraryBackendStatus({
    env: {
      HAPA_CARD_LIBRARY_OVERWIND_MODE: 'overwind',
      HAPA_CARD_LIBRARY_OVERWIND_TOKEN: 'secret-token',
    },
    fetchImpl,
    now: () => 400,
  });

  assert.equal(status.overwind.reachable, true);
  assert.equal(status.overwind.available, true);
  assert.equal(status.activeBackend, 'overwind');
  assert.equal(status.cacheState, 'warm');
  assert.equal(status.fallbackReason, undefined);
});

test('Card Library query metadata reports backend, cache state, fallback reason, and latency', () => {
  assert.equal(getCardLibraryLocalFallbackReason(getCardLibraryOverwindConfig({ HAPA_CARD_LIBRARY_OVERWIND_MODE: 'off' })), 'overwind_disabled');
  assert.deepEqual(
    makeCardLibraryQueryBackendFields({
      searchBackend: 'sqlite',
      cacheState: 'local',
      fallbackReason: 'overwind_search_not_active_for_nexus_index_page',
      startedAt: 100,
      now: () => 145,
    }),
    {
      searchBackend: 'sqlite',
      cacheState: 'local',
      fallbackReason: 'overwind_search_not_active_for_nexus_index_page',
      latencyMs: 45,
    },
  );
});

test('Card Library rejects an authorization-filtered false-empty Overwind page', async () => {
  const { fetchImpl } = makeFetch({
    '/v1/cards/search': {
      ok: true,
      items: [],
      total: 0,
      authorization_filtered: true,
      origin_watermark: 12995,
      projection_watermarks: { 'elasticsearch-card-index': 12995 },
    },
  });

  await assert.rejects(
    searchCardLibraryOverwind(
      { query: '', limit: 120, sortBy: 'newest', filters: {} },
      { env: { HAPA_CARD_LIBRARY_OVERWIND_TOKEN: 'dev-proto-token' }, fetchImpl },
    ),
    /overwind_authorization_filtered_empty_page/,
  );
});
