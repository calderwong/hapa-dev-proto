import assert from 'node:assert/strict';
import test from 'node:test';

import { buildNexusAtlasSnapshot } from '../src/components/Card3DViewer/nexusAtlasSnapshot.ts';
import {
  getNexusSearchNeighborhoodIds,
  getNexusSearchResults,
  normalizeNexusMediaKind,
} from '../src/components/Card3DViewer/nexusSearch.ts';

const cards = [
  {
    cardId: 'root',
    name: 'Root Card',
    mediaKind: 'document',
    cardRecord: {
      childCardIds: ['child-video', 'child-image'],
      tags: ['strategy'],
      keyTerms: [{ term: 'local-first' }],
      cardData: { skills: [{ name: 'planning' }] },
    },
  },
  {
    cardId: 'child-video',
    name: 'Motion Capture',
    mediaKind: 'video',
    parentCardId: 'root',
    cardRecord: {
      video: { localPath: '/tmp/mocap.mp4', mimeType: 'video/mp4' },
      truthAnalysis: { facts: ['dance lineage'] },
      cardData: { skills: [{ name: 'retargeting' }] },
    },
  },
  {
    cardId: 'child-image',
    name: 'Concept Frame',
    mediaKind: 'image',
    parentCardId: 'root',
    cardRecord: {
      imageSet: { images: [{ localPath: '/tmp/frame.png' }] },
      keyTerms: [{ term: 'silhouette' }],
    },
  },
];

test('Nexus search matches id, title, tags, media kind, key terms, and skills', () => {
  assert.deepEqual(getNexusSearchResults(cards, 'child-video').map((card) => card.cardId), ['child-video']);
  assert.deepEqual(getNexusSearchResults(cards, 'motion').map((card) => card.cardId), ['child-video']);
  assert.deepEqual(getNexusSearchResults(cards, 'strategy').map((card) => card.cardId), ['root']);
  assert.deepEqual(getNexusSearchResults(cards, 'video').map((card) => card.cardId), ['child-video']);
  assert.deepEqual(getNexusSearchResults(cards, 'silhouette').map((card) => card.cardId), ['child-image']);
  assert.deepEqual(getNexusSearchResults(cards, 'retargeting').map((card) => card.cardId), ['child-video']);
});

test('Nexus search applies media kind filters before text matching', () => {
  assert.equal(normalizeNexusMediaKind(cards[1]), 'video');
  assert.deepEqual(getNexusSearchResults(cards, '', 'image').map((card) => card.cardId), ['child-image']);
  assert.deepEqual(getNexusSearchResults(cards, 'lineage', 'video').map((card) => card.cardId), ['child-video']);
  assert.deepEqual(getNexusSearchResults(cards, 'lineage', 'image').map((card) => card.cardId), []);
});

test('Nexus search neighborhoods include parent, children, and siblings', () => {
  const neighbors = getNexusSearchNeighborhoodIds(cards, ['child-video']);

  assert.equal(neighbors.has('root'), true);
  assert.equal(neighbors.has('child-image'), true);
  assert.equal(neighbors.has('child-video'), false);
});

test('Nexus Atlas snapshot uses rich search matches', () => {
  const snapshot = buildNexusAtlasSnapshot(cards, {
    focusedCardId: 'root',
    searchQuery: 'retargeting',
  });

  assert.equal(snapshot.matchCount, 1);
  assert.equal(snapshot.nodes.find((node) => node.cardId === 'child-video')?.matched, true);
});
