import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  DEVPROTO_OVERCARD_STARTUP_SCHEMA,
  DevProtoOvercardStartupBlockedError,
  createDevProtoOvercardAdapter,
} from '../src/overcard/canonicalAdapter.ts';

const blockedStatus = {
  schema: DEVPROTO_OVERCARD_STARTUP_SCHEMA,
  allowed: false,
  state: 'migration-target-in-use',
  reason: 'Close the other Hapa app, then relaunch Dev Proto to preserve the legacy ledger.',
  baseUrl: null,
  migrationStatus: 'target-in-use',
};

const command = {
  schema: 'hapa.overcard-ui-command.v1',
  id: 'blocked-command',
  type: 'state.upsert',
  at: '2026-07-11T00:00:00.000Z',
  payload: { record: { kind: 'test', id: 'blocked', value: { safe: true } } },
};

test('migration-blocked adapter rejects reads and every write path without network or subscription', async (t) => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error('A blocked adapter must not reach fetch.');
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const adapter = createDevProtoOvercardAdapter({ startupGuard: blockedStatus });
  let patchCalls = 0;
  const unsubscribe = adapter.subscribe(() => { patchCalls += 1; });

  await assert.rejects(adapter.load(), (error) => {
    assert.ok(error instanceof DevProtoOvercardStartupBlockedError);
    assert.equal(error.code, 'overcard_startup_blocked');
    assert.match(error.message, /Close the other Hapa app[\s\S]*relaunch Dev Proto/);
    return true;
  });
  await assert.rejects(adapter.commit(command), { code: 'overcard_startup_blocked' });
  await assert.rejects(adapter.retryPending('pending:anything'), { code: 'overcard_startup_blocked' });
  unsubscribe();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(fetchCalls, 0);
  assert.equal(patchCalls, 0);
  assert.deepEqual(adapter.pendingCommands(), []);
});

test('successful migration outcomes leave the startup guard open for normal host reads', async (t) => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify({
      schema: 'hapa.overcard-host-snapshot.v1',
      revision: 0,
      lastHash: 'GENESIS',
      generatedAt: '2026-07-11T00:00:00.000Z',
      records: {},
      snapshotHash: 'fixture',
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  for (const migrationStatus of ['migrated', 'already-migrated', 'source-missing']) {
    const adapter = createDevProtoOvercardAdapter({
      startupGuard: {
        schema: DEVPROTO_OVERCARD_STARTUP_SCHEMA,
        allowed: true,
        state: 'ready',
        reason: null,
        baseUrl: 'http://127.0.0.1:8794',
        migrationStatus,
      },
    });
    const snapshot = await adapter.load();
    assert.equal(snapshot.status, 'ready');
  }
  assert.equal(fetchCalls, 3);
});

test('the packaged renderer credential is carried only as the adapter bearer token', async (t) => {
  const originalFetch = globalThis.fetch;
  let authorization = null;
  globalThis.fetch = async (_url, init = {}) => {
    authorization = new Headers(init.headers).get('authorization');
    return new Response(JSON.stringify({
      schema: 'hapa.overcard-host-snapshot.v1',
      revision: 0,
      lastHash: 'GENESIS',
      generatedAt: '2026-07-11T00:00:00.000Z',
      records: {},
      snapshotHash: 'fixture',
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const adapter = createDevProtoOvercardAdapter({
    token: 'opaque-renderer-fixture',
    startupGuard: {
      schema: DEVPROTO_OVERCARD_STARTUP_SCHEMA,
      allowed: true,
      state: 'ready',
      reason: null,
      baseUrl: 'http://127.0.0.1:8794',
    },
  });
  await adapter.load();
  assert.equal(authorization, 'Bearer opaque-renderer-fixture');
});

test('Electron startup status reaches the adapter before the provider can connect', async () => {
  const [main, preload, renderer, types] = await Promise.all([
    readFile(new URL('../electron/main.ts', import.meta.url), 'utf8'),
    readFile(new URL('../electron/preload.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/main.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/types.d.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(main, /ipcMain\.handle\('overcard:get-startup-status'/);
  assert.match(main, /state: 'migration-target-in-use'[\s\S]*allowed: false/);
  assert.match(main, /overcardHostHandle = await ensureLocalOvercardHost[\s\S]*allowed: true[\s\S]*state: 'ready'/);
  assert.match(preload, /overcardGetStartupStatus:[\s\S]*overcard:get-startup-status/);
  assert.match(preload, /overcardGetOpaqueRendererCredential:[\s\S]*overcard:get-opaque-renderer-credential/);
  assert.match(types, /overcardGetStartupStatus/);
  assert.match(types, /overcardGetOpaqueRendererCredential/);
  assert.match(main, /isTrustedPackagedOvercardRenderer[\s\S]*event\.sender\.id !== mainWindow\.webContents\.id[\s\S]*event\.senderFrame !== event\.sender\.mainFrame/);
  assert.match(main, /senderUrl\.protocol !== 'file:'[\s\S]*fileURLToPath\(senderUrl\)[\s\S]*expectedIndex/);
  assert.match(main, /overcard:get-opaque-renderer-credential[\s\S]*isTrustedPackagedOvercardRenderer\(event\)/);
  assert.doesNotMatch(main.match(/type OvercardRendererStartupStatus = \{[\s\S]*?\n\};/)?.[0] || '', /credential|token/i);
  assert.ok(renderer.indexOf('await startupStatusReader()') < renderer.indexOf('<OvercardProvider'));
  assert.ok(renderer.indexOf('await credentialReader()') < renderer.indexOf('<OvercardProvider'));
});
