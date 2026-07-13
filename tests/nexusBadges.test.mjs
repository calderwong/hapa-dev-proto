import assert from 'node:assert/strict';
import test from 'node:test';

import {
  calculateNexusBadgeTier,
  getNexusBadgeSignals,
} from '../src/components/Card3DViewer/nexusBadges.ts';

test('Nexus badge signals reflect card enrichment features', () => {
  const card = {
    mediaKind: 'video',
    cardRecord: {
      summaries: [{ text: 'Signal summary' }],
      keyTerms: [{ term: 'Nexus' }],
      imageSet: { images: [{ localPath: '/tmp/nexus.png' }] },
    },
  };

  assert.deepEqual(getNexusBadgeSignals(card), ['summary', 'keyTerms', 'images', 'video']);
  assert.equal(calculateNexusBadgeTier(card), 'mythic');
});

test('Nexus badge tiers scale deterministically with signal count', () => {
  assert.equal(calculateNexusBadgeTier({ cardRecord: {} }), 'common');
  assert.equal(calculateNexusBadgeTier({ cardRecord: { summaries: [{}] } }), 'rare');
  assert.equal(calculateNexusBadgeTier({ cardRecord: { summaries: [{}], keyTerms: [{}] } }), 'epic');
  assert.equal(
    calculateNexusBadgeTier({
      cardRecord: {
        summaries: [{}],
        keyTerms: [{}],
        imageSet: { images: [{}] },
      },
    }),
    'legendary',
  );
  assert.equal(
    calculateNexusBadgeTier({
      mediaKind: 'video',
      cardRecord: {
        summaries: [{}],
        keyTerms: [{}],
        imageSet: { images: [{}] },
      },
    }),
    'mythic',
  );
});
