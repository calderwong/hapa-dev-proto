import type {
  AvatarRuntimeSnapshot,
  PlacementAddress,
  PortableEntityRef,
  ResponsibilityBinding,
  SurfaceKind,
} from './contracts.ts';
import { entityKey, validateEntityRef } from './contracts.ts';
import type { ExecutionEvent } from '@hapa/overcard/core';

export type CollectionVisibility = 'private' | 'shared';
export type CollectionKind = 'hand' | 'deck' | 'set';

export interface EntityCollection {
  schema: 'hapa.entity-collection.v1';
  id: string;
  kind: CollectionKind;
  name: string;
  members: PortableEntityRef[];
  capacity?: number;
  visibility: CollectionVisibility;
  revision: number;
  updatedAt: string;
}

export interface HandDeckState {
  schema: 'hapa.hand-deck-state.v1';
  collections: Record<string, EntityCollection>;
  activeBySurface: Partial<Record<SurfaceKind, string>>;
}

export function createHandDeckState(): HandDeckState {
  return { schema: 'hapa.hand-deck-state.v1', collections: {}, activeBySurface: {} };
}

export function upsertCollection(state: HandDeckState, collection: EntityCollection): HandDeckState {
  const seen = new Set<string>();
  const members = collection.members.filter((member) => {
    const valid = validateEntityRef(member);
    const key = valid.ok ? entityKey(valid.value) : '';
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (collection.capacity != null && members.length > collection.capacity) throw new Error(`${collection.name} exceeds capacity.`);
  return { ...state, collections: { ...state.collections, [collection.id]: { ...collection, members } } };
}

export function reorderCollection(state: HandDeckState, id: string, from: number, to: number, at: string): HandDeckState {
  const current = state.collections[id];
  if (!current) throw new Error('Collection not found.');
  if (from < 0 || from >= current.members.length || to < 0 || to >= current.members.length) throw new Error('Reorder index is outside the collection.');
  const members = [...current.members];
  const [member] = members.splice(from, 1);
  members.splice(to, 0, member);
  return upsertCollection(state, { ...current, members, revision: current.revision + 1, updatedAt: at });
}

export function activateCollection(state: HandDeckState, surface: SurfaceKind, id: string): HandDeckState {
  if (!state.collections[id]) throw new Error('Collection not found.');
  return { ...state, activeBySurface: { ...state.activeBySurface, [surface]: id } };
}

export function cloneCollection(state: HandDeckState, sourceId: string, id: string, name: string, at: string): HandDeckState {
  const source = state.collections[sourceId];
  if (!source) throw new Error('Collection not found.');
  return upsertCollection(state, { ...source, id, name, members: [...source.members], revision: 1, updatedAt: at });
}

export function exportHandDeckState(state: HandDeckState): string {
  return JSON.stringify(state, null, 2);
}

export function importHandDeckState(raw: string): HandDeckState {
  const parsed = JSON.parse(raw);
  if (parsed?.schema !== 'hapa.hand-deck-state.v1' || !parsed.collections || typeof parsed.collections !== 'object') throw new Error('Unsupported Hand/Deck export.');
  let state = createHandDeckState();
  for (const collection of Object.values(parsed.collections) as EntityCollection[]) state = upsertCollection(state, collection);
  for (const [surface, id] of Object.entries(parsed.activeBySurface ?? {})) {
    if (state.collections[String(id)]) state = activateCollection(state, surface as SurfaceKind, String(id));
  }
  return state;
}

export interface FormationMember {
  entity: PortableEntityRef;
  role?: string;
  groupId?: string;
  zone?: string;
  pose: { x: number; y: number; z: number; rotation?: [number, number, number]; scale?: number };
}

export interface FormationManifest {
  schema: 'hapa.formation.v1';
  id: string;
  name: string;
  revision: number;
  parent?: { id: string; revision: number };
  author: PortableEntityRef;
  createdAt: string;
  updatedAt: string;
  status: 'draft' | 'active' | 'paused' | 'archived';
  members: FormationMember[];
  groups: Array<{ id: string; label: string }>;
  bindings: ResponsibilityBinding[];
  projections: Partial<Record<SurfaceKind, { renderer: string; preferences?: Record<string, unknown> }>>;
}

export function validateFormation(input: unknown): string[] {
  const value = input as Partial<FormationManifest>;
  const issues: string[] = [];
  if (value?.schema !== 'hapa.formation.v1') issues.push('Unsupported Formation schema.');
  if (!value?.id || !value?.name) issues.push('Formation id and name are required.');
  const memberKeys = new Set<string>();
  for (const member of value?.members ?? []) {
    const valid = validateEntityRef(member.entity);
    if (!valid.ok) issues.push(valid.reason);
    else if (memberKeys.has(entityKey(valid.value))) issues.push(`Duplicate member: ${valid.value.id}.`);
    else memberKeys.add(entityKey(valid.value));
  }
  for (const binding of value?.bindings ?? []) {
    if (!memberKeys.has(entityKey(binding.principal))) issues.push(`Binding principal ${binding.principal.id} is not a Formation member.`);
  }
  return issues;
}

export function cloneFormation(source: FormationManifest, id: string, name: string, author: PortableEntityRef, at: string): FormationManifest {
  return JSON.parse(JSON.stringify({ ...source, id, name, revision: 1, parent: { id: source.id, revision: source.revision }, author, createdAt: at, updatedAt: at, status: 'draft' }));
}

export function diffFormations(before: FormationManifest, after: FormationManifest) {
  const left = new Set(before.members.map((member) => entityKey(member.entity)));
  const right = new Set(after.members.map((member) => entityKey(member.entity)));
  return {
    added: after.members.filter((member) => !left.has(entityKey(member.entity))).map((member) => member.entity),
    removed: before.members.filter((member) => !right.has(entityKey(member.entity))).map((member) => member.entity),
    bindingsChanged: JSON.stringify(before.bindings) !== JSON.stringify(after.bindings),
    statusChanged: before.status !== after.status,
  };
}

export function projectFormation(manifest: FormationManifest, surface: 'overlay' | 'nexus' | 'list') {
  if (surface === 'list') return manifest.members.map((member) => ({ entity: member.entity, role: member.role, groupId: member.groupId, zone: member.zone }));
  const depthScale = surface === 'overlay' ? 0.2 : 1;
  return manifest.members.map((member) => ({ ...member, pose: { ...member.pose, z: member.pose.z * depthScale } }));
}

export type BehaviorKind = 'memory' | 'context' | 'policy' | 'tool' | 'trigger' | 'transform' | 'reviewer' | 'media' | 'routing';
export interface CardBehaviorDescriptor {
  id: string;
  kind: BehaviorKind;
  owner: PortableEntityRef;
  trusted: boolean;
  inputs: string[];
  outputs: string[];
  sideEffects: string[];
  permissions: string[];
  preview: string;
}

export interface CardBehaviorCommand { behaviorId: string; action: string; entity: PortableEntityRef; input?: unknown }

export class CardBehaviorRegistry {
  private readonly behaviors = new Map<string, CardBehaviorDescriptor>();
  register(descriptor: CardBehaviorDescriptor) { this.behaviors.set(descriptor.id, descriptor); }
  resolve(id: string) { return this.behaviors.get(id); }
  preview(command: CardBehaviorCommand) {
    const descriptor = this.behaviors.get(command.behaviorId);
    if (!descriptor) return { available: false, reason: 'No behavior adapter is installed. This card remains inert.' };
    if (!descriptor.trusted) return { available: false, reason: 'The behavior owner is not trusted. This card remains inert.', descriptor };
    return { available: true, reason: descriptor.preview, descriptor };
  }
}

export interface ResponsibilityInspection {
  bindingId: string;
  principal: string;
  process: string;
  role: string;
  status: ResponsibilityBinding['status'] | 'degraded' | 'conflict';
  since?: string;
  permissions: string[];
  runtime: AvatarRuntimeSnapshot;
  conflicts: string[];
  fallback: string;
  actions: Array<'activate' | 'pause' | 'replace' | 'revoke' | 'inspect'>;
}

export function inspectResponsibility(binding: ResponsibilityBinding, runtime: AvatarRuntimeSnapshot, conflicts: string[] = []): ResponsibilityInspection {
  const status = conflicts.length ? 'conflict' : runtime.status === 'degraded' ? 'degraded' : binding.status;
  return {
    bindingId: binding.id,
    principal: binding.principal.label ?? binding.principal.id,
    process: binding.scope.process.label ?? binding.scope.process.id,
    role: binding.scope.role,
    status,
    since: binding.activatedAt ?? binding.createdAt,
    permissions: [...binding.scope.permissions],
    runtime,
    conflicts,
    fallback: 'Revert to the process default context.',
    actions: binding.status === 'staged' || binding.status === 'paused' ? ['activate', 'replace', 'revoke', 'inspect'] : ['pause', 'replace', 'revoke', 'inspect'],
  };
}

export function summarizeExecution(events: ExecutionEvent[]) {
  const ordered = [...events].sort((a, b) => a.at.localeCompare(b.at));
  const latest = ordered.at(-1);
  return {
    runId: latest?.runId,
    bindingId: latest?.bindingId,
    status: latest?.kind ?? 'unknown',
    latencyMs: events.reduce((sum, event) => sum + (event.latencyMs ?? 0), 0),
    cost: events.reduce((sum, event) => sum + (event.costUsd ?? 0), 0),
    models: [...new Set(events.flatMap((event) => event.model ? [event.model] : []))],
    tools: [...new Set(events.flatMap((event) => event.tool ? [event.tool] : []))],
    inputs: [...new Set(events.flatMap((event) => event.inputRefs ?? []))],
    outputs: [...new Set(events.flatMap((event) => event.outputRefs ?? []))],
    sourceRevisions: Object.assign({}, ...events.map((event) => event.sourceRevisions ?? {})),
    errors: events.flatMap((event) => event.error ? [event.error] : []),
  };
}

export function placementAddressForMember(member: FormationMember, surface: SurfaceKind): PlacementAddress {
  return { surface, position: { x: member.pose.x, y: member.pose.y, z: member.pose.z }, slotId: member.role };
}
