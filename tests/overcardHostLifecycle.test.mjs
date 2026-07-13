import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  ensureLocalOvercardHost,
  migrateDevProtoOvercardData,
} from '../electron/overcard-host.ts';

test('Dev Proto preserves its private host ledger before using canonical shared storage', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hapa-overcard-migration-'));
  const userDataPath = join(root, 'user-data');
  const legacyDataRoot = join(userDataPath, 'overcard');
  const dataRoot = join(root, 'shared-overcard');
  t.after(() => rm(root, { recursive: true, force: true }));

  await mkdir(legacyDataRoot, { recursive: true });
  await writeFile(join(legacyDataRoot, 'overcard-events.ndjson'), '', 'utf8');

  const migrated = await migrateDevProtoOvercardData({ userDataPath, dataRoot });
  assert.equal(migrated.status, 'migrated');
  assert.equal(await readFile(join(legacyDataRoot, 'overcard-events.ndjson'), 'utf8'), '');
  assert.equal(await readFile(join(dataRoot, 'overcard-events.ndjson'), 'utf8'), '');

  const repeated = await migrateDevProtoOvercardData({ userDataPath, dataRoot });
  assert.equal(repeated.status, 'already-migrated');
});

test('Dev Proto delegates launch-order-safe CORS and host reuse to the canonical supervisor', async (t) => {
  const dataRoot = await mkdtemp(join(tmpdir(), 'hapa-overcard-host-'));
  t.after(() => rm(dataRoot, { recursive: true, force: true }));

  const handle = await ensureLocalOvercardHost({
    dataRoot,
    rendererOrigin: 'http://127.0.0.1:5173',
    baseUrl: 'http://127.0.0.1:0',
  });
  t.after(() => handle.close());

  assert.equal(handle.mode, 'embedded');
  const devProtoResponse = await fetch(`${handle.baseUrl}/snapshot`, {
    headers: { origin: 'http://127.0.0.1:5173' },
  });
  assert.equal(devProtoResponse.status, 200);
  assert.equal(devProtoResponse.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173');

  const reused = await ensureLocalOvercardHost({
    dataRoot,
    rendererOrigin: 'http://127.0.0.1:51991',
    baseUrl: handle.baseUrl,
  });
  assert.equal(reused.mode, 'external');

  const lateConsumerResponse = await fetch(`${handle.baseUrl}/snapshot`, {
    headers: { origin: 'http://127.0.0.1:51991' },
  });
  assert.equal(lateConsumerResponse.status, 200);
  assert.equal(lateConsumerResponse.headers.get('access-control-allow-origin'), 'http://127.0.0.1:51991');
});

test('Dev Proto packaged renderer facade receives a protected opaque-origin credential', async (t) => {
  const dataRoot = await mkdtemp(join(tmpdir(), 'hapa-overcard-packaged-host-'));
  t.after(() => rm(dataRoot, { recursive: true, force: true }));

  const handle = await ensureLocalOvercardHost({
    dataRoot,
    rendererOrigin: 'null',
    baseUrl: 'http://127.0.0.1:0',
  });
  t.after(() => handle.close());
  assert.ok(handle.opaqueRendererCredential);

  const denied = await fetch(`${handle.baseUrl}/snapshot`, { headers: { origin: 'null' } });
  assert.equal(denied.status, 401);
  const accepted = await fetch(`${handle.baseUrl}/snapshot`, {
    headers: { origin: 'null', authorization: `Bearer ${handle.opaqueRendererCredential}` },
  });
  assert.equal(accepted.status, 200);
});

test('Dev Proto host facade contains no private server or repository implementation', async () => {
  const source = await readFile(new URL('../electron/overcard-host.ts', import.meta.url), 'utf8');
  const main = await readFile(new URL('../electron/main.ts', import.meta.url), 'utf8');
  assert.match(source, /ensureCanonicalOvercardHost/);
  assert.match(source, /migrateLegacyOvercardDataRoot/);
  assert.doesNotMatch(source, /startOvercardServer|FileOvercardRepository|probeOvercardHost/);
  assert.ok(main.indexOf('await migrateDevProtoOvercardData') < main.indexOf('await ensureLocalOvercardHost'));
  assert.match(main, /status === 'target-in-use'[\s\S]*Host startup is paused/);
});

test('Dev Proto refuses to auto-host Overcard on a non-loopback address', async () => {
  await assert.rejects(
    ensureLocalOvercardHost({ dataRoot: tmpdir(), baseUrl: 'http://192.0.2.10:8794' }),
    /loopback/i,
  );
});
