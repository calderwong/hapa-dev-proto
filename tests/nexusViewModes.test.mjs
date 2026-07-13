import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getNexusViewModeFromKey,
  NEXUS_MODE_KEY_BINDINGS,
  NEXUS_VIEW_MODE_BEHAVIOR,
  NEXUS_VIEW_MODE_LABELS,
} from '../src/components/Card3DViewer/nexusViewModes.ts';

const expectedModes = ['constellation', 'focus', 'theatre', 'lineage', 'badges'];

test('Nexus view mode labels and keyboard bindings stay in lockstep', () => {
  assert.deepEqual(NEXUS_VIEW_MODE_LABELS.map((item) => item.mode), expectedModes);
  assert.deepEqual(Object.values(NEXUS_MODE_KEY_BINDINGS), expectedModes);

  for (let index = 0; index < expectedModes.length; index += 1) {
    assert.equal(getNexusViewModeFromKey(String(index + 1)), expectedModes[index]);
  }

  assert.equal(getNexusViewModeFromKey('0'), undefined);
  assert.equal(getNexusViewModeFromKey('/'), undefined);
});

test('Nexus view mode behavior encodes performance-sensitive render scope', () => {
  assert.deepEqual(Object.keys(NEXUS_VIEW_MODE_BEHAVIOR).sort(), [...expectedModes].sort());

  assert.equal(NEXUS_VIEW_MODE_BEHAVIOR.constellation.globalEdgeCap, 450);
  assert.equal(NEXUS_VIEW_MODE_BEHAVIOR.constellation.showComponents, true);
  assert.equal(NEXUS_VIEW_MODE_BEHAVIOR.focus.globalEdgeCap, 150);
  assert.equal(NEXUS_VIEW_MODE_BEHAVIOR.theatre.componentVisibility, 'media');
  assert.equal(NEXUS_VIEW_MODE_BEHAVIOR.theatre.globalEdgeCap, 0);
  assert.equal(NEXUS_VIEW_MODE_BEHAVIOR.lineage.cameraPreset, 'top');
  assert.equal(NEXUS_VIEW_MODE_BEHAVIOR.badges.scopeMode, 'global');
  assert.equal(NEXUS_VIEW_MODE_BEHAVIOR.badges.showComponents, false);
});
