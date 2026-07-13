import assert from 'node:assert/strict';
import test from 'node:test';

import { getNexusShipModePolicy } from '../src/components/Card3DViewer/nexusShipMode.ts';

test('Nexus ship policy prioritizes reduced-motion over quality tier', () => {
  const policy = getNexusShipModePolicy({ qualityLevel: 'high', reducedMotion: true });

  assert.equal(policy.label, 'reduced');
  assert.equal(policy.effectsEnabled, false);
  assert.equal(policy.motionScale < 0.5, true);
  assert.equal(policy.projectileLimit, 2);
});

test('Nexus ship policy scales effects and projectile budgets by quality tier', () => {
  const low = getNexusShipModePolicy({ qualityLevel: 'low', reducedMotion: false });
  const medium = getNexusShipModePolicy({ qualityLevel: 'medium', reducedMotion: false });
  const high = getNexusShipModePolicy({ qualityLevel: 'high', reducedMotion: false });

  assert.equal(low.effectsEnabled, false);
  assert.equal(medium.effectsEnabled, true);
  assert.equal(high.effectsEnabled, true);
  assert.equal(low.motionScale < medium.motionScale, true);
  assert.equal(medium.motionScale < high.motionScale, true);
  assert.equal(low.projectileLimit < high.projectileLimit, true);
  assert.equal(low.reticleOpacity < high.reticleOpacity, true);
});
