import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCardLibraryBatchOverlayPlan,
  buildCardLibraryOverlayRecord,
  buildCardLibraryPromotionIndexRecord,
} from '../electron/card-library-overlay-policy.ts';

test('Card Library overlay edits are append-only local records with canonical mutation boundaries', () => {
  const record = buildCardLibraryOverlayRecord(
    {
      cardId: 'mc-avatar-1',
      masterCardId: 'mc-avatar-1',
      stableKey: 'avatar:aurelia',
      actor: 'Calder',
      reason: 'curation pass',
      addTags: ['featured', 'Featured', 'tarot'],
      removeTags: ['needs-review'],
      note: 'Ready for deck presentation.',
      gradeOverride: 'Legendary',
      originalQualityGrade: 'Uncommon',
      originalQualityEvaluation: { grade: 'Uncommon', gates: { media: true, provenance: false } },
      sourceRefs: [{ sourceId: 'avatarBuilder', localId: 'avatar-26' }],
    },
    { now: '2026-06-28T21:30:00.000Z' },
  );

  assert.equal(record.type, 'card-library-local-overlay');
  assert.equal(record.schemaVersion, 'hapa.card-library.overlay.v1');
  assert.ok(record.overlayId.startsWith('overlay_'));
  assert.deepEqual(record.edit.tags.add, ['featured', 'tarot']);
  assert.equal(record.edit.gradeOverride?.grade, 'Legendary');
  assert.equal(record.edit.gradeOverride?.originalQualityGrade, 'Uncommon');
  assert.deepEqual(record.edit.gradeOverride?.originalQualityEvaluation, { grade: 'Uncommon', gates: { media: true, provenance: false } });
  assert.equal(record.writeBoundary.mutatesDevProtoOverlay, true);
  assert.equal(record.writeBoundary.mutatesMasterLedger, false);
  assert.equal(record.writeBoundary.mutatesOverwindCanonical, false);
  assert.equal(record.writeBoundary.replayableFromAppendLog, true);
});

test('Card Library batch overlay plans chunk ids and keep query selections paged', () => {
  const ids = buildCardLibraryBatchOverlayPlan({
    selection: { mode: 'ids', cardIds: ['a', 'b', 'c', 'd', 'e'] },
    edit: { addTags: ['batch'] },
    chunkSize: 2,
  });

  assert.equal(ids.mode, 'ids');
  assert.equal(ids.selectedCount, 5);
  assert.deepEqual(ids.chunks, [['a', 'b'], ['c', 'd'], ['e']]);
  assert.equal(ids.hydratesFullLibrary, false);

  const query = buildCardLibraryBatchOverlayPlan({
    selection: {
      mode: 'query',
      estimatedCount: 52350,
      searchPayload: { query: 'avatar', filters: { tags: ['deck'] }, cursor: 0, limit: 120 },
    },
    edit: { addTags: ['reviewed'] },
    chunkSize: 500,
  });

  assert.equal(query.mode, 'query');
  assert.equal(query.selectedCount, 52350);
  assert.equal(query.cursorStrategy, 'paged-search-facade');
  assert.equal(query.hydratesFullLibrary, false);
  assert.deepEqual(query.searchPayload.filters, { tags: ['deck'] });
});

test('Card Library promotion creates an explicit dev-proto index record with master source refs', () => {
  const record = buildCardLibraryPromotionIndexRecord(
    {
      masterCardId: 'mc-avatar-1',
      stableKey: 'avatar:aurelia',
      title: 'Aurelia',
      mediaKind: 'image',
      typeId: 'avatar-card',
      typeName: 'Avatar Card',
      sourceGroups: ['avatarBuilder'],
      sourceRefs: [{ sourceId: 'avatarBuilder', localId: 'avatar-26', path: '/data/avatar-26.json' }],
      tags: ['avatar', 'deck'],
      schemaVersions: ['hapa.avatar-card.v1'],
      qualityGrade: 'Legendary',
      qualityRank: 900,
      qualityEvaluation: { grade: 'Legendary', gates: { identity: true } },
      actor: 'Calder',
      reason: 'bring into local authoring',
    },
    { now: '2026-06-28T21:45:00.000Z' },
  );

  assert.equal(record.type, 'card-index');
  assert.equal(record.masterCardId, 'mc-avatar-1');
  assert.ok(record.cardId.startsWith('devproto_'));
  assert.ok(record.sourceGroups.includes('hapa-dev-proto'));
  assert.ok(record.sourceGroups.includes('avatarBuilder'));
  assert.ok(record.sourceRefs.some((ref) => ref.sourceId === 'hapa-master-card-library' && ref.localId === 'mc-avatar-1'));
  assert.equal(record.promotion.promotedFromMasterCardId, 'mc-avatar-1');
  assert.equal(record.promotion.writeBoundary.createsDevProtoCard, true);
  assert.equal(record.promotion.writeBoundary.mutatesMasterLedger, false);
  assert.equal(record.promotion.writeBoundary.mutatesOverwindCanonical, false);
});
