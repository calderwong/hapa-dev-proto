import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getNextHigherQualityLevel,
  getNextLowerQualityLevel,
  getNexusQualityProfile,
  NEXUS_QUALITY_DEGRADE_FPS,
  NEXUS_QUALITY_DEGRADE_SECONDS,
  NEXUS_QUALITY_RECOVER_FPS,
  NEXUS_QUALITY_RECOVER_SECONDS,
  NEXUS_QUALITY_TARGET_FPS,
} from '../src/components/Card3DViewer/nexusQuality.ts';

test('Nexus quality presets encode manual render degradation rules', () => {
  const high = getNexusQualityProfile('high');
  const medium = getNexusQualityProfile('medium');
  const low = getNexusQualityProfile('low');

  assert.equal(high.targetFps, NEXUS_QUALITY_TARGET_FPS);
  assert.equal(high.degradeFps, NEXUS_QUALITY_DEGRADE_FPS);
  assert.equal(high.degradeAfterSeconds, NEXUS_QUALITY_DEGRADE_SECONDS);
  assert.equal(high.recoverFps, NEXUS_QUALITY_RECOVER_FPS);
  assert.equal(high.recoverAfterSeconds, NEXUS_QUALITY_RECOVER_SECONDS);

  assert.equal(high.bloomEnabled, true);
  assert.equal(high.edgeParticlesEnabled, true);
  assert.equal(high.cardTexturePolicy, 'all');
  assert.equal(high.maxActiveVideoTextures, 3);

  assert.equal(medium.bloomEnabled, true);
  assert.equal(medium.componentMotionEnabled, false);
  assert.equal(medium.cardTexturePolicy, 'nearby');
  assert.equal(medium.maxActiveVideoTextures, 2);

  assert.equal(low.bloomEnabled, false);
  assert.equal(low.edgeParticlesEnabled, false);
  assert.equal(low.cardMotionEnabled, false);
  assert.equal(low.componentTexturesEnabled, false);
  assert.equal(low.cardTexturePolicy, 'focused-only');
  assert.equal(low.canvasDpr[1], 1);
});

test('Nexus quality profile applies reduced-motion simplification without hiding selected tier', () => {
  const reducedHigh = getNexusQualityProfile('high', { reducedMotion: true });

  assert.equal(reducedHigh.level, 'high');
  assert.equal(reducedHigh.reducedMotionApplied, true);
  assert.equal(reducedHigh.bloomEnabled, false);
  assert.equal(reducedHigh.starSpeed, 0);
  assert.equal(reducedHigh.edgeParticlesEnabled, false);
  assert.equal(reducedHigh.cardMotionEnabled, false);
  assert.equal(reducedHigh.componentMotionEnabled, false);
  assert.equal(reducedHigh.maxActiveVideoTextures, 1);
});

test('Nexus quality auto steps move one tier at a time', () => {
  assert.equal(getNextLowerQualityLevel('high'), 'medium');
  assert.equal(getNextLowerQualityLevel('medium'), 'low');
  assert.equal(getNextLowerQualityLevel('low'), 'low');

  assert.equal(getNextHigherQualityLevel('low'), 'medium');
  assert.equal(getNextHigherQualityLevel('medium'), 'high');
  assert.equal(getNextHigherQualityLevel('high'), 'high');
});
