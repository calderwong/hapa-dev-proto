import assert from 'node:assert/strict';
import test from 'node:test';

import {
  importP2PSelectionWithDeps,
  P2P_TRANSFER_SCHEMA,
  validateP2PTransferPayload,
} from '../electron/p2p-transfer-policy.ts';

const keyA = 'a'.repeat(64);
const keyB = 'b'.repeat(64);
const discoveryA = '1'.repeat(64);

const makePayload = (items, setRecords = []) => ({
  schema: P2P_TRANSFER_SCHEMA,
  createdAt: '2026-06-28T00:00:00.000Z',
  source: {
    storageDir: '/tmp/source-storage',
    peerCount: 0,
  },
  items,
  setRecords,
  summary: {
    cards: items.filter((item) => item.type === 'card').length,
    sets: items.filter((item) => item.type === 'set').length,
    libraries: items.filter((item) => item.type === 'library').length,
    missingKeys: [],
  },
});

const makeCardItem = (overrides = {}) => ({
  type: 'card',
  id: 'card-a',
  coreName: 'card-a',
  coreKey: keyA,
  coreDiscoveryKey: discoveryA,
  indexEntry: {
    type: 'card-index',
    cardId: 'card-a',
    coreName: 'card-a',
    name: 'Card A',
  },
  ...overrides,
});

const createFakeDeps = () => {
  const calls = {
    createCore: [],
    appendToCore: [],
    openCoreByKey: [],
    startSyncCoreByKey: [],
    stopSyncCore: [],
  };

  const deps = {
    async createCore(name) {
      calls.createCore.push(name);
      return { key: keyA, discoveryKey: discoveryA, length: 0 };
    },
    async appendToCore(name, data) {
      calls.appendToCore.push({ name, data });
      return { length: calls.appendToCore.length };
    },
    async openCoreByKey(name, keyHex, options) {
      calls.openCoreByKey.push({ name, keyHex, options });
      return { key: keyHex, discoveryKey: discoveryA, length: 0 };
    },
    async startSyncCoreByKey(name, keyHex) {
      calls.startSyncCoreByKey.push({ name, keyHex });
      return { key: keyHex, discoveryKey: discoveryA, length: 0, syncing: true };
    },
    async stopSyncCore(name) {
      calls.stopSyncCore.push(name);
      return { stopped: true };
    },
    now: () => '2026-06-28T00:00:00.000Z',
  };

  return { calls, deps };
};

test('P2P transfer validation rejects malformed payloads and item keys', () => {
  assert.deepEqual(validateP2PTransferPayload(null), {
    ok: false,
    errors: [{ id: 'payload', error: 'payload_must_be_object' }],
    itemCount: 0,
  });

  const invalid = validateP2PTransferPayload(makePayload([
    makeCardItem({ type: 'not-real', coreKey: 'not-hex', coreDiscoveryKey: 'also-not-hex' }),
  ]));

  assert.equal(invalid.ok, false);
  assert.equal(invalid.itemCount, 1);
  assert.deepEqual(
    invalid.errors.map((error) => error.error).sort(),
    ['invalid_core_key', 'invalid_discovery_key', 'invalid_item_type'],
  );
});

test('P2P import suppresses duplicate items and appends one imported index entry', async () => {
  const { calls, deps } = createFakeDeps();
  const item = makeCardItem();
  const result = await importP2PSelectionWithDeps(makePayload([
    item,
    { ...item },
    makeCardItem({ id: 'bad-card', coreName: 'bad-card', coreKey: '' }),
  ]), {
    appendIndexEntries: true,
    startSync: false,
  }, deps);

  assert.equal(result.ok, false);
  assert.equal(result.imported.length, 1);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].error, 'invalid_core_key');
  assert.equal(result.skippedDuplicates.length, 1);
  assert.equal(result.summary.skippedDuplicates, 1);
  assert.equal(calls.openCoreByKey.length, 1);
  assert.equal(calls.startSyncCoreByKey.length, 0);
  assert.equal(calls.appendToCore.length, 1);

  const appended = JSON.parse(calls.appendToCore[0].data);
  assert.equal(calls.appendToCore[0].name, 'card-library');
  assert.equal(appended.cardId, 'card-a');
  assert.equal(appended.importedAt, '2026-06-28T00:00:00.000Z');
});

test('P2P import cancellation stops syncs started before cancellation', async () => {
  const { calls, deps } = createFakeDeps();
  const controller = new AbortController();
  const progress = [];

  const result = await importP2PSelectionWithDeps(makePayload([
    makeCardItem(),
    makeCardItem({ id: 'card-b', coreName: 'card-b', coreKey: keyB }),
  ]), {
    appendIndexEntries: false,
    startSync: true,
    signal: controller.signal,
    onProgress: (event) => {
      progress.push(event.phase);
      if (event.phase === 'imported') controller.abort();
    },
  }, deps);

  assert.equal(result.ok, false);
  assert.equal(result.cancelled, true);
  assert.equal(result.imported.length, 1);
  assert.deepEqual(result.cleanup.stoppedSyncCores, ['card-a']);
  assert.deepEqual(calls.stopSyncCore, ['card-a']);
  assert.deepEqual(calls.startSyncCoreByKey.map((call) => call.name), ['card-a']);
  assert.equal(result.summary.stoppedSyncCores, 1);
  assert.equal(progress.includes('cancelled'), true);
  assert.equal(progress.includes('cleanup'), true);
});
