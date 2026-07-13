import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import SecretStream from '@hyperswarm/secret-stream';
import { LOCAL_FORMATION_NODE_CAPABILITIES } from '../electron/formation-capabilities.ts';

import {
  attachP2PNodePresenceChannel,
  createSignedP2PNodePresence,
  deriveP2PNodeId,
  loadOrCreateP2PNodeIdentity,
  P2PNodeDirectory,
  publicP2PNodeIdentity,
  signP2PValue,
  verifyP2PValueSignature,
  verifySignedP2PNodePresence,
} from '../electron/p2p-node-directory.ts';

const at = new Date('2026-07-09T20:00:00.000Z');

const tempDir = async (name) => mkdtemp(path.join(os.tmpdir(), `${name}-`));

test('P2P node identity is stable, private on disk, and public snapshots exclude private key', async () => {
  const root = await tempDir('hapa-p2p-identity');
  const first = await loadOrCreateP2PNodeIdentity(root, { displayName: 'Blue Test Node', now: () => at });
  const second = await loadOrCreateP2PNodeIdentity(root, { displayName: 'Ignored Rename', now: () => new Date(at.getTime() + 1_000) });
  assert.equal(first.nodeId, second.nodeId);
  assert.equal(first.displayName, 'Blue Test Node');
  assert.equal(first.nodeId, deriveP2PNodeId(first.signingPublicKey));
  assert.equal('signingPrivateKey' in publicP2PNodeIdentity(first), false);
  const stored = JSON.parse(await readFile(path.join(root, 'identity.json'), 'utf8'));
  assert.equal(stored.nodeId, first.nodeId);
  if (process.platform !== 'win32') assert.equal((await stat(path.join(root, 'identity.json'))).mode & 0o777, 0o600);
});

test('Ed25519 signing verifies canonical values and rejects mutation', async () => {
  const root = await tempDir('hapa-p2p-sign');
  const identity = await loadOrCreateP2PNodeIdentity(root, { now: () => at });
  const payload = { z: 1, a: { name: 'card' } };
  const signature = signP2PValue(payload, identity);
  assert.equal(verifyP2PValueSignature({ a: { name: 'card' }, z: 1 }, signature, identity.signingPublicKey), true);
  assert.equal(verifyP2PValueSignature({ a: { name: 'changed' }, z: 1 }, signature, identity.signingPublicKey), false);
});

test('signed presence binds public key to node id and rejects tampering or expiry', async () => {
  const root = await tempDir('hapa-p2p-presence');
  const identity = await loadOrCreateP2PNodeIdentity(root, { displayName: 'Presence Node', now: () => at });
  const presence = createSignedP2PNodePresence(identity, {
    now: at,
    lifetimeMs: 10 * 60 * 1000,
    advertisedLibraries: [{ id: 'main', name: 'Main', coreName: 'card-library', coreKey: 'a'.repeat(64) }],
    transportProfiles: ['lan-only', 'dht'],
  });
  assert.deepEqual(presence.overcardCapabilities, LOCAL_FORMATION_NODE_CAPABILITIES);
  assert.equal(verifySignedP2PNodePresence(presence, { nowMs: at.getTime() }).ok, true);
  assert.equal(verifySignedP2PNodePresence({ ...presence, displayName: 'Spoofed' }, { nowMs: at.getTime() }).errors.includes('presence_signature_invalid'), true);
  assert.equal(verifySignedP2PNodePresence({ ...presence, nodeId: 'node-wrong' }, { nowMs: at.getTime() }).errors.includes('presence_node_id_key_mismatch'), true);
  assert.equal(verifySignedP2PNodePresence(presence, { nowMs: at.getTime() + 30 * 60 * 1000 }).errors.includes('presence_expired'), true);
});

test('directory persists unknown/trusted/blocked transitions without private keys', async () => {
  const rootA = await tempDir('hapa-p2p-directory-a');
  const rootB = await tempDir('hapa-p2p-directory-b');
  const directoryA = await new P2PNodeDirectory(rootA, { now: () => at }).init({ displayName: 'Receiver' });
  const identityB = await loadOrCreateP2PNodeIdentity(rootB, { displayName: 'Sender', now: () => at });
  const presenceB = createSignedP2PNodePresence(identityB, { now: at, transportProfiles: ['lan-only'] });

  const unknown = await directoryA.ingestPresence(presenceB, { observedTransportPublicKey: 'f'.repeat(64), nowMs: at.getTime() });
  assert.equal(unknown.trust, 'unknown');
  assert.equal(unknown.availability, 'online');
  assert.equal(unknown.compatible, true);
  assert.deepEqual(unknown.transportPublicKeys, ['f'.repeat(64)]);

  assert.equal((await directoryA.setTrust(identityB.nodeId, 'trusted')).trust, 'trusted');
  assert.equal((await directoryA.setTrust(identityB.nodeId, 'blocked')).availability, 'blocked');

  const reloaded = await new P2PNodeDirectory(rootA, { now: () => at }).init();
  assert.equal(reloaded.get(identityB.nodeId)?.trust, 'blocked');
  const disk = await readFile(path.join(rootA, 'directory.json'), 'utf8');
  assert.equal(disk.includes('signingPrivateKey'), false);
});

test('directory rejects identity key changes and incompatible presence is explicit', async () => {
  const receiverRoot = await tempDir('hapa-p2p-directory-receiver');
  const firstRoot = await tempDir('hapa-p2p-directory-first');
  const secondRoot = await tempDir('hapa-p2p-directory-second');
  let now = at;
  const directory = await new P2PNodeDirectory(receiverRoot, { now: () => now }).init();
  const first = await loadOrCreateP2PNodeIdentity(firstRoot, { now: () => at });
  const second = await loadOrCreateP2PNodeIdentity(secondRoot, { now: () => at });
  const firstPresence = createSignedP2PNodePresence(first, { now: at, capabilities: ['node-presence-v2'] });
  const record = await directory.ingestPresence(firstPresence, { nowMs: at.getTime() });
  assert.equal(record.compatible, false);
  assert.equal(record.availability, 'incompatible');

  const forged = createSignedP2PNodePresence(second, { now: at });
  const rebound = { ...forged, nodeId: first.nodeId };
  assert.equal(verifySignedP2PNodePresence(rebound, { nowMs: at.getTime() }).ok, false);

  now = new Date(at.getTime() + 10 * 60 * 1000);
  assert.equal(directory.get(first.nodeId)?.availability, 'incompatible');
});

test('Protomux presence channel negotiates signed node identity over a framed peer stream', async (t) => {
  const rootA = await tempDir('hapa-p2p-channel-a');
  const rootB = await tempDir('hapa-p2p-channel-b');
  const directoryA = await new P2PNodeDirectory(rootA, { now: () => at }).init({ displayName: 'Channel A' });
  const directoryB = await new P2PNodeDirectory(rootB, { now: () => at }).init({ displayName: 'Channel B' });
  const streamA = new SecretStream(true);
  const streamB = new SecretStream(false);
  streamA.rawStream.pipe(streamB.rawStream).pipe(streamA.rawStream);
  t.after(() => {
    streamA.destroy();
    streamB.destroy();
  });
  await Promise.all([streamA.opened, streamB.opened]);

  const receivedA = Promise.withResolvers();
  const receivedB = Promise.withResolvers();
  const channelA = attachP2PNodePresenceChannel(streamA, {
    directory: directoryA,
    localPresence: directoryA.createPresence({ now: at, transportProfiles: ['lan-only'] }),
    observedTransportPublicKey: streamA.remotePublicKey.toString('hex'),
    onPresence: receivedA.resolve,
    onError: receivedA.reject,
  });
  const channelB = attachP2PNodePresenceChannel(streamB, {
    directory: directoryB,
    localPresence: directoryB.createPresence({ now: at, transportProfiles: ['lan-only'] }),
    observedTransportPublicKey: streamB.remotePublicKey.toString('hex'),
    onPresence: receivedB.resolve,
    onError: receivedB.reject,
  });
  t.after(() => {
    channelA?.close();
    channelB?.close();
  });

  const [recordA, recordB] = await Promise.all([receivedA.promise, receivedB.promise]);
  assert.equal(recordA.nodeId, directoryB.getIdentity().nodeId);
  assert.equal(recordB.nodeId, directoryA.getIdentity().nodeId);
  assert.equal(recordA.compatible, true);
  assert.equal(recordB.compatible, true);
});
