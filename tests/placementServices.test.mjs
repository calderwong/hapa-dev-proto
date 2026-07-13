import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CardBehaviorRegistry, activateCollection, cloneCollection, cloneFormation, createHandDeckState, diffFormations,
  exportHandDeckState, importHandDeckState, inspectResponsibility, projectFormation, reorderCollection,
  summarizeExecution, upsertCollection, validateFormation,
} from '../src/placement/services.ts';

const avatar = { schema: 'hapa.entity-ref.v1', kind: 'avatar', id: 'red', label: 'Red', availability: 'available' };
const cardA = { schema: 'hapa.entity-ref.v1', kind: 'card', id: 'a', label: 'A' };
const cardB = { schema: 'hapa.entity-ref.v1', kind: 'card', id: 'b', label: 'B' };
const processRef = { schema: 'hapa.entity-ref.v1', kind: 'process', id: 'hell-week', label: 'Hell Week' };

test('Hand/Deck service supports create, dedupe, order, activate, clone, export, and import without conflating placement', () => {
  let state = upsertCollection(createHandDeckState(), { schema: 'hapa.entity-collection.v1', id: 'deck-1', kind: 'deck', name: 'Operators', members: [cardA, cardB, cardA], capacity: 3, visibility: 'private', revision: 1, updatedAt: 't1' });
  assert.deepEqual(state.collections['deck-1'].members.map((m) => m.id), ['a', 'b']);
  state = reorderCollection(state, 'deck-1', 1, 0, 't2');
  state = activateCollection(state, 'overlay', 'deck-1');
  state = cloneCollection(state, 'deck-1', 'deck-2', 'Operators Copy', 't3');
  const restored = importHandDeckState(exportHandDeckState(state));
  assert.equal(restored.activeBySurface.overlay, 'deck-1');
  assert.equal(restored.collections['deck-2'].name, 'Operators Copy');
  assert.equal('address' in restored.collections['deck-1'], false);
});

function makeFormation() {
  const binding = { schema: 'hapa.responsibility-binding.v1', id: 'bind-red', principal: avatar, scope: { process: processRef, role: 'manager', permissions: ['run'] }, status: 'active', createdAt: 't1', createdBy: 'user', activatedAt: 't2', provenance: { source: 'test', revision: 'r1' } };
  return { schema: 'hapa.formation.v1', id: 'formation-1', name: 'Red Hell Week', revision: 2, author: avatar, createdAt: 't1', updatedAt: 't2', status: 'active', members: [{ entity: avatar, role: 'manager', pose: { x: .5, y: .25, z: 2 } }], groups: [], bindings: [binding], projections: { overlay: { renderer: 'cards' }, nexus: { renderer: '3d' }, library: { renderer: 'list' } } };
}

test('Formation manifest validates, clones/forks, diffs, and projects across 2D, 3D, and list surfaces', () => {
  const formation = makeFormation();
  assert.deepEqual(validateFormation(formation), []);
  assert.equal(projectFormation(formation, 'overlay')[0].pose.z, .4);
  assert.equal(projectFormation(formation, 'nexus')[0].pose.z, 2);
  assert.equal(projectFormation(formation, 'list')[0].role, 'manager');
  const clone = cloneFormation(formation, 'formation-2', 'Fork', avatar, 't3');
  assert.deepEqual(clone.parent, { id: 'formation-1', revision: 2 });
  assert.equal(diffFormations(formation, clone).statusChanged, true);
});

test('behavior registry keeps unknown and untrusted cards inert and explains trusted behavior side effects', () => {
  const registry = new CardBehaviorRegistry();
  assert.match(registry.preview({ behaviorId: 'missing', action: 'run', entity: cardA }).reason, /inert/i);
  registry.register({ id: 'review', kind: 'reviewer', owner: avatar, trusted: false, inputs: ['draft'], outputs: ['review'], sideEffects: [], permissions: ['read'], preview: 'Review a draft.' });
  assert.equal(registry.preview({ behaviorId: 'review', action: 'run', entity: cardA }).available, false);
  registry.register({ id: 'review', kind: 'reviewer', owner: avatar, trusted: true, inputs: ['draft'], outputs: ['review'], sideEffects: [], permissions: ['read'], preview: 'Review a draft.' });
  assert.equal(registry.preview({ behaviorId: 'review', action: 'run', entity: cardA }).available, true);
});

test('responsibility inspector answers who, what, context health, controls, and fallback', () => {
  const formation = makeFormation();
  const runtime = { visualAvatar: avatar, executableAgent: avatar, status: 'ready', issues: [], resolvedAt: 't2', personality: { prompt: 'Be Red.' }, capability: { id: 'manager' }, provider: 'local', model: 'red', tools: [], decks: [], memoryScopes: [], settings: {} };
  const view = inspectResponsibility(formation.bindings[0], runtime);
  assert.equal(view.principal, 'Red');
  assert.equal(view.process, 'Hell Week');
  assert.ok(view.actions.includes('revoke'));
  assert.match(view.fallback, /default/i);
});

test('execution provenance summary links lifecycle, costs, models, tools, revisions, inputs, and outputs', () => {
  const base = { schema: 'hapa.execution-event.v1', runId: 'run-1', bindingId: 'bind-red' };
  const summary = summarizeExecution([
    { ...base, id: '1', kind: 'started', at: 't1', inputRefs: ['card:a'], sourceRevisions: { personality: 'p1' } },
    { ...base, id: '2', kind: 'model', at: 't2', model: 'red-model', latencyMs: 20, cost: 0.2 },
    { ...base, id: '3', kind: 'tool', at: 't3', tool: 'pipeline.run', latencyMs: 5 },
    { ...base, id: '4', kind: 'completed', at: 't4', outputRefs: ['artifact:1'] },
  ]);
  assert.equal(summary.status, 'completed');
  assert.equal(summary.latencyMs, 25);
  assert.deepEqual(summary.models, ['red-model']);
  assert.deepEqual(summary.outputs, ['artifact:1']);
  assert.equal(summary.sourceRevisions.personality, 'p1');
});
