import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import {
  CARD_LIBRARY_DEFAULT_PAGE_SIZE,
  CARD_LIBRARY_HYDRATION_BATCH_SIZE,
  hasCompleteCardContent,
  mapIndexItemsToCardEntries,
  sanitizeCardRecordForInspector,
} from '../src/utils/cardLibraryNormalization.ts';

test('Card Library normalization preserves large-library scan fields and sanitizer guarantees', () => {
  const total = 2400;
  const records = Array.from({ length: total }, (_unused, index) => ({
    cardId: `card-${String(index).padStart(4, '0')}`,
    cardType: index % 11 === 0 ? 'set' : 'standard',
    name: `Fixture Card ${index}`,
    createdAt: new Date(1780610000000 + index * 1000).toISOString(),
    coreName: `core-${index}`,
    thumbnail: `/tmp/hapa/thumb-${index}.png`,
    mediaKind: 'image',
    mediaLocalPath: `/tmp/hapa/media-${index}.png`,
    representativeThumbnail: `/tmp/hapa/rep-${index}.webp`,
    lore: `Lore ${index}`,
    skills: [{ id: `skill-${index}`, name: 'Synthesis', type: 'magic', description: 'Fixture skill' }],
    hasImages: true,
    memberOfSets: [{ setCardId: 'set-alpha', setName: 'Alpha Set', joinedAt: '2026-06-01', addedBy: 'test' }],
    containedCards: [{ cardId: `child-${index}`, cardName: 'Child', addedAt: '2026-06-01' }],
    containedCardCount: 1,
    wormhole: {
      processing: { summarization: 'complete', keyTerms: 'complete', wikiUpdate: 'queued' },
      wikiEntries: [{ title: 'Fixture Wiki' }],
    },
  }));

  const start = performance.now();
  const entries = mapIndexItemsToCardEntries(records);
  const page = entries.slice(0, CARD_LIBRARY_DEFAULT_PAGE_SIZE);
  const hydrated = page.slice(0, CARD_LIBRARY_HYDRATION_BATCH_SIZE).map((entry) => ({
    ...entry,
    cardRecord: sanitizeCardRecordForInspector({
      name: entry.name,
      image: {
        localPath: entry.mediaLocalPath,
        dataUrl: `data:image/png;base64,${'A'.repeat(2048)}`,
        base64: 'secret-image-bytes',
      },
      attachments: [{ name: 'prompt', data: 'secret-data', base64: 'secret-attachment-bytes' }],
      accessToken: 'sk-local-secret-token',
      wormhole: records[0].wormhole,
    }),
  }));
  const elapsedMs = performance.now() - start;

  assert.equal(entries.length, total);
  assert.equal(page.length, 120);
  assert.equal(hydrated.length, 120);
  assert.ok(elapsedMs < 1000, `normalization smoke exceeded budget: ${elapsedMs.toFixed(2)}ms`);

  const selected = entries[1234];
  assert.equal(selected.cardId, 'card-1234');
  assert.equal(selected.thumbnail, 'file:///tmp/hapa/thumb-1234.png');
  assert.equal(selected.memberOfSets?.[0]?.setCardId, 'set-alpha');
  assert.equal(selected.containedCardCount, 1);
  assert.equal(hasCompleteCardContent(selected), true);
  assert.equal(selected.raw.wormhole.processing.wikiUpdate, 'queued');

  const sanitizedJson = JSON.stringify(hydrated[0].cardRecord);
  assert.doesNotMatch(sanitizedJson, /secret-image-bytes|secret-attachment-bytes|sk-local-secret-token|data:image\/png;base64/);
  assert.equal(hydrated[0].cardRecord.image.localPath, '/tmp/hapa/media-0.png');
  assert.equal(hydrated[0].cardRecord.wormhole.processing.summarization, 'complete');
});
