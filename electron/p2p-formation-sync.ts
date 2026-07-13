import { digestP2PValue, stableP2PJson } from './p2p-v2-protocol.ts';
import { signP2PValue, verifyP2PValueSignature, type P2PNodeIdentity } from './p2p-node-directory.ts';
import { SCHEMAS, validateCanonical, validateFormation, type EntityCollection, type EntityRef, type Formation } from '@hapa/overcard/core';

export const FORMATION_SYNC_SCHEMA = 'hapa.p2p.formation-sync.v1';
export const FORMATION_SYNC_RECEIPT_SCHEMA = 'hapa.p2p.formation-receipt.v1';
export type FormationSyncMode = 'copy' | 'move' | 'subscribe';
type LegacyFormationEnvelope = { schema: 'hapa.formation.v1'; id: string; revision: number; [key: string]: unknown };
type PortableFormation = Formation | LegacyFormationEnvelope;
type DependencyRef = EntityRef | { kind: string; id: string; ownerNodeId?: string; revision?: string };

export interface FormationSyncEnvelope {
  schema: typeof FORMATION_SYNC_SCHEMA;
  transferId: string;
  senderNodeId: string;
  recipientNodeId: string;
  mode: FormationSyncMode;
  manifest: PortableFormation;
  decks: Array<EntityCollection | Record<string, unknown>>;
  dependencyRefs: DependencyRef[];
  includePrivateLayout: boolean;
  createdAt: string;
  expiresAt: string;
  digest: string;
  signature: string;
}

const secretKey = /(secret|password|token|api[_-]?key|credential)/i;
function rejectSecrets(value: unknown, at = 'bundle') { if (!value || typeof value !== 'object') return; for (const [key, child] of Object.entries(value as Record<string, unknown>)) { if (secretKey.test(key)) throw new Error(`${at}.${key} cannot be transferred.`); rejectSecrets(child, `${at}.${key}`); } }
function sharedManifest(manifest: any, includePrivateLayout: boolean) {
  const clone = JSON.parse(JSON.stringify(manifest));
  if (!includePrivateLayout && clone.projections) for (const projection of Object.values(clone.projections) as any[]) if (projection?.preferences) { delete projection.preferences.private; delete projection.preferences.viewport; delete projection.preferences.hud; }
  return clone;
}

function validateCanonicalPayload(manifest: PortableFormation, decks: FormationSyncEnvelope['decks']) {
  if (manifest.schema === SCHEMAS.formation) {
    const result = validateFormation(manifest);
    if (!result.ok) throw new Error(`Invalid canonical Formation: ${result.issues.map((issue) => issue.path).join(', ')}`);
  } else if (manifest.schema !== 'hapa.formation.v1') throw new Error('Unsupported Formation transfer schema.');
  for (const deck of decks) if (deck?.schema === SCHEMAS.entityCollection && !validateCanonical(SCHEMAS.entityCollection, deck).ok) throw new Error('Invalid canonical Deck transfer payload.');
}

export function createSignedFormationSync(input: { recipientNodeId: string; mode: FormationSyncMode; manifest: PortableFormation; decks?: FormationSyncEnvelope['decks']; dependencyRefs?: FormationSyncEnvelope['dependencyRefs']; includePrivateLayout?: boolean; now: Date; expiresInMs?: number }, identity: P2PNodeIdentity): FormationSyncEnvelope {
  const manifest = sharedManifest(input.manifest, input.includePrivateLayout === true); const decks = JSON.parse(JSON.stringify(input.decks ?? [])); rejectSecrets({ manifest, decks });
  validateCanonicalPayload(manifest, decks);
  const unsigned = { schema: FORMATION_SYNC_SCHEMA as typeof FORMATION_SYNC_SCHEMA, transferId: `formation-transfer-${identity.nodeId}-${input.now.getTime()}`, senderNodeId: identity.nodeId, recipientNodeId: input.recipientNodeId, mode: input.mode, manifest, decks, dependencyRefs: input.dependencyRefs ?? [], includePrivateLayout: input.includePrivateLayout === true, createdAt: input.now.toISOString(), expiresAt: new Date(input.now.getTime() + (input.expiresInMs ?? 86400000)).toISOString() };
  const digest = digestP2PValue(unsigned); return { ...unsigned, digest, signature: signP2PValue({ ...unsigned, digest }, identity) };
}

export function verifyFormationSync(envelope: FormationSyncEnvelope, input: { recipientNodeId: string; senderPublicKey: string; senderTrust: string; now: Date }) {
  const errors: string[] = []; if (envelope.schema !== FORMATION_SYNC_SCHEMA) errors.push('schema_invalid'); if (envelope.recipientNodeId !== input.recipientNodeId) errors.push('wrong_recipient'); if (input.senderTrust !== 'trusted' && input.senderTrust !== 'self') errors.push('sender_untrusted'); if (Date.parse(envelope.expiresAt) < input.now.getTime()) errors.push('expired');
  const { digest, signature, ...unsigned } = envelope; if (digestP2PValue(unsigned) !== digest) errors.push('digest_invalid'); if (!verifyP2PValueSignature({ ...unsigned, digest }, signature, input.senderPublicKey)) errors.push('signature_invalid'); try { rejectSecrets({ manifest: envelope.manifest, decks: envelope.decks }); } catch { errors.push('secret_material_rejected'); }
  return { ok: errors.length === 0, errors };
}

export function applyFormationSync(envelope: FormationSyncEnvelope, input: { existing?: any; availableDependencyIds?: string[]; receiverIdentity: P2PNodeIdentity; now: Date }) {
  const existing = input.existing; const sameDigest = existing ? digestP2PValue(existing) === digestP2PValue(envelope.manifest) : false; const conflict = existing && !sameDigest && Number(existing.revision ?? 0) >= Number(envelope.manifest.revision ?? 0);
  const available = new Set(input.availableDependencyIds ?? []); const missingDependencies = envelope.dependencyRefs.filter((ref) => !available.has('entityId' in ref ? ref.entityId : ref.id));
  const status = conflict ? 'conflict' : missingDependencies.length ? 'partial' : sameDigest ? 'duplicate' : 'accepted';
  const missingIds = missingDependencies.map((ref) => 'entityId' in ref ? ref.entityId : ref.id);
  const materialized = conflict ? existing : envelope.manifest; const readOnly = envelope.mode === 'subscribe'; const resumeToken = missingDependencies.length ? digestP2PValue({ transferId: envelope.transferId, missing: missingIds }) : undefined;
  const unsignedReceipt = { schema: FORMATION_SYNC_RECEIPT_SCHEMA, transferId: envelope.transferId, manifestId: envelope.manifest.id, manifestRevision: envelope.manifest.revision, senderNodeId: envelope.senderNodeId, receiverNodeId: input.receiverIdentity.nodeId, status, missingDependencies: missingIds, conflict: conflict ? { localRevision: existing.revision, remoteRevision: envelope.manifest.revision } : undefined, readOnly, resumeToken, at: input.now.toISOString() };
  const digest = digestP2PValue(unsignedReceipt); const receipt = { ...unsignedReceipt, digest, signature: signP2PValue({ ...unsignedReceipt, digest }, input.receiverIdentity) };
  return { status, manifest: materialized, decks: conflict ? [] : envelope.decks, readOnly, missingDependencies, resumeToken, receipt, senderMayDeleteAfterReceipt: envelope.mode === 'move' && status === 'accepted' };
}

export function verifyFormationReceipt(receipt: any, receiverPublicKey: string) { const { digest, signature, ...unsigned } = receipt; return digestP2PValue(unsigned) === digest && verifyP2PValueSignature({ ...unsigned, digest }, signature, receiverPublicKey); }
export function stableFormationSyncJson(value: unknown) { return stableP2PJson(value); }
export function formationSyncTransferItems(envelope: FormationSyncEnvelope, cores: { formation: { coreName: string; coreKey: string; coreDiscoveryKey?: string }; decks?: Record<string, { coreName: string; coreKey: string; coreDiscoveryKey?: string }> }) {
  return [
    { type: 'formation' as const, id: envelope.manifest.id, ...cores.formation, indexEntry: { schema: envelope.schema, transferId: envelope.transferId, manifestRevision: envelope.manifest.revision, mode: envelope.mode, digest: envelope.digest } },
    ...envelope.decks.flatMap((deck: any) => { const core = cores.decks?.[deck.id]; return core ? [{ type: 'deck' as const, id: deck.id, ...core, indexEntry: { schema: 'hapa.entity-collection.v1', revision: deck.revision, formationTransferId: envelope.transferId } }] : []; }),
  ];
}
