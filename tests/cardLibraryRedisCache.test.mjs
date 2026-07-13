import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCardLibraryMediaManifest,
  buildCardLibraryRedisCacheKey,
  buildCardLibraryRedisInvalidationToken,
  getCardLibraryRedisTtlSeconds,
  shouldInvalidateCardLibraryRedisCache,
} from '../electron/card-library-redis-cache.ts';

const version = {
  backendVersion: 'hapa-card-library-v1',
  sourceArtifactDigest: 'digest-a',
  userOverlayVersion: 'overlay-1',
  overwindOutboxSeq: 42,
};

test('Card Library Redis cache keys are stable across object key order and include version token', () => {
  const a = buildCardLibraryRedisCacheKey({
    scope: 'page',
    query: 'aurelia',
    limit: 120,
    filters: { tags: ['avatar'], sources: ['avatar-builder'] },
    version,
  });
  const b = buildCardLibraryRedisCacheKey({
    scope: 'page',
    query: 'aurelia',
    limit: 120,
    filters: { sources: ['avatar-builder'], tags: ['avatar'] },
    version,
  });
  assert.equal(a, b);
  assert.ok(a.startsWith('hapa:card-library:hapa-card-library-v1:page:'));
  assert.ok(a.includes(buildCardLibraryRedisInvalidationToken(version)));
});

test('Card Library Redis invalidates on artifact, overlay, or outbox sequence changes', () => {
  assert.equal(shouldInvalidateCardLibraryRedisCache(version, { ...version }), false);
  assert.equal(shouldInvalidateCardLibraryRedisCache(version, { ...version, sourceArtifactDigest: 'digest-b' }), true);
  assert.equal(shouldInvalidateCardLibraryRedisCache(version, { ...version, userOverlayVersion: 'overlay-2' }), true);
  assert.equal(shouldInvalidateCardLibraryRedisCache(version, { ...version, overwindOutboxSeq: 43 }), true);
});

test('Card Library Redis TTL policy distinguishes hot summaries and fallback state', () => {
  assert.equal(getCardLibraryRedisTtlSeconds('page', 'hot'), 120);
  assert.equal(getCardLibraryRedisTtlSeconds('facets', 'hot'), 300);
  assert.equal(getCardLibraryRedisTtlSeconds('media-manifest', 'hot'), 900);
  assert.equal(getCardLibraryRedisTtlSeconds('page', 'fallback'), 15);
});

test('Card Library media manifests stay compact and redact secret-like paths', () => {
  const manifest = buildCardLibraryMediaManifest({
    cardId: 'card-1',
    masterCardId: 'mc-1',
    title: 'Aurelia',
    mediaKind: 'image',
    thumbnail: '/tmp/thumb.png',
    mediaLocalPath: '/tmp/APIKEY-secret.png',
    sourceRefs: Array.from({ length: 12 }, (_, i) => ({ sourceId: 'source', localId: `id-${i}`, path: `/tmp/${i}.json` })),
    mediaCounts: { imageCount: 2, videoCount: 1 },
  });

  assert.equal(manifest.mediaLocalPath, '[redacted]');
  assert.equal(manifest.thumbnail, '/tmp/thumb.png');
  assert.equal(manifest.sourceRefs.length, 8);
  assert.equal(manifest.mediaCounts.imageCount, 2);
  assert.equal(manifest.mediaCounts.videoCount, 1);
});
