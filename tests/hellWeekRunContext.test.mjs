import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { consumePendingHellWeekContext, controlHellWeekBinding, readHellWeekRunInbox, stageHellWeekRunContext } from '../electron/hell-week-run-context.ts';
import { startHapaDebugApi } from '../electron/hapa-debug-api.ts';

const ref = (entityType, entityId, label) => ({ schema: 'hapa.entity-ref.v2', sourceSystem: entityType === 'process' ? 'hapa-dev-proto' : 'hapa-avatar-builder', entityType, entityId, availability: 'available', ...(label ? { label } : {}) });
const context = { schema: 'hapa.runtime-context.v1', snapshotId: 'red-next-run', process: ref('process', 'hell-week', 'Hell Week'), processVersion: '1.0.0', formation: { id: 'red-formation', revision: 4 }, binding: { id: 'bind-red', revision: '7' }, principal: ref('avatar', 'red', 'Red'), role: 'manager', mode: 'operator', contextRefs: [ref('card', 'policy')], collectionRefs: [{ id: 'red-deck', revision: 3, memberKeys: ['hapa-avatar-builder:card:policy'] }], memory: { mode: 'personal', scopes: ['avatar-mind:facts'], resultRefs: ['avatar-mind:facts:public-persona'] }, provider: 'local', model: 'red-model', toolRefs: [], settings: { personalityPrompt: 'Be candid.' }, secretRefs: [], permissions: ['hell-week.run'], sourceRevisions: { avatar: 'red-9', binding: '7', formation: '4', 'collection:red-deck': '3' }, budget: { tokens: 9000, costUsd: 4 }, fallback: { mode: 'process-default', reason: 'Use defaults if unavailable.' }, resolvedAt: '2026-07-11T17:00:00.000Z', traceId: 'trace-red-next' };

test('Dev Proto durably consumes Red only for the next Hell Week run and records reference-only provenance', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hell-week-run-context-'));
  try {
    const staged = await stageHellWeekRunContext(root, context, 'hapa-avatar-builder', '2026-07-11T17:00:01.000Z');
    assert.equal(staged.pending.principalId, 'red'); assert.equal(staged.fallback, 'bound-next-run');
    const consumed = await consumePendingHellWeekContext(root, 'run-1', '2026-07-11T17:00:02.000Z');
    assert.equal(consumed.snapshotId, 'red-next-run'); assert.equal(await consumePendingHellWeekContext(root, 'run-2'), undefined);
    const inbox = await readHellWeekRunInbox(root); assert.equal(inbox.consumed.runId, 'run-1'); assert.equal(inbox.pending, undefined);
    const events = await readFile(path.join(root, 'overcard', 'hell-week', 'events.ndjson'), 'utf8');
    assert.match(events, /red-next-run/); assert.match(events, /red-9/); assert.doesNotMatch(events, /Be candid|avatar-mind:facts:public-persona/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('pause/revoke/remove preserve the immutable current snapshot and force process defaults next run', async () => {
  for (const status of ['paused', 'revoked', 'removed']) {
    const root = await mkdtemp(path.join(os.tmpdir(), `hell-week-${status}-`));
    try {
      await stageHellWeekRunContext(root, context); const result = await controlHellWeekBinding(root, { bindingId: 'bind-red', status, actor: 'calder', at: '2026-07-11T17:01:00.000Z' });
      assert.equal(result.nextRun, 'process-defaults'); assert.equal(result.currentRun, status === 'paused' ? 'pause-at-checkpoint' : 'immutable-until-complete');
      assert.equal(await consumePendingHellWeekContext(root, `run-${status}`), undefined);
    } finally { await rm(root, { recursive: true, force: true }); }
  }
});

test('Pipeline consumes the durable inbox only when no explicit RuntimeContext is supplied', async () => {
  const source = await readFile(new URL('../electron/pipeline.ts', import.meta.url), 'utf8');
  assert.match(source, /executionContext == null \? await consumePendingHellWeekContext/); assert.match(source, /executionContext \?\? queuedContext/);
});

test('authenticated Dev Proto HTTP boundary stages, inspects, and controls the next-run inbox', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hell-week-http-')); const api = await startHapaDebugApi({ getMainWindow: () => null, getUserDataPath: () => root, port: 0, token: 'test-token' });
  try {
    const headers = { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' };
    const staged = await fetch(`${api.baseUrl}/v1/hell-week/run-context`, { method: 'POST', headers, body: JSON.stringify({ runtimeContext: context }) }); assert.equal(staged.status, 200);
    const status = await fetch(`${api.baseUrl}/v1/hell-week/run-context`, { headers }); assert.equal((await status.json()).inbox.pending.snapshotId, 'red-next-run');
    const paused = await fetch(`${api.baseUrl}/v1/hell-week/binding-control`, { method: 'POST', headers, body: JSON.stringify({ bindingId: 'bind-red', status: 'paused' }) }); const body = await paused.json(); assert.equal(body.inbox.nextRun, 'process-defaults');
  } finally { await api.close(); await rm(root, { recursive: true, force: true }); }
});
