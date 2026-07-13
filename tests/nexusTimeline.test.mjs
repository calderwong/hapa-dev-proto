import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildNexusTimelineModel,
  clampNexusTimelineStep,
  getNexusTimelineStepLabel,
  getNexusTimelineTimeMs,
  selectNexusTimelineVisibleIds,
} from '../src/components/Card3DViewer/nexusTimeline.ts';

test('Nexus timeline model orders timestamped cards and tracks focused step', () => {
  const cards = [
    { cardId: 'later', name: 'Later', createdAt: '2026-01-03T00:00:00.000Z' },
    { cardId: 'first', name: 'First', cardRecord: { created_at: '2026-01-01T00:00:00.000Z' } },
    { cardId: 'second', name: 'Second', timestamp: '2026-01-02T00:00:00.000Z' },
  ];
  const model = buildNexusTimelineModel(cards, 'second');

  assert.deepEqual(model.points.map((point) => point.cardId), ['first', 'second', 'later']);
  assert.equal(model.focusedStep, 1);
  assert.equal(model.hasTimestamps, true);
  assert.equal(getNexusTimelineStepLabel(model, 1), '2026-01-02');
});

test('Nexus timeline falls back to generation steps for missing timestamps', () => {
  const model = buildNexusTimelineModel([
    { cardId: 'a', name: 'A' },
    { cardId: 'b', name: 'B', cardRecord: { timestamp: 'not-a-date' } },
    { cardId: 'c', name: 'C' },
  ], 'c');

  assert.equal(model.hasTimestamps, false);
  assert.deepEqual(model.points.map((point) => point.cardId), ['a', 'b', 'c']);
  assert.equal(model.focusedStep, 2);
  assert.equal(getNexusTimelineStepLabel(model, 0), 'STEP 1/3');
});

test('Nexus timeline clamps steps and selects visible ids', () => {
  const model = buildNexusTimelineModel([
    { cardId: 'a', createdAt: '2026-01-01T00:00:00.000Z' },
    { cardId: 'b', createdAt: '2026-01-02T00:00:00.000Z' },
    { cardId: 'c', createdAt: '2026-01-03T00:00:00.000Z' },
  ]);

  assert.equal(clampNexusTimelineStep(model, -10), 0);
  assert.equal(clampNexusTimelineStep(model, 10), 2);
  assert.deepEqual(Array.from(selectNexusTimelineVisibleIds(model, 1)), ['a', 'b']);
});

test('Nexus timeline extracts numeric and nested timestamp values', () => {
  assert.equal(getNexusTimelineTimeMs({ cardId: 'n', timestamp: 1780610000000 }), 1780610000000);
  assert.equal(
    getNexusTimelineTimeMs({ cardId: 'nested', cardRecord: { generatedAt: '2026-02-01T00:00:00.000Z' } }),
    Date.parse('2026-02-01T00:00:00.000Z'),
  );
  assert.equal(getNexusTimelineTimeMs({ cardId: 'missing' }), undefined);
});
