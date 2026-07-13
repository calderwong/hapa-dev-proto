import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCardLibrarySqlFacetRows,
  buildCardLibrarySqlSourceRefRows,
  extractCardLibrarySqlProjectionFields,
  normalizeCardLibrarySqlFacetValue,
} from '../electron/card-library-sql-projection.ts';

test('Card Library SQL projection extracts master-ledger scalar fields and counts', () => {
  const fields = extractCardLibrarySqlProjectionFields({
    id: 'master-avatar-1',
    type: 'avatar-card',
    mediaKind: 'image',
    name: 'Aurelia',
    tier: 7,
    metadata: {
      masterCardId: 'mc-avatar-1',
      stableKey: 'avatar:aurelia',
      typeId: 'avatar-card',
      typeName: 'Avatar Card',
      rawTypeLabels: ['avatar', 'Avatar'],
      sourceGroups: ['avatar-builder', 'overwind'],
      sourceRefs: [
        {
          sourceId: 'avatar-builder',
          localId: 'ab-1',
          rawType: 'character',
          path: '/cards/aurelia.json',
          observedAt: '2026-06-28T20:14:03Z',
        },
      ],
      tags: ['avatar-builder', { label: 'Pinokio Merged' }, 'avatar-builder'],
      schemaVersion: 'hapa.avatar-card.v1',
      overlays: {
        qualityAudit: {
          schemaVersion: 'hapa.quality-audit.v1',
        },
      },
      qualityEvaluation: {
        grade: 'Legendary',
        rank: 900,
      },
      validation: {
        state: 'valid-foundation',
      },
      media: {
        imageCount: 3,
        videoCount: 1,
        assetCount: 4,
      },
      relationships: {
        inboundCount: 2,
        outboundCount: 5,
      },
      searchText: 'Aurelia avatar card',
    },
  });

  assert.equal(fields.masterCardId, 'mc-avatar-1');
  assert.equal(fields.stableKey, 'avatar:aurelia');
  assert.equal(fields.typeId, 'avatar-card');
  assert.equal(fields.typeName, 'Avatar Card');
  assert.deepEqual(fields.rawTypeLabels, ['avatar', 'avatar-card']);
  assert.deepEqual(fields.sourceGroups, ['avatar-builder', 'overwind']);
  assert.deepEqual(fields.tags, ['avatar-builder', 'Pinokio Merged']);
  assert.deepEqual(fields.schemaVersions, ['hapa.avatar-card.v1', 'hapa.quality-audit.v1']);
  assert.equal(fields.qualityGrade, 'Legendary');
  assert.equal(fields.qualityRank, 900);
  assert.equal(fields.validationState, 'valid-foundation');
  assert.equal(fields.imageCount, 3);
  assert.equal(fields.videoCount, 1);
  assert.equal(fields.assetCount, 4);
  assert.equal(fields.inboundCount, 2);
  assert.equal(fields.outboundCount, 5);
  assert.equal(fields.sourceRefs.length, 1);
});

test('Card Library SQL projection builds normalized facet and source-ref side-table rows', () => {
  const fields = extractCardLibrarySqlProjectionFields({
    type: 'tarot-card',
    mediaKind: 'video',
    metadata: {
      typeId: 'tarot-card',
      typeName: 'Tarot Card',
      sourceGroups: ['avatar-builder'],
      sourceRefs: [{ sourceId: 'avatar-builder', localId: 'tarot-1' }],
      tags: ['Tarot', 'deck'],
      schemaVersions: ['hapa.tarot-card.v1'],
      qualityGrade: 'Uncommon',
      validationState: 'valid-foundation',
    },
  });

  const facets = buildCardLibrarySqlFacetRows('mc-tarot-1', fields);
  const byKey = new Map(facets.map((row) => [`${row.facet}:${row.valueNorm}`, row]));

  assert.equal(byKey.get('type:tarot card')?.value, 'Tarot Card');
  assert.equal(byKey.get('type:tarot-card')?.value, 'tarot-card');
  assert.equal(byKey.get('source:avatar-builder')?.value, 'avatar-builder');
  assert.equal(byKey.get('tag:tarot')?.value, 'Tarot');
  assert.equal(byKey.get('schema:hapa.tarot-card.v1')?.value, 'hapa.tarot-card.v1');
  assert.equal(byKey.get('grade:uncommon')?.value, 'Uncommon');
  assert.equal(byKey.get('validation:valid-foundation')?.value, 'valid-foundation');
  assert.equal(byKey.get('media-kind:video')?.value, 'video');

  const refs = buildCardLibrarySqlSourceRefRows('mc-tarot-1', fields);
  assert.equal(refs.length, 1);
  assert.equal(refs[0].cardId, 'mc-tarot-1');
  assert.equal(refs[0].sourceId, 'avatar-builder');
  assert.equal(refs[0].localId, 'tarot-1');
  assert.equal(normalizeCardLibrarySqlFacetValue('  Tarot Card  '), 'tarot card');
});
