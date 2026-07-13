import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const projectRoot = path.resolve('.');
execFileSync(path.join(projectRoot, 'node_modules', '.bin', 'tsc'), ['-p', 'electron/tsconfig.json'], { cwd: projectRoot, stdio: 'pipe' });
const fixture = path.join(projectRoot, 'tests', 'fixtures', 'p2pTwoNodeProcess.cjs');

const spawnNode = async (role, root) => {
  const child = fork(fixture, [], {
    cwd: projectRoot,
    env: { ...process.env, P2P_FIXTURE_ROLE: role, P2P_FIXTURE_ROOT: root },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let nextId = 1;
  const pending = new Map();
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += String(chunk); });
  child.on('message', (message) => {
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.ok) entry.resolve(message.result);
    else entry.reject(new Error(`${message.error}\n${message.stack || ''}`));
  });
  const call = (command, payload = {}, timeoutMs = 30_000) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${role}:${command} timed out; stderr=${stderr.slice(-2000)}`));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    child.send({ id, command, payload });
  });
  const initialized = await call('init');
  return { child, call, initialized, stderr: () => stderr };
};

const stopNode = async (node) => {
  if (!node) return;
  await node.call('cleanup').catch(() => undefined);
  node.child.disconnect();
  node.child.kill('SIGTERM');
  await new Promise((resolve) => node.child.once('exit', resolve));
};

const localLanAddress = async () => {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) if (entry.family === 'IPv4' && !entry.internal) return entry.address;
  }
  return null;
};

test('two isolated P2P v2 nodes move cards, nested set, and library with resume, policy, parity, and cleanup proof', { timeout: 90_000 }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'hapa-p2p-two-node-'));
  const sender = await spawnNode('sender', path.join(root, 'sender'));
  const receiver = await spawnNode('receiver-loopback', path.join(root, 'receiver-loopback'));
  let lanReceiver;
  let dhtReceiver;
  t.after(async () => {
    await Promise.all([stopNode(sender), stopNode(receiver), stopNode(lanReceiver), stopNode(dhtReceiver)]);
    await fs.rm(root, { recursive: true, force: true });
  });

  await sender.call('configurePeer', { peer: receiver.initialized.identity });
  await receiver.call('configurePeer', { peer: sender.initialized.identity });
  const dataset = await sender.call('createDataset', { prefix: 'loopback' });
  const outbound = await sender.call('createManifest', { recipientNodeId: receiver.initialized.identity.nodeId, payload: dataset.payload });
  const address = await sender.call('serve', { host: '0.0.0.0' });
  const sync = await receiver.call('syncDirect', { items: outbound.manifest.items, host: '127.0.0.1', port: address.port, partialFirst: true });
  assert.equal(Object.values(sync.partial).some((length) => length > 0), true);
  assert.equal(Object.entries(sync.partial).some(([name, length]) => length < dataset.parity[name].length), true);
  assert.deepEqual(sync.parity, dataset.parity);

  const received = await receiver.call('receiveManifest', { manifest: outbound.manifest });
  assert.equal(received.acknowledgement.status, 'complete');
  assert.deepEqual(received.acknowledgement.counts, { requested: 4, accepted: 4, duplicates: 0, quarantined: 0, rejected: 0 });
  const completed = await sender.call('acceptAcknowledgement', { acknowledgement: received.acknowledgement, receipts: received.receipts });
  assert.equal(completed.status, 'complete');
  assert.deepEqual(new Set(outbound.manifest.items.map((item) => item.type)), new Set(['card', 'set', 'library']));

  const retried = await receiver.call('receiveManifest', { manifest: outbound.manifest });
  await receiver.call('restartService');
  const restartedRetry = await receiver.call('receiveManifest', { manifest: outbound.manifest });
  assert.equal(retried.acknowledgement.receiptDigest, received.acknowledgement.receiptDigest);
  assert.equal(restartedRetry.acknowledgement.receiptDigest, received.acknowledgement.receiptDigest);
  const runtime = await receiver.call('runtimeStats');
  assert.deepEqual(Object.values(runtime.imports), [1, 1, 1, 1]);

  const conflictItem = { ...outbound.manifest.items.find((item) => item.type === 'set'), id: 'conflict-set-new' };
  const conflictOutbound = await sender.call('createManifest', { recipientNodeId: receiver.initialized.identity.nodeId, payload: { items: [conflictItem], setRecords: [] } });
  await receiver.call('setConflicts', { ids: ['conflict-set-new'] });
  const conflict = await receiver.call('receiveManifest', { manifest: conflictOutbound.manifest });
  assert.equal(conflict.acknowledgement.status, 'failed');
  assert.equal(conflict.receipts[0].status, 'quarantined');
  assert.match(conflict.receipts[0].coreName, /-remote-/);
  const cancelled = await receiver.call('cancelInbound', { manifestId: conflictOutbound.manifest.manifestId });
  assert.equal(cancelled.acknowledgement.status, 'cancelled');
  assert.equal((await receiver.call('runtimeStats')).cancelCount, 1);

  const policyItem = { ...outbound.manifest.items[0], id: 'policy-card-new' };
  const policyOutbound = await sender.call('createManifest', { recipientNodeId: receiver.initialized.identity.nodeId, payload: { items: [policyItem], setRecords: [] } });
  await receiver.call('setPeerPolicy', { trust: 'unknown', compatible: true });
  await assert.rejects(receiver.call('receiveManifest', { manifest: policyOutbound.manifest }), /untrusted/);
  await receiver.call('setPeerPolicy', { trust: 'trusted', compatible: false });
  await assert.rejects(receiver.call('receiveManifest', { manifest: policyOutbound.manifest }), /incompatible/);
  await receiver.call('setPeerPolicy', { trust: 'trusted', compatible: true });
  await assert.rejects(receiver.call('receiveManifest', { manifest: { ...policyOutbound.manifest, schema: 'hapa.p2p.transfer.v999' } }), /schema|digest|signature/i);

  const lanIp = await localLanAddress();
  assert.ok(lanIp, 'A non-loopback LAN interface is required for LAN-route proof');
  lanReceiver = await spawnNode('receiver-lan-interface', path.join(root, 'receiver-lan'));
  await sender.call('configurePeer', { peer: lanReceiver.initialized.identity });
  await lanReceiver.call('configurePeer', { peer: sender.initialized.identity });
  const lanOutbound = await sender.call('createManifest', { recipientNodeId: lanReceiver.initialized.identity.nodeId, payload: dataset.payload });
  const lanSync = await lanReceiver.call('syncDirect', { items: lanOutbound.manifest.items, host: lanIp, port: address.port, partialFirst: false });
  assert.deepEqual(lanSync.parity, dataset.parity);
  const lanReceived = await lanReceiver.call('receiveManifest', { manifest: lanOutbound.manifest });
  assert.equal(lanReceived.acknowledgement.status, 'complete');

  dhtReceiver = await spawnNode('receiver-external-dht', path.join(root, 'receiver-dht'));
  const topicHex = crypto.randomBytes(32).toString('hex');
  await dhtReceiver.call('startSwarm', { topicHex, items: outbound.manifest.items, receiver: true }, 30_000);
  await sender.call('startSwarm', { topicHex, items: outbound.manifest.items, receiver: false }, 30_000);
  const dht = await dhtReceiver.call('waitSwarmSync', { items: outbound.manifest.items, timeoutMs: 20_000 }, 25_000);
  assert.equal(dht.ok, true, JSON.stringify(dht));
  assert.ok(dht.connections > 0);

  const cleanupResults = await Promise.all([
    sender.call('cleanup'), receiver.call('cleanup'), lanReceiver.call('cleanup'), dhtReceiver.call('cleanup'),
  ]);
  for (const cleanup of cleanupResults) assert.deepEqual(cleanup, { openCores: 0, sockets: 0, noiseStreams: 0, server: false, swarm: false });
});
