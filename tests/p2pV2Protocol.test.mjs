import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeP2PManifestDigest,
  DEFAULT_P2P_V2_LIMITS,
  deriveP2PNodeAvailability,
  digestP2PValue,
  negotiateP2PCapabilities,
  P2P_V2_ACK_SCHEMA,
  P2P_V2_CAPABILITIES,
  P2P_V2_PRESENCE_SCHEMA,
  P2P_V2_PROTOCOL_VERSION,
  P2P_V2_RECEIPT_SCHEMA,
  P2P_V2_TRANSFER_SCHEMA,
  stableP2PJson,
  validateP2PNodePresence,
  validateP2PTransferAcknowledgement,
  validateP2PTransferManifest,
  validateP2PTransferReceipt,
} from '../electron/p2p-v2-protocol.ts';
import { LOCAL_FORMATION_NODE_CAPABILITIES } from '../electron/formation-capabilities.ts';

const NOW = Date.parse('2026-07-09T20:00:00.000Z');
const signature = 's'.repeat(86);
const key = 'a'.repeat(64);

const makePresence = (overrides = {}) => ({
  schema: P2P_V2_PRESENCE_SCHEMA,
  protocolVersion: P2P_V2_PROTOCOL_VERSION,
  nodeId: 'node-blue-01',
  displayName: 'Blue Workbench',
  signingPublicKey: 'p'.repeat(86),
  capabilities: [...P2P_V2_CAPABILITIES],
  overcardCapabilities: LOCAL_FORMATION_NODE_CAPABILITIES,
  supportedTransferSchemas: [P2P_V2_TRANSFER_SCHEMA],
  advertisedLibraries: [{ id: 'library-main', name: 'Main Library', coreName: 'card-library', coreKey: key }],
  transportProfiles: ['lan-only', 'dht'],
  issuedAt: '2026-07-09T19:59:00.000Z',
  expiresAt: '2026-07-09T20:09:00.000Z',
  nonce: 'n'.repeat(32),
  signature,
  ...overrides,
});

const makeManifest = (overrides = {}) => {
  const unsigned = {
    schema: P2P_V2_TRANSFER_SCHEMA,
    protocolVersion: P2P_V2_PROTOCOL_VERSION,
    manifestId: 'manifest-001',
    senderNodeId: 'node-blue-01',
    recipientNodeId: 'node-green-01',
    createdAt: '2026-07-09T19:59:00.000Z',
    expiresAt: '2026-07-09T21:00:00.000Z',
    items: [{ type: 'card', id: 'card-001', coreName: 'card-001', coreKey: key, metadata: { name: 'One' } }],
    setRecords: [],
    options: { includeSetMembers: true, appendIndexEntries: true },
    ...overrides,
  };
  return { ...unsigned, digest: computeP2PManifestDigest(unsigned), signature };
};

test('stable P2P JSON and digest do not depend on object key order', () => {
  assert.equal(stableP2PJson({ z: 1, a: { d: 4, b: 2 } }), stableP2PJson({ a: { b: 2, d: 4 }, z: 1 }));
  assert.equal(digestP2PValue({ z: 1, a: 2 }), digestP2PValue({ a: 2, z: 1 }));
});

test('presence validation accepts a bounded v2 envelope and rejects stale or unsafe claims', () => {
  assert.deepEqual(validateP2PNodePresence(makePresence(), { nowMs: NOW }).errors, []);

  const invalid = validateP2PNodePresence(makePresence({
    displayName: '',
    advertisedLibraries: [{ id: 'library-main', name: 'Unsafe', coreName: '../escape' }],
    expiresAt: '2026-07-09T19:00:00.000Z',
  }), { nowMs: NOW });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.errors.includes('presence_invalid_display_name'), true);
  assert.equal(invalid.errors.includes('presence_invalid_library_0'), true);
  assert.equal(invalid.errors.includes('presence_expired'), true);
  assert.equal(validateP2PNodePresence(makePresence({ overcardCapabilities: { schema: 'invented' } }), { nowMs: NOW }).errors.includes('presence_invalid_overcard_capabilities'), true);
});

test('manifest validation enforces recipient, digest, keys, duplicates, and limits', () => {
  const manifest = makeManifest();
  assert.equal(validateP2PTransferManifest(manifest, { nowMs: NOW, expectedRecipientNodeId: 'node-green-01' }).ok, true);

  const bad = {
    ...manifest,
    recipientNodeId: 'node-red-01',
    digest: '0'.repeat(64),
    items: [manifest.items[0], manifest.items[0], { type: 'card', id: 'bad', coreName: '../bad', coreKey: 'nope' }],
  };
  const invalid = validateP2PTransferManifest(bad, { nowMs: NOW, expectedRecipientNodeId: 'node-green-01' });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.errors.includes('manifest_wrong_recipient'), true);
  assert.equal(invalid.errors.includes('manifest_digest_mismatch'), true);
  assert.equal(invalid.errors.some((error) => error.endsWith('_duplicate')), true);
  assert.equal(invalid.errors.some((error) => error.endsWith('_invalid_core_name')), true);
  assert.equal(invalid.errors.some((error) => error.endsWith('_invalid_core_key')), true);

  const tinyLimits = { ...DEFAULT_P2P_V2_LIMITS, maxItems: 1 };
  assert.equal(validateP2PTransferManifest({ ...bad, digest: computeP2PManifestDigest({ ...bad, digest: undefined, signature: undefined }) }, { nowMs: NOW, limits: tinyLimits }).errors.includes('manifest_invalid_item_count'), true);
});

test('receipt and acknowledgement contracts reject impossible terminal evidence', () => {
  const receipt = {
    schema: P2P_V2_RECEIPT_SCHEMA,
    protocolVersion: P2P_V2_PROTOCOL_VERSION,
    manifestId: 'manifest-001',
    manifestDigest: key,
    receiverNodeId: 'node-green-01',
    itemId: 'card-001',
    coreName: 'card-001',
    status: 'accepted',
    sequence: 1,
    at: '2026-07-09T20:00:00.000Z',
    signature,
  };
  assert.equal(validateP2PTransferReceipt(receipt).ok, true);
  assert.equal(validateP2PTransferReceipt({ ...receipt, status: 'invented', sequence: -1 }).ok, false);

  const ack = {
    schema: P2P_V2_ACK_SCHEMA,
    protocolVersion: P2P_V2_PROTOCOL_VERSION,
    manifestId: 'manifest-001',
    manifestDigest: key,
    senderNodeId: 'node-blue-01',
    receiverNodeId: 'node-green-01',
    status: 'complete',
    counts: { requested: 1, accepted: 1, duplicates: 0, quarantined: 0, rejected: 0 },
    receiptDigest: 'b'.repeat(64),
    at: '2026-07-09T20:00:00.000Z',
    signature,
  };
  assert.equal(validateP2PTransferAcknowledgement(ack).ok, true);
  assert.equal(validateP2PTransferAcknowledgement({ ...ack, counts: { ...ack.counts, accepted: 2 } }).errors.includes('ack_counts_exceed_requested'), true);
});

test('capability negotiation and availability produce explicit incompatible/stale/offline states', () => {
  const compatible = negotiateP2PCapabilities(P2P_V2_CAPABILITIES, makePresence());
  assert.equal(compatible.compatible, true);
  assert.equal(compatible.missingRequired.length, 0);

  const incompatible = negotiateP2PCapabilities(P2P_V2_CAPABILITIES, makePresence({ capabilities: ['node-presence-v2'] }));
  assert.equal(incompatible.compatible, false);
  assert.deepEqual(incompatible.missingRequired.sort(), ['transfer-manifest-v2', 'transfer-receipts-v2']);

  assert.equal(deriveP2PNodeAvailability({ trust: 'blocked', compatible: true, lastSeenAt: '2026-07-09T20:00:00Z', nowMs: NOW }), 'blocked');
  assert.equal(deriveP2PNodeAvailability({ trust: 'trusted', compatible: false, lastSeenAt: '2026-07-09T20:00:00Z', nowMs: NOW }), 'incompatible');
  assert.equal(deriveP2PNodeAvailability({ trust: 'trusted', compatible: true, lastSeenAt: '2026-07-09T19:58:30Z', nowMs: NOW }), 'stale');
  assert.equal(deriveP2PNodeAvailability({ trust: 'trusted', compatible: true, lastSeenAt: '2026-07-09T19:50:00Z', nowMs: NOW }), 'offline');
});
