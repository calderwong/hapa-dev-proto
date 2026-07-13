import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('Dev Proto visible Hand and recovery UI are package-owned thin adapters', () => {
  const layout = read('../src/components/Layout.tsx');
  const hand = read('../src/overcard/DevProtoHeaderHand.tsx');
  const main = read('../src/main.tsx');
  const adapter = read('../src/overcard/canonicalAdapter.ts');
  assert.match(layout, /<DevProtoHeaderHand \/>/);
  assert.doesNotMatch(layout, /<CardHand/);
  assert.match(hand, /<OvercardHand/);
  assert.match(hand, /<OvercardConnectionStatus/);
  assert.match(hand, /defaultPresentationMode="docked-minified"/);
  assert.match(hand, /navigate\('\/cards'\)/);
  assert.match(hand, /navigate\('\/formations'\)/);
  assert.match(main, /renderers=\{devProtoOvercardRenderers\}/);
  assert.match(adapter, /queuePolicy:\s*'reject'/);
});

test('legacy CardHand presenter is quarantined and has no production import', () => {
  const layout = read('../src/components/Layout.tsx');
  const shims = read('../docs/OVERCARD_COMPATIBILITY_SHIMS.md');
  assert.doesNotMatch(layout, /components\/cards\/CardHand/);
  assert.match(shims, /Quarantined legacy presenter/);
  assert.match(shims, /Forge navigation locking no longer disables Hand access/);
});
