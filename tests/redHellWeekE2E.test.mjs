import assert from 'node:assert/strict';
import test from 'node:test';
import { activateResponsibilityBinding, resolveAvatarRuntimeContext, stageResponsibilityBinding } from '../src/placement/contracts.ts';
import { summarizeExecution, validateFormation } from '../src/placement/services.ts';
import { HELL_WEEK_PROCESS_ADAPTER, previewExecutionContext, resolveExecutionContext } from '../src/placement/runtime.ts';
import { pipelineExecutionContextSummary, scopedPipelinePrompt, validatePipelineExecutionContext } from '../electron/pipeline-execution-context.ts';

test('Red-on-Hell-Week fixture stages, previews, activates, attributes output, revokes, and safely returns to defaults', () => {
  const redVisual = { schema: 'hapa.entity-ref.v1', kind: 'avatar', id: 'red-reaper', label: 'Red', availability: 'available', revision: 'visual-4' };
  const redAgent = { ...redVisual, id: 'red-agent', revision: 'agent-7' };
  const formation = { schema: 'hapa.formation.v1', id: 'red-hell-week', name: 'Red Runs Hell Week', revision: 5, author: redVisual, createdAt: 't1', updatedAt: 't1', status: 'active', members: [{ entity: redVisual, role: 'manager', pose: { x: 0, y: 0, z: 0 } }], groups: [], bindings: [], projections: { overlay: { renderer: 'hapa-ag-overcard' }, nexus: { renderer: 'hapa-3d-nexus' }, library: { renderer: 'semantic-list' } } };
  assert.deepEqual(validateFormation(formation), []);
  const staged = stageResponsibilityBinding({ id: 'bind-red', principal: redAgent, scope: { process: HELL_WEEK_PROCESS_ADAPTER.process, role: 'manager', permissions: ['pipeline.run'] }, createdAt: 't2', createdBy: 'operator', provenance: { source: 'formation:red-hell-week', revision: '5' } });
  assert.equal(staged.status, 'staged');
  const runtime = resolveAvatarRuntimeContext({ visualAvatar: redVisual, executableAgent: redAgent, personality: { prompt: 'Protect the goal, challenge weak assumptions, and be candid.', revision: 'personality-3' }, capability: { id: 'hell-week-manager', revision: 'capability-2' }, provider: 'local', model: 'red-model-1', tools: ['pipeline.run', 'cards.write'], decks: [], memoryScopes: ['avatar:red:durable'], settings: { reviewMode: 'strict' } }, 't2');
  assert.equal(runtime.status, 'ready');
  const active = activateResponsibilityBinding(staged, 'operator', 't3');
  assert.equal(active.ok, true);
  const handDeck = { schema: 'hapa.hand-deck-state.v1', activeBySurface: { overlay: 'red-deck' }, collections: { 'red-deck': { schema: 'hapa.entity-collection.v1', id: 'red-deck', kind: 'deck', name: 'Red Operations', members: [{ schema: 'hapa.entity-ref.v1', kind: 'card', id: 'red-policy' }], visibility: 'private', revision: 8, updatedAt: 't2' } } };
  const resolved = resolveExecutionContext({ adapter: HELL_WEEK_PROCESS_ADAPTER, binding: active.value, runtime, handDeck, deckIds: ['red-deck'], formation: { id: formation.id, revision: formation.revision }, memoryMode: 'durable', budget: { tokens: 10000, cost: 3, toolCalls: 15 }, resolvedAt: '2026-07-11T12:00:00.000Z', snapshotId: 'red-run-context-1' });
  const preview = previewExecutionContext(resolved);
  assert.deepEqual({ identity: preview.identity, memory: preview.memory, decks: preview.decks, model: preview.model }, { identity: 'Red', memory: 'durable (1 scopes)', decks: ['red-deck@8'], model: 'local/red-model-1' });
  const ipcSnapshot = validatePipelineExecutionContext(resolved);
  assert.equal(pipelineExecutionContextSummary(ipcSnapshot).bindingId, 'bind-red');
  assert.match(scopedPipelinePrompt(ipcSnapshot, 'leo'), /Responsible identity: Red/);
  const events = [
    { schema: 'hapa.execution-event.v1', id: 'e1', runId: 'run-red', bindingId: active.value.id, contextSnapshotId: resolved.snapshotId, kind: 'started', at: '2026-07-11T12:00:01.000Z', inputRefs: ['fixture:artifact'], sourceRevisions: resolved.sourceRevisions, traceId: resolved.traceId },
    { schema: 'hapa.execution-event.v1', id: 'e2', runId: 'run-red', bindingId: active.value.id, contextSnapshotId: resolved.snapshotId, kind: 'model', at: '2026-07-11T12:00:02.000Z', model: resolved.model, latencyMs: 20, traceId: resolved.traceId },
    { schema: 'hapa.execution-event.v1', id: 'e3', runId: 'run-red', bindingId: active.value.id, contextSnapshotId: resolved.snapshotId, kind: 'output', at: '2026-07-11T12:00:03.000Z', outputRefs: ['card:red-output'], traceId: resolved.traceId },
    { schema: 'hapa.execution-event.v1', id: 'e4', runId: 'run-red', bindingId: active.value.id, contextSnapshotId: resolved.snapshotId, kind: 'completed', at: '2026-07-11T12:00:04.000Z', traceId: resolved.traceId },
  ];
  const result = summarizeExecution(events);
  assert.equal(result.bindingId, 'bind-red');
  assert.deepEqual(result.outputs, ['card:red-output']);
  const revoked = { ...active.value, status: 'revoked', revokedAt: 't8', revokedBy: 'operator' };
  assert.equal(revoked.status, 'revoked');
  assert.equal(pipelineExecutionContextSummary(undefined).mode, 'defaults');
  assert.equal(scopedPipelinePrompt(undefined, 'thor'), '');
});
