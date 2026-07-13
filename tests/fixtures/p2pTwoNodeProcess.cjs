const fs = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const crypto = require('node:crypto');

const HypercoreModule = require('hypercore');
const Hypercore = HypercoreModule.default || HypercoreModule;
const SecretStreamModule = require('@hyperswarm/secret-stream');
const SecretStream = SecretStreamModule.default || SecretStreamModule;
const HyperswarmModule = require('hyperswarm');
const Hyperswarm = HyperswarmModule.default || HyperswarmModule;
const { P2PNodeDirectory } = require('../../dist-electron/p2p-node-directory.js');
const { P2PTransferJobService, P2PTransferJobStore } = require('../../dist-electron/p2p-transfer-jobs.js');

const root = path.resolve(process.env.P2P_FIXTURE_ROOT || '.');
const role = String(process.env.P2P_FIXTURE_ROLE || 'node');
const cores = new Map();
const receivedCores = new Map();
const evidence = new Set();
const imports = new Map();
const quarantinedIds = new Set();
const sockets = new Set();
const noiseStreams = new Set();
let server = null;
let swarm = null;
let directory = null;
let identity = null;
let remoteRecord = null;
let service = null;
let cancelCount = 0;

// Publicly committed TEST-ONLY identities make node IDs and signatures reproducible.
// They are never used outside temporary fixtures and must never be accepted by production trust stores.
const TEST_IDENTITIES = {
  sender: { schema: 'hapa.p2p.node-identity.v2', nodeId: 'node-3e8c5f18afc1ace0f936004e562a0255', displayName: 'P2P Test sender', signingPublicKey: 'MCowBQYDK2VwAyEAUYFyJayBUppQTHQAxOIgTXWwL9dKBtw3o-fsF0hhjmI', signingPrivateKey: 'MC4CAQAwBQYDK2VwBCIEIBYwHRiFif5vUAbNnp7SqJ1_xj8HtvBXJ7y82bLwOjef', createdAt: '2026-01-01T00:00:00.000Z' },
  receiver: { schema: 'hapa.p2p.node-identity.v2', nodeId: 'node-b82fedb1f7f6e800ab7c83928d559528', displayName: 'P2P Test receiver', signingPublicKey: 'MCowBQYDK2VwAyEASG3m6V3N_C6RwYepk4m8EysLeFIgVeiS3xi26M94Tr0', signingPrivateKey: 'MC4CAQAwBQYDK2VwBCIEIFZxF9PmZT9VRC1fcLPDJpdreyAuFYxwJJtyDgZiDrmZ', createdAt: '2026-01-01T00:00:00.000Z' },
};

const safeName = (value) => String(value || '').replace(/[^a-z0-9._-]+/gi, '-').slice(0, 120);
const digestBlocks = async (core) => {
  const hash = crypto.createHash('sha256');
  for (let index = 0; index < core.length; index += 1) hash.update(await core.get(index));
  return hash.digest('hex');
};

const buildService = () => {
  const directoryView = { get: (nodeId) => remoteRecord?.nodeId === nodeId ? remoteRecord : undefined };
  service = new P2PTransferJobService({
    identity,
    directory: directoryView,
    store: new P2PTransferJobStore(path.join(root, 'transfer-jobs')),
    runtime: {
      hasImportEvidence: async (manifestDigest, item) => evidence.has(`${manifestDigest}:${item.id}:${item.coreName}`),
      importItem: async (manifest, item) => {
        imports.set(item.id, (imports.get(item.id) || 0) + 1);
        if (quarantinedIds.has(item.id)) {
          return { status: 'quarantined', coreName: `${item.coreName}-remote-${item.coreKey.slice(0, 12)}`, reason: 'core_name_key_conflict' };
        }
        const core = receivedCores.get(item.coreName);
        if (!core) throw new Error(`core_not_prepared:${item.coreName}`);
        if ((core.contiguousLength || 0) < (item.contentLength || 0)) throw new Error(`core_incomplete:${item.coreName}`);
        evidence.add(`${manifest.digest}:${item.id}:${item.coreName}`);
        return { status: 'accepted', coreName: item.coreName };
      },
      cancelItem: async () => { cancelCount += 1; },
    },
  });
};

const init = async () => {
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const identityDir = path.join(root, 'identity');
  await fs.mkdir(identityDir, { recursive: true, mode: 0o700 });
  const fixtureIdentity = role === 'sender' ? TEST_IDENTITIES.sender : TEST_IDENTITIES.receiver;
  await fs.writeFile(path.join(identityDir, 'identity.json'), `${JSON.stringify(fixtureIdentity, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  directory = await new P2PNodeDirectory(identityDir).init({ displayName: `${role}-${process.pid}` });
  identity = directory.getIdentity();
  buildService();
  return { pid: process.pid, identity: { nodeId: identity.nodeId, displayName: identity.displayName, signingPublicKey: identity.signingPublicKey } };
};

const configurePeer = async ({ peer, trust = 'trusted', compatible = true }) => {
  remoteRecord = {
    nodeId: peer.nodeId,
    displayName: peer.displayName,
    signingPublicKey: peer.signingPublicKey,
    trust,
    compatible,
  };
  buildService();
  return { nodeId: peer.nodeId, trust, compatible };
};

const createCore = async (name, blocks) => {
  const core = new Hypercore(path.join(root, 'cores', safeName(name)));
  await core.ready();
  if (core.length === 0) await core.append(blocks.map((value) => Buffer.from(value)));
  cores.set(name, core);
  return core;
};

const createDataset = async ({ prefix = 'proof' } = {}) => {
  const specs = [
    { type: 'card', id: `${prefix}-card-root`, coreName: `${prefix}-card-root`, blocks: [JSON.stringify({ id: `${prefix}-card-root`, title: 'Root card' }), JSON.stringify({ revision: 2 })] },
    { type: 'card', id: `${prefix}-card-child`, coreName: `${prefix}-card-child`, blocks: [JSON.stringify({ id: `${prefix}-card-child`, parentId: `${prefix}-card-root` })] },
    { type: 'set', id: `${prefix}-nested-set`, coreName: `${prefix}-nested-set`, blocks: [JSON.stringify({ setId: `${prefix}-nested-set`, members: [`${prefix}-card-root`, `${prefix}-card-child`] })] },
    { type: 'library', id: `${prefix}-library`, coreName: `${prefix}-library`, blocks: Array.from({ length: 192 }, (_, index) => JSON.stringify({ sequence: index, cardId: index % 2 ? `${prefix}-card-child` : `${prefix}-card-root`, pad: 'x'.repeat(1024) })) },
  ];
  const items = [];
  const parity = {};
  for (const spec of specs) {
    const core = await createCore(spec.coreName, spec.blocks);
    const key = core.key.toString('hex');
    items.push({
      type: spec.type,
      id: spec.id,
      coreName: spec.coreName,
      coreKey: key,
      coreDiscoveryKey: core.discoveryKey.toString('hex'),
      contentLength: core.length,
      contentByteLength: core.byteLength,
      indexEntry: { cardId: spec.id, coreName: spec.coreName, coreKey: key, relationship: spec.type === 'set' ? 'nested-set' : undefined },
    });
    parity[spec.coreName] = { length: core.length, byteLength: core.byteLength, digest: await digestBlocks(core) };
  }
  return {
    payload: { items, setRecords: [{ setId: `${prefix}-nested-set`, members: [`${prefix}-card-root`, `${prefix}-card-child`] }] },
    parity,
  };
};

const createManifest = async ({ recipientNodeId, payload }) => service.createOutboundManifest(recipientNodeId, payload, { includeSetMembers: true, appendIndexEntries: true });

const serve = async ({ host = '0.0.0.0' } = {}) => {
  if (server) return server.address();
  server = net.createServer((socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    const noise = new SecretStream(true, socket);
    noiseStreams.add(noise);
    noise.once('close', () => noiseStreams.delete(noise));
    for (const core of cores.values()) core.replicate(noise);
  });
  await new Promise((resolve, reject) => server.listen(0, host, resolve).once('error', reject));
  return server.address();
};

const prepareReceived = async (items) => {
  for (const item of items) {
    if (receivedCores.has(item.coreName)) continue;
    const core = new Hypercore(path.join(root, 'received', safeName(item.coreName)), Buffer.from(item.coreKey, 'hex'));
    await core.ready();
    receivedCores.set(item.coreName, core);
  }
};

const connectNoise = async (host, port) => {
  const socket = net.connect({ host, port });
  sockets.add(socket);
  socket.once('close', () => sockets.delete(socket));
  await new Promise((resolve, reject) => socket.once('connect', resolve).once('error', reject));
  const noise = new SecretStream(false, socket);
  noiseStreams.add(noise);
  noise.once('close', () => noiseStreams.delete(noise));
  await noise.opened;
  for (const core of receivedCores.values()) core.replicate(noise);
  return noise;
};

const downloadRanges = async (items, partial) => {
  const ranges = [];
  for (const item of items) {
    const core = receivedCores.get(item.coreName);
    const end = partial ? Math.min(item.contentLength || 0, 32) : item.contentLength;
    ranges.push(core.download({ start: 0, end }));
  }
  await Promise.all(ranges.map((range) => range.done()));
  return Object.fromEntries(items.map((item) => [item.coreName, receivedCores.get(item.coreName).contiguousLength]));
};

const syncDirect = async ({ items, host, port, partialFirst = true }) => {
  await prepareReceived(items);
  let partial = {};
  if (partialFirst) {
    const first = await connectNoise(host, port);
    partial = await downloadRanges(items, true);
    first.destroy();
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  const second = await connectNoise(host, port);
  const lengths = await downloadRanges(items, false);
  second.destroy();
  const parity = {};
  for (const item of items) {
    const core = receivedCores.get(item.coreName);
    parity[item.coreName] = { length: core.length, byteLength: core.byteLength, digest: await digestBlocks(core) };
  }
  return { partial, lengths, parity };
};

const startSwarm = async ({ topicHex, items, receiver = false }) => {
  if (receiver) await prepareReceived(items);
  swarm = new Hyperswarm({ maxPeers: 8 });
  swarm.on('connection', (connection) => {
    if (receiver) {
      for (const item of items) {
        const core = receivedCores.get(item.coreName);
        core.replicate(connection);
        core.download({ start: 0, end: item.contentLength }).done().catch(() => undefined);
      }
    } else {
      for (const core of cores.values()) core.replicate(connection);
    }
  });
  swarm.join(Buffer.from(topicHex, 'hex'), { client: true, server: true });
  await swarm.flush();
  return { topicHex, publicKey: swarm.keyPair.publicKey.toString('hex') };
};

const waitSwarmSync = async ({ items, timeoutMs = 20_000 }) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const complete = items.every((item) => (receivedCores.get(item.coreName)?.contiguousLength || 0) >= item.contentLength);
    if (complete) {
      return { ok: true, connections: swarm?.connections?.size || 0, lengths: Object.fromEntries(items.map((item) => [item.coreName, receivedCores.get(item.coreName).contiguousLength])) };
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { ok: false, connections: swarm?.connections?.size || 0, connecting: swarm?.connecting || 0, error: 'external_dht_sync_timeout' };
};

const receiveManifest = async ({ manifest }) => service.receiveManifest(manifest);
const acceptAcknowledgement = async ({ acknowledgement, receipts }) => service.acceptAcknowledgement(acknowledgement, receipts);

const cleanup = async () => {
  if (swarm) await swarm.destroy().catch(() => undefined);
  swarm = null;
  for (const noise of [...noiseStreams]) noise.destroy();
  for (const socket of [...sockets]) socket.destroy();
  if (server) await new Promise((resolve) => server.close(resolve));
  server = null;
  for (const core of [...cores.values(), ...receivedCores.values()]) await core.close().catch(() => undefined);
  cores.clear();
  receivedCores.clear();
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { openCores: cores.size + receivedCores.size, sockets: sockets.size, noiseStreams: noiseStreams.size, server: !!server, swarm: !!swarm };
};

const handlers = {
  init,
  configurePeer,
  createDataset,
  createManifest,
  serve,
  syncDirect,
  startSwarm,
  waitSwarmSync,
  receiveManifest,
  acceptAcknowledgement,
  setConflicts: async ({ ids }) => { quarantinedIds.clear(); for (const id of ids || []) quarantinedIds.add(id); return [...quarantinedIds]; },
  setPeerPolicy: async ({ trust, compatible }) => { remoteRecord = { ...remoteRecord, trust: trust ?? remoteRecord.trust, compatible: compatible ?? remoteRecord.compatible }; return remoteRecord; },
  restartService: async () => { buildService(); return { restarted: true }; },
  cancelInbound: async ({ manifestId }) => service.cancelInbound(manifestId),
  runtimeStats: async () => ({ imports: Object.fromEntries(imports), evidence: evidence.size, cancelCount }),
  cleanup,
};

process.on('message', async (message) => {
  const { id, command, payload } = message || {};
  try {
    if (!handlers[command]) throw new Error(`unknown_command:${command}`);
    const result = await handlers[command](payload || {});
    process.send?.({ id, ok: true, result });
  } catch (error) {
    process.send?.({ id, ok: false, error: error?.message || String(error), stack: error?.stack });
  }
});
