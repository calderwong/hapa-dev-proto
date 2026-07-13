import {
  SCHEMAS,
  migrateLegacyEntityRef,
  validateRuntimeContext,
  type EntityRef,
  type ProcessDefinition,
  type RuntimeContext,
} from '@hapa/overcard/core';
import type { AvatarRuntimeSnapshot, PortableEntityRef, ResponsibilityBinding } from './contracts.ts';
import type { EntityCollection, HandDeckState } from './services.ts';

export type ProcessSocketRole = 'manager' | 'context' | 'card-author' | 'media' | 'reviewer' | 'policy' | 'output' | 'responder';
export interface ProcessSocketDefinition {
  id: string;
  role: ProcessSocketRole;
  label: string;
  required: boolean;
  accepts: Array<'avatar' | 'card' | 'deck' | 'set'>;
  capabilities: string[];
}

/** Consumer metadata retained for legacy UI call sites; `definition` is the canonical process contract. */
export interface ProcessAdapterDefinition {
  id: string;
  version: string;
  label: string;
  process: PortableEntityRef;
  sockets: ProcessSocketDefinition[];
  defaultContextLabel: string;
  definition: ProcessDefinition;
}

function defineAdapter(input: Omit<ProcessAdapterDefinition, 'definition'>): ProcessAdapterDefinition {
  const process = migrateLegacyEntityRef(input.process, 'process');
  return {
    ...input,
    definition: {
      schema: SCHEMAS.processDefinition,
      id: input.id,
      version: input.version,
      process,
      sockets: input.sockets.map((socket) => ({
        id: socket.id,
        label: socket.label,
        role: socket.role,
        accepts: socket.accepts,
        capacity: 1,
        effect: socket.role === 'manager' || socket.role === 'responder' ? 'authority' : socket.role === 'output' ? 'output' : 'context',
        requiredCapabilities: socket.capabilities,
        requiredPermissions: socket.capabilities,
        activation: socket.role === 'manager' || socket.role === 'responder' ? 'human-gate' : 'confirm',
        interruptionPolicy: 'pause-at-checkpoint',
      })),
      defaultContextLabel: input.defaultContextLabel,
      ownerNodeId: 'hapa-dev-proto',
    },
  };
}

export const HELL_WEEK_PROCESS_ADAPTER = defineAdapter({
  id: 'hapa-dev-proto:hell-week', version: '1.0.0', label: 'Hell Week',
  process: { schema: 'hapa.entity-ref.v1', kind: 'process', id: 'hell-week', label: 'Hell Week', availability: 'available', source: 'hapa-dev-proto' },
  defaultContextLabel: 'Hell Week defaults (Leo, Thor, configured providers)',
  sockets: [
    { id: 'manager', role: 'manager', label: 'Manager', required: false, accepts: ['avatar'], capabilities: ['process.manage'] },
    { id: 'context', role: 'context', label: 'Context', required: false, accepts: ['card', 'deck', 'set'], capabilities: ['context.read'] },
    { id: 'card-author', role: 'card-author', label: 'Card Author', required: false, accepts: ['avatar'], capabilities: ['card.author'] },
    { id: 'media', role: 'media', label: 'Media', required: false, accepts: ['avatar', 'card'], capabilities: ['media.generate'] },
    { id: 'reviewer', role: 'reviewer', label: 'Reviewer', required: false, accepts: ['avatar', 'card'], capabilities: ['review.perform'] },
    { id: 'policy', role: 'policy', label: 'Policy', required: false, accepts: ['card', 'deck'], capabilities: ['policy.apply'] },
    { id: 'output', role: 'output', label: 'Output', required: false, accepts: ['deck', 'set'], capabilities: ['output.write'] },
  ],
});

export const CHAT_PROCESS_ADAPTER = defineAdapter({
  id: 'hapa-dev-proto:chat', version: '1.0.0', label: 'Hapa Chat',
  process: { schema: 'hapa.entity-ref.v1', kind: 'process', id: 'chat', label: 'Hapa Chat', availability: 'available', source: 'hapa-dev-proto' },
  defaultContextLabel: 'Explicit Chat provider/model defaults',
  sockets: [{ id: 'responder', role: 'responder', label: 'Responder', required: false, accepts: ['avatar'], capabilities: ['chat.respond'] }],
});

export type MemoryMode = RuntimeContext['memory']['mode'];
export type FrozenExecutionContext = RuntimeContext;

export interface ResolveExecutionContextInput {
  adapter: ProcessAdapterDefinition;
  binding?: ResponsibilityBinding;
  runtime?: AvatarRuntimeSnapshot;
  handDeck?: HandDeckState;
  deckIds?: string[];
  formation?: { id: string; revision: number };
  memoryMode?: MemoryMode;
  processOverrides?: Record<string, unknown>;
  secretRefs?: string[];
  budget?: { tokens?: number; cost?: number; toolCalls?: number };
  resolvedAt: string;
  snapshotId?: string;
}

function collectionRef(collection: EntityCollection) {
  return { id: collection.id, revision: collection.revision, memberKeys: collection.members.map((member) => entityKey(migrateLegacyEntityRef(member))) };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function entityKey(entity: EntityRef) { return `${entity.sourceSystem}:${entity.entityType}:${entity.entityId}${entity.revision ? `@${entity.revision}` : ''}`; }
function toolRef(id: string): EntityRef { return { schema: SCHEMAS.entityRef, sourceSystem: 'hapa-dev-proto', entityType: 'tool', entityId: id, availability: 'available', label: id }; }

export function resolveExecutionContext(input: ResolveExecutionContextInput): FrozenExecutionContext {
  const runtime = input.runtime;
  const selectedDecks = (input.deckIds ?? []).map((id) => input.handDeck?.collections[id]).filter((deck): deck is EntityCollection => !!deck);
  const settings = { ...(runtime?.settings ?? {}), ...(runtime?.personality?.prompt ? { personalityPrompt: runtime.personality.prompt } : {}), ...(input.processOverrides ?? {}) };
  const sourceRevisions: Record<string, string> = {};
  if (input.formation) sourceRevisions.formation = String(input.formation.revision);
  if (input.binding?.provenance.revision) sourceRevisions.binding = input.binding.provenance.revision;
  if (runtime?.personality?.revision) sourceRevisions.personality = runtime.personality.revision;
  if (runtime?.capability?.revision) sourceRevisions.capability = runtime.capability.revision;
  for (const deck of selectedDecks) sourceRevisions[`deck:${deck.id}`] = String(deck.revision);
  const snapshotId = input.snapshotId ?? `context-${crypto.randomUUID()}`;
  const context: RuntimeContext = {
    schema: SCHEMAS.runtimeContext,
    snapshotId,
    process: input.adapter.definition.process,
    processVersion: input.adapter.version,
    ...(input.formation ? { formation: input.formation } : {}),
    ...(input.binding ? { binding: { id: input.binding.id, revision: input.binding.provenance.revision ?? '1' } } : {}),
    ...(input.binding?.principal || runtime?.executableAgent ? { principal: migrateLegacyEntityRef(input.binding?.principal ?? runtime!.executableAgent!, 'avatar') } : {}),
    ...(input.binding?.scope.role ? { role: input.binding.scope.role } : {}),
    mode: input.binding ? (input.binding.scope.role === 'reviewer' ? 'reviewer' : 'operator') : 'default',
    contextRefs: selectedDecks.flatMap((deck) => deck.members.map((member) => migrateLegacyEntityRef(member))),
    collectionRefs: selectedDecks.map(collectionRef),
    memory: { mode: input.memoryMode ?? (runtime?.memoryScopes?.length ? 'personal' : 'none'), scopes: [...new Set(runtime?.memoryScopes ?? [])], resultRefs: [] },
    ...(runtime?.provider ? { provider: runtime.provider } : {}),
    ...(runtime?.model ? { model: runtime.model } : {}),
    toolRefs: [...new Set(runtime?.tools ?? [])].map(toolRef),
    settings,
    secretRefs: [...new Set(input.secretRefs ?? [])],
    permissions: [...new Set(input.binding?.scope.permissions ?? [])],
    sourceRevisions,
    ...(input.budget ? { budget: { ...(input.budget.tokens != null ? { tokens: input.budget.tokens } : {}), ...(input.budget.cost != null ? { costUsd: input.budget.cost } : {}), ...(input.budget.toolCalls != null ? { toolCalls: input.budget.toolCalls } : {}) } } : {}),
    fallback: { mode: 'process-default', reason: input.binding ? 'Use process defaults if the active binding is paused, revoked, unavailable, or fails validation.' : 'No active binding; preserve current process defaults.' },
    resolvedAt: input.resolvedAt,
    traceId: snapshotId,
  };
  const validation = validateRuntimeContext(context);
  if (!validation.ok) throw new Error(`Invalid canonical RuntimeContext; secret values require a secret reference: ${validation.issues.map((issue) => `${issue.path} ${issue.message}`).join('; ')}`);
  return deepFreeze(validation.value);
}

export function runtimePersonalityPrompt(context: RuntimeContext | undefined): string | undefined {
  const value = context?.settings.personalityPrompt;
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export function previewExecutionContext(context: FrozenExecutionContext) {
  return {
    identity: context.principal?.label ?? context.principal?.entityId ?? 'Process defaults', role: context.role ?? 'default',
    personality: runtimePersonalityPrompt(context) ? 'custom' : 'process default',
    memory: `${context.memory.mode}${context.memory.scopes.length ? ` (${context.memory.scopes.length} scopes)` : ''}`,
    decks: context.collectionRefs.map((deck) => `${deck.id}@${deck.revision}`),
    tools: context.toolRefs.map((tool) => tool.entityId), model: context.provider && context.model ? `${context.provider}/${context.model}` : 'process default',
    budget: context.budget ?? {}, fallback: context.fallback.reason, revisions: { ...context.sourceRevisions },
  };
}

export function validateContextForAdapter(context: FrozenExecutionContext, adapter: ProcessAdapterDefinition): string[] {
  const issues: string[] = [];
  if (context.process.entityId !== adapter.definition.process.entityId || context.processVersion !== adapter.version) issues.push('Execution context targets an incompatible process adapter.');
  if (context.binding && !context.principal) issues.push('A bound context requires an executable principal.');
  if (context.principal?.availability && context.principal.availability !== 'available') issues.push('The responsible principal is unavailable.');
  if (context.role && !adapter.sockets.some((socket) => socket.role === context.role)) issues.push(`Role ${context.role} is not declared by ${adapter.label}.`);
  return issues;
}
