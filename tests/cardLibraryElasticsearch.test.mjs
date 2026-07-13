import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CARD_LIBRARY_ES_INDEX_VERSION,
  buildCardLibraryElasticsearchMapping,
  buildCardLibraryElasticsearchQuery,
  projectCardLibraryElasticsearchDocument,
} from '../electron/card-library-elasticsearch.ts';

test('Card Library Elasticsearch mapping covers master-ledger facets and ranking fields', () => {
  const mapping = buildCardLibraryElasticsearchMapping();
  assert.equal(mapping.index, CARD_LIBRARY_ES_INDEX_VERSION);
  const props = mapping.mappings.properties;
  for (const field of [
    'masterCardId',
    'stableKey',
    'typeId',
    'typeName',
    'sourceGroups',
    'sourceRefs',
    'tags',
    'schemaVersions',
    'qualityGrade',
    'qualityRank',
    'validationState',
    'mediaKind',
    'mediaCounts',
    'relationshipClasses',
    'relationshipCounts',
    'paths',
    'searchText',
  ]) {
    assert.ok(props[field], `${field} mapping missing`);
  }
  assert.equal(props.sourceRefs.type, 'nested');
  assert.equal(props.title.fields.keyword.type, 'keyword');
});

test('Card Library Elasticsearch projection preserves source pointers, relationship classes, and media stats', () => {
  const doc = projectCardLibraryElasticsearchDocument({
    masterCardId: 'mc-avatar-1',
    stableKey: 'avatar-builder:avatar-1',
    title: 'Aurelia',
    typeId: 'avatar-card',
    typeName: 'Avatar Card',
    qualityGrade: 'Legendary',
    qualityRank: 6,
    sourceGroups: ['avatar-builder'],
    sourceRefs: [{ sourceId: 'avatar-builder', localId: 'avatar-1', rawType: 'avatar', path: '/store/avatar.json' }],
    tags: ['avatar-builder', 'pinokio-merged'],
    schemaVersions: ['hapa.avatar-card.v1'],
    validationState: 'valid-foundation',
    media: { imageCount: 259, videoCount: 139, primaryPath: '/media/aurelia.png' },
    relationships: {
      inboundCount: 137,
      outboundCount: 201,
      byClass: {
        cast: 137,
        tarot: 3,
      },
    },
    searchText: 'aurelia avatar legendary',
  });

  assert.equal(doc.id, 'mc-avatar-1');
  assert.deepEqual(doc.sourceGroups, ['avatar-builder']);
  assert.equal(doc.sourceRefs[0].localId, 'avatar-1');
  assert.deepEqual(doc.relationshipClasses, ['cast', 'tarot']);
  assert.equal(doc.mediaCounts.imageCount, 259);
  assert.equal(doc.mediaCounts.videoCount, 139);
  assert.equal(doc.relationshipCounts.outboundCount, 201);
});

test('Card Library Elasticsearch query builder weights representative card fields and filters', () => {
  const query = buildCardLibraryElasticsearchQuery({
    query: 'tarot bridge',
    limit: 25,
    cursor: 50,
    sortBy: 'quality-high',
    filters: {
      types: ['tarot-card'],
      sources: ['avatar-builder'],
      tags: ['deck'],
      grades: ['Legendary'],
      schemas: ['hapa.tarot-card.v1'],
      validationStates: ['valid-foundation'],
      mediaKinds: ['video'],
      relationshipClasses: ['tarot'],
    },
  });

  assert.equal(query.index, CARD_LIBRARY_ES_INDEX_VERSION);
  assert.equal(query.from, 50);
  assert.equal(query.size, 25);
  assert.equal(query.query.bool.must[0].multi_match.fields.includes('title^5'), true);
  assert.deepEqual(query.query.bool.filter.find((filter) => filter.terms?.typeId)?.terms.typeId, ['tarot-card']);
  assert.deepEqual(query.query.bool.filter.find((filter) => filter.terms?.relationshipClasses)?.terms.relationshipClasses, ['tarot']);
  assert.deepEqual(query.sort[0], { qualityRank: 'desc' });
  assert.ok(query.highlight.fields.searchText);
});

test('Card Library Elasticsearch query builder supports match-all newest fallback', () => {
  const query = buildCardLibraryElasticsearchQuery({ limit: 999, sortBy: 'newest' });
  assert.equal(query.size, 500);
  assert.deepEqual(query.query.bool.must, [{ match_all: {} }]);
  assert.deepEqual(query.sort[0], { updatedAt: 'desc' });
});
