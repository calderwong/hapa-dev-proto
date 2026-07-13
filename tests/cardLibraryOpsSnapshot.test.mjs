import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCardLibraryOpsSnapshot,
  summarizeCardLibraryPerformanceReport,
} from '../electron/card-library-ops-snapshot.ts';

test('Card Library ops snapshot summarizes projection, backend, import, and performance state', () => {
  const snapshot = buildCardLibraryOpsSnapshot({
    now: '2026-06-28T22:00:00.000Z',
    diagnostics: {
      cardLibrary: {
        coreName: 'card-library',
        hypercoreLength: 52350,
        sqlite: {
          ready: true,
          checkpointKey: 'card_library_index_last_seq',
          checkpoint: 52350,
          caughtUp: true,
          stats: { cardCount: 52350 },
        },
        paging: { mode: 'sqlite', reason: 'persistence_index_caught_up' },
      },
    },
    backendStatus: {
      mode: 'auto',
      activeBackend: 'sqlite',
      searchBackend: 'sqlite',
      cacheState: 'local',
      fallbackReason: 'overwind_token_missing',
      latencyMs: 12,
      overwind: {
        available: false,
        services: {
          postgres: { ok: true },
          elasticsearch: { ok: false },
          redis: { ok: false },
        },
      },
    },
    importMeta: {
      artifactPath: '/data/hapa-master-card-library.json',
      artifactDigest: 'digest-a',
      generatedAt: '2026-06-28T20:14:03Z',
      action: 'dry-run',
      importedItems: '52350',
    },
    performanceReport: {
      ok: true,
      generatedAt: '2026-06-28T21:04:00Z',
      scenarios: [
        {
          rowCount: 52350,
          backend: 'sqlite-synthetic',
          cacheState: 'warm',
          pass: true,
          timings: { initialUsableLoadMs: 44, warmQueryP95Ms: 24, facetCountsMs: 47 },
          counts: { totalLength: 748 },
        },
      ],
    },
  });

  assert.equal(snapshot.generatedAt, '2026-06-28T22:00:00.000Z');
  assert.equal(snapshot.sourceTruthOrder[0], 'Hypercore card-library append log');
  assert.equal(snapshot.projection.caughtUp, true);
  assert.equal(snapshot.projection.pagingMode, 'sqlite');
  assert.equal(snapshot.backend.searchBackend, 'sqlite');
  assert.equal(snapshot.backend.redisReachable, false);
  assert.equal(snapshot.import.recorded, true);
  assert.equal(snapshot.import.artifactDigest, 'digest-a');
  assert.equal(snapshot.performance.ok, true);
  assert.equal(snapshot.performance.scenarios[0].rowCount, 52350);
  assert.ok(snapshot.runbookCommands.some((item) => item.command.includes('card-library:perf')));
});

test('Card Library performance summary marks missing or failed reports truthfully', () => {
  assert.equal(summarizeCardLibraryPerformanceReport(null).ok, false);
  const failed = summarizeCardLibraryPerformanceReport({
    ok: true,
    scenarios: [{ rowCount: 100000, pass: false, timings: {}, counts: {} }],
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.scenarios[0].pass, false);
});
