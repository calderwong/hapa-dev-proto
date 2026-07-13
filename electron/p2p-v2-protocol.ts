import { createHash } from 'crypto';
import { SCHEMAS, validateCanonical, type CapabilityEnvelope } from '@hapa/overcard/core';

export const P2P_V2_PROTOCOL_VERSION = 'hapa.p2p.v2';
export const P2P_V2_PRESENCE_SCHEMA = 'hapa.p2p.presence.v2';
export const P2P_V2_TRANSFER_SCHEMA = 'hapa.p2p.transfer.v2';
export const P2P_V2_RECEIPT_SCHEMA = 'hapa.p2p.receipt.v2';
export const P2P_V2_ACK_SCHEMA = 'hapa.p2p.ack.v2';
export const P2P_V2_EVENT_SCHEMA = 'hapa.p2p.event.v2';

export const P2P_V2_CAPABILITIES = [
  'node-presence-v2',
  'transfer-manifest-v2',
  'transfer-receipts-v2',
  'transfer-resume-v2',
  'core-telemetry-v2',
  'placement-sdk-v1',
  'formation-manifest-v1',
  'formation-receipts-v1',
  'process-adapter-discovery-v1',
] as const;

export type P2PV2Capability = typeof P2P_V2_CAPABILITIES[number] | string;
export type P2PNodeTrustState = 'self' | 'trusted' | 'unknown' | 'blocked';
export type P2PNodeAvailability = 'online' | 'stale' | 'offline' | 'incompatible' | 'blocked';
export type P2PTransportProfile = 'lan-only' | 'dht' | 'custom-bootstrap' | 'explicit-peer';
export type P2PTransferItemType = 'card' | 'set' | 'library' | 'formation' | 'deck';
export type P2PReceiptStatus = 'staged' | 'accepted' | 'duplicate' | 'quarantined' | 'rejected';
export type P2PAckStatus = 'accepted' | 'partial' | 'complete' | 'cancelled' | 'failed';
export type P2PTransferTerminalStatus = 'complete' | 'cancelled' | 'failed';

export type P2PV2Limits = {
  maxManifestBytes: number;
  maxItems: number;
  maxSetRecords: number;
  maxItemMetadataBytes: number;
  maxCapabilities: number;
  maxAdvertisedLibraries: number;
  maxClockSkewMs: number;
  maxPresenceLifetimeMs: number;
  maxManifestLifetimeMs: number;
};

export const DEFAULT_P2P_V2_LIMITS: Readonly<P2PV2Limits> = Object.freeze({
  maxManifestBytes: 2 * 1024 * 1024,
  maxItems: 10_000,
  maxSetRecords: 2_000,
  maxItemMetadataBytes: 128 * 1024,
  maxCapabilities: 64,
  maxAdvertisedLibraries: 128,
  maxClockSkewMs: 5 * 60 * 1000,
  maxPresenceLifetimeMs: 15 * 60 * 1000,
  maxManifestLifetimeMs: 24 * 60 * 60 * 1000,
});

export type P2PAdvertisedLibrary = {
  id: string;
  name: string;
  coreName: string;
  coreKey?: string;
  discoveryKey?: string;
  writable?: boolean;
};

export type P2PNodePresenceEnvelope = {
  schema: typeof P2P_V2_PRESENCE_SCHEMA;
  protocolVersion: typeof P2P_V2_PROTOCOL_VERSION;
  nodeId: string;
  displayName: string;
  signingPublicKey: string;
  capabilities: P2PV2Capability[];
  overcardCapabilities?: CapabilityEnvelope;
  supportedTransferSchemas: string[];
  advertisedLibraries: P2PAdvertisedLibrary[];
  transportProfiles: P2PTransportProfile[];
  issuedAt: string;
  expiresAt: string;
  nonce: string;
  signature: string;
};

export type P2PTransferManifestItem = {
  type: P2PTransferItemType;
  id: string;
  coreName: string;
  coreKey: string;
  coreDiscoveryKey?: string;
  contentLength?: number;
  contentByteLength?: number;
  metadata?: Record<string, unknown>;
};

export type P2PTransferManifest = {
  schema: typeof P2P_V2_TRANSFER_SCHEMA;
  protocolVersion: typeof P2P_V2_PROTOCOL_VERSION;
  manifestId: string;
  senderNodeId: string;
  recipientNodeId: string;
  createdAt: string;
  expiresAt: string;
  items: P2PTransferManifestItem[];
  setRecords: unknown[];
  options: {
    includeSetMembers: boolean;
    appendIndexEntries: boolean;
  };
  digest: string;
  signature: string;
};

export type P2PTransferReceipt = {
  schema: typeof P2P_V2_RECEIPT_SCHEMA;
  protocolVersion: typeof P2P_V2_PROTOCOL_VERSION;
  manifestId: string;
  manifestDigest: string;
  receiverNodeId: string;
  itemId: string;
  coreName: string;
  status: P2PReceiptStatus;
  reason?: string;
  sequence: number;
  at: string;
  signature: string;
};

export type P2PTransferAcknowledgement = {
  schema: typeof P2P_V2_ACK_SCHEMA;
  protocolVersion: typeof P2P_V2_PROTOCOL_VERSION;
  manifestId: string;
  manifestDigest: string;
  senderNodeId: string;
  receiverNodeId: string;
  status: P2PAckStatus;
  counts: {
    requested: number;
    accepted: number;
    duplicates: number;
    quarantined: number;
    rejected: number;
  };
  receiptDigest: string;
  at: string;
  signature: string;
};

export type P2PV2EventType =
  | 'peer-connected'
  | 'peer-disconnected'
  | 'presence-received'
  | 'presence-stale'
  | 'core-discovered'
  | 'core-progress'
  | 'transfer-created'
  | 'transfer-progress'
  | 'transfer-receipt'
  | 'transfer-ack'
  | 'transfer-retry'
  | 'transfer-terminal'
  | 'error';

export type P2PV2EventEnvelope = {
  schema: typeof P2P_V2_EVENT_SCHEMA;
  sequence: number;
  at: string;
  type: P2PV2EventType;
  nodeId?: string;
  peerId?: string;
  coreName?: string;
  manifestId?: string;
  payload: Record<string, unknown>;
};

export type P2PProtocolValidationResult<T> = {
  ok: boolean;
  value?: T;
  errors: string[];
};

export type P2PCapabilityNegotiation = {
  compatible: boolean;
  shared: string[];
  missingRequired: string[];
  remoteProtocolVersion: string;
};

const HEX_KEY_RE = /^[0-9a-f]{64}$/i;
const SAFE_ID_RE = /^[a-z0-9][a-z0-9._:-]{0,199}$/i;
const SAFE_CORE_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,159}$/i;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const byteLength = (value: unknown): number => Buffer.byteLength(JSON.stringify(value ?? null), 'utf8');

const parseTimestamp = (value: unknown): number | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const isSafeId = (value: unknown): value is string => typeof value === 'string' && SAFE_ID_RE.test(value);
const isSafeCoreName = (value: unknown): value is string => typeof value === 'string' && SAFE_CORE_NAME_RE.test(value);
const isHexKey = (value: unknown): value is string => typeof value === 'string' && HEX_KEY_RE.test(value);
const isCompactSignature = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 40 && value.length <= 512 && BASE64URL_RE.test(value);

const stableValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stableValue);
  const record = asRecord(value);
  if (!record) return value;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) sorted[key] = stableValue(record[key]);
  return sorted;
};

export const stableP2PJson = (value: unknown): string => JSON.stringify(stableValue(value));

export const digestP2PValue = (value: unknown): string =>
  createHash('sha256').update(stableP2PJson(value)).digest('hex');

export const getP2PSignableValue = <T extends Record<string, unknown>>(value: T): Omit<T, 'signature'> => {
  const signable = { ...value };
  delete signable.signature;
  return signable as Omit<T, 'signature'>;
};

export const computeP2PManifestDigest = (
  manifest: Omit<P2PTransferManifest, 'digest' | 'signature'> | P2PTransferManifest,
): string => {
  const record = { ...(manifest as P2PTransferManifest) } as Partial<P2PTransferManifest>;
  delete record.digest;
  delete record.signature;
  return digestP2PValue(record);
};

const validateLifetime = (
  issuedAt: unknown,
  expiresAt: unknown,
  nowMs: number,
  maxLifetimeMs: number,
  maxClockSkewMs: number,
  prefix: string,
  errors: string[],
) => {
  const issued = parseTimestamp(issuedAt);
  const expires = parseTimestamp(expiresAt);
  if (issued === null) errors.push(`${prefix}_invalid_issued_at`);
  if (expires === null) errors.push(`${prefix}_invalid_expires_at`);
  if (issued === null || expires === null) return;
  if (expires <= issued) errors.push(`${prefix}_expires_before_issued`);
  if (expires - issued > maxLifetimeMs) errors.push(`${prefix}_lifetime_exceeded`);
  if (issued > nowMs + maxClockSkewMs) errors.push(`${prefix}_issued_in_future`);
  if (expires < nowMs - maxClockSkewMs) errors.push(`${prefix}_expired`);
};

export function validateP2PNodePresence(
  input: unknown,
  options: { nowMs?: number; limits?: P2PV2Limits } = {},
): P2PProtocolValidationResult<P2PNodePresenceEnvelope> {
  const errors: string[] = [];
  const value = asRecord(input);
  const limits = options.limits || DEFAULT_P2P_V2_LIMITS;
  if (!value) return { ok: false, errors: ['presence_must_be_object'] };

  if (value.schema !== P2P_V2_PRESENCE_SCHEMA) errors.push('presence_invalid_schema');
  if (value.protocolVersion !== P2P_V2_PROTOCOL_VERSION) errors.push('presence_incompatible_protocol');
  if (!isSafeId(value.nodeId)) errors.push('presence_invalid_node_id');
  if (typeof value.displayName !== 'string' || !value.displayName.trim() || value.displayName.length > 120) {
    errors.push('presence_invalid_display_name');
  }
  if (typeof value.signingPublicKey !== 'string' || value.signingPublicKey.length < 40 || value.signingPublicKey.length > 512 || !BASE64URL_RE.test(value.signingPublicKey)) {
    errors.push('presence_invalid_signing_public_key');
  }
  if (!Array.isArray(value.capabilities) || value.capabilities.length > limits.maxCapabilities || value.capabilities.some((item) => typeof item !== 'string' || !item || item.length > 120)) {
    errors.push('presence_invalid_capabilities');
  }
  if (value.overcardCapabilities !== undefined && !validateCanonical(SCHEMAS.capabilityEnvelope, value.overcardCapabilities).ok) errors.push('presence_invalid_overcard_capabilities');
  if (!Array.isArray(value.supportedTransferSchemas) || value.supportedTransferSchemas.some((item) => typeof item !== 'string' || !item || item.length > 120)) {
    errors.push('presence_invalid_transfer_schemas');
  }
  if (!Array.isArray(value.transportProfiles) || value.transportProfiles.some((item) => !['lan-only', 'dht', 'custom-bootstrap', 'explicit-peer'].includes(String(item)))) {
    errors.push('presence_invalid_transport_profiles');
  }
  if (!Array.isArray(value.advertisedLibraries) || value.advertisedLibraries.length > limits.maxAdvertisedLibraries) {
    errors.push('presence_invalid_advertised_libraries');
  } else {
    for (const [index, libraryValue] of value.advertisedLibraries.entries()) {
      const library = asRecord(libraryValue);
      if (!library || !isSafeId(library.id) || typeof library.name !== 'string' || !library.name.trim() || !isSafeCoreName(library.coreName)) {
        errors.push(`presence_invalid_library_${index}`);
        continue;
      }
      if (library.coreKey !== undefined && !isHexKey(library.coreKey)) errors.push(`presence_invalid_library_core_key_${index}`);
      if (library.discoveryKey !== undefined && !isHexKey(library.discoveryKey)) errors.push(`presence_invalid_library_discovery_key_${index}`);
    }
  }
  if (typeof value.nonce !== 'string' || value.nonce.length < 16 || value.nonce.length > 128 || !BASE64URL_RE.test(value.nonce)) errors.push('presence_invalid_nonce');
  if (!isCompactSignature(value.signature)) errors.push('presence_invalid_signature');

  validateLifetime(
    value.issuedAt,
    value.expiresAt,
    options.nowMs ?? Date.now(),
    limits.maxPresenceLifetimeMs,
    limits.maxClockSkewMs,
    'presence',
    errors,
  );

  return { ok: errors.length === 0, value: errors.length === 0 ? input as P2PNodePresenceEnvelope : undefined, errors };
}

export function validateP2PTransferManifest(
  input: unknown,
  options: { nowMs?: number; limits?: P2PV2Limits; expectedRecipientNodeId?: string } = {},
): P2PProtocolValidationResult<P2PTransferManifest> {
  const errors: string[] = [];
  const value = asRecord(input);
  const limits = options.limits || DEFAULT_P2P_V2_LIMITS;
  if (!value) return { ok: false, errors: ['manifest_must_be_object'] };
  if (byteLength(value) > limits.maxManifestBytes) errors.push('manifest_too_large');
  if (value.schema !== P2P_V2_TRANSFER_SCHEMA) errors.push('manifest_invalid_schema');
  if (value.protocolVersion !== P2P_V2_PROTOCOL_VERSION) errors.push('manifest_incompatible_protocol');
  if (!isSafeId(value.manifestId)) errors.push('manifest_invalid_id');
  if (!isSafeId(value.senderNodeId)) errors.push('manifest_invalid_sender');
  if (!isSafeId(value.recipientNodeId)) errors.push('manifest_invalid_recipient');
  if (options.expectedRecipientNodeId && value.recipientNodeId !== options.expectedRecipientNodeId) errors.push('manifest_wrong_recipient');
  if (!Array.isArray(value.items) || value.items.length === 0 || value.items.length > limits.maxItems) {
    errors.push('manifest_invalid_item_count');
  } else {
    const identities = new Set<string>();
    value.items.forEach((raw, index) => {
      const item = asRecord(raw);
      if (!item) {
        errors.push(`manifest_item_${index}_must_be_object`);
        return;
      }
      if (!['card', 'set', 'library', 'formation', 'deck'].includes(String(item.type))) errors.push(`manifest_item_${index}_invalid_type`);
      if (!isSafeId(item.id)) errors.push(`manifest_item_${index}_invalid_id`);
      if (!isSafeCoreName(item.coreName)) errors.push(`manifest_item_${index}_invalid_core_name`);
      if (!isHexKey(item.coreKey)) errors.push(`manifest_item_${index}_invalid_core_key`);
      if (item.coreDiscoveryKey !== undefined && !isHexKey(item.coreDiscoveryKey)) errors.push(`manifest_item_${index}_invalid_discovery_key`);
      if (item.contentLength !== undefined && (!Number.isSafeInteger(item.contentLength) || Number(item.contentLength) < 0)) errors.push(`manifest_item_${index}_invalid_content_length`);
      if (item.contentByteLength !== undefined && (!Number.isSafeInteger(item.contentByteLength) || Number(item.contentByteLength) < 0)) errors.push(`manifest_item_${index}_invalid_byte_length`);
      if (item.metadata !== undefined && (!asRecord(item.metadata) || byteLength(item.metadata) > limits.maxItemMetadataBytes)) errors.push(`manifest_item_${index}_metadata_too_large`);
      const identity = `${String(item.type)}:${String(item.id)}:${String(item.coreName)}:${String(item.coreKey).toLowerCase()}`;
      if (identities.has(identity)) errors.push(`manifest_item_${index}_duplicate`);
      identities.add(identity);
    });
  }
  if (!Array.isArray(value.setRecords) || value.setRecords.length > limits.maxSetRecords) errors.push('manifest_invalid_set_records');
  const manifestOptions = asRecord(value.options);
  if (!manifestOptions || typeof manifestOptions.includeSetMembers !== 'boolean' || typeof manifestOptions.appendIndexEntries !== 'boolean') {
    errors.push('manifest_invalid_options');
  }
  if (!isHexKey(value.digest)) errors.push('manifest_invalid_digest');
  if (!isCompactSignature(value.signature)) errors.push('manifest_invalid_signature');

  validateLifetime(
    value.createdAt,
    value.expiresAt,
    options.nowMs ?? Date.now(),
    limits.maxManifestLifetimeMs,
    limits.maxClockSkewMs,
    'manifest',
    errors,
  );

  if (isHexKey(value.digest) && computeP2PManifestDigest(value as unknown as P2PTransferManifest) !== String(value.digest).toLowerCase()) {
    errors.push('manifest_digest_mismatch');
  }

  return { ok: errors.length === 0, value: errors.length === 0 ? input as P2PTransferManifest : undefined, errors };
}

export function validateP2PTransferReceipt(input: unknown): P2PProtocolValidationResult<P2PTransferReceipt> {
  const value = asRecord(input);
  if (!value) return { ok: false, errors: ['receipt_must_be_object'] };
  const errors: string[] = [];
  if (value.schema !== P2P_V2_RECEIPT_SCHEMA) errors.push('receipt_invalid_schema');
  if (value.protocolVersion !== P2P_V2_PROTOCOL_VERSION) errors.push('receipt_incompatible_protocol');
  if (!isSafeId(value.manifestId)) errors.push('receipt_invalid_manifest_id');
  if (!isHexKey(value.manifestDigest)) errors.push('receipt_invalid_manifest_digest');
  if (!isSafeId(value.receiverNodeId)) errors.push('receipt_invalid_receiver');
  if (!isSafeId(value.itemId)) errors.push('receipt_invalid_item_id');
  if (!isSafeCoreName(value.coreName)) errors.push('receipt_invalid_core_name');
  if (!['staged', 'accepted', 'duplicate', 'quarantined', 'rejected'].includes(String(value.status))) errors.push('receipt_invalid_status');
  if (!Number.isSafeInteger(value.sequence) || Number(value.sequence) < 0) errors.push('receipt_invalid_sequence');
  if (parseTimestamp(value.at) === null) errors.push('receipt_invalid_at');
  if (!isCompactSignature(value.signature)) errors.push('receipt_invalid_signature');
  return { ok: errors.length === 0, value: errors.length === 0 ? input as P2PTransferReceipt : undefined, errors };
}

export function validateP2PTransferAcknowledgement(input: unknown): P2PProtocolValidationResult<P2PTransferAcknowledgement> {
  const value = asRecord(input);
  if (!value) return { ok: false, errors: ['ack_must_be_object'] };
  const errors: string[] = [];
  if (value.schema !== P2P_V2_ACK_SCHEMA) errors.push('ack_invalid_schema');
  if (value.protocolVersion !== P2P_V2_PROTOCOL_VERSION) errors.push('ack_incompatible_protocol');
  if (!isSafeId(value.manifestId)) errors.push('ack_invalid_manifest_id');
  if (!isHexKey(value.manifestDigest)) errors.push('ack_invalid_manifest_digest');
  if (!isSafeId(value.senderNodeId)) errors.push('ack_invalid_sender');
  if (!isSafeId(value.receiverNodeId)) errors.push('ack_invalid_receiver');
  if (!['accepted', 'partial', 'complete', 'cancelled', 'failed'].includes(String(value.status))) errors.push('ack_invalid_status');
  const counts = asRecord(value.counts);
  if (!counts || ['requested', 'accepted', 'duplicates', 'quarantined', 'rejected'].some((key) => !Number.isSafeInteger(counts[key]) || Number(counts[key]) < 0)) {
    errors.push('ack_invalid_counts');
  } else if (Number(counts.accepted) + Number(counts.duplicates) + Number(counts.quarantined) + Number(counts.rejected) > Number(counts.requested)) {
    errors.push('ack_counts_exceed_requested');
  }
  if (!isHexKey(value.receiptDigest)) errors.push('ack_invalid_receipt_digest');
  if (parseTimestamp(value.at) === null) errors.push('ack_invalid_at');
  if (!isCompactSignature(value.signature)) errors.push('ack_invalid_signature');
  return { ok: errors.length === 0, value: errors.length === 0 ? input as P2PTransferAcknowledgement : undefined, errors };
}

export function negotiateP2PCapabilities(
  localCapabilities: readonly string[],
  remotePresence: Pick<P2PNodePresenceEnvelope, 'protocolVersion' | 'capabilities'>,
  requiredCapabilities: readonly string[] = ['node-presence-v2', 'transfer-manifest-v2', 'transfer-receipts-v2'],
): P2PCapabilityNegotiation {
  const local = new Set(localCapabilities);
  const remote = new Set(remotePresence.capabilities);
  const shared = Array.from(local).filter((capability) => remote.has(capability)).sort();
  const missingRequired = requiredCapabilities.filter((capability) => !local.has(capability) || !remote.has(capability));
  return {
    compatible: remotePresence.protocolVersion === P2P_V2_PROTOCOL_VERSION && missingRequired.length === 0,
    shared,
    missingRequired,
    remoteProtocolVersion: remotePresence.protocolVersion,
  };
}

export function deriveP2PNodeAvailability(input: {
  trust: P2PNodeTrustState;
  compatible: boolean;
  lastSeenAt?: string;
  nowMs?: number;
  staleAfterMs?: number;
  offlineAfterMs?: number;
}): P2PNodeAvailability {
  if (input.trust === 'blocked') return 'blocked';
  if (!input.compatible) return 'incompatible';
  const lastSeen = parseTimestamp(input.lastSeenAt);
  if (lastSeen === null) return 'offline';
  const age = (input.nowMs ?? Date.now()) - lastSeen;
  if (age > (input.offlineAfterMs ?? 5 * 60 * 1000)) return 'offline';
  if (age > (input.staleAfterMs ?? 60 * 1000)) return 'stale';
  return 'online';
}
