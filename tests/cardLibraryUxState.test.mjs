import assert from 'node:assert/strict';
import test from 'node:test';

import { getCardLibraryUxState } from '../src/utils/cardLibraryUxState.ts';

test('Card Library UX state keeps loading non-destructive', () => {
  const state = getCardLibraryUxState({
    loading: true,
    cardsLength: 120,
    totalLength: 52350,
  });

  assert.equal(state.tone, 'loading');
  assert.equal(state.label, 'Syncing');
  assert.deepEqual(state.actions, []);
});

test('Card Library UX state exposes safe recovery actions for errors', () => {
  const state = getCardLibraryUxState({
    error: 'Elasticsearch timeout',
    cardsLength: 0,
    totalLength: 0,
  });

  assert.equal(state.tone, 'error');
  assert.equal(state.label, 'Search Error');
  assert.deepEqual(state.actions, ['retry', 'useLocalFallback', 'rebuildProjection', 'openDiagnostics']);
});

test('Card Library UX state explains projection catch-up separately from hard errors', () => {
  const state = getCardLibraryUxState({
    cardsLength: 120,
    totalLength: 52350,
    searchBackend: 'sqlite',
    cacheState: 'local',
    fallbackReason: 'sqlite_projection_catching_up',
  });

  assert.equal(state.tone, 'degraded');
  assert.equal(state.label, 'Projection Catching Up');
  assert.deepEqual(state.actions, ['rebuildProjection', 'openDiagnostics']);
});

test('Card Library UX state distinguishes filtered empty results from backend empty results', () => {
  const filtered = getCardLibraryUxState({
    cardsLength: 0,
    totalLength: 0,
    activeFilterCount: 3,
  });
  const unfiltered = getCardLibraryUxState({
    cardsLength: 0,
    totalLength: 0,
    activeFilterCount: 0,
  });

  assert.equal(filtered.label, 'No Matches');
  assert.deepEqual(filtered.actions, ['clearFilters', 'retry']);
  assert.equal(unfiltered.label, 'Memory Core Empty');
  assert.deepEqual(unfiltered.actions, ['retry', 'useLocalFallback', 'rebuildProjection', 'openDiagnostics']);
});

test('Card Library UX state reports backend provenance for ready searches', () => {
  const state = getCardLibraryUxState({
    cardsLength: 120,
    totalLength: 52350,
    searchBackend: 'overwind',
    cacheState: 'hot',
    latencyMs: 42.4,
  });

  assert.equal(state.tone, 'ready');
  assert.equal(state.label, 'overwind hot');
  assert.equal(state.detail, '42ms response');
  assert.deepEqual(state.actions, []);
});

test('Card Library UX state treats Overwind bridge fallback as connected', () => {
  const state = getCardLibraryUxState({
    cardsLength: 120,
    totalLength: 52350,
    searchBackend: 'sqlite',
    cacheState: 'hot',
    fallbackReason: 'overwind_search_route_pending_local_fallback',
    latencyMs: 262.5,
  });

  assert.equal(state.tone, 'ready');
  assert.equal(state.label, 'overwind hot');
  assert.equal(state.detail, 'Overwind connected; SQLite search bridge responded in 263ms.');
  assert.deepEqual(state.actions, []);
});
