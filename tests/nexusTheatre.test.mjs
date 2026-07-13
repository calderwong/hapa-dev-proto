import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildNexusTheatreQueue,
  clampNexusTheatreVideoBudget,
  selectActiveNexusTheatreVideos,
} from '../src/components/Card3DViewer/nexusTheatre.ts';

const cards = [
  { cardId: 'doc-1', name: 'Doc', mediaKind: 'document' },
  { cardId: 'video-focused', name: 'Focused', mediaKind: 'video', mediaLocalPath: '/tmp/focused.mp4' },
  { cardId: 'video-child', name: 'Child', mediaKind: 'video', mediaLocalPath: '/tmp/child.mp4' },
  { cardId: 'image-1', name: 'Image', mediaKind: 'image' },
  { cardId: 'video-library', name: 'Library', mediaKind: 'document', cardRecord: { video: { localPath: '/tmp/library.mp4' } } },
  { cardId: 'video-sibling', name: 'Sibling', mediaKind: 'video', mediaLocalPath: '/tmp/sibling.mp4' },
];

test('Nexus Theatre queue ranks focused, related, then library videos deterministically', () => {
  const priorities = new Map([
    ['video-child', 1],
    ['video-sibling', 3],
  ]);
  const queue = buildNexusTheatreQueue(cards, {
    focusedCardId: 'video-focused',
    priorityByCardId: priorities,
  });

  assert.deepEqual(queue.map((item) => item.cardId), [
    'video-focused',
    'video-child',
    'video-sibling',
    'video-library',
  ]);
  assert.equal(queue[0].source, 'focused');
  assert.equal(queue[1].source, 'related');
  assert.equal(queue[3].source, 'library');
});

test('Nexus Theatre active selection never exceeds three video textures', () => {
  const queue = buildNexusTheatreQueue(cards, { focusedCardId: 'video-focused' });

  assert.equal(clampNexusTheatreVideoBudget(10), 3);
  assert.equal(clampNexusTheatreVideoBudget(2), 2);
  assert.equal(clampNexusTheatreVideoBudget(-1), 0);
  assert.deepEqual(selectActiveNexusTheatreVideos(queue, 10).map((item) => item.cardId), queue.slice(0, 3).map((item) => item.cardId));
  assert.deepEqual(selectActiveNexusTheatreVideos(queue, 1).map((item) => item.cardId), ['video-focused']);
});
