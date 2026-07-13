import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createNexusFixtureDataset,
  NEXUS_FIXTURE_DATASETS,
} from '../src/components/Card3DViewer/fixtureDatasets.ts';
import {
  buildNexusGraphFromCards,
  toLegacyGraphData,
} from '../src/components/Card3DViewer/graphTypes.ts';

test('Nexus fixture datasets cover required sizes and are deterministic', () => {
  for (const size of [50, 250, 1000]) {
    const first = createNexusFixtureDataset(size);
    const second = createNexusFixtureDataset(size);

    assert.equal(first.entries.length, size);
    assert.equal(first.cards.length, size);
    assert.equal(Object.keys(first.records).length, size);
    assert.deepEqual(first.entries.slice(0, 8), second.entries.slice(0, 8));
    assert.deepEqual(first.records[first.entries[10].cardId], second.records[second.entries[10].cardId]);
    assert.equal(NEXUS_FIXTURE_DATASETS[size]().entries.length, size);
  }
});

test('Nexus fixtures include media success, missing thumbnail, and broken-path cases', () => {
  const dataset = createNexusFixtureDataset(50);

  assert.equal(dataset.expected.hasBrokenThumbnails, true);
  assert.equal(dataset.expected.hasMissingThumbnails, true);
  assert.ok(dataset.expected.mediaSuccessCount > 0);
  assert.ok(dataset.entries.some((entry) => String(entry.thumbnail || '').startsWith('data:image/svg+xml,')));
  assert.ok(dataset.entries.some((entry) => !entry.thumbnail));
  assert.ok(dataset.entries.some((entry) => String(entry.thumbnail || '').includes('/tmp/hapa-nexus-fixture/broken-')));
  assert.ok(dataset.cards.some((card) => card.cardRecord?.video?.localPath));
  assert.ok(dataset.cards.some((card) => card.cardRecord?.audio?.localPath));
  assert.ok(dataset.cards.some((card) => card.cardRecord?.imageSet?.images?.length));
});

test('Nexus fixtures exercise all required graph relationship families', () => {
  const dataset = createNexusFixtureDataset(50);
  const graph = buildNexusGraphFromCards(dataset.cards, {
    focusedCardId: dataset.entries[0].cardId,
    includeComponentsForAllCards: true,
  });
  const edgeTypes = new Set(graph.edges.map((edge) => edge.type));

  for (const type of ['lineage', 'generated', 'derived_from', 'references', 'sibling', 'contains']) {
    assert.equal(edgeTypes.has(type), true, `expected fixture graph edge type ${type}`);
  }

  const legacy = toLegacyGraphData(graph);
  const legacyTypes = new Set(legacy.edges.map((edge) => edge.type));
  for (const type of ['parent-child', 'generated', 'derived-from', 'reference', 'sibling', 'card-component']) {
    assert.equal(legacyTypes.has(type), true, `expected legacy fixture edge type ${type}`);
  }
});
