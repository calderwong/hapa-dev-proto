import assert from 'node:assert/strict';
import test from 'node:test';

import {
  activateResponsibilityBinding,
  applyPlacementMutation,
  clampOverlayPosition,
  createPlacementLedger,
  executePlacementCommit,
  inversePlacementMutation,
  migrateLegacyEntityRef,
  previewSlotPlacement,
  resolveAvatarRuntimeContext,
  stageResponsibilityBinding,
  validateEntityRef,
} from '../src/placement/contracts.ts';

const card = { schema: 'hapa.entity-ref.v1', kind: 'card', id: 'card-red', availability: 'available', label: 'Red Card' };
const avatar = { schema: 'hapa.entity-ref.v1', kind: 'avatar', id: 'red-reaper', availability: 'available', label: 'Red' };

test('portable references validate and legacy Hand/PetCard entries migrate', () => {
  assert.equal(validateEntityRef(card).ok, true);
  assert.deepEqual(migrateLegacyEntityRef({ cardId: 'legacy-card', name: 'Legacy' }), {
    schema: 'hapa.entity-ref.v1', kind: 'card', id: 'legacy-card', ownerNodeId: undefined,
    revision: undefined, availability: 'available', label: 'Legacy', source: 'legacy',
  });
  assert.equal(migrateLegacyEntityRef({ petId: 'red-reaper', name: 'Red' }, 'avatar').kind, 'avatar');
  assert.throws(() => migrateLegacyEntityRef({ name: 'Missing id' }));
});

test('placement ledger records atomic moves, rejects stale revisions, de-duplicates, and supports inverse operations', () => {
  const mutation = { id: 'move-1', entity: card, origin: { surface: 'hand' }, destination: { surface: 'menu', slotId: '/pipeline' }, actor: 'user', at: '2026-07-10T00:00:00Z' };
  const moved = applyPlacementMutation(createPlacementLedger(), mutation);
  assert.equal(moved.ok, true);
  assert.equal(moved.value.revision, 1);
  assert.equal(applyPlacementMutation(moved.value, mutation).value.revision, 1);
  assert.equal(applyPlacementMutation(moved.value, { ...mutation, id: 'stale', expectedRevision: 0 }).ok, false);
  const undone = applyPlacementMutation(moved.value, inversePlacementMutation(mutation, 'user'));
  assert.equal(undone.ok, true);
  assert.equal(Object.values(undone.value.placements)[0].address.surface, 'hand');
});

test('persisted overlay positions are clamped into the current viewport', () => {
  assert.deepEqual(clampOverlayPosition({ x: 4000, y: -200 }, { width: 120, height: 180 }, { width: 800, height: 600 }), { x: 664, y: 16 });
  assert.deepEqual(clampOverlayPosition({ x: Number.NaN, y: 40 }, { width: 120, height: 180 }, { width: 800, height: 600 }), { x: 16, y: 40 });
});

test('transactional drop removes the source only after acceptance and preserves it on reject or exception', async () => {
  let removed = 0;
  const reject = await executePlacementCommit(() => ({ accepted: false, code: 'full', reason: 'Hand is full.' }), () => { removed += 1; });
  assert.equal(reject.accepted, false);
  assert.equal(removed, 0);
  const failed = await executePlacementCommit(() => { throw new Error('Target crashed.'); }, () => { removed += 1; });
  assert.equal(failed.accepted, false);
  assert.match(failed.reason, /crashed/i);
  assert.equal(removed, 0);
  const accepted = await executePlacementCommit(() => ({ accepted: true, message: 'Committed.' }), () => { removed += 1; });
  assert.equal(accepted.accepted, true);
  assert.equal(removed, 1);
});

test('slot preview distinguishes compatible, duplicate, full, unauthorized, and authority-staging states', () => {
  const slot = { id: 'hell-week-owner', surface: 'process', label: 'Hell Week owner', accepts: ['avatar'], capacity: 1, authority: 'stages-responsibility' };
  assert.match(previewSlotPlacement(slot, avatar, { count: 0 }).message, /stages responsibility/i);
  assert.equal(previewSlotPlacement(slot, card, { count: 0 }).code, 'incompatible');
  assert.equal(previewSlotPlacement(slot, avatar, { count: 1 }).code, 'full');
  assert.equal(previewSlotPlacement(slot, avatar, { count: 0, authorized: false }).code, 'unauthorized');
});

test('responsibility placement stages authority and activation requires provenance plus an executable principal', () => {
  const staged = stageResponsibilityBinding({
    id: 'binding-1', principal: avatar, scope: { process: { schema: 'hapa.entity-ref.v1', kind: 'process', id: 'hell-week' }, role: 'operator', permissions: ['run'] },
    createdAt: '2026-07-10T00:00:00Z', createdBy: 'user', provenance: { source: 'formation-ui' },
  });
  assert.equal(staged.status, 'staged');
  assert.equal(activateResponsibilityBinding(staged, 'user', '2026-07-10T00:01:00Z').ok, false);
  assert.equal(activateResponsibilityBinding({ ...staged, provenance: { source: 'formation-ui', revision: 'r1' } }, 'user', '2026-07-10T00:01:00Z').ok, true);
});

test('avatar resolver never treats visual identity as implicit executable authority', () => {
  const degraded = resolveAvatarRuntimeContext({ visualAvatar: avatar, personality: { prompt: 'Be Red.' } }, '2026-07-10T00:00:00Z');
  assert.equal(degraded.status, 'degraded');
  assert.match(degraded.issues.join(' '), /executable agent/i);
  const ready = resolveAvatarRuntimeContext({
    visualAvatar: avatar,
    executableAgent: { ...avatar, kind: 'avatar', id: 'agent-red' },
    personality: { prompt: 'Be Red.', revision: 'p1' }, capability: { id: 'operator', revision: 'c1' },
    provider: 'local', model: 'red-model', tools: ['pipeline.run'], decks: [], memoryScopes: ['avatar:red'], settings: {},
  }, '2026-07-10T00:00:00Z');
  assert.equal(ready.status, 'ready');
});
