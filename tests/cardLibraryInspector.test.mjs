import assert from 'node:assert/strict';
import test from 'node:test';

import { buildCardLibraryInspectorModel } from '../src/utils/cardLibraryInspector.ts';

test('Card Library inspector marks projection-only master-ledger cards as read-only external records', () => {
  const model = buildCardLibraryInspectorModel({
    cardId: 'mc-avatar-1',
    createdAt: '2026-06-28T20:14:03Z',
    name: 'Aurelia',
    masterCardId: 'mc-avatar-1',
    stableKey: 'avatar-builder:aurelia',
    masterTypeId: 'avatar-card',
    masterTypeName: 'Avatar Card',
    sourceGroups: ['avatarBuilder'],
    sourceRefs: [{ sourceId: 'avatarBuilder', localId: 'avatar-26', path: '/data/avatar-26.json' }],
    tags: ['avatar', 'deck'],
    schemaVersions: ['hapa.avatar-card.v1'],
    qualityGrade: 'Legendary',
    validationState: 'valid-foundation',
    raw: {
      masterCardId: 'mc-avatar-1',
      masterLedgerImport: { projectionOnly: true },
      media: {
        imageCount: 2,
        videoCount: 1,
        samples: [{ kind: 'image', path: '/media/aurelia.png', mime: 'image/png' }],
      },
      relationships: {
        inboundCount: 3,
        outboundCount: 5,
        byClass: { cast: 4, tarot: 1 },
        samples: [{ from: 'mc-avatar-1', relation: 'appears-in', relationClass: 'cast', to: 'mc-scene-1', toTitle: 'Bridge' }],
      },
      overlays: {
        avatarBuilder: { schemaVersion: 'hapa.avatar-card.v1', updatedAt: '2026-06-28T20:00:00Z' },
      },
      validation: {
        state: 'valid-foundation',
        warnings: ['missing high-res source'],
      },
      qualityEvaluation: {
        grade: 'Legendary',
        rank: 900,
        gates: { identity: true, media: true, provenance: false },
      },
    },
  });

  assert.equal(model.sourceMode, 'external-master-ledger');
  assert.equal(model.readOnly, true);
  assert.equal(model.sourceLabel, 'External Master Ledger Card');
  assert.equal(model.primarySourcePath, '/data/avatar-26.json');
  assert.deepEqual(model.tags, ['avatar', 'deck']);
  assert.equal(model.mediaCounts.imageCount, 2);
  assert.equal(model.relationshipCounts.outboundCount, 5);
  assert.deepEqual(model.relationshipClasses.map((item) => item.label), ['cast', 'tarot']);
  assert.equal(model.overlays[0].key, 'avatarBuilder');
  assert.equal(model.validationWarnings[0], 'missing high-res source');
  assert.deepEqual(model.qualityGateSummary, [
    { gate: 'identity', passed: true },
    { gate: 'media', passed: true },
    { gate: 'provenance', passed: false },
  ]);
  assert.equal(model.actions.find((action) => action.id === 'promoteImport')?.enabled, true);
  assert.equal(model.actions.find((action) => action.id === 'editLocalOverlay')?.enabled, false);
});

test('Card Library inspector treats dev-proto cards and promoted records as editable local surfaces', () => {
  const local = buildCardLibraryInspectorModel({
    cardId: 'dev-card-1',
    createdAt: '2026-06-28T21:00:00Z',
    name: 'Local Image',
    provider: 'hapa-dev-proto',
    coreName: 'card-library',
    mediaKind: 'image',
    raw: {
      tags: ['local'],
      validation: { missing: ['summary'] },
    },
  });

  const promoted = buildCardLibraryInspectorModel({
    cardId: 'dev-promoted-1',
    createdAt: '2026-06-28T21:00:00Z',
    name: 'Promoted Image',
    masterCardId: 'mc-image-1',
    sourceGroups: ['hapa-dev-proto', 'atlas'],
    sourceRefs: [{ sourceId: 'atlas', localId: 'atlas-1' }],
  });

  assert.equal(local.sourceMode, 'dev-proto-live');
  assert.equal(local.readOnly, false);
  assert.equal(local.actions.find((action) => action.id === 'editLocalOverlay')?.enabled, true);
  assert.deepEqual(local.validationMissing, ['summary']);
  assert.equal(promoted.sourceMode, 'promoted-imported');
  assert.equal(promoted.readOnly, false);
  assert.equal(promoted.actions.find((action) => action.id === 'promoteImport')?.enabled, false);
});
