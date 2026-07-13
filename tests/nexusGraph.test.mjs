import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFocusedNexusGraph,
  buildNexusGraphFromCards,
  toLegacyGraphData,
} from '../src/components/Card3DViewer/graphTypes.ts';

const makeCard = (cardId, patch = {}) => ({
  cardId,
  name: `Card ${cardId}`,
  mediaKind: 'document',
  cardRecord: {
    text: `Source text for ${cardId}`,
    ...patch.cardRecord,
  },
  ...patch,
});

test('NexusGraph normalizes card components, semantic edges, and provenance', () => {
  const card = makeCard('card-a', {
    cardRecord: {
      parentCardId: 'card-root',
      childCardIds: ['card-b', 'card-b'],
      text: 'Root source text',
      imageSet: {
        heroIndex: 0,
        images: [
          { localPath: '/tmp/hero.png', mimeType: 'image/png', generatedAt: '2026-01-01T00:00:00.000Z' },
          { localPath: '/tmp/alt.webp', mimeType: 'image/webp' },
        ],
      },
      video: { localPath: '/tmp/video.mp4', mimeType: 'video/mp4', thumbnail: '/tmp/thumb.png' },
      audio: { localPath: '/tmp/audio.wav', mimeType: 'audio/wav' },
      transcripts: [{ text: 'transcript body', provider: 'local' }],
      summaries: [{ kind: 'short', text: 'summary body', provider: 'gemini' }],
      keyTerms: [{ term: 'atlas' }],
      wikiEntries: [{ title: 'Nexus OS', summary: 'wiki concept' }],
    },
  });
  const parent = makeCard('card-root');
  const child = makeCard('card-b', { cardRecord: { parentCardId: 'card-a' } });

  const graph = buildNexusGraphFromCards([parent, card, child], {
    focusedCardId: 'card-a',
    includeComponentsForAllCards: false,
  });

  const nodeIds = graph.nodes.map((node) => node.id);
  assert.equal(new Set(nodeIds).size, nodeIds.length);
  assert.ok(graph.nodes.some((node) => node.kind === 'card' && node.id === 'card-a'));
  assert.ok(graph.nodes.some((node) => node.kind === 'media' && node.componentType === 'image'));
  assert.ok(graph.nodes.some((node) => node.kind === 'media' && node.componentType === 'video'));
  assert.ok(graph.nodes.some((node) => node.kind === 'media' && node.componentType === 'audio'));
  assert.ok(graph.nodes.some((node) => node.kind === 'summary'));
  assert.ok(graph.nodes.some((node) => node.kind === 'transcript'));
  assert.ok(graph.nodes.some((node) => node.kind === 'keyterm'));
  assert.ok(graph.nodes.some((node) => node.kind === 'wiki'));

  const edgeIds = graph.edges.map((edge) => edge.id);
  assert.equal(new Set(edgeIds).size, edgeIds.length);
  assert.ok(graph.edges.some((edge) => edge.type === 'contains'));
  assert.ok(graph.edges.some((edge) => edge.type === 'derived_from'));
  assert.ok(graph.edges.some((edge) => edge.type === 'lineage' && edge.sourceId === 'card-root' && edge.targetId === 'card-a'));
  assert.ok(graph.edges.some((edge) => edge.type === 'lineage' && edge.sourceId === 'card-a' && edge.targetId === 'card-b'));
  assert.ok(graph.edges.some((edge) => edge.type === 'references'));

  for (const edge of graph.edges) {
    assert.equal(typeof edge.sourceId, 'string');
    assert.equal(typeof edge.targetId, 'string');
    assert.equal(typeof edge.confidence, 'number');
    assert.ok(edge.provenance.length > 0);
  }
});

test('Focused NexusGraph preserves current local viewer legacy graph shape', () => {
  const focused = makeCard('card-a', {
    cardRecord: {
      childCardIds: ['card-b'],
      summaries: [{ text: 'summary body' }],
      keyTerms: ['nexus'],
    },
  });
  const child = makeCard('card-b', { cardRecord: { parentCardId: 'card-a' } });

  const graph = buildFocusedNexusGraph([focused, child], 'card-a');
  const legacy = toLegacyGraphData(graph);

  assert.ok(legacy.nodes.some((node) => node.id === 'card-a' && node.type === 'card'));
  assert.ok(legacy.nodes.some((node) => node.id === 'card-a:summary:0' && node.type === 'summary'));
  assert.ok(legacy.nodes.some((node) => node.id === 'card-a:keyterm:0' && node.type === 'keyterm'));
  assert.ok(legacy.nodes.some((node) => node.id === 'card-b' && node.type === 'card'));
  assert.ok(legacy.edges.some((edge) => edge.type === 'card-component'));
  assert.ok(legacy.edges.some((edge) => edge.type === 'parent-child'));
});
