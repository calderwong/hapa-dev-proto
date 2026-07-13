import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

const sourcePath = path.resolve('electron/p2p-observability.ts');
const source = await fs.readFile(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  fileName: sourcePath,
}).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', '__filename', '__dirname', compiled)(
  (specifier) => require(specifier), module, module.exports, sourcePath, path.dirname(sourcePath),
);
const { P2PObservabilityStore, redactP2PObservabilityValue } = module.exports;

test('observability events are sequenced, bounded, durable, and recoverable since a checkpoint', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-p2p-observe-'));
  const store = await new P2PObservabilityStore(directory, { historyLimit: 16 }).init();
  const pushed = [];
  const unsubscribe = store.subscribe((event) => pushed.push(event.sequence));
  for (let index = 0; index < 20; index += 1) {
    await store.record({ type: 'core.progress', coreName: 'cards', payload: { index } });
  }
  unsubscribe();
  const bounded = store.snapshot(18);
  assert.equal(bounded.checkpoint, 20);
  assert.equal(bounded.droppedBeforeSequence, 4);
  assert.deepEqual(bounded.events.map((event) => event.sequence), [19, 20]);
  assert.equal(pushed.length, 20);

  const restored = await new P2PObservabilityStore(directory, { historyLimit: 16 }).init();
  assert.equal(restored.snapshot().checkpoint, 20);
  assert.equal(restored.snapshot().events.length, 16);
});

test('observability strips secrets, raw content, and local paths', () => {
  const redacted = redactP2PObservabilityValue({
    token: 'abc', privateKey: 'def', content: 'card body', storagePath: '/Users/me/private',
    error: 'failed at /Users/me/private/file.json', safe: 'visible', nested: { password: 'nope' },
  });
  assert.equal(redacted.token, '[redacted]');
  assert.equal(redacted.privateKey, '[redacted]');
  assert.equal(redacted.content, '[redacted]');
  assert.equal(redacted.storagePath, '[redacted]');
  assert.equal(redacted.nested.password, '[redacted]');
  assert.equal(redacted.safe, 'visible');
  assert.equal(redacted.error.includes('/Users/'), false);
});

test('metric deltas, lag, reconnect counter resets, and unknown states remain truthful', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-p2p-metrics-'));
  const store = await new P2PObservabilityStore(directory).init();
  const unknown = store.sampleCore('cards', { at: 1_000, localLength: 2, syncing: true, peerCount: 1 });
  assert.equal(unknown.lag, null);
  assert.equal(unknown.syncState, 'syncing');

  const progress = store.sampleCore('cards', { at: 3_000, localLength: 5, remoteLength: 8, bytesRead: 200, syncing: true, peerCount: 1 });
  assert.equal(progress.lag, 3);
  assert.equal(progress.readBytesPerSecond, 100);
  assert.equal(progress.syncState, 'syncing');
  assert.equal(progress.lastProgressAt, new Date(3_000).toISOString());

  const synced = store.sampleCore('cards', { at: 5_000, localLength: 8, remoteLength: 8, bytesRead: 300, peerCount: 1 });
  assert.equal(synced.syncState, 'synced');
  assert.equal(synced.lag, 0);

  store.samplePeer('peer-a', { at: 1_000, bytesRead: 500, bytesWritten: 100 });
  const reset = store.samplePeer('peer-a', { at: 2_000, bytesRead: 10, bytesWritten: 2 });
  assert.equal(reset.readBytesPerSecond, 0);
  assert.equal(reset.writeBytesPerSecond, 0);
});
