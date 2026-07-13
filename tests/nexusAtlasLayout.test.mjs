import assert from 'node:assert/strict';
import test from 'node:test';
import { createNexusFixtureDataset } from '../src/components/Card3DViewer/fixtureDatasets.ts';
import { buildNexusGraphFromCards } from '../src/components/Card3DViewer/graphTypes.ts';
import {
  buildNexusAtlasLayout,
  getNexusAtlasSearchMatches,
} from '../src/components/Card3DViewer/nexusAtlasLayout.ts';

test('Nexus Atlas layout renders the 1000-card fixture from NexusGraph deterministically', () => {
  const dataset = createNexusFixtureDataset(1000);
  const graph = buildNexusGraphFromCards(dataset.cards, {
    focusedCardId: 'nexus-fixture-0001',
  });
  const a = buildNexusAtlasLayout(graph, 'nexus-fixture-0001');
  const b = buildNexusAtlasLayout(graph, 'nexus-fixture-0001');

  assert.equal(a.nodes.length, 1000);
  assert.equal(a.edges.length > 0, true);
  assert.equal(a.nodes[0].cardId, 'nexus-fixture-0001');
  assert.deepEqual(
    a.nodes.slice(0, 20).map((node) => [node.cardId, node.x, node.y, node.color]),
    b.nodes.slice(0, 20).map((node) => [node.cardId, node.x, node.y, node.color]),
  );
});

test('Nexus Atlas search matches card ids and labels', () => {
  const dataset = createNexusFixtureDataset(1000);
  const graph = buildNexusGraphFromCards(dataset.cards, {
    focusedCardId: 'nexus-fixture-0001',
  });
  const layout = buildNexusAtlasLayout(graph, 'nexus-fixture-0001');

  assert.equal(getNexusAtlasSearchMatches(layout, 'fixture nexus card 42').size > 0, true);
  assert.equal(getNexusAtlasSearchMatches(layout, 'nexus-fixture-0042').size, 1);
  assert.equal(getNexusAtlasSearchMatches(layout, 'definitely-not-a-card').size, 0);
});
