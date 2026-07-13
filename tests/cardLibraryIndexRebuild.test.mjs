import assert from 'node:assert/strict';
import test from 'node:test';

import { reconcileCardLibraryIndexProjection } from '../electron/card-library-index-rebuild.ts';

test('card-library projection reconcile indexes valid create/delete records and advances checkpoint', async () => {
  const applied = [];
  const meta = new Map();
  const blocks = [
    JSON.stringify({
      type: 'card-index',
      cardId: 'card-alpha',
      cardType: 'spell',
      name: 'Alpha',
      mediaKind: 'image',
      createdAt: '2026-06-01T00:00:00.000Z',
    }),
    'not-json',
    JSON.stringify({ type: 'not-card-index', cardId: 'skip-me' }),
    JSON.stringify({
      type: 'card-index',
      id: 'card-deleted',
      deleted: true,
      deletedAt: '2026-06-02T00:00:00.000Z',
    }),
    JSON.stringify({
      coreName: 'legacy-core',
      cardRecord: {
        name: 'Legacy Core Card',
        image: { localPath: '/tmp/legacy.png' },
      },
    }),
  ];

  const result = await reconcileCardLibraryIndexProjection(
    {
      getPersistence: () => ({
        isReady: () => true,
        applyEvents: async (events) => {
          applied.push(...events);
        },
      }),
      getCoreLength: async () => blocks.length,
      readCore: async (_name, options = {}) => blocks.slice(options.start ?? 0, options.end ?? blocks.length),
      getPersistenceMetaValue: (key) => meta.get(key) ?? null,
      setPersistenceMetaValue: (key, value) => {
        meta.set(key, value);
      },
      buildCardIndexProjectionMetadata: (entry, fallbackId) => {
        const record = entry && typeof entry === 'object' ? entry : {};
        const cardRecord = record.cardRecord && typeof record.cardRecord === 'object' ? record.cardRecord : {};
        return {
          coreName: record.coreName ?? fallbackId,
          name: record.name ?? cardRecord.name,
          mediaKind: record.mediaKind ?? (cardRecord.image ? 'image' : undefined),
          createdAt: record.createdAt,
        };
      },
      coreName: 'card-library',
    },
    { resetCheckpoint: true, start: 0 },
  );

  assert.deepEqual(result, { ok: true, indexed: 3, totalBlocks: 5 });
  assert.equal(meta.get('card_library_index_last_seq'), '5');

  assert.equal(applied.length, 3);
  assert.equal(applied[0].type, 'CARD_CREATED');
  assert.equal(applied[0].payload.id, 'card-alpha');
  assert.equal(applied[0].payload.type, 'spell');
  assert.equal(applied[0].payload.mediaKind, 'image');

  assert.equal(applied[1].type, 'CARD_DELETED');
  assert.equal(applied[1].payload.id, 'card-deleted');
  assert.equal(applied[1].payload.deletedAt, '2026-06-02T00:00:00.000Z');

  assert.equal(applied[2].type, 'CARD_CREATED');
  assert.equal(applied[2].payload.id, 'legacy-core');
  assert.equal(applied[2].payload.name, 'Legacy Core Card');
  assert.equal(applied[2].payload.metadata.mediaKind, 'image');
});
