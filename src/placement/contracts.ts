export const PLACEMENT_SCHEMA_VERSION = 1 as const;

export type EntityKind = 'card' | 'avatar' | 'deck' | 'set' | 'process' | 'node' | 'live-source';
export type EntityAvailability = 'available' | 'unavailable' | 'degraded';

export interface PortableEntityRef {
  schema: 'hapa.entity-ref.v1';
  kind: EntityKind;
  id: string;
  ownerNodeId?: string;
  revision?: string;
  availability?: EntityAvailability;
  label?: string;
  source?: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

const ENTITY_KINDS = new Set<EntityKind>(['card', 'avatar', 'deck', 'set', 'process', 'node', 'live-source']);

export function validateEntityRef(input: unknown): ValidationResult<PortableEntityRef> {
  if (!input || typeof input !== 'object') return { ok: false, reason: 'Entity reference is missing.' };
  const value = input as Partial<PortableEntityRef>;
  if (value.schema !== 'hapa.entity-ref.v1') return { ok: false, reason: 'Unsupported entity reference schema.' };
  if (!value.kind || !ENTITY_KINDS.has(value.kind)) return { ok: false, reason: 'Unknown entity kind.' };
  if (typeof value.id !== 'string' || !value.id.trim()) return { ok: false, reason: 'Entity id is required.' };
  return { ok: true, value: { ...value, id: value.id.trim() } as PortableEntityRef };
}

export function migrateLegacyEntityRef(input: any, fallbackKind: EntityKind = 'card'): PortableEntityRef {
  const already = validateEntityRef(input);
  if (already.ok) return already.value;
  const raw = input?.data ?? input ?? {};
  const kind: EntityKind = ENTITY_KINDS.has(raw.kind) ? raw.kind : fallbackKind;
  const id = String(raw.cardId ?? raw.avatarId ?? raw.agentId ?? raw.petId ?? raw.id ?? input?.id ?? '').trim();
  if (!id) throw new Error('Cannot migrate an entity without an id.');
  return {
    schema: 'hapa.entity-ref.v1',
    kind,
    id,
    ownerNodeId: raw.ownerNodeId ?? raw.nodeId,
    revision: raw.revision ? String(raw.revision) : undefined,
    availability: raw.available === false ? 'unavailable' : 'available',
    label: raw.name ?? raw.title,
    source: raw.source ?? input?.type ?? 'legacy',
  };
}

export type SurfaceKind = 'hand' | 'overlay' | 'menu' | 'nexus' | 'process' | 'deck' | 'library';

export interface PlacementAddress {
  surface: SurfaceKind;
  slotId?: string;
  nodeId?: string;
  position?: { x: number; y: number; z?: number };
}

export function clampOverlayPosition(
  position: { x: number; y: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  padding = 16,
) {
  const maxX = Math.max(padding, viewport.width - Math.max(1, size.width) - padding);
  const maxY = Math.max(padding, viewport.height - Math.max(1, size.height) - padding);
  return {
    x: Math.max(padding, Math.min(maxX, Number.isFinite(position.x) ? position.x : padding)),
    y: Math.max(padding, Math.min(maxY, Number.isFinite(position.y) ? position.y : padding)),
  };
}

export interface PlacementRecord {
  entity: PortableEntityRef;
  address: PlacementAddress;
  revision: number;
  updatedAt: string;
  updatedBy: string;
}

export interface PlacementMutation {
  id: string;
  entity: PortableEntityRef;
  origin: PlacementAddress | null;
  destination: PlacementAddress | null;
  actor: string;
  at: string;
  expectedRevision?: number;
}

export interface PlacementLedger {
  schema: 'hapa.placement-ledger.v1';
  revision: number;
  placements: Record<string, PlacementRecord>;
  mutations: PlacementMutation[];
}

export function createPlacementLedger(): PlacementLedger {
  return { schema: 'hapa.placement-ledger.v1', revision: 0, placements: {}, mutations: [] };
}

export function entityKey(entity: PortableEntityRef): string {
  return `${entity.ownerNodeId ?? 'local'}:${entity.kind}:${entity.id}`;
}

export function applyPlacementMutation(ledger: PlacementLedger, mutation: PlacementMutation): ValidationResult<PlacementLedger> {
  if (ledger.mutations.some((entry) => entry.id === mutation.id)) return { ok: true, value: ledger };
  if (!mutation.actor.trim()) return { ok: false, reason: 'Placement actor is required.' };
  const key = entityKey(mutation.entity);
  const current = ledger.placements[key];
  if (mutation.expectedRevision != null && (current?.revision ?? 0) !== mutation.expectedRevision) {
    return { ok: false, reason: 'Placement changed elsewhere. Refresh before retrying.' };
  }
  const placements = { ...ledger.placements };
  const nextRevision = ledger.revision + 1;
  if (mutation.destination) {
    placements[key] = {
      entity: mutation.entity,
      address: mutation.destination,
      revision: (current?.revision ?? 0) + 1,
      updatedAt: mutation.at,
      updatedBy: mutation.actor,
    };
  } else {
    delete placements[key];
  }
  return {
    ok: true,
    value: { ...ledger, revision: nextRevision, placements, mutations: [...ledger.mutations, mutation] },
  };
}

export function inversePlacementMutation(mutation: PlacementMutation, actor: string, id = `${mutation.id}:undo`): PlacementMutation {
  return { ...mutation, id, actor, origin: mutation.destination, destination: mutation.origin, expectedRevision: undefined };
}

export type SlotRejectCode = 'incompatible' | 'full' | 'unauthorized' | 'unavailable' | 'duplicate';

export type PlacementCommitResult =
  | { accepted: true; message: string; placementId?: string }
  | { accepted: false; code: SlotRejectCode | 'error'; reason: string };

export async function executePlacementCommit(
  commit: () => PlacementCommitResult | Promise<PlacementCommitResult>,
  onAccepted: () => void | Promise<void>,
): Promise<PlacementCommitResult> {
  try {
    const result = await commit();
    if (result.accepted) await onAccepted();
    return result;
  } catch (error) {
    return { accepted: false, code: 'error', reason: error instanceof Error ? error.message : 'The drop target failed.' };
  }
}

export interface SurfaceSlotDefinition {
  id: string;
  surface: SurfaceKind;
  label: string;
  accepts: EntityKind[];
  capacity: number;
  authority: 'visual-only' | 'stages-responsibility';
  hitboxElementId?: string;
}

export interface SlotState {
  count: number;
  entityKeys?: string[];
  authorized?: boolean;
  available?: boolean;
}

export function previewSlotPlacement(slot: SurfaceSlotDefinition, entity: PortableEntityRef, state: SlotState): PlacementCommitResult {
  if (state.available === false || entity.availability === 'unavailable') return { accepted: false, code: 'unavailable', reason: `${slot.label} is unavailable.` };
  if (!slot.accepts.includes(entity.kind)) return { accepted: false, code: 'incompatible', reason: `${slot.label} does not accept ${entity.kind} entities.` };
  if (state.authorized === false) return { accepted: false, code: 'unauthorized', reason: `You do not have permission to change ${slot.label}.` };
  if (state.entityKeys?.includes(entityKey(entity))) return { accepted: false, code: 'duplicate', reason: `${entity.label ?? entity.id} is already in ${slot.label}.` };
  if (state.count >= slot.capacity) return { accepted: false, code: 'full', reason: `${slot.label} is full.` };
  const suffix = slot.authority === 'stages-responsibility' ? ' This stages responsibility for review; it does not activate it.' : '';
  return { accepted: true, message: `Place ${entity.label ?? entity.id} in ${slot.label}.${suffix}` };
}

export interface ResponsibilityScope {
  process: PortableEntityRef;
  role: string;
  permissions: string[];
}

export interface ResponsibilityBinding {
  schema: 'hapa.responsibility-binding.v1';
  id: string;
  principal: PortableEntityRef;
  scope: ResponsibilityScope;
  status: 'staged' | 'active' | 'paused' | 'revoked';
  createdAt: string;
  createdBy: string;
  provenance: { source: string; revision?: string; signature?: string };
  activatedAt?: string;
  activatedBy?: string;
  revokedAt?: string;
  revokedBy?: string;
}

export function stageResponsibilityBinding(input: Omit<ResponsibilityBinding, 'schema' | 'status'>): ResponsibilityBinding {
  return { ...input, schema: 'hapa.responsibility-binding.v1', status: 'staged' };
}

export function activateResponsibilityBinding(binding: ResponsibilityBinding, actor: string, at: string): ValidationResult<ResponsibilityBinding> {
  if (binding.status !== 'staged' && binding.status !== 'paused') return { ok: false, reason: 'Only a staged or paused responsibility can be activated.' };
  if (!binding.provenance.signature && !binding.provenance.revision) return { ok: false, reason: 'Activation requires signed or revision-linked provenance.' };
  if (binding.principal.availability !== 'available') return { ok: false, reason: 'The responsible entity is not available for execution.' };
  return { ok: true, value: { ...binding, status: 'active', activatedAt: at, activatedBy: actor } };
}

export function pauseResponsibilityBinding(binding: ResponsibilityBinding): ValidationResult<ResponsibilityBinding> {
  if (binding.status !== 'active') return { ok: false, reason: 'Only an active responsibility can be paused.' };
  return { ok: true, value: { ...binding, status: 'paused' } };
}

export interface AvatarRuntimeSource {
  visualAvatar: PortableEntityRef;
  executableAgent?: PortableEntityRef;
  personality?: { prompt?: string; revision?: string; owner?: string };
  capability?: { id: string; revision?: string; owner?: string };
  provider?: string;
  model?: string;
  tools?: string[];
  decks?: PortableEntityRef[];
  memoryScopes?: string[];
  settings?: Record<string, unknown>;
}

export interface AvatarRuntimeSnapshot extends AvatarRuntimeSource {
  status: 'ready' | 'degraded';
  issues: string[];
  resolvedAt: string;
}

export function resolveAvatarRuntimeContext(source: AvatarRuntimeSource, resolvedAt: string): AvatarRuntimeSnapshot {
  const issues: string[] = [];
  if (!source.executableAgent) issues.push('No executable agent is linked to this visual avatar.');
  else if (source.executableAgent.availability !== 'available') issues.push('The executable agent is unavailable.');
  if (!source.personality?.prompt) issues.push('Personality prompt is missing.');
  if (!source.capability?.id) issues.push('Capability profile is missing.');
  if (!source.provider || !source.model) issues.push('Provider or model selection is incomplete.');
  return { ...source, status: issues.length ? 'degraded' : 'ready', issues, resolvedAt };
}
