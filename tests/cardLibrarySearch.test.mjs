import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCardLibraryFacets,
  buildCardLibraryGroups,
  normalizeCardLibrarySearchInput,
  runCardLibrarySearch,
} from '../electron/card-library-search.ts';
import {
  buildCardLibrarySearchPayload,
  fetchCardLibrarySearchPage,
} from '../src/utils/cardLibrarySearchClient.ts';

const fixtureItems = [
  {
    cardId: 'mc-avatar-1',
    name: 'Aurelia',
    masterTypeName: 'Avatar Card',
    masterTypeId: 'avatar-card',
    mediaKind: 'image',
    sourceGroups: ['avatar-builder'],
    tags: ['avatar-builder', 'pinokio-merged'],
    qualityGrade: 'Legendary',
    schemaVersions: ['hapa.avatar-card.v1'],
    validationState: 'valid-foundation',
    relationshipClasses: ['cast', 'tarot-deck'],
  },
  {
    cardId: 'mc-tarot-1',
    name: 'The Bridge',
    masterTypeName: 'Tarot Card',
    masterTypeId: 'tarot-card',
    mediaKind: 'video',
    sourceGroups: ['avatar-builder'],
    tags: ['tarot', 'deck'],
    qualityGrade: 'Uncommon',
    schemaVersions: ['hapa.tarot-card.v1'],
    validationState: 'valid-foundation',
  },
  {
    cardId: 'mc-protocol-1',
    name: 'Card Library Node',
    masterTypeName: 'Protocol Card',
    masterTypeId: 'protocol-card',
    mediaKind: 'message',
    sourceGroups: ['second-brain'],
    tags: ['protocol'],
    qualityGrade: 'Common',
    schemaVersions: ['hapa.protocol-card.v1'],
    validationState: 'valid-foundation',
  },
];

test('Card Library search input normalizes facade request fields and compatibility filters', () => {
  const request = normalizeCardLibrarySearchInput({
    coreName: 'card-library',
    search: 'aurelia',
    cursor: '20',
    limit: 999,
    sortBy: 'name-az',
    filterTypes: ['image', 'image'],
    filters: {
      types: ['Avatar Card'],
      sources: ['avatar-builder'],
      tags: ['tarot', { label: 'deck' }],
      grades: ['Legendary'],
      schemas: ['hapa.avatar-card.v1'],
      validationStates: ['valid-foundation'],
      contentProfile: 'complete',
    },
    groupBy: 'source',
    backend: 'overwind',
  });

  assert.equal(request.query, 'aurelia');
  assert.equal(request.cursor, 20);
  assert.equal(request.limit, 500);
  assert.equal(request.groupBy, 'source');
  assert.equal(request.backend, 'overwind');
  assert.deepEqual(request.filters.filterTypes, ['image']);
  assert.deepEqual(request.filters.tags, ['tarot', 'deck']);
  assert.equal(request.filters.contentProfile, 'complete');
});

test('Card Library search facade uses Overwind pages and global facets as acknowledged truth', async () => {
  const seenParams = [];
  const result = await runCardLibrarySearch(
    {
      query: 'card',
      cursor: 0,
      limit: 2,
      filters: {
        filterTypes: ['image'],
        sources: ['avatar-builder'],
        tags: ['avatar-builder'],
        grades: ['Legendary'],
        schemas: ['hapa.avatar-card.v1'],
        validationStates: ['valid-foundation'],
      },
      groupBy: 'source',
      backend: 'auto',
    },
    {
      now: () => 100,
      backendStatus: async () => ({
        activeBackend: 'overwind',
        cacheState: 'hot',
      }),
      overwindSearch: async () => ({
        items: fixtureItems.slice(0, 2), total: 3, nextOffset: 2, hasMore: true,
        facets: { card_type: { 'Avatar Card': 1, 'Tarot Card': 1, 'Protocol Card': 1 }, source: { 'avatar-builder': 2, 'second-brain': 1 }, tags: { tarot: 1 }, status: { active: 3 } },
        metadata: { asOfWatermark: 99, originWatermark: 99, projectionWatermarks: { elasticsearch: 99 }, consistencyState: 'accelerated_current', servingBackend: 'elasticsearch' },
      }),
      localSearch: (params) => {
        seenParams.push(params);
        return { items: fixtureItems.slice(0, 2), total: 3 };
      },
    },
  );

  assert.equal(result.items.length, 2);
  assert.equal(result.nextCursor, 2);
  assert.equal(result.hasMore, true);
  assert.equal(result.totalLength, 3);
  assert.equal(result.searchBackend, 'overwind');
  assert.equal(result.cacheState, 'hot');
  assert.equal(result.fallbackReason, undefined);
  assert.equal(seenParams.length, 0);
  assert.equal(result.facets.types[0].label, 'Avatar Card');
  assert.equal(result.facets.sources[0].label, 'avatar-builder');
  assert.deepEqual(result.groups, [{ id: 'avatar-builder', label: 'avatar-builder', count: 2, itemIds: ['mc-avatar-1', 'mc-tarot-1'] }]);
  assert.equal(result.truthState, 'overwind-acknowledged');
  assert.equal(result.asOfWatermark, 99);
});

test('Card Library facets and groups can be built from master-ledger-shaped rows', () => {
  const facets = buildCardLibraryFacets(fixtureItems);
  assert.equal(facets.sources.find((bucket) => bucket.label === 'avatar-builder')?.count, 2);
  assert.equal(facets.tags.find((bucket) => bucket.label === 'tarot')?.count, 1);
  assert.equal(facets.grades.find((bucket) => bucket.label === 'Legendary')?.count, 1);
  assert.equal(facets.schemas.find((bucket) => bucket.label === 'hapa.avatar-card.v1')?.count, 1);
  assert.equal(facets.mediaKinds.find((bucket) => bucket.label === 'image')?.count, 1);

  const groups = buildCardLibraryGroups(fixtureItems, 'type');
  assert.deepEqual(groups.map((group) => group.label), ['Avatar Card', 'Protocol Card', 'Tarot Card']);
  const relationGroups = buildCardLibraryGroups(fixtureItems, 'relationshipClass');
  assert.ok(relationGroups.some((group) => group.label === 'cast'));
  assert.ok(relationGroups.some((group) => group.label === 'tarot-deck'));
});

test('Card Library bounded offline fallback is explicit, stale, observable, and reversible', async () => {
  const result = await runCardLibrarySearch({ query: 'offline', limit: 2, backend: 'auto' }, {
    backendStatus: async () => ({ activeBackend: 'overwind', cacheState: 'warm' }),
    overwindSearch: async () => { throw new Error('fixture_disconnect'); },
    localSearch: () => ({ items: fixtureItems.slice(0, 2), total: 3 }),
    now: () => 100,
  });
  assert.equal(result.searchBackend, 'sqlite');
  assert.equal(result.truthState, 'local-stale');
  assert.equal(result.offline, true);
  assert.equal(result.consistencyState, 'bounded_stale_local_fallback');
  assert.match(result.fallbackReason, /fixture_disconnect/);
  assert.deepEqual(result.fallbackPolicy, { bounded: true, maxStaleSeconds: 86400, reversible: true });
  assert.ok(result.staleAsOf);
});

test('Card Library renderer helper prefers facade and falls back to legacy nexus page shape', async () => {
  const payload = buildCardLibrarySearchPayload({
    coreName: 'card-library',
    cursor: 10,
    limit: 2,
    search: 'aurelia',
    sortBy: 'newest',
    filterTypes: ['image'],
    contentProfile: 'complete',
  });

  const facadeResult = await fetchCardLibrarySearchPage(
    {
      cardLibrarySearch: async (received) => ({
        items: [{ cardId: 'facade-card' }],
        nextCursor: 11,
        hasMore: false,
        totalLength: 1,
        facets: buildCardLibraryFacets([]),
        groups: [],
        groupBy: received.groupBy || 'none',
        backend: 'sqlite',
        searchBackend: 'sqlite',
        cacheState: 'local',
        latencyMs: 3,
      }),
    },
    payload,
  );
  assert.equal(facadeResult.items[0].cardId, 'facade-card');

  const legacyPayloads = [];
  const legacyResult = await fetchCardLibrarySearchPage(
    {
      nexusIndexPage: async (received) => {
        legacyPayloads.push(received);
        return {
          items: [{ cardId: 'legacy-card' }],
          nextCursor: 12,
          hasMore: true,
          totalLength: 20,
          searchBackend: 'sqlite',
          cacheState: 'local',
          fallbackReason: 'legacy',
          latencyMs: 5,
        };
      },
    },
    payload,
  );

  assert.equal(legacyResult.items[0].cardId, 'legacy-card');
  assert.equal(legacyResult.fallbackReason, 'legacy');
  assert.deepEqual(legacyPayloads[0], {
    coreName: 'card-library',
    cursor: 10,
    limit: 2,
    direction: 'reverse',
    search: 'aurelia',
    sortBy: 'newest',
    filterTypes: ['image'],
    contentProfile: 'complete',
  });
});

test('Card Library renderer helper retries nexus page when search facade lacks SQLite projection', async () => {
  const payload = buildCardLibrarySearchPayload({
    coreName: 'card-library',
    cursor: 0,
    limit: 2,
    search: 'bridge',
    sortBy: 'newest',
    filterTypes: ['image'],
    contentProfile: 'complete',
  });

  const calls = [];
  const result = await fetchCardLibrarySearchPage(
    {
      cardLibrarySearch: async () => {
        calls.push('facade');
        throw new Error('card-library:search requires the SQLite projection; use nexus:index-page for Hypercore fallback compatibility.');
      },
      nexusIndexPage: async (received) => {
        calls.push('legacy');
        assert.equal(received.search, 'bridge');
        return {
          items: [{ cardId: 'hypercore-fallback-card' }],
          nextCursor: 1,
          hasMore: false,
          totalLength: 1,
          searchBackend: 'hypercore',
          cacheState: 'local',
          fallbackReason: 'hypercore_local_fallback',
          latencyMs: 7,
        };
      },
    },
    payload,
  );

  assert.deepEqual(calls, ['facade', 'legacy']);
  assert.equal(result.items[0].cardId, 'hypercore-fallback-card');
  assert.equal(result.searchBackend, 'hypercore');
  assert.equal(result.fallbackReason, 'card_library_search_projection_unavailable_legacy_fallback');
});

test('Card Library renderer helper preserves Overwind connectivity metadata on nexus fallback', async () => {
  const payload = buildCardLibrarySearchPayload({
    coreName: 'card-library',
    cursor: 0,
    limit: 2,
    search: 'bridge',
    sortBy: 'newest',
  });

  const result = await fetchCardLibrarySearchPage(
    {
      cardLibrarySearch: async () => {
        throw new Error('card-library:search requires the SQLite projection; use nexus:index-page for Hypercore fallback compatibility.');
      },
      cardLibraryBackendStatus: async () => ({
        activeBackend: 'overwind',
        searchBackend: 'overwind',
        cacheState: 'hot',
        latencyMs: 250,
        overwind: { available: true },
      }),
      nexusIndexPage: async () => ({
        items: [{ cardId: 'nexus-fallback-card' }],
        nextCursor: 1,
        hasMore: false,
        totalLength: 1,
        searchBackend: 'sqlite',
        cacheState: 'local',
        fallbackReason: 'sqlite_projection_catching_up',
        latencyMs: 12,
      }),
    },
    payload,
  );

  assert.equal(result.items[0].cardId, 'nexus-fallback-card');
  assert.equal(result.searchBackend, 'sqlite');
  assert.equal(result.cacheState, 'hot');
  assert.equal(result.fallbackReason, 'overwind_search_route_pending_local_fallback');
  assert.equal(result.latencyMs, 262);
});
