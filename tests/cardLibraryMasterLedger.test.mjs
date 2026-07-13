import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyCardLibraryFacetMetadata,
  extractCardLibraryFacetMetadata,
  normalizeFacetStringList,
  normalizeMasterCardLibraryRecord,
} from '../src/utils/cardLibraryMasterLedger.ts';
import { mapIndexItemsToCardEntries } from '../src/utils/cardLibraryNormalization.ts';

const masterAvatarCard = {
  masterCardId: 'mc-20aed1d511198d8b',
  stableKey: 'avatar-builder:avatar-26',
  title: 'Aurelia',
  typeId: 'avatar-card',
  typeName: 'Avatar Card',
  qualityGrade: 'Legendary',
  qualityRank: 6,
  status: 'active',
  summary: 'Aurelia / Ocean is The Colonial Navy archivist aboard HSS Colonial Telemetry.',
  excerpt: 'Created in Hapa Avatar Builder.',
  tags: ['avatar-builder', 'avatarBuilderAvatar', 'pinokio-merged', 'avatar-builder'],
  rawTypeLabels: ['avatarBuilderAvatar'],
  sourceGroups: ['avatar-builder'],
  sourceRefs: [
    {
      sourceId: 'avatar-builder',
      localId: 'avatar-26',
      rawType: 'avatarBuilderAvatar',
      path: '/Users/calderwong/example/avatar-store.json',
      observedAt: '2026-06-25T04:48:41.193Z',
    },
  ],
  media: {
    imageCount: 259,
    videoCount: 139,
    audioCount: 0,
    assetCount: 0,
    weightBytes: 1074794138,
    primaryPath: '/Users/calderwong/example/aurelia.png',
    samples: [
      {
        kind: 'image',
        path: '/Users/calderwong/example/aurelia.png',
        bytes: 2227034,
      },
    ],
  },
  relationships: {
    inboundCount: 137,
    outboundCount: 201,
    byRelation: {
      AVATAR_BUILDER_FEATURES_AVATAR: 137,
      AVATAR_BUILDER_DECK_INCLUDES_CARD: 65,
    },
    byClass: {
      cast: 137,
      'tarot-deck': 65,
    },
    samples: [
      {
        from: 'mc-20aed1d511198d8b',
        relation: 'AVATAR_BUILDER_SELECTS_SONG_CARD',
        relationClass: 'song-lore',
        to: 'mc-fec96c9780381268',
        sourceId: 'avatar-builder',
      },
    ],
  },
  overlays: {
    'avatar-builder': {
      count: 1,
      sample: {
        id: 'avatar-26',
        rawType: 'avatarBuilderAvatar',
        schemaVersion: 'hapa.avatar-card.v1',
        mediaCounts: {
          images: 259,
          videos: 139,
          audio: 0,
        },
      },
    },
  },
  validation: {
    state: 'valid-foundation',
    missing: [],
    warnings: [],
  },
  qualityEvaluation: {
    rubricVersion: 'hapa.quality-rubric.v0.2-master-consolidated',
    grade: 'Legendary',
    rank: 6,
    nextGate: 'Mythic',
  },
  createdAt: '2026-06-12T01:01:21.404Z',
  updatedAt: '2026-06-25T04:48:41.193Z',
  searchText: 'aurelia avatar card legendary avatar-builder avatarbuilderavatar pinokio-merged',
};

test('master ledger normalization exposes card type, tags, grading, source, schema, and relationship facets', () => {
  const master = normalizeMasterCardLibraryRecord(masterAvatarCard);
  assert.ok(master);
  assert.equal(master.masterCardId, 'mc-20aed1d511198d8b');
  assert.equal(master.title, 'Aurelia');
  assert.deepEqual(master.tags, ['avatar-builder', 'avatarBuilderAvatar', 'pinokio-merged']);
  assert.equal(master.media?.imageCount, 259);
  assert.equal(master.relationships?.outboundCount, 201);

  const facets = extractCardLibraryFacetMetadata(masterAvatarCard);
  assert.equal(facets.masterCardId, 'mc-20aed1d511198d8b');
  assert.equal(facets.typeId, 'avatar-card');
  assert.equal(facets.typeName, 'Avatar Card');
  assert.equal(facets.qualityGrade, 'Legendary');
  assert.equal(facets.qualityRank, 6);
  assert.equal(facets.validationState, 'valid-foundation');
  assert.deepEqual(facets.sourceGroups, ['avatar-builder']);
  assert.deepEqual(facets.schemaVersions, ['hapa.avatar-card.v1']);
  assert.equal(facets.mediaCounts.videoCount, 139);
  assert.equal(facets.relationshipCounts.inboundCount, 137);
});

test('Card Library entry mapping accepts master ledger records without losing legacy identity fields', () => {
  const [entry] = mapIndexItemsToCardEntries([masterAvatarCard]);

  assert.equal(entry.cardId, 'mc-20aed1d511198d8b');
  assert.equal(entry.coreName, 'mc-20aed1d511198d8b');
  assert.equal(entry.name, 'Aurelia');
  assert.equal(entry.mediaKind, 'video');
  assert.equal(entry.mediaLocalPath, '/Users/calderwong/example/aurelia.png');
  assert.equal(entry.thumbnail, 'file:///Users/calderwong/example/aurelia.png');
  assert.equal(entry.masterCardId, 'mc-20aed1d511198d8b');
  assert.equal(entry.masterTypeName, 'Avatar Card');
  assert.deepEqual(entry.tags, ['avatar-builder', 'avatarBuilderAvatar', 'pinokio-merged']);
  assert.deepEqual(entry.sourceRefs?.map((ref) => ref.localId), ['avatar-26']);
  assert.equal(entry.masterFacetMetadata?.qualityGrade, 'Legendary');
});

test('legacy dev-proto records receive local facet metadata for bridge parity', () => {
  const legacyEntry = {
    cardId: 'card-local-001',
    cardType: 'standard',
    name: 'Local Loop',
    mediaKind: 'image',
    thumbnail: '/tmp/local-loop.png',
    tags: ['local', 'Loop'],
    skills: [{ id: 'skill-synth', name: 'Synthesis', type: 'forge' }],
    cardRecord: {
      tags: ['loop', 'local'],
      keyTerms: ['Deck Forge'],
    },
  };

  const facets = extractCardLibraryFacetMetadata(legacyEntry);
  assert.equal(facets.typeId, 'standard');
  assert.equal(facets.typeName, 'Image Card');
  assert.deepEqual(facets.sourceGroups, ['hapa-dev-proto']);
  assert.deepEqual(facets.tags, ['local', 'Loop', 'Synthesis', 'skill-synth', 'Deck Forge']);

  const enriched = applyCardLibraryFacetMetadata({ cardId: 'card-local-001', createdAt: '' }, legacyEntry);
  assert.equal(enriched.masterTypeName, 'Image Card');
  assert.deepEqual(enriched.tags, facets.tags);
});

test('facet string normalization preserves first spelling and removes case-insensitive duplicates', () => {
  assert.deepEqual(
    normalizeFacetStringList(['Avatar', 'avatar'], { name: 'Legendary' }, { label: 'legendary' }, { id: 'schema:v1' }),
    ['Avatar', 'Legendary', 'schema:v1'],
  );
});
