import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { AtlasStore, makeAtlasEntityId } from '../electron/atlas-store.ts';
import { makeAvatarCardIndexRecord, makeAvatarCardRecords, syncAvatarCardsToHypercore } from '../scripts/sync-avatar-cards.mjs';

function makeAvatarFixture(tmpRoot) {
  const imagePath = path.join(tmpRoot, 'Aurelia', 'dossier.png');
  const videoPath = path.join(tmpRoot, 'Aurelia', 'loop.mp4');
  return {
    generatedAt: '2026-05-25T17:32:52.108Z',
    sourceRoot: tmpRoot,
    visualExtraction: { source: 'unit-test', status: 'visual inference / needs canon review', caveat: 'needs canon review' },
    imageTextExtraction: { source: 'unit-ocr', status: 'test', recordCount: 1 },
    avatars: [{
      id: 'aurelia',
      name: 'Aurelia',
      sourceRoot: tmpRoot,
      sourceFolder: path.join(tmpRoot, 'Aurelia'),
      summary: 'Lumen Bloom envoy who bends light into diplomacy.',
      dossierText: 'ROLE\nScout • Envoy • Illusionist',
      lookbookText: 'Orchid bloom, silver bow, coastal light.',
      relatedNames: ['Lumen Bloom'],
      visualExtraction: {
        visualSummary: 'Soft green-gray eyes, orchid sigil, light-infused field kit.',
        inferredSkills: ['Sunveil Step', 'Mirror Bloom'],
        accessories: ['silver bow earrings'],
        motifs: ['orchid', 'light'],
        colorPalette: ['green', 'gold'],
        contentHooks: ['diplomatic scout'],
        caveats: ['unit test'],
      },
      cardProfile: {
        rarity: 'rare',
        primaryImagePath: imagePath,
        roles: ['Scout', 'Envoy'],
        affiliations: ['Lumen Bloom Division'],
        specialties: ['Lightweaver'],
        callsigns: ['AURELIA'],
        abilities: ['Sunveil Step', 'Mirror Bloom'],
        tags: ['orchid', 'light', 'Scout'],
      },
      images: [{ name: 'dossier.png', title: 'Dossier', path: imagePath, relativePath: 'Aurelia/dossier.png', imageKind: 'dossier', hasOcrText: true, size: 4 }],
      videos: [{ name: 'loop.mp4', title: 'Loop', path: videoPath, relativePath: 'Aurelia/loop.mp4', size: 4 }],
      models: [],
      documents: [{ name: 'profile.md', title: 'Profile', path: path.join(tmpRoot, 'Aurelia', 'profile.md'), relativePath: 'Aurelia/profile.md', docKind: 'profile', text: 'Aurelia profile.' }],
      imageTextRecords: [{ relativePath: 'Aurelia/dossier.png', path: imagePath, textItemCount: 2, plainText: 'ROLE: Scout', ocrFile: 'ocr/aurelia.json' }],
    }],
  };
}

test('makeAvatarCardIndexRecord creates deterministic card-library records from dashboard avatar data', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-avatar-sync-record-'));
  await fs.mkdir(path.join(tmpRoot, 'Aurelia'), { recursive: true });
  await fs.writeFile(path.join(tmpRoot, 'Aurelia', 'dossier.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const index = makeAvatarFixture(tmpRoot);

  const record = makeAvatarCardIndexRecord(index.avatars[0], index, { indexPath: '/dash/avatar-index.json', wikiIndexPath: '/wiki/avatar-index.json' });

  assert.equal(record.type, 'card-index');
  assert.equal(record.cardId, 'avatar-aurelia');
  assert.equal(record.coreName, 'avatar-aurelia');
  assert.equal(record.cardType, 'avatar');
  assert.equal(record.source, 'avatar-dashboard-sync');
  assert.equal(record.mediaLocalPath, path.join(tmpRoot, 'Aurelia', 'dossier.png'));
  assert.equal(record.cardRecord.avatarData.sourceRoot, tmpRoot);
  assert.deepEqual(record.cardRecord.avatarData.roles, ['Scout', 'Envoy']);
  assert.equal(record.cardRecord.assets.length, 3);
  assert.match(record.cardRecord.lore, /Lumen Bloom/);
});

test('AtlasStore indexes avatar cards, source assets, OCR, roles, and provenance context', async (t) => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-avatar-sync-atlas-'));
  await fs.mkdir(path.join(tmpRoot, 'Aurelia'), { recursive: true });
  await fs.writeFile(path.join(tmpRoot, 'Aurelia', 'dossier.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  await fs.writeFile(path.join(tmpRoot, 'Aurelia', 'loop.mp4'), 'mp4');
  await fs.writeFile(path.join(tmpRoot, 'Aurelia', 'profile.md'), 'Aurelia profile.');
  const index = makeAvatarFixture(tmpRoot);
  const dbPath = path.join(tmpRoot, 'atlas.db');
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

  const record = makeAvatarCardRecords(index)[0];
  const card = atlas.upsertCardFromIndex(record);
  const entityId = makeAtlasEntityId('card', 'avatar-aurelia');
  assert.equal(card.id, entityId);
  assert.equal(card.subtype, 'avatar');
  assert.match(card.contentText, /Sunveil Step/);

  const assets = atlas.search({ kind: 'asset', limit: 20 });
  assert.ok(assets.total >= 3, `expected avatar source assets to be linked, saw ${assets.total}`);
  const context = atlas.getContextAttributes({ entityId, contextId: 'avatar-dashboard', activeOnly: true });
  const byKey = new Map(context.map((attr) => [attr.key, attr.value]));
  assert.deepEqual(byKey.get('roles'), ['Scout', 'Envoy']);
  assert.deepEqual(byKey.get('affiliations'), ['Lumen Bloom Division']);
  assert.equal(byKey.get('sourceRoot'), tmpRoot);
  assert.equal(byKey.get('ocrRecords')[0].plainText, 'ROLE: Scout');
  assert.equal(atlas.getOrphanAssets(20).length, 0);
  atlas.close();
});

test('syncAvatarCardsToHypercore writes card-library and per-avatar card cores without duplicate appends', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-avatar-sync-core-'));
  await fs.mkdir(path.join(tmpRoot, 'Aurelia'), { recursive: true });
  await fs.writeFile(path.join(tmpRoot, 'Aurelia', 'dossier.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const index = makeAvatarFixture(tmpRoot);
  const records = makeAvatarCardRecords(index);
  const storageDir = path.join(tmpRoot, 'storage');

  const first = await syncAvatarCardsToHypercore(records, storageDir);
  assert.equal(first.libraryAppended, 1);
  assert.equal(first.cardCoresAppended, 1);
  const second = await syncAvatarCardsToHypercore(records, storageDir);
  assert.equal(second.libraryAppended, 0);
  assert.equal(second.cardCoresAppended, 0);
});
