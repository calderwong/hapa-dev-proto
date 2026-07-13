import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PROTOCOL, SCHEMAS, validateCanonical } from '@hapa/overcard/core';
import { deriveFormationNodeHosting, LOCAL_FORMATION_NODE_CAPABILITIES, LOCAL_FORMATION_SLOT_IDS } from '../electron/formation-capabilities.ts';

test('formation discovery is the canonical capability envelope with declared renderers and slots', () => {
  assert.equal(validateCanonical(SCHEMAS.capabilityEnvelope, LOCAL_FORMATION_NODE_CAPABILITIES).ok, true);
  assert.equal(LOCAL_FORMATION_NODE_CAPABILITIES.protocol, PROTOCOL);
  assert.ok(LOCAL_FORMATION_NODE_CAPABILITIES.schemas.includes(SCHEMAS.formation));
  assert.ok(LOCAL_FORMATION_SLOT_IDS.includes('hell-week:manager'));
  assert.ok(LOCAL_FORMATION_NODE_CAPABILITIES.renderers.includes('hapa-3d-nexus'));
  assert.equal(LOCAL_FORMATION_NODE_CAPABILITIES.trusted, false);
  assert.equal(LOCAL_FORMATION_NODE_CAPABILITIES.authorized, false);
});

test('discovery separates installed, running, trusted, compatible, available, and authorization', () => {
  const ready = deriveFormationNodeHosting({ nodeId: 'a', trust: 'trusted', availability: 'online', compatible: true, capabilities: [PROTOCOL, 'process:hapa-dev-proto:hell-week@1.0.0', 'renderer:hapa-3d-nexus'] }, { processAdapter: 'hapa-dev-proto:hell-week@1.0.0', renderer: 'hapa-3d-nexus' });
  assert.equal(ready.canActivate, true); assert.equal(ready.authorized, false);
  const missing = deriveFormationNodeHosting({ nodeId: 'b', trust: 'unknown', availability: 'offline', compatible: false, capabilities: [] });
  assert.equal(missing.available, false); assert.match(missing.explanation, /trust approval/);
});

test('Electron and HTTP discovery project the same envelope instead of parallel capability shapes', async () => {
  const store = await readFile(new URL('../electron/formation-store.ts', import.meta.url), 'utf8');
  const api = await readFile(new URL('../electron/hapa-debug-api.ts', import.meta.url), 'utf8');
  assert.match(store, /FORMATION_CAPABILITIES = LOCAL_FORMATION_NODE_CAPABILITIES/);
  assert.match(store, /formation:get-capabilities[^\n]+FORMATION_CAPABILITIES/);
  assert.match(api, /sendJson\(res, 200, FORMATION_CAPABILITIES\)/);
});
