import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

import {
  deriveP2PNodeAvailability,
  digestP2PValue,
  getP2PSignableValue,
  negotiateP2PCapabilities,
  P2P_V2_CAPABILITIES,
  P2P_V2_PRESENCE_SCHEMA,
  P2P_V2_PROTOCOL_VERSION,
  P2P_V2_TRANSFER_SCHEMA,
  stableP2PJson,
  validateP2PNodePresence,
  type P2PAdvertisedLibrary,
  type P2PNodeAvailability,
  type P2PNodePresenceEnvelope,
  type P2PNodeTrustState,
  type P2PTransportProfile,
} from './p2p-v2-protocol.ts';
import Protomux from 'protomux';
import * as compactEncoding from 'compact-encoding';
import { type CapabilityEnvelope } from '@hapa/overcard/core';
import { LOCAL_FORMATION_NODE_CAPABILITIES } from './formation-capabilities.ts';

export const P2P_NODE_IDENTITY_SCHEMA = 'hapa.p2p.node-identity.v2';
export const P2P_NODE_DIRECTORY_SCHEMA = 'hapa.p2p.node-directory.v2';
export const P2P_NODE_PRESENCE_PROTOCOL = 'hapa-p2p-presence-v2';

export type P2PNodeIdentity = {
  schema: typeof P2P_NODE_IDENTITY_SCHEMA;
  nodeId: string;
  displayName: string;
  signingPublicKey: string;
  signingPrivateKey: string;
  createdAt: string;
};

export type P2PPublicNodeIdentity = Omit<P2PNodeIdentity, 'signingPrivateKey'>;

export type P2PNodeDirectoryRecord = {
  nodeId: string;
  displayName: string;
  signingPublicKey: string;
  trust: P2PNodeTrustState;
  availability: P2PNodeAvailability;
  compatible: boolean;
  protocolVersion: string;
  capabilities: string[];
  overcardCapabilities?: CapabilityEnvelope;
  sharedCapabilities: string[];
  missingRequiredCapabilities: string[];
  supportedTransferSchemas: string[];
  advertisedLibraries: P2PAdvertisedLibrary[];
  transportProfiles: P2PTransportProfile[];
  transportPublicKeys: string[];
  firstSeenAt: string;
  lastSeenAt: string;
  presenceIssuedAt: string;
  presenceExpiresAt: string;
  lastError?: string;
};

type P2PNodeDirectoryFile = {
  schema: typeof P2P_NODE_DIRECTORY_SCHEMA;
  updatedAt: string;
  records: P2PNodeDirectoryRecord[];
};

export type P2PNodeDirectorySnapshot = {
  localNode: P2PPublicNodeIdentity;
  identityReady: true;
  directoryRecordCount: number;
  nodes: P2PNodeDirectoryRecord[];
};

export type P2PPresenceChannel = {
  channel: ProtomuxChannelHandle;
  refresh: (presence: P2PNodePresenceEnvelope) => void;
  close: () => void;
};

type ProtomuxMessageHandle = {
  send: (value: string) => void;
};

type ProtomuxChannelHandle = {
  addMessage: (options: { encoding: unknown; onmessage: (value: string) => void | Promise<void> }) => ProtomuxMessageHandle;
  open: (handshake: string) => void;
  close: () => void;
};

const base64Url = (value: Buffer): string => value.toString('base64url');
const fromBase64Url = (value: string): Buffer => Buffer.from(value, 'base64url');

const atomicWriteJson = async (filePath: string, value: unknown, mode = 0o600): Promise<void> => {
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode });
  await fs.chmod(tempPath, mode).catch(() => undefined);
  await fs.rename(tempPath, filePath);
  await fs.chmod(filePath, mode).catch(() => undefined);
};

const readJsonIfExists = async (filePath: string): Promise<unknown | null> => {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch (error: unknown) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code === 'ENOENT') return null;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid P2P v2 runtime JSON at ${filePath}: ${message}`);
  }
};

const publicKeyObject = (encoded: string): KeyObject => createPublicKey({ key: fromBase64Url(encoded), format: 'der', type: 'spki' });
const privateKeyObject = (encoded: string): KeyObject => createPrivateKey({ key: fromBase64Url(encoded), format: 'der', type: 'pkcs8' });

export const deriveP2PNodeId = (signingPublicKey: string): string =>
  `node-${digestP2PValue({ signingPublicKey }).slice(0, 32)}`;

const publicFromPrivate = (signingPrivateKey: string): string => {
  const publicKey = createPublicKey(privateKeyObject(signingPrivateKey));
  return base64Url(publicKey.export({ format: 'der', type: 'spki' }) as Buffer);
};

const validateIdentity = (value: unknown): P2PNodeIdentity => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('P2P node identity must be an object');
  const identity = value as Partial<P2PNodeIdentity>;
  if (identity.schema !== P2P_NODE_IDENTITY_SCHEMA) throw new Error('Unsupported P2P node identity schema');
  if (!identity.signingPublicKey || !identity.signingPrivateKey || !identity.nodeId || !identity.displayName || !identity.createdAt) {
    throw new Error('P2P node identity is incomplete');
  }
  const derivedPublicKey = publicFromPrivate(identity.signingPrivateKey);
  if (derivedPublicKey !== identity.signingPublicKey) throw new Error('P2P node identity keypair mismatch');
  if (deriveP2PNodeId(identity.signingPublicKey) !== identity.nodeId) throw new Error('P2P node identity nodeId mismatch');
  return identity as P2PNodeIdentity;
};

export async function loadOrCreateP2PNodeIdentity(
  runtimeDir: string,
  options: { displayName?: string; now?: () => Date } = {},
): Promise<P2PNodeIdentity> {
  const identityPath = path.join(path.resolve(runtimeDir), 'identity.json');
  const existing = await readJsonIfExists(identityPath);
  if (existing) return validateIdentity(existing);

  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const signingPublicKey = base64Url(publicKey.export({ format: 'der', type: 'spki' }) as Buffer);
  const signingPrivateKey = base64Url(privateKey.export({ format: 'der', type: 'pkcs8' }) as Buffer);
  const nodeId = deriveP2PNodeId(signingPublicKey);
  const displayName = String(options.displayName || '').trim().slice(0, 120) || `Hapa Node ${nodeId.slice(-8)}`;
  const identity: P2PNodeIdentity = {
    schema: P2P_NODE_IDENTITY_SCHEMA,
    nodeId,
    displayName,
    signingPublicKey,
    signingPrivateKey,
    createdAt: (options.now?.() || new Date()).toISOString(),
  };
  await atomicWriteJson(identityPath, identity, 0o600);
  return identity;
}

export const publicP2PNodeIdentity = (identity: P2PNodeIdentity): P2PPublicNodeIdentity => ({
  schema: identity.schema,
  nodeId: identity.nodeId,
  displayName: identity.displayName,
  signingPublicKey: identity.signingPublicKey,
  createdAt: identity.createdAt,
});

export function signP2PValue(value: Record<string, unknown>, identity: P2PNodeIdentity): string {
  const payload = Buffer.from(stableP2PJson(value), 'utf8');
  return cryptoSign(null, payload, privateKeyObject(identity.signingPrivateKey)).toString('base64url');
}

export function verifyP2PValueSignature(value: Record<string, unknown>, signature: string, signingPublicKey: string): boolean {
  try {
    return cryptoVerify(
      null,
      Buffer.from(stableP2PJson(value), 'utf8'),
      publicKeyObject(signingPublicKey),
      fromBase64Url(signature),
    );
  } catch {
    return false;
  }
}

export function createSignedP2PNodePresence(
  identity: P2PNodeIdentity,
  options: {
    now?: Date;
    lifetimeMs?: number;
    capabilities?: string[];
    overcardCapabilities?: CapabilityEnvelope;
    supportedTransferSchemas?: string[];
    advertisedLibraries?: P2PAdvertisedLibrary[];
    transportProfiles?: P2PTransportProfile[];
  } = {},
): P2PNodePresenceEnvelope {
  const now = options.now || new Date();
  const unsigned: Omit<P2PNodePresenceEnvelope, 'signature'> = {
    schema: P2P_V2_PRESENCE_SCHEMA,
    protocolVersion: P2P_V2_PROTOCOL_VERSION,
    nodeId: identity.nodeId,
    displayName: identity.displayName,
    signingPublicKey: identity.signingPublicKey,
    capabilities: options.capabilities || [...P2P_V2_CAPABILITIES],
    overcardCapabilities: options.overcardCapabilities ?? LOCAL_FORMATION_NODE_CAPABILITIES,
    supportedTransferSchemas: options.supportedTransferSchemas || [P2P_V2_TRANSFER_SCHEMA],
    advertisedLibraries: options.advertisedLibraries || [],
    transportProfiles: options.transportProfiles || ['dht'],
    issuedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + (options.lifetimeMs ?? 10 * 60 * 1000)).toISOString(),
    nonce: randomBytes(24).toString('base64url'),
  };
  return { ...unsigned, signature: signP2PValue(unsigned, identity) };
}

export function verifySignedP2PNodePresence(
  presence: unknown,
  options: { nowMs?: number } = {},
): { ok: boolean; presence?: P2PNodePresenceEnvelope; errors: string[] } {
  const validation = validateP2PNodePresence(presence, options);
  if (!validation.ok || !validation.value) return validation;
  const errors: string[] = [];
  if (deriveP2PNodeId(validation.value.signingPublicKey) !== validation.value.nodeId) errors.push('presence_node_id_key_mismatch');
  if (!verifyP2PValueSignature(
    getP2PSignableValue(validation.value as unknown as Record<string, unknown>),
    validation.value.signature,
    validation.value.signingPublicKey,
  )) errors.push('presence_signature_invalid');
  return { ok: errors.length === 0, presence: errors.length === 0 ? validation.value : undefined, errors };
}

export class P2PNodeDirectory {
  readonly runtimeDir: string;
  readonly identityPath: string;
  readonly directoryPath: string;
  private identity: P2PNodeIdentity | null = null;
  private records = new Map<string, P2PNodeDirectoryRecord>();
  private readonly now: () => Date;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(runtimeDir: string, options: { now?: () => Date } = {}) {
    this.runtimeDir = path.resolve(runtimeDir);
    this.identityPath = path.join(this.runtimeDir, 'identity.json');
    this.directoryPath = path.join(this.runtimeDir, 'directory.json');
    this.now = options.now || (() => new Date());
  }

  async init(options: { displayName?: string } = {}): Promise<this> {
    this.identity = await loadOrCreateP2PNodeIdentity(this.runtimeDir, { displayName: options.displayName, now: this.now });
    const directory = await readJsonIfExists(this.directoryPath);
    if (directory) {
      if (!directory || typeof directory !== 'object' || Array.isArray(directory)) throw new Error('P2P node directory must be an object');
      const parsed = directory as Partial<P2PNodeDirectoryFile>;
      if (parsed.schema !== P2P_NODE_DIRECTORY_SCHEMA || !Array.isArray(parsed.records)) throw new Error('Unsupported P2P node directory schema');
      for (const record of parsed.records) {
        if (record?.nodeId && record.nodeId !== this.identity.nodeId) this.records.set(record.nodeId, record);
      }
    }
    return this;
  }

  getIdentity(): P2PNodeIdentity {
    if (!this.identity) throw new Error('P2P node directory is not initialized');
    return this.identity;
  }

  createPresence(options: Parameters<typeof createSignedP2PNodePresence>[1] = {}): P2PNodePresenceEnvelope {
    return createSignedP2PNodePresence(this.getIdentity(), options);
  }

  async ingestPresence(
    input: unknown,
    options: { observedTransportPublicKey?: string; nowMs?: number } = {},
  ): Promise<P2PNodeDirectoryRecord> {
    const verified = verifySignedP2PNodePresence(input, { nowMs: options.nowMs ?? this.now().getTime() });
    if (!verified.ok || !verified.presence) throw new Error(`Invalid P2P node presence: ${verified.errors.join(', ')}`);
    const presence = verified.presence;
    if (presence.nodeId === this.getIdentity().nodeId) throw new Error('Refusing remote presence with local node identity');
    const existing = this.records.get(presence.nodeId);
    if (existing && existing.signingPublicKey !== presence.signingPublicKey) throw new Error('P2P node identity key changed; explicit re-trust is required');
    const negotiation = negotiateP2PCapabilities(P2P_V2_CAPABILITIES, presence);
    const at = this.now().toISOString();
    const transportPublicKeys = Array.from(new Set([
      ...(existing?.transportPublicKeys || []),
      ...(options.observedTransportPublicKey ? [options.observedTransportPublicKey.toLowerCase()] : []),
    ])).slice(-8);
    const trust = existing?.trust === 'trusted' || existing?.trust === 'blocked' ? existing.trust : 'unknown';
    const record: P2PNodeDirectoryRecord = {
      nodeId: presence.nodeId,
      displayName: presence.displayName,
      signingPublicKey: presence.signingPublicKey,
      trust,
      availability: deriveP2PNodeAvailability({ trust, compatible: negotiation.compatible, lastSeenAt: at, nowMs: this.now().getTime() }),
      compatible: negotiation.compatible,
      protocolVersion: presence.protocolVersion,
      capabilities: [...presence.capabilities],
      overcardCapabilities: presence.overcardCapabilities,
      sharedCapabilities: negotiation.shared,
      missingRequiredCapabilities: negotiation.missingRequired,
      supportedTransferSchemas: [...presence.supportedTransferSchemas],
      advertisedLibraries: [...presence.advertisedLibraries],
      transportProfiles: [...presence.transportProfiles],
      transportPublicKeys,
      firstSeenAt: existing?.firstSeenAt || at,
      lastSeenAt: at,
      presenceIssuedAt: presence.issuedAt,
      presenceExpiresAt: presence.expiresAt,
    };
    this.records.set(record.nodeId, record);
    await this.persist();
    return this.snapshotRecord(record);
  }

  async setTrust(nodeId: string, trust: Exclude<P2PNodeTrustState, 'self'>): Promise<P2PNodeDirectoryRecord> {
    if (nodeId === this.getIdentity().nodeId) throw new Error('Local node trust cannot be changed');
    if (!['trusted', 'unknown', 'blocked'].includes(trust)) throw new Error('Invalid P2P node trust state');
    const record = this.records.get(nodeId);
    if (!record) throw new Error(`Unknown P2P node: ${nodeId}`);
    record.trust = trust;
    record.availability = deriveP2PNodeAvailability({ trust, compatible: record.compatible, lastSeenAt: record.lastSeenAt, nowMs: this.now().getTime() });
    await this.persist();
    return this.snapshotRecord(record);
  }

  async markTransportDisconnected(transportPublicKey: string): Promise<void> {
    const normalized = String(transportPublicKey || '').toLowerCase();
    if (!normalized) return;
    for (const record of this.records.values()) {
      if (!record.transportPublicKeys.includes(normalized)) continue;
      record.availability = record.trust === 'blocked' ? 'blocked' : record.compatible ? 'stale' : 'incompatible';
    }
    await this.persist();
  }

  get(nodeId: string): P2PNodeDirectoryRecord | null {
    const record = this.records.get(nodeId);
    return record ? this.snapshotRecord(record) : null;
  }

  list(): P2PNodeDirectoryRecord[] {
    return Array.from(this.records.values())
      .map((record) => this.snapshotRecord(record))
      .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt) || a.displayName.localeCompare(b.displayName));
  }

  snapshot(): P2PNodeDirectorySnapshot {
    const nodes = this.list();
    return {
      localNode: publicP2PNodeIdentity(this.getIdentity()),
      identityReady: true,
      directoryRecordCount: nodes.length,
      nodes,
    };
  }

  private snapshotRecord(record: P2PNodeDirectoryRecord): P2PNodeDirectoryRecord {
    const availability = deriveP2PNodeAvailability({
      trust: record.trust,
      compatible: record.compatible,
      lastSeenAt: record.lastSeenAt,
      nowMs: this.now().getTime(),
    });
    return JSON.parse(JSON.stringify({ ...record, availability }));
  }

  private persist(): Promise<void> {
    const payload: P2PNodeDirectoryFile = {
      schema: P2P_NODE_DIRECTORY_SCHEMA,
      updatedAt: this.now().toISOString(),
      records: Array.from(this.records.values()),
    };
    this.writeQueue = this.writeQueue.then(() => atomicWriteJson(this.directoryPath, payload, 0o600));
    return this.writeQueue;
  }
}

export function attachP2PNodePresenceChannel(
  connection: unknown,
  options: {
    directory: P2PNodeDirectory;
    localPresence: P2PNodePresenceEnvelope;
    observedTransportPublicKey?: string;
    onPresence?: (record: P2PNodeDirectoryRecord) => void | Promise<void>;
    onError?: (error: Error) => void;
  },
): P2PPresenceChannel | null {
  const mux = Protomux.from(connection);
  const receive = async (raw: string) => {
    try {
      if (Buffer.byteLength(raw, 'utf8') > 256 * 1024) throw new Error('P2P presence envelope exceeds 256 KiB');
      const record = await options.directory.ingestPresence(JSON.parse(raw), {
        observedTransportPublicKey: options.observedTransportPublicKey,
      });
      await options.onPresence?.(record);
    } catch (error: unknown) {
      options.onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  };
  const channel = mux.createChannel({
    protocol: P2P_NODE_PRESENCE_PROTOCOL,
    handshake: compactEncoding.string,
    onopen: receive,
  });
  if (!channel) return null;
  const presenceMessage = channel.addMessage({ encoding: compactEncoding.string, onmessage: receive });
  channel.open(JSON.stringify(options.localPresence));
  return {
    channel,
    refresh: (presence) => presenceMessage.send(JSON.stringify(presence)),
    close: () => channel.close(),
  };
}
