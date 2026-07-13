import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  DEFAULT_OVERWATCH_PROJECT_ID,
  appendOverwatchBoardEvent,
  getOverwatchBoardWritebackStatus,
} from '../electron/overwatch-board.ts';
import { redactDebugApiValue, startHapaDebugApi } from '../electron/hapa-debug-api.ts';

async function makeBoardRoot(projectId = DEFAULT_OVERWATCH_PROJECT_ID) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hapa-overwatch-board-'));
  const projectDir = path.join(root, 'data', projectId);
  const eventsPath = path.join(projectDir, 'events.ndjson');
  await mkdir(projectDir, { recursive: true });
  await writeFile(eventsPath, '', 'utf8');
  return { root, projectDir, eventsPath };
}

async function readEvents(eventsPath) {
  const raw = await readFile(eventsPath, 'utf8');
  return raw
    .split(/\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

test('appendOverwatchBoardEvent writes one validated append-only board event', async () => {
  const { root, eventsPath } = await makeBoardRoot();
  try {
    const result = appendOverwatchBoardEvent(
      {
        actor: 'TestAgent',
        type: 'task_status_changed',
        taskId: 'board-contract-smoke',
        protocol: { truthStatus: 'verified_test', source: 'node-test' },
        links: [{ label: 'events', href: eventsPath }],
        payload: { status: 'done', summary: 'Board writeback smoke.' },
      },
      { rootAbs: root, now: new Date('2026-06-04T00:00:00.000Z') },
    );

    assert.equal(result.ok, true);
    assert.equal(result.dryRun, false);
    assert.equal(result.projectId, DEFAULT_OVERWATCH_PROJECT_ID);
    assert.equal(result.eventsPath, eventsPath);

    const events = await readEvents(eventsPath);
    assert.equal(events.length, 1);
    assert.equal(events[0].project_id, DEFAULT_OVERWATCH_PROJECT_ID);
    assert.equal(events[0].actor, 'TestAgent');
    assert.equal(events[0].type, 'task_status_changed');
    assert.equal(events[0].task_id, 'board-contract-smoke');
    assert.equal(events[0].payload.status, 'done');
    assert.equal(events[0].protocol.truthStatus, 'verified_test');
    assert.equal(events[0].protocol.recordOwner, 'hapa-overwatch-kanban');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Overwatch board writeback supports dry-run and rejects unsafe inputs', async () => {
  const { root, eventsPath } = await makeBoardRoot();
  try {
    const dryRun = appendOverwatchBoardEvent(
      {
        type: 'task_comment',
        taskId: 'dry-run-task',
        dryRun: true,
        payload: { body: 'Validate without writing.' },
      },
      { rootAbs: root },
    );
    assert.equal(dryRun.ok, true);
    assert.equal(dryRun.dryRun, true);
    assert.deepEqual(await readEvents(eventsPath), []);

    const badProject = appendOverwatchBoardEvent(
      {
        projectId: '../escape',
        type: 'task_comment',
        taskId: 'bad-project',
        payload: { body: 'Should not write.' },
      },
      { rootAbs: root },
    );
    assert.equal(badProject.ok, false);
    assert.equal(badProject.error, 'project_id_invalid');

    const missingStatus = appendOverwatchBoardEvent(
      {
        type: 'task_status_changed',
        taskId: 'missing-status',
        payload: { note: 'Missing status/column/to.' },
      },
      { rootAbs: root },
    );
    assert.equal(missingStatus.ok, false);
    assert.equal(missingStatus.error, 'task_status_required');

    const createWithoutTitle = appendOverwatchBoardEvent(
      {
        type: 'task_created',
        taskId: 'missing-title',
        payload: { description: 'No title.' },
      },
      { rootAbs: root },
    );
    assert.equal(createWithoutTitle.ok, false);
    assert.equal(createWithoutTitle.error, 'task_title_required');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('getOverwatchBoardWritebackStatus reports event log writability', async () => {
  const { root, eventsPath } = await makeBoardRoot();
  try {
    const status = getOverwatchBoardWritebackStatus(root, DEFAULT_OVERWATCH_PROJECT_ID);
    assert.equal(status.ok, true);
    assert.equal(status.eventsPath, eventsPath);
    assert.equal(status.dataDirExists, true);
    assert.equal(status.projectDirExists, true);
    assert.equal(status.eventLogExists, true);
    assert.equal(status.writable, true);

    const missing = getOverwatchBoardWritebackStatus(root, 'missing-project');
    assert.equal(missing.ok, false);
    assert.equal(missing.error, 'project_dir_not_found');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Debug API exposes token-gated Overwatch board status and append route', async () => {
  const { root, eventsPath } = await makeBoardRoot();
  const previousRoot = process.env.HAPA_OVERWATCH_KANBAN_ROOT;
  process.env.HAPA_OVERWATCH_KANBAN_ROOT = root;

  let handle;
  try {
    handle = await startHapaDebugApi({
      getMainWindow: () => null,
      token: 'board-test-token',
      port: 0,
    });

    const unauthorized = await fetch(`${handle.baseUrl}/v1/overwatch/board-status`);
    assert.equal(unauthorized.status, 401);

    const headers = { Authorization: 'Bearer board-test-token' };
    const statusRes = await fetch(`${handle.baseUrl}/v1/overwatch/board-status`, { headers });
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.boardWriteback.eventsPath, eventsPath);

    const appendRes = await fetch(`${handle.baseUrl}/v1/overwatch/board-events`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        actor: 'DebugApiTest',
        type: 'task_comment',
        taskId: 'debug-api-board-writeback',
        protocol: { truthStatus: 'verified_test', source: 'debug-api-test' },
        payload: { body: 'Debug API append smoke.' },
      }),
    });
    assert.equal(appendRes.status, 200);
    const appendJson = await appendRes.json();
    assert.equal(appendJson.ok, true);
    assert.equal(appendJson.boardWriteback.event.task_id, 'debug-api-board-writeback');

    const events = await readEvents(eventsPath);
    assert.equal(events.length, 1);
    assert.equal(events[0].actor, 'DebugApiTest');
    assert.equal(events[0].payload.body, 'Debug API append smoke.');
  } finally {
    if (handle) await handle.close();
    if (typeof previousRoot === 'string') process.env.HAPA_OVERWATCH_KANBAN_ROOT = previousRoot;
    else delete process.env.HAPA_OVERWATCH_KANBAN_ROOT;
    await rm(root, { recursive: true, force: true });
  }
});

test('Debug API redacts secret-like response fields and large payloads', () => {
  const hugeBase64 = 'A'.repeat(900);
  const redacted = redactDebugApiValue({
    openaiApiKey: 'sk-abcdefghijklmnopqrstuvwxyz1234567890',
    nested: {
      firebaseConfig: '{"apiKey":"AIzaabcdefghijklmnopqrstuvwxyz1234"}',
      image: `data:image/png;base64,${hugeBase64}`,
      authHeader: 'Bearer abcdefghijklmnopqrstuvwxyz1234567890',
    },
  });

  assert.equal(redacted.openaiApiKey, '[redacted]');
  assert.equal(redacted.nested.firebaseConfig, '[redacted]');
  assert.equal(redacted.nested.image, 'data:[redacted-base64]');
  assert.equal(redacted.nested.authHeader, 'Bearer [redacted]');
});

test('Debug API generic IPC invoke is token-gated and allowlisted', async () => {
  let handle;
  try {
    handle = await startHapaDebugApi({
      getMainWindow: () => null,
      token: 'debug-security-token',
      port: 0,
    });

    const headers = { Authorization: 'Bearer debug-security-token', 'Content-Type': 'application/json' };
    const denied = await fetch(`${handle.baseUrl}/v1/ipc/invoke`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ method: 'saveAdminSettings', args: [{ openaiApiKey: 'sk-test' }] }),
    });
    assert.equal(denied.status, 400);
    const deniedJson = await denied.json();
    assert.equal(deniedJson.error, 'method_not_allowed');
    assert.ok(deniedJson.allowedMethods.includes('getSystemStats'));
    assert.ok(!deniedJson.allowedMethods.includes('saveAdminSettings'));

    const allowed = await fetch(`${handle.baseUrl}/v1/ipc/invoke`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ method: 'getSystemStats' }),
    });
    assert.equal(allowed.status, 200);
    const allowedJson = await allowed.json();
    assert.equal(allowedJson.ok, true);
    assert.equal(allowedJson.ipcInvoke.error, 'main_window_unavailable');
  } finally {
    if (handle) await handle.close();
  }
});
