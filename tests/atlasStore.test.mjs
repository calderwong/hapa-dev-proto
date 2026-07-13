import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { AtlasStore, makeAtlasEntityId } from '../electron/atlas-store.ts';

test('AtlasStore indexes cards, assets, relationships, search, and context history', async (t) => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-atlas-test-'));
  const dbPath = path.join(tmpRoot, 'atlas.db');
  const imagePath = path.join(tmpRoot, 'card-image.png');
  await fs.writeFile(imagePath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  const atlas = new AtlasStore(dbPath);
  try {
    await atlas.initialize();
  } catch (err) {
    const message = err?.message || String(err);
    if (message.includes('NODE_MODULE_VERSION')) {
      t.skip('better-sqlite3 native module is built for a different Node ABI in this runner');
      return;
    }
    throw err;
  }

  const card = atlas.upsertCardFromIndex({
    type: 'card-index',
    cardId: 'card-test-1',
    coreName: 'card-test-1',
    cardType: 'unit',
    name: 'Test Knight',
    mediaKind: 'image',
    mediaLocalPath: imagePath,
    cardRecord: {
      stats: { hp: 10 },
      skills: [{ id: 'guard', name: 'Guard' }],
    },
  });

  assert.equal(card.kind, 'card');
  assert.equal(card.id, makeAtlasEntityId('card', 'card-test-1'));

  const search = atlas.search({ text: 'Knight', kind: 'card', limit: 10 });
  assert.equal(search.total, 1);
  assert.equal(search.items[0].name, 'Test Knight');

  const assetSearch = atlas.search({ kind: 'asset', limit: 10 });
  assert.equal(assetSearch.total, 1);
  const asset = assetSearch.items[0];

  const queued = atlas.queueAssetAnalysisJobs({ entityIds: [asset.id], limit: 1, source: 'test' });
  assert.equal(queued.queued, 1);
  const jobs = atlas.claimAnalysisJobs({ limit: 1 });
  assert.equal(jobs.length, 1);
  const analysis = atlas.upsertAssetAnalysis({
    entityId: asset.id,
    modality: 'image',
    model: 'hapa-local-media-inspector-v1',
    status: 'complete',
    description: 'Test image analysis',
    labels: ['modality:image', 'test'],
    metadata: { width: 1, height: 1 },
    source: 'test',
  });
  assert.equal(analysis.status, 'complete');
  atlas.completeAnalysisJob(jobs[0].id, { ok: true });
  assert.equal(atlas.getAssetAnalyses({ entityId: asset.id }).length, 1);
  assert.equal(atlas.getAnalysisQueueStats().pendingAssets, 0);

  const active = atlas.getContextAttributes({ entityId: card.id, contextId: 'arena', activeOnly: true });
  assert.equal(active.length, 0);

  const hp1 = atlas.appendContextAttribute({
    entityId: card.id,
    contextId: 'arena',
    namespace: 'game',
    key: 'hp',
    value: 12,
    source: 'test',
  });
  const hp2 = atlas.appendContextAttribute({
    entityId: card.id,
    contextId: 'arena',
    namespace: 'game',
    key: 'hp',
    value: 14,
    source: 'test',
    supersedesId: hp1.id,
  });

  assert.equal(hp2.value, 14);
  const history = atlas.getContextAttributes({ entityId: card.id, contextId: 'arena', activeOnly: false });
  assert.equal(history.length, 2);
  assert.equal(history.filter((item) => !item.supersededAt).length, 1);

  assert.equal(atlas.getOrphanAssets(10).length, 0);
  const stats = atlas.getStats();
  assert.equal(stats.entityCount, 2);
  assert.equal(stats.relationshipCount, 1);
  assert.equal(stats.assetAnalysisCount, 1);

  atlas.close();
});

test('AtlasStore discards an interrupted partial Overwind rebuild instead of presenting it as truth', async (t) => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-atlas-recovery-test-'));
  const atlas = new AtlasStore(path.join(tmpRoot, 'atlas.db'));
  t.after(() => fs.rm(tmpRoot, { recursive: true, force: true }));
  try {
    await atlas.initialize();
  } catch (err) {
    if ((err?.message || String(err)).includes('NODE_MODULE_VERSION')) {
      t.skip('better-sqlite3 native module is built for a different Node ABI in this runner');
      return;
    }
    throw err;
  }
  t.after(() => atlas.close());

  atlas.beginOverwindCardProjectionRebuild();
  atlas.appendOverwindCardProjectionBatch([
    { card_id: 'partial-a', card: { title: 'Partial A', card_type: 'fixture' } },
    { card_id: 'partial-b', card: { title: 'Partial B', card_type: 'fixture' } },
  ]);
  assert.equal(atlas.getOverwindCardProjectionStatus().truthState, 'rebuilding');
  assert.equal(atlas.getOverwindCardProjectionStatus().count, 2);

  assert.deepEqual(atlas.recoverInterruptedOverwindCardProjectionRebuild(), { recovered: true, discarded: 2 });
  assert.deepEqual(atlas.getOverwindCardProjectionStatus(), {
    count: 0,
    cursor: 0,
    truthState: 'local-stale',
    syncedAt: '',
    source: 'overwind-card-plane',
  });
  assert.deepEqual(atlas.recoverInterruptedOverwindCardProjectionRebuild(), { recovered: false, discarded: 0 });
});
