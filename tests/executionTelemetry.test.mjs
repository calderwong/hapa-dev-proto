import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { appendExecutionTelemetryEvent, validateExecutionTelemetryEvent } from '../electron/execution-telemetry.ts';

const event = { schema: 'hapa.execution-event.v1', id: 'e1', runId: 'run-red', bindingId: 'bind-red', contextSnapshotId: 'ctx-red', kind: 'completed', at: '2026-07-11T12:00:00.000Z', stage: 'conviction', model: 'red-model', sourceRevisions: { personality: 'p4' }, inputRefs: ['artifact:1'], outputRefs: ['card:1'], traceId: 'trace-red' };

test('execution telemetry is append-only, attributable, reference-only, and source revision linked', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hapa-execution-'));
  try {
    const file = appendExecutionTelemetryEvent(root, event);
    appendExecutionTelemetryEvent(root, { ...event, id: 'e2', kind: 'paused' });
    const rows = (await readFile(file, 'utf8')).trim().split('\n').map(JSON.parse);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].bindingId, 'bind-red');
    assert.deepEqual(rows[0].outputRefs, ['card:1']);
    assert.equal(rows[0].sourceRevisions.personality, 'p4');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('execution telemetry rejects raw content, prompts, paths, and secret-bearing fields', () => {
  assert.throws(() => validateExecutionTelemetryEvent({ ...event, prompt: 'raw' }), /cannot contain/i);
  assert.throws(() => validateExecutionTelemetryEvent({ ...event, filePath: '/private/file' }), /cannot contain/i);
  assert.throws(() => validateExecutionTelemetryEvent({ ...event, apiKey: 'secret' }), /cannot contain/i);
});
