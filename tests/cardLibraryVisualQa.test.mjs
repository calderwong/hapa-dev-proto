import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCardLibraryVisualQaFixtureCards,
  buildCardLibraryVisualQaHtml,
  summarizeCardLibraryVisualQaReport,
} from '../scripts/card-library-visual-qa.mjs';

test('Card Library visual QA fixture contains master-ledger scale fields', () => {
  const cards = buildCardLibraryVisualQaFixtureCards(140);
  const typeIds = new Set(cards.map((card) => card.masterTypeId));
  const tags = new Set(cards.flatMap((card) => card.tags));
  const grades = new Set(cards.map((card) => card.qualityGrade));
  const schemas = new Set(cards.flatMap((card) => card.schemaVersions));

  assert.equal(cards.length, 140);
  assert.ok(typeIds.has('avatar-card'));
  assert.ok(typeIds.has('tarot-card'));
  assert.ok(tags.has('avatar-builder'));
  assert.ok(tags.has('overwind'));
  assert.ok(grades.has('Legendary'));
  assert.ok(grades.has('Needs Review'));
  assert.ok(schemas.has('hapa.master-card.v2'));
  assert.ok(cards.every((card) => card.provenance?.digest?.startsWith('sha256:')));
});

test('Card Library visual QA HTML exposes stable selectors for browser regression coverage', () => {
  const html = buildCardLibraryVisualQaHtml(buildCardLibraryVisualQaFixtureCards(24));

  [
    'data-testid="search-input"',
    'data-testid="facet-type-avatar-card"',
    'data-testid="facet-tag-avatar-builder"',
    'data-testid="facet-grade-legendary"',
    'data-testid="group-select"',
    'data-testid="inspector-panel"',
    'data-testid="backend-fallback-toggle"',
    'data-testid="empty-state"',
    'data-testid="result-scroll"',
  ].forEach((needle) => assert.ok(html.includes(needle), `missing selector ${needle}`));

  assert.ok(html.includes('__CARD_LIBRARY_QA_SUMMARY__'));
  assert.ok(html.includes('Overwind ES/Redis/SQL hot path'));
});

test('Card Library visual QA report summary catches budget and focus regressions', () => {
  const report = {
    ok: true,
    timings: {
      firstLoadMs: 812,
      searchMs: 35,
      facetMs: 28,
      groupMs: 31,
      inspectorMs: 44,
      fallbackMs: 22,
      emptyMs: 24,
      scrollMs: 29,
    },
    budgets: {
      firstLoadMs: 1000,
      searchMs: 150,
      facetMs: 150,
      groupMs: 150,
      inspectorMs: 180,
      fallbackMs: 150,
      emptyMs: 150,
      scrollMs: 180,
    },
    rowCounts: {
      firstLoad: 1200,
      search: 1,
      facet: 1,
      group: 1,
      empty: 0,
      scrollStartIndex: 90,
    },
    screenshots: [{ name: 'first-load' }, { name: 'inspector' }],
    focusOrder: [
      'search-input',
      'backend-fallback-toggle',
      'facet-type-avatar-card',
      'group-select',
      'card-qa-card-0001',
      'inspector-tab-provenance',
    ],
  };

  const summary = summarizeCardLibraryVisualQaReport(report);
  assert.equal(summary.ok, true);
  assert.equal(summary.screenshotCount, 2);
  assert.equal(summary.budgetFailures.length, 0);
  assert.equal(summary.focusCoversSearch, true);
  assert.equal(summary.focusCoversFilters, true);
  assert.equal(summary.focusCoversCards, true);
  assert.equal(summary.focusCoversInspector, true);

  const slow = summarizeCardLibraryVisualQaReport({
    ...report,
    timings: { ...report.timings, firstLoadMs: 1200 },
  });
  assert.equal(slow.ok, false);
  assert.deepEqual(slow.budgetFailures, [{ key: 'firstLoadMs', actualMs: 1200, budgetMs: 1000 }]);
});
