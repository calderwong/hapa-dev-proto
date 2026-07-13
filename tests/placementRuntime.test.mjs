import assert from 'node:assert/strict';
import test from 'node:test';
import { HELL_WEEK_PROCESS_ADAPTER, previewExecutionContext, resolveExecutionContext, validateContextForAdapter } from '../src/placement/runtime.ts';

const avatar = { schema: 'hapa.entity-ref.v1', kind: 'avatar', id: 'red-agent', label: 'Red', availability: 'available' };
const binding = { schema: 'hapa.responsibility-binding.v1', id: 'bind-red', principal: avatar, scope: { process: HELL_WEEK_PROCESS_ADAPTER.process, role: 'manager', permissions: ['run'] }, status: 'active', createdAt: 't1', createdBy: 'user', activatedAt: 't2', provenance: { source: 'formation-ui', revision: 'b3' } };
const runtime = { visualAvatar: { ...avatar, id: 'red-visual' }, executableAgent: avatar, status: 'ready', issues: [], resolvedAt: 't2', personality: { prompt: 'Be decisive, protective, and candid.', revision: 'p4' }, capability: { id: 'hell-week-manager', revision: 'c2' }, provider: 'local', model: 'red-model', tools: ['pipeline.run', 'cards.write'], decks: [], memoryScopes: ['avatar:red:durable'], settings: { temperature: 0.4 } };
const handDeck = { schema: 'hapa.hand-deck-state.v1', activeBySurface: {}, collections: { red: { schema: 'hapa.entity-collection.v1', id: 'red', kind: 'deck', name: 'Red Deck', members: [{ schema: 'hapa.entity-ref.v1', kind: 'card', id: 'policy-1' }], visibility: 'private', revision: 7, updatedAt: 't2' } } };

test('Hell Week adapter declares typed Manager, Context, Card Author, Media, Reviewer, Policy, and Output sockets', () => {
  assert.deepEqual(HELL_WEEK_PROCESS_ADAPTER.sockets.map((socket) => socket.role), ['manager', 'context', 'card-author', 'media', 'reviewer', 'policy', 'output']);
});

test('resolver freezes deterministic identity, personality, memory, Deck, settings, tools, budget, fallback, and revisions', () => {
  const context = resolveExecutionContext({ adapter: HELL_WEEK_PROCESS_ADAPTER, binding, runtime, handDeck, deckIds: ['red'], formation: { id: 'formation-red', revision: 9 }, memoryMode: 'durable', processOverrides: { temperature: 0.2, review: true }, secretRefs: ['openai:default'], budget: { tokens: 12000, cost: 4, toolCalls: 20 }, resolvedAt: '2026-07-11T12:00:00.000Z', snapshotId: 'ctx-red' });
  assert.equal(Object.isFrozen(context), true);
  assert.equal(Object.isFrozen(context.memory), true);
  assert.equal(context.settings.temperature, 0.2);
  assert.equal(context.memory.mode, 'durable');
  assert.equal(context.collectionRefs[0].revision, 7);
  assert.equal(context.sourceRevisions.personality, 'p4');
  assert.equal(validateContextForAdapter(context, HELL_WEEK_PROCESS_ADAPTER).length, 0);
  const preview = previewExecutionContext(context);
  assert.equal(preview.identity, 'Red');
  assert.match(preview.model, /red-model/);
  assert.deepEqual(preview.decks, ['red@7']);
});

test('resolver keeps secrets reference-only and preserves explicit no-binding defaults', () => {
  assert.throws(() => resolveExecutionContext({ adapter: HELL_WEEK_PROCESS_ADAPTER, runtime: { ...runtime, settings: { apiKey: 'raw-secret' } }, resolvedAt: '2026-07-11T12:00:00.000Z' }), /secret reference/i);
  const defaults = resolveExecutionContext({ adapter: HELL_WEEK_PROCESS_ADAPTER, resolvedAt: '2026-07-11T12:00:00.000Z', snapshotId: 'defaults' });
  assert.equal(defaults.principal, undefined);
  assert.equal(defaults.memory.mode, 'none');
  assert.match(defaults.fallback.reason, /preserve current process defaults/i);
});
