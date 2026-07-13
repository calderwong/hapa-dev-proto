import assert from 'node:assert/strict';
import test from 'node:test';

import {
  generateSyntheticCardLibraryRecords,
  runCardLibraryPerformanceHarness,
} from '../electron/card-library-performance.ts';

test('Card Library performance fixture generates master-ledger-like facet fields', () => {
  const records = generateSyntheticCardLibraryRecords(250);
  assert.equal(records.length, 250);
  assert.equal(records[0].masterCardId, 'mc-synthetic-000000');
  assert.ok(Array.isArray(records[0].sourceRefs));
  assert.ok(Array.isArray(records[0].tags));
  assert.ok(Array.isArray(records[0].schemaVersions));
  assert.equal(typeof records[0].mediaCounts, 'object');
  assert.equal(typeof records[0].relationshipCounts, 'object');
});

test('Card Library performance harness reports budgeted timings and metadata', async () => {
  const report = await runCardLibraryPerformanceHarness({
    sizes: [1000],
    budgets: {
      initialUsableLoadMs: 1000,
      warmQueryP95Ms: 1000,
      facetCountsMs: 1000,
      groupedBrowseMs: 1000,
      scrollStabilityMs: 1000,
      selectionHydrationMs: 1000,
    },
    viewport: { width: 1280, height: 720 },
  });

  assert.equal(report.ok, true);
  assert.equal(report.scenarios.length, 1);
  const scenario = report.scenarios[0];
  assert.equal(scenario.rowCount, 1000);
  assert.equal(scenario.backend, 'sqlite-synthetic');
  assert.equal(scenario.cacheState, 'warm');
  assert.equal(scenario.viewport.width, 1280);
  assert.ok(scenario.counts.firstPageItems > 0);
  assert.ok(scenario.counts.facetBuckets > 0);
  assert.ok(scenario.timings.initialUsableLoadMs >= 0);
  assert.ok(scenario.budgets.initialUsableLoadMs.pass);
});
