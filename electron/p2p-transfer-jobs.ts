import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

import {
  P2P_V2_ACK_SCHEMA,
  P2P_V2_PROTOCOL_VERSION,
  P2P_V2_RECEIPT_SCHEMA,
  P2P_V2_TRANSFER_SCHEMA,
  computeP2PManifestDigest,
  digestP2PValue,
  getP2PSignableValue,
  validateP2PTransferAcknowledgement,
  validateP2PTransferManifest,
  validateP2PTransferReceipt,
  type P2PAckStatus,
  type P2PReceiptStatus,
  type P2PTransferAcknowledgement,
  type P2PTransferManifest,
  type P2PTransferManifestItem,
  type P2PTransferReceipt,
} from './p2p-v2-protocol.ts';
import {
  P2PNodeDirectory,
  signP2PValue,
  verifyP2PValueSignature,
  type P2PNodeIdentity,
} from './p2p-node-directory.ts';
import Protomux from 'protomux';
import * as compactEncoding from 'compact-encoding';

export const P2P_TRANSFER_JOB_SCHEMA = 'hapa.p2p.transfer-job.v2';
export const P2P_TRANSFER_JOB_PROTOCOL = 'hapa-p2p-transfer-jobs-v2';

export type P2PTransferJobStatus =
  | 'created'
  | 'staged'
  | 'transferring'
  | 'acknowledged'
  | 'partial'
  | 'complete'
  | 'cancelled'
  | 'failed';

export type P2PTransferJobRecord = {
  schema: typeof P2P_TRANSFER_JOB_SCHEMA;
  direction: 'outbound' | 'inbound';
  manifest: P2PTransferManifest;
  status: P2PTransferJobStatus;
  receipts: P2PTransferReceipt[];
  acknowledgement?: P2PTransferAcknowledgement;
  createdAt: string;
  updatedAt: string;
  lastError?: string;
};

export type P2PLegacyTransferItem = {
  type: 'card' | 'set' | 'library' | 'formation' | 'deck';
  id: string;
  coreName: string;
  coreKey: string;
  coreDiscoveryKey?: string;
  contentLength?: number;
  contentByteLength?: number;
  indexEntry?: Record<string, unknown>;
};

export type P2PLegacyTransferPayload = {
  items: P2PLegacyTransferItem[];
  setRecords?: unknown[];
};

export type P2PTransferImportResult = {
  status: Extract<P2PReceiptStatus, 'accepted' | 'duplicate' | 'quarantined'>;
  coreName: string;
  reason?: string;
};

export type P2PTransferJobRuntime = {
  hasImportEvidence: (manifestDigest: string, item: P2PTransferManifestItem) => Promise<boolean>;
  importItem: (manifest: P2PTransferManifest, item: P2PTransferManifestItem) => Promise<P2PTransferImportResult>;
  cancelItem?: (manifest: P2PTransferManifest, item: P2PTransferManifestItem) => Promise<void>;
};

export type P2PTransferReceiveResult = {
  job: P2PTransferJobRecord;
  acknowledgement: P2PTransferAcknowledgement;
  receipts: P2PTransferReceipt[];
};

export type P2PTransferJobChannel = {
  remoteNodeId?: string;
  sendManifest: (manifest: P2PTransferManifest) => void;
  sendCancel: (manifestId: string) => void;
  close: () => void;
};

type P2PTransferWireMessage =
  | { kind: 'manifest'; manifest: P2PTransferManifest }
  | { kind: 'result'; acknowledgement: P2PTransferAcknowledgement; receipts: P2PTransferReceipt[] }
  | { kind: 'cancel'; manifestId: string };

const safeFileId = (value: string): string => {
  if (!/^[a-z0-9][a-z0-9._:-]{0,199}$/i.test(value)) throw new Error('Unsafe P2P transfer job id');
  return value;
};

const errorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);

const atomicWriteJson = async (filePath: string, value: unknown): Promise<void> => {
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  await fs.chmod(temp, 0o600).catch(() => undefined);
  await fs.rename(temp, filePath);
  await fs.chmod(filePath, 0o600).catch(() => undefined);
};

const readJsonIfExists = async (filePath: string): Promise<unknown | null> => {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch (error: unknown) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (code === 'ENOENT') return null;
    throw new Error(`Invalid P2P transfer job at ${filePath}: ${errorMessage(error)}`);
  }
};

const sanitizeMetadataValue = (value: unknown, depth = 0): unknown => {
  if (depth > 6) return '[truncated]';
  if (Array.isArray(value)) return value.slice(0, 500).map((item) => sanitizeMetadataValue(item, depth + 1));
  if (!value || typeof value !== 'object') {
    if (typeof value === 'string') return value.slice(0, 8_192);
    return value;
  }
  const sanitized: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (/(secret|password|token|private.?key|credential|storage.?dir|absolute.?path|local.?path)/i.test(key)) continue;
    sanitized[key] = sanitizeMetadataValue(child, depth + 1);
  }
  return sanitized;
};

export const sanitizeP2PTransferMetadata = (value: unknown): Record<string, unknown> => {
  const sanitized = sanitizeMetadataValue(value);
  return sanitized && typeof sanitized === 'object' && !Array.isArray(sanitized)
    ? sanitized as Record<string, unknown>
    : {};
};

const signEnvelope = <T extends Record<string, unknown>>(value: T, identity: P2PNodeIdentity): T & { signature: string } => ({
  ...value,
  signature: signP2PValue(value, identity),
});

const verifyEnvelope = (
  value: Record<string, unknown> & { signature?: unknown },
  signingPublicKey: string,
): boolean => typeof value.signature === 'string' && verifyP2PValueSignature(
  getP2PSignableValue(value),
  value.signature,
  signingPublicKey,
);

const receiptIdentity = (receipt: P2PTransferReceipt): string => `${receipt.itemId}:${receipt.coreName}`;
const terminalReceipt = (receipt: P2PTransferReceipt): boolean => receipt.status !== 'staged';

export class P2PTransferJobStore {
  readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  jobPath(direction: 'outbound' | 'inbound', manifestId: string): string {
    return path.join(this.rootDir, direction, `${safeFileId(manifestId)}.json`);
  }

  async get(direction: 'outbound' | 'inbound', manifestId: string): Promise<P2PTransferJobRecord | null> {
    const value = await readJsonIfExists(this.jobPath(direction, manifestId));
    if (!value) return null;
    const job = value as Partial<P2PTransferJobRecord>;
    if (job.schema !== P2P_TRANSFER_JOB_SCHEMA || job.direction !== direction || job.manifest?.manifestId !== manifestId || !Array.isArray(job.receipts)) {
      throw new Error(`Invalid P2P ${direction} transfer job: ${manifestId}`);
    }
    return job as P2PTransferJobRecord;
  }

  async save(job: P2PTransferJobRecord): Promise<void> {
    await atomicWriteJson(this.jobPath(job.direction, job.manifest.manifestId), job);
  }

  async list(direction?: 'outbound' | 'inbound'): Promise<P2PTransferJobRecord[]> {
    const directions = direction ? [direction] : ['outbound', 'inbound'] as const;
    const jobs: P2PTransferJobRecord[] = [];
    for (const current of directions) {
      const dir = path.join(this.rootDir, current);
      let names: string[] = [];
      try {
        names = await fs.readdir(dir);
      } catch (error: unknown) {
        const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
        if (code !== 'ENOENT') throw error;
      }
      for (const name of names.filter((candidate) => candidate.endsWith('.json'))) {
        const job = await this.get(current, name.slice(0, -5));
        if (job) jobs.push(job);
      }
    }
    return jobs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}

export class P2PTransferJobService {
  private readonly identity: P2PNodeIdentity;
  private readonly directory: P2PNodeDirectory;
  private readonly store: P2PTransferJobStore;
  private readonly runtime: P2PTransferJobRuntime;
  private readonly now: () => Date;

  constructor(options: {
    identity: P2PNodeIdentity;
    directory: P2PNodeDirectory;
    store: P2PTransferJobStore;
    runtime: P2PTransferJobRuntime;
    now?: () => Date;
  }) {
    this.identity = options.identity;
    this.directory = options.directory;
    this.store = options.store;
    this.runtime = options.runtime;
    this.now = options.now || (() => new Date());
  }

  async createOutboundManifest(
    recipientNodeId: string,
    payload: P2PLegacyTransferPayload,
    options: { lifetimeMs?: number; includeSetMembers?: boolean; appendIndexEntries?: boolean } = {},
  ): Promise<P2PTransferJobRecord> {
    const recipient = this.directory.get(recipientNodeId);
    if (!recipient) throw new Error(`Unknown P2P destination node: ${recipientNodeId}`);
    if (recipient.trust !== 'trusted') throw new Error(`P2P destination node is not trusted: ${recipientNodeId}`);
    if (!recipient.compatible) throw new Error(`P2P destination node is incompatible: ${recipientNodeId}`);
    const now = this.now();
    const items: P2PTransferManifestItem[] = (payload.items || []).map((item) => ({
      type: item.type,
      id: item.id,
      coreName: item.coreName,
      coreKey: item.coreKey.toLowerCase(),
      coreDiscoveryKey: item.coreDiscoveryKey?.toLowerCase(),
      contentLength: item.contentLength,
      contentByteLength: item.contentByteLength,
      metadata: sanitizeP2PTransferMetadata(item.indexEntry),
    }));
    const manifestId = `transfer-${now.getTime().toString(36)}-${randomBytes(6).toString('hex')}`;
    const unsigned: Omit<P2PTransferManifest, 'digest' | 'signature'> = {
      schema: P2P_V2_TRANSFER_SCHEMA,
      protocolVersion: P2P_V2_PROTOCOL_VERSION,
      manifestId,
      senderNodeId: this.identity.nodeId,
      recipientNodeId,
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + (options.lifetimeMs ?? 60 * 60 * 1000)).toISOString(),
      items,
      setRecords: (payload.setRecords || []).map((record) => sanitizeMetadataValue(record)),
      options: {
        includeSetMembers: options.includeSetMembers !== false,
        appendIndexEntries: options.appendIndexEntries !== false,
      },
    };
    const digest = computeP2PManifestDigest(unsigned);
    const manifest = signEnvelope({ ...unsigned, digest }, this.identity) as unknown as P2PTransferManifest;
    const validation = validateP2PTransferManifest(manifest, { nowMs: now.getTime(), expectedRecipientNodeId: recipientNodeId });
    if (!validation.ok) throw new Error(`Cannot create P2P transfer manifest: ${validation.errors.join(', ')}`);
    const job: P2PTransferJobRecord = {
      schema: P2P_TRANSFER_JOB_SCHEMA,
      direction: 'outbound',
      manifest,
      status: 'created',
      receipts: [],
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    await this.store.save(job);
    return job;
  }

  async receiveManifest(manifest: P2PTransferManifest): Promise<P2PTransferReceiveResult> {
    const now = this.now();
    const validation = validateP2PTransferManifest(manifest, { nowMs: now.getTime(), expectedRecipientNodeId: this.identity.nodeId });
    if (!validation.ok) throw new Error(`Rejected P2P transfer manifest: ${validation.errors.join(', ')}`);
    const sender = this.directory.get(manifest.senderNodeId);
    if (!sender) throw new Error(`Rejected P2P transfer from unknown node: ${manifest.senderNodeId}`);
    if (sender.trust !== 'trusted') throw new Error(`Rejected P2P transfer from untrusted node: ${manifest.senderNodeId}`);
    if (!sender.compatible) throw new Error(`Rejected P2P transfer from incompatible node: ${manifest.senderNodeId}`);
    if (!verifyEnvelope(manifest as unknown as Record<string, unknown> & { signature: string }, sender.signingPublicKey)) {
      throw new Error('Rejected P2P transfer manifest with invalid signature');
    }

    let job = await this.store.get('inbound', manifest.manifestId);
    if (job && job.manifest.digest !== manifest.digest) throw new Error('P2P transfer manifest id collision with different digest');
    if (!job) {
      job = {
        schema: P2P_TRANSFER_JOB_SCHEMA,
        direction: 'inbound',
        manifest,
        status: 'staged',
        receipts: [],
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      };
      await this.store.save(job);
    }

    job.status = 'transferring';
    job.updatedAt = this.now().toISOString();
    await this.store.save(job);

    const receiptByItem = new Map(job.receipts.filter(terminalReceipt).map((receipt) => [receiptIdentity(receipt), receipt]));
    for (const item of manifest.items) {
      const identity = `${item.id}:${item.coreName}`;
      if (receiptByItem.has(identity)) continue;

      const staged = this.createReceipt(manifest, item, 'staged');
      job.receipts = [...job.receipts.filter((receipt) => receiptIdentity(receipt) !== identity), staged];
      job.updatedAt = this.now().toISOString();
      await this.store.save(job);

      let result: P2PTransferImportResult;
      try {
        if (await this.runtime.hasImportEvidence(manifest.digest, item)) {
          result = { status: 'duplicate', coreName: item.coreName, reason: 'durable_import_evidence_exists' };
        } else {
          result = await this.runtime.importItem(manifest, item);
        }
      } catch (error: unknown) {
        result = { status: 'quarantined', coreName: item.coreName, reason: errorMessage(error).slice(0, 500) };
      }
      const receipt = this.createReceipt(manifest, item, result.status, result.coreName, result.reason);
      receiptByItem.set(identity, receipt);
      job.receipts = [...job.receipts.filter((candidate) => receiptIdentity(candidate) !== identity), receipt];
      job.updatedAt = this.now().toISOString();
      await this.store.save(job);
    }

    const receipts = Array.from(receiptByItem.values()).sort((a, b) => a.sequence - b.sequence || a.itemId.localeCompare(b.itemId));
    const acknowledgement = this.createAcknowledgement(manifest, receipts);
    job.receipts = receipts;
    job.acknowledgement = acknowledgement;
    job.status = acknowledgement.status === 'complete' ? 'complete' : acknowledgement.status === 'partial' ? 'partial' : 'acknowledged';
    job.updatedAt = this.now().toISOString();
    await this.store.save(job);
    return { job, acknowledgement, receipts };
  }

  async acceptAcknowledgement(
    acknowledgement: P2PTransferAcknowledgement,
    receipts: P2PTransferReceipt[],
  ): Promise<P2PTransferJobRecord> {
    const validation = validateP2PTransferAcknowledgement(acknowledgement);
    if (!validation.ok) throw new Error(`Invalid P2P transfer acknowledgement: ${validation.errors.join(', ')}`);
    const job = await this.store.get('outbound', acknowledgement.manifestId);
    if (!job) throw new Error(`Unknown outbound P2P transfer: ${acknowledgement.manifestId}`);
    if (job.manifest.digest !== acknowledgement.manifestDigest) throw new Error('P2P acknowledgement manifest digest mismatch');
    if (job.manifest.recipientNodeId !== acknowledgement.receiverNodeId || this.identity.nodeId !== acknowledgement.senderNodeId) {
      throw new Error('P2P acknowledgement node binding mismatch');
    }
    const receiver = this.directory.get(acknowledgement.receiverNodeId);
    if (!receiver || receiver.trust !== 'trusted') throw new Error('P2P acknowledgement receiver is not trusted');
    if (!verifyEnvelope(acknowledgement as unknown as Record<string, unknown> & { signature: string }, receiver.signingPublicKey)) {
      throw new Error('P2P acknowledgement signature is invalid');
    }
    for (const receipt of receipts) {
      const receiptValidation = validateP2PTransferReceipt(receipt);
      if (!receiptValidation.ok) throw new Error(`Invalid P2P transfer receipt: ${receiptValidation.errors.join(', ')}`);
      if (receipt.manifestId !== job.manifest.manifestId || receipt.manifestDigest !== job.manifest.digest || receipt.receiverNodeId !== receiver.nodeId) {
        throw new Error('P2P transfer receipt binding mismatch');
      }
      if (!verifyEnvelope(receipt as unknown as Record<string, unknown> & { signature: string }, receiver.signingPublicKey)) {
        throw new Error('P2P transfer receipt signature is invalid');
      }
    }
    if (digestP2PValue(receipts) !== acknowledgement.receiptDigest) throw new Error('P2P acknowledgement receipt digest mismatch');
    const counts = this.countReceipts(receipts, job.manifest.items.length);
    if (JSON.stringify(counts) !== JSON.stringify(acknowledgement.counts)) throw new Error('P2P acknowledgement receipt counts mismatch');
    job.receipts = receipts;
    job.acknowledgement = acknowledgement;
    job.status = acknowledgement.status === 'complete'
      ? 'complete'
      : acknowledgement.status === 'partial'
        ? 'partial'
        : acknowledgement.status === 'cancelled'
          ? 'cancelled'
          : acknowledgement.status === 'failed'
            ? 'failed'
            : 'acknowledged';
    job.updatedAt = this.now().toISOString();
    await this.store.save(job);
    return job;
  }

  async cancelInbound(manifestId: string): Promise<P2PTransferReceiveResult> {
    const job = await this.store.get('inbound', manifestId);
    if (!job) throw new Error(`Unknown inbound P2P transfer: ${manifestId}`);
    for (const item of job.manifest.items) await this.runtime.cancelItem?.(job.manifest, item).catch(() => undefined);
    const acknowledgement = this.createAcknowledgement(job.manifest, job.receipts.filter(terminalReceipt), 'cancelled');
    job.status = 'cancelled';
    job.acknowledgement = acknowledgement;
    job.updatedAt = this.now().toISOString();
    await this.store.save(job);
    return { job, acknowledgement, receipts: job.receipts.filter(terminalReceipt) };
  }

  async getJob(direction: 'outbound' | 'inbound', manifestId: string) {
    return this.store.get(direction, manifestId);
  }

  async listJobs(direction?: 'outbound' | 'inbound') {
    return this.store.list(direction);
  }

  private createReceipt(
    manifest: P2PTransferManifest,
    item: P2PTransferManifestItem,
    status: P2PReceiptStatus,
    coreName = item.coreName,
    reason?: string,
  ): P2PTransferReceipt {
    const unsigned = {
      schema: P2P_V2_RECEIPT_SCHEMA,
      protocolVersion: P2P_V2_PROTOCOL_VERSION,
      manifestId: manifest.manifestId,
      manifestDigest: manifest.digest,
      receiverNodeId: this.identity.nodeId,
      itemId: item.id,
      coreName,
      status,
      reason,
      sequence: manifest.items.findIndex((candidate) => candidate.id === item.id && candidate.coreName === item.coreName),
      at: this.now().toISOString(),
    };
    return signEnvelope(unsigned, this.identity) as unknown as P2PTransferReceipt;
  }

  private createAcknowledgement(
    manifest: P2PTransferManifest,
    receipts: P2PTransferReceipt[],
    forcedStatus?: P2PAckStatus,
  ): P2PTransferAcknowledgement {
    const counts = this.countReceipts(receipts, manifest.items.length);
    const status: P2PAckStatus = forcedStatus || (
      counts.accepted + counts.duplicates === counts.requested
        ? 'complete'
        : counts.accepted + counts.duplicates > 0
          ? 'partial'
          : 'failed'
    );
    const unsigned = {
      schema: P2P_V2_ACK_SCHEMA,
      protocolVersion: P2P_V2_PROTOCOL_VERSION,
      manifestId: manifest.manifestId,
      manifestDigest: manifest.digest,
      senderNodeId: manifest.senderNodeId,
      receiverNodeId: this.identity.nodeId,
      status,
      counts,
      receiptDigest: digestP2PValue(receipts),
      at: this.now().toISOString(),
    };
    return signEnvelope(unsigned, this.identity) as unknown as P2PTransferAcknowledgement;
  }

  private countReceipts(receipts: P2PTransferReceipt[], requested: number) {
    return {
      requested,
      accepted: receipts.filter((receipt) => receipt.status === 'accepted').length,
      duplicates: receipts.filter((receipt) => receipt.status === 'duplicate').length,
      quarantined: receipts.filter((receipt) => receipt.status === 'quarantined').length,
      rejected: receipts.filter((receipt) => receipt.status === 'rejected').length,
    };
  }
}

export function attachP2PTransferJobChannel(
  connection: unknown,
  options: {
    service: P2PTransferJobService;
    localNodeId: string;
    expectedRemoteNodeId?: string;
    onJob?: (job: P2PTransferJobRecord) => void | Promise<void>;
    onError?: (error: Error) => void;
  },
): P2PTransferJobChannel | null {
  const mux = Protomux.from(connection);
  let remoteNodeId: string | undefined;
  const messageRef: { current?: { send: (value: string) => void } } = {};
  const send = (message: P2PTransferWireMessage) => {
    if (!messageRef.current) throw new Error('P2P transfer channel is not ready');
    messageRef.current.send(JSON.stringify(message));
  };
  const receive = async (raw: string) => {
    try {
      if (Buffer.byteLength(raw, 'utf8') > 3 * 1024 * 1024) throw new Error('P2P transfer control message exceeds 3 MiB');
      const message = JSON.parse(raw) as P2PTransferWireMessage;
      if (message.kind === 'manifest') {
        const result = await options.service.receiveManifest(message.manifest);
        await options.onJob?.(result.job);
        send({ kind: 'result', acknowledgement: result.acknowledgement, receipts: result.receipts });
      } else if (message.kind === 'result') {
        const job = await options.service.acceptAcknowledgement(message.acknowledgement, message.receipts);
        await options.onJob?.(job);
      } else if (message.kind === 'cancel') {
        const result = await options.service.cancelInbound(message.manifestId);
        await options.onJob?.(result.job);
        send({ kind: 'result', acknowledgement: result.acknowledgement, receipts: result.receipts });
      } else {
        throw new Error('Unsupported P2P transfer control message');
      }
    } catch (error: unknown) {
      options.onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  };
  const channel = mux.createChannel({
    protocol: P2P_TRANSFER_JOB_PROTOCOL,
    handshake: compactEncoding.string,
    onopen: (handshake: string) => {
      remoteNodeId = String(handshake || '').trim();
      if (options.expectedRemoteNodeId && remoteNodeId !== options.expectedRemoteNodeId) {
        throw new Error('P2P transfer channel remote node identity mismatch');
      }
    },
  });
  if (!channel) return null;
  messageRef.current = channel.addMessage({ encoding: compactEncoding.string, onmessage: receive });
  channel.open(options.localNodeId);
  return {
    get remoteNodeId() { return remoteNodeId; },
    sendManifest: (manifest) => send({ kind: 'manifest', manifest }),
    sendCancel: (manifestId) => send({ kind: 'cancel', manifestId }),
    close: () => channel.close(),
  };
}
