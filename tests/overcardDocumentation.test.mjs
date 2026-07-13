import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Dev Proto docs identify reference ownership, every legacy key/shim, removal gates, and real E2E', async () => {
  const [doc, shims, readme, agents] = await Promise.all([readFile(new URL('../docs/UNIVERSAL_OVERCARD_CONSUMER.md', import.meta.url), 'utf8'), readFile(new URL('../docs/OVERCARD_COMPATIBILITY_SHIMS.md', import.meta.url), 'utf8'), readFile(new URL('../README.md', import.meta.url), 'utf8'), readFile(new URL('../AGENTS.md', import.meta.url), 'utf8')]);
  assert.match(doc, /reference consumer[\s\S]*not the universal source owner/i); assert.match(doc, /\/Users\/calderwong\/Desktop\/hapa-overcard/);
  for (const key of ['hapa-card-hand', 'hapa.overlayCards.v1', 'hapa.menuStacks.v1', 'hapa.formation-control-plane.v1', 'formations/control-plane.json']) assert.ok(doc.includes(key));
  for (const shim of ['packages/hapa-placement-sdk', 'src/placement/contracts.ts', 'src/placement/services.ts', 'src/placement/runtime.ts', 'src/contexts/HandContext.tsx']) assert.ok(doc.includes(shim));
  assert.match(doc, /In-memory adapters[\s\S]*do not prove cross-app adoption/); assert.match(doc, /one rollback-capable release/);
  assert.match(doc, /one-time private-ledger cutover[\s\S]*normal launch order/i);
  assert.match(doc, /first upgrade only[\s\S]*launch Dev Proto before another Hapa app/i);
  assert.match(doc, /userData\/overcard[\s\S]*~\/\.hapa\/overcard/);
  assert.match(shims, /reference consumer/); assert.match(readme, /UNIVERSAL_OVERCARD_CONSUMER/); assert.match(readme, /canonical origin registry[\s\S]*regardless of which app launches first/); assert.match(agents, /UNIVERSAL_OVERCARD_CONSUMER/);
});
