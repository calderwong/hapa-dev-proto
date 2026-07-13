import assert from 'node:assert/strict';
import test from 'node:test';
import { pipelineExecutionContextSummary, scopedPipelinePrompt, validatePipelineExecutionContext } from '../electron/pipeline-execution-context.ts';

const ref = (entityType, entityId, label) => ({ schema: 'hapa.entity-ref.v2', sourceSystem: 'hapa-dev-proto', entityType, entityId, availability: 'available', ...(label ? { label } : {}) });
const context = {
  schema: 'hapa.runtime-context.v1', snapshotId: 'ctx-red', process: ref('process', 'hell-week', 'Hell Week'), processVersion: '1.0.0',
  formation: { id: 'red-formation', revision: 9 }, binding: { id: 'bind-red', revision: '1' }, principal: ref('avatar', 'red-agent', 'Red'), role: 'manager', mode: 'operator',
  contextRefs: [ref('card', 'card-a')], collectionRefs: [{ id: 'red-deck', revision: 7, memberKeys: ['hapa-dev-proto:card:card-a'] }],
  memory: { mode: 'durable', scopes: ['avatar:red'], resultRefs: [] }, provider: 'local', model: 'red-model', toolRefs: [ref('tool', 'pipeline.run')],
  settings: { temperature: .2, personalityPrompt: 'Be candid.' }, secretRefs: ['openai:default'], permissions: ['pipeline.run'], sourceRevisions: { personality: 'p4' },
  budget: { costUsd: 4 }, fallback: { mode: 'process-default', reason: 'Use defaults.' }, resolvedAt: '2026-07-11T12:00:00.000Z', traceId: 'trace-red',
};

test('pipeline validates and summarizes an immutable canonical RuntimeContext without secret values', () => {
  const value = validatePipelineExecutionContext(context);
  assert.equal(Object.isFrozen(value), true);
  assert.equal(pipelineExecutionContextSummary(value).principalLabel, 'Red');
  assert.throws(() => validatePipelineExecutionContext({ ...context, settings: { apiKey: 'raw' } }), /secret/i);
  assert.throws(() => validatePipelineExecutionContext({ ...context, principal: undefined }), /executable principal/i);
});

test('stage prompts reveal only role-appropriate canonical context and defaults remain unchanged without a binding', () => {
  const value = validatePipelineExecutionContext(context);
  const leo = scopedPipelinePrompt(value, 'leo'); const thor = scopedPipelinePrompt(value, 'thor'); const media = scopedPipelinePrompt(value, 'media');
  assert.match(leo, /Memory mode: durable/); assert.doesNotMatch(leo, /Permitted tools/);
  assert.match(thor, /Permitted tools: pipeline.run/); assert.doesNotMatch(media, /personality guidance/i);
  assert.equal(scopedPipelinePrompt(undefined, 'leo'), '');
});
