import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { PROTOCOL, SCHEMAS, validateEntityRef } from '@hapa/overcard/core';
import { OVERCARD_IPC_CHANNELS, assertAllowedOvercardChannel } from '@hapa/overcard/electron';
import { CANONICAL_PROTOCOL, PlacementRegistry } from '../packages/hapa-placement-sdk/index.mjs';

const root = new URL('../', import.meta.url);

test('Dev Proto consumes built canonical core and Electron artifacts', () => {
  assert.equal(CANONICAL_PROTOCOL, PROTOCOL);
  assert.match(SCHEMAS.entityRef, /^hapa\..+\.v2$/);
  assert.equal(validateEntityRef({}).ok, false);
  for (const channel of Object.values(OVERCARD_IPC_CHANNELS)) {
    assert.doesNotThrow(() => assertAllowedOvercardChannel(channel));
  }
});

test('legacy SDK is a compatibility facade that advertises canonical protocol first', () => {
  const registry = new PlacementRegistry();
  const capabilities = registry.capabilities();
  assert.equal(capabilities.protocols[0], PROTOCOL);
  assert.equal(capabilities.compatibilityShim, true);
  assert.ok(capabilities.schemas.includes(SCHEMAS.formation));
});

test('build order, root provider, and shim removal criteria are documented', async () => {
  const packageJson = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  const main = await readFile(new URL('src/main.tsx', root), 'utf8');
  const shims = await readFile(new URL('docs/OVERCARD_COMPATIBILITY_SHIMS.md', root), 'utf8');
  assert.equal(packageJson.dependencies['@hapa/overcard'], 'file:../hapa-overcard');
  assert.equal(packageJson.scripts['overcard:build'], 'npm --prefix ../hapa-overcard run build');
  assert.match(packageJson.scripts.prebuild, /overcard:build/);
  assert.match(packageJson.scripts.pretypecheck, /overcard:build/);
  assert.match(main, /<OvercardProvider/);
  assert.match(main, /@hapa\/overcard\/styles\.css/);
  assert.match(shims, /Removal criterion/);
  assert.match(shims, /must not acquire new product behavior/);
});
