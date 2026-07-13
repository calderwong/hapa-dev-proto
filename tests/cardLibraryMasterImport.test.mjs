import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  buildMasterLedgerProjectionEvent,
  runCardLibraryMasterImport,
} from '../electron/card-library-master-import.ts';

const makeFixture = () => ({
  schemaVersion: 'hapa.master-card-library.v0.3',
  generatedAt: '2026-06-28T20:14:03Z',
  cards: [
    {
      masterCardId: 'mc-1',
      stableKey: 'avatar-builder:1',
      title: 'Aurelia',
      typeId: 'avatar-card',
      typeName: 'Avatar Card',
      qualityGrade: 'Legendary',
      qualityRank: 6,
      sourceGroups: ['avatar-builder'],
      sourceRefs: [{ sourceId: 'avatar-builder', localId: 'avatar-1', rawType: 'avatar' }],
      tags: ['avatar-builder', 'pinokio-merged'],
      validationState: 'valid-foundation',
      media: { imageCount: 2, videoCount: 1, primaryPath: '/media/aurelia.png' },
      relationships: { inboundCount: 1, outboundCount: 2 },
      searchText: 'aurelia avatar legendary',
    },
    {
      masterCardId: 'mc-2',
      stableKey: 'avatar-builder:2',
      title: 'Aurelia',
      typeId: 'avatar-card',
      typeName: 'Avatar Card',
      qualityGrade: 'Uncommon',
      sourceGroups: ['avatar-builder'],
      sourceRefs: [{ sourceId: 'avatar-builder', localId: 'avatar-1', rawType: 'avatar' }],
      tags: ['avatar-builder'],
      validationState: 'valid-foundation',
      media: { imageCount: 1, primaryPath: '/media/aurelia.png' },
    },
    {
      masterCardId: 'mc-1',
      stableKey: 'overwind:1',
      title: 'Protocol Flame',
      typeId: 'protocol-card',
      typeName: 'Protocol Card',
      qualityGrade: 'Common',
      sourceGroups: ['overwind'],
      sourceRefs: [{ sourceId: 'overwind', localId: 'protocol-1' }],
      media: { imageCount: 0 },
    },
  ],
});

const writeFixture = async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-master-import-test-'));
  t.after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });
  const artifactPath = path.join(dir, 'hapa-master-card-library.json');
  await fs.writeFile(artifactPath, JSON.stringify(makeFixture()), 'utf8');
  return artifactPath;
};

test('Card Library master import dry-run reports counts, estimates, digest, and conflicts', async (t) => {
  const artifactPath = await writeFixture(t);
  const report = await runCardLibraryMasterImport({ artifactPath, dryRun: true });

  assert.equal(report.ok, true);
  assert.equal(report.dryRun, true);
  assert.equal(report.totalCards, 3);
  assert.equal(report.scannedCards, 3);
  assert.equal(report.mediaBearingCards, 2);
  assert.equal(report.counts.sources['avatar-builder'], 2);
  assert.equal(report.counts.sources.overwind, 1);
  assert.equal(report.counts.grades.Legendary, 1);
  assert.equal(report.counts.types['Avatar Card'], 2);
  assert.equal(report.conflicts.duplicateMasterCardIds, 1);
  assert.equal(report.conflicts.duplicateSourceLocalIds, 1);
  assert.equal(report.conflicts.duplicateMediaPaths, 1);
  assert.equal(report.conflicts.similarTitleTypeCollisions, 1);
  assert.ok(report.artifactDigest?.length >= 32);
  assert.ok(report.estimatedIndexBytes > 0);
  assert.ok(report.projectedRows.facetValues > report.projectedRows.cards);
});

test('Card Library master import builds projection-only read metadata events', () => {
  const card = makeFixture().cards[0];
  const event = buildMasterLedgerProjectionEvent(card, {
    artifactPath: '/tmp/hapa-master-card-library.json',
    artifactDigest: 'abc123',
    generatedAt: '2026-06-28T20:14:03Z',
    importedAt: '2026-06-28T21:00:00Z',
  });

  assert.equal(event?.type, 'CARD_CREATED');
  assert.equal(event?.payload.id, 'mc-1');
  assert.equal(event?.payload.type, 'avatar-card');
  assert.equal(event?.payload.mediaKind, 'video');
  assert.equal(event?.payload.name, 'Aurelia');
  assert.equal(event?.payload.metadata.masterCardId, 'mc-1');
  assert.equal(event?.payload.metadata.masterLedgerImport.projectionOnly, true);
  assert.equal(event?.payload.metadata.masterLedgerImport.readOnly, true);
});

test('Card Library master import writes batched projection events only when explicitly importing', async (t) => {
  const artifactPath = await writeFixture(t);
  const batches = [];
  const report = await runCardLibraryMasterImport(
    {
      artifactPath,
      action: 'import',
      limit: 2,
      batchSize: 1,
    },
    {
      now: () => '2026-06-28T21:00:00Z',
      persistence: {
        isReady: () => true,
        applyEvents: async (events) => {
          batches.push([...events]);
        },
      },
    },
  );

  assert.equal(report.ok, true);
  assert.equal(report.dryRun, false);
  assert.equal(report.importedCards, 2);
  assert.equal(report.appliedEvents, 2);
  assert.equal(report.batches, 2);
  assert.equal(batches.length, 2);
  assert.equal(batches[0][0].payload.metadata.masterLedgerImport.projectionOnly, true);
});

test('Card Library master import clear action calls the projection rollback hook', async (t) => {
  const artifactPath = await writeFixture(t);
  let clearDigest = '';
  const report = await runCardLibraryMasterImport(
    {
      artifactPath,
      action: 'clear',
    },
    {
      persistence: {
        isReady: () => true,
        applyEvents: async () => {},
        clearMasterLedgerProjectionImport: ({ artifactDigest } = {}) => {
          clearDigest = artifactDigest || '';
          return { deleted: 12 };
        },
      },
    },
  );

  assert.equal(report.ok, true);
  assert.equal(report.action, 'clear');
  assert.equal(report.clearedRows, 12);
  assert.equal(clearDigest, report.artifactDigest);
});
