import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import SecretStream from '@hyperswarm/secret-stream';

import {
  createSignedP2PNodePresence,
  loadOrCreateP2PNodeIdentity,
  P2PNodeDirectory,
} from '../electron/p2p-node-directory.ts';
import {
  attachP2PTransferJobChannel,
  P2PTransferJobService,
  P2PTransferJobStore,
  sanitizeP2PTransferMetadata,
} from '../electron/p2p-transfer-jobs.ts';

const now = new Date('2026-07-09T20:00:00.000Z');
const key = 'a'.repeat(64);
const tempDir = async (name) => mkdtemp(path.join(os.tmpdir(), `${name}-`));

const makePair = async () => {
  const rootA = await tempDir('hapa-transfer-a');
  const rootB = await tempDir('hapa-transfer-b');
  const directoryA = await new P2PNodeDirectory(path.join(rootA, 'identity'), { now: () => now }).init({ displayName: 'Sender' });
  const directoryB = await new P2PNodeDirectory(path.join(rootB, 'identity'), { now: () => now }).init({ displayName: 'Receiver' });
  await directoryA.ingestPresence(createSignedP2PNodePresence(directoryB.getIdentity(), { now }), { nowMs: now.getTime() });
  await directoryB.ingestPresence(createSignedP2PNodePresence(directoryA.getIdentity(), { now }), { nowMs: now.getTime() });
  await directoryA.setTrust(directoryB.getIdentity().nodeId, 'trusted');
  await directoryB.setTrust(directoryA.getIdentity().nodeId, 'trusted');
  const evidence = new Set();
  const calls = [];
  const runtime = {
    async hasImportEvidence(digest, item) {
      return evidence.has(`${digest}:${item.id}`);
    },
    async importItem(manifest, item) {
      calls.push(item.id);
      evidence.add(`${manifest.digest}:${item.id}`);
      return { status: 'accepted', coreName: item.coreName };
    },
    async cancelItem(_manifest, item) {
      calls.push(`cancel:${item.id}`);
    },
  };
  const serviceA = new P2PTransferJobService({
    identity: directoryA.getIdentity(), directory: directoryA, store: new P2PTransferJobStore(path.join(rootA, 'jobs')), runtime, now: () => now,
  });
  const serviceB = new P2PTransferJobService({
    identity: directoryB.getIdentity(), directory: directoryB, store: new P2PTransferJobStore(path.join(rootB, 'jobs')), runtime, now: () => now,
  });
  return { rootA, rootB, directoryA, directoryB, serviceA, serviceB, runtime, evidence, calls };
};

const payload = () => ({
  items: [
    { type: 'card', id: 'card-001', coreName: 'card-001', coreKey: key, contentLength: 1, indexEntry: { name: 'Card', localPath: '/private/card', apiToken: 'secret' } },
    { type: 'set', id: 'set-001', coreName: 'set-001', coreKey: 'b'.repeat(64), contentLength: 2, indexEntry: { name: 'Set' } },
    { type: 'library', id: 'library-main', coreName: 'card-library', coreKey: 'c'.repeat(64), contentLength: 3 },
  ],
  setRecords: [{ setId: 'set-001', cardIds: ['card-001'], storageDir: '/private/store' }],
});

test('metadata sanitizer removes secret-like and machine-local fields', () => {
  assert.deepEqual(sanitizeP2PTransferMetadata({ name: 'Card', apiToken: 'secret', localPath: '/tmp/x', nested: { password: 'x', ok: true } }), {
    name: 'Card',
    nested: { ok: true },
  });
});

test('trusted nodes complete signed addressed jobs with durable item receipts', async () => {
  const pair = await makePair();
  const outbound = await pair.serviceA.createOutboundManifest(pair.directoryB.getIdentity().nodeId, payload());
  assert.equal(outbound.manifest.recipientNodeId, pair.directoryB.getIdentity().nodeId);
  assert.equal(outbound.manifest.items[0].metadata.localPath, undefined);
  assert.equal(outbound.manifest.items[0].metadata.apiToken, undefined);

  const received = await pair.serviceB.receiveManifest(outbound.manifest);
  assert.equal(received.acknowledgement.status, 'complete');
  assert.equal(received.receipts.length, 3);
  assert.deepEqual(received.receipts.map((receipt) => receipt.status), ['accepted', 'accepted', 'accepted']);
  assert.deepEqual(pair.calls, ['card-001', 'set-001', 'library-main']);

  const accepted = await pair.serviceA.acceptAcknowledgement(received.acknowledgement, received.receipts);
  assert.equal(accepted.status, 'complete');
  assert.equal(accepted.receipts.length, 3);
});

test('receiver retry and service restart are idempotent and do not import twice', async () => {
  const pair = await makePair();
  const outbound = await pair.serviceA.createOutboundManifest(pair.directoryB.getIdentity().nodeId, payload());
  const first = await pair.serviceB.receiveManifest(outbound.manifest);
  const second = await pair.serviceB.receiveManifest(outbound.manifest);
  assert.equal(second.acknowledgement.receiptDigest, first.acknowledgement.receiptDigest);
  assert.deepEqual(pair.calls, ['card-001', 'set-001', 'library-main']);

  const restarted = new P2PTransferJobService({
    identity: pair.directoryB.getIdentity(),
    directory: pair.directoryB,
    store: new P2PTransferJobStore(path.join(pair.rootB, 'jobs')),
    runtime: pair.runtime,
    now: () => now,
  });
  const third = await restarted.receiveManifest(outbound.manifest);
  assert.equal(third.acknowledgement.status, 'complete');
  assert.deepEqual(pair.calls, ['card-001', 'set-001', 'library-main']);
});

test('receiver rejects wrong destinations, tampering, and untrusted senders before import', async () => {
  const pair = await makePair();
  const outbound = await pair.serviceA.createOutboundManifest(pair.directoryB.getIdentity().nodeId, payload());
  await assert.rejects(() => pair.serviceB.receiveManifest({ ...outbound.manifest, recipientNodeId: pair.directoryA.getIdentity().nodeId }), /wrong_recipient|digest_mismatch/);
  await assert.rejects(() => pair.serviceB.receiveManifest({ ...outbound.manifest, signature: 'x'.repeat(86) }), /invalid signature/);
  await pair.directoryB.setTrust(pair.directoryA.getIdentity().nodeId, 'unknown');
  await assert.rejects(() => pair.serviceB.receiveManifest(outbound.manifest), /untrusted/);
  assert.deepEqual(pair.calls, []);
});

test('quarantine produces partial acknowledgement and cancellation is durable', async () => {
  const pair = await makePair();
  const quarantineRuntime = {
    ...pair.runtime,
    async importItem(manifest, item) {
      if (item.id === 'set-001') return { status: 'quarantined', coreName: `${item.coreName}-remote`, reason: 'core_name_key_conflict' };
      return pair.runtime.importItem(manifest, item);
    },
  };
  const receiver = new P2PTransferJobService({
    identity: pair.directoryB.getIdentity(), directory: pair.directoryB, store: new P2PTransferJobStore(path.join(pair.rootB, 'quarantine-jobs')), runtime: quarantineRuntime, now: () => now,
  });
  const outbound = await pair.serviceA.createOutboundManifest(pair.directoryB.getIdentity().nodeId, payload());
  const result = await receiver.receiveManifest(outbound.manifest);
  assert.equal(result.acknowledgement.status, 'partial');
  assert.equal(result.acknowledgement.counts.quarantined, 1);

  const cancelled = await receiver.cancelInbound(outbound.manifest.manifestId);
  assert.equal(cancelled.job.status, 'cancelled');
  assert.equal(cancelled.acknowledgement.status, 'cancelled');
  assert.equal(pair.calls.some((call) => call === 'cancel:card-001'), true);
});

test('Protomux transfer channel sends a manifest and returns signed receipt evidence', async (t) => {
  const pair = await makePair();
  const streamA = new SecretStream(true);
  const streamB = new SecretStream(false);
  streamA.rawStream.pipe(streamB.rawStream).pipe(streamA.rawStream);
  t.after(() => {
    streamA.destroy();
    streamB.destroy();
  });
  await Promise.all([streamA.opened, streamB.opened]);
  const completed = Promise.withResolvers();
  const errors = [];
  const channelA = attachP2PTransferJobChannel(streamA, {
    service: pair.serviceA,
    localNodeId: pair.directoryA.getIdentity().nodeId,
    expectedRemoteNodeId: pair.directoryB.getIdentity().nodeId,
    onJob: (job) => {
      if (job.direction === 'outbound' && job.status === 'complete') completed.resolve(job);
    },
    onError: (error) => { errors.push(error); completed.reject(error); },
  });
  const channelB = attachP2PTransferJobChannel(streamB, {
    service: pair.serviceB,
    localNodeId: pair.directoryB.getIdentity().nodeId,
    expectedRemoteNodeId: pair.directoryA.getIdentity().nodeId,
    onError: (error) => { errors.push(error); completed.reject(error); },
  });
  t.after(() => {
    channelA?.close();
    channelB?.close();
  });
  const outbound = await pair.serviceA.createOutboundManifest(pair.directoryB.getIdentity().nodeId, payload());
  channelA.sendManifest(outbound.manifest);
  const finalJob = await completed.promise;
  assert.equal(finalJob.status, 'complete');
  assert.equal(finalJob.receipts.length, 3);
  assert.equal(errors.length, 0);
});
