import { resolveAvatarRuntimeContext, type ResponsibilityBinding } from '../placement/contracts.ts';
import { CHAT_PROCESS_ADAPTER, resolveExecutionContext, runtimePersonalityPrompt, type FrozenExecutionContext } from '../placement/runtime.ts';

export interface PhamiliarCapabilityLike {
  id: string;
  name?: string;
  provider?: string;
  modelId?: string;
  config?: Record<string, unknown>;
  systemPrompt?: string;
  appendPrompt?: string;
}

export interface PhamiliarLike {
  id: string;
  name?: string;
  coreName?: string;
  version?: string | number;
  updatedAt?: string | number;
}

export interface PhamiliarChatBindingSnapshot {
  schema: 'hapa.phamiliar-chat-binding.v1';
  binding: ResponsibilityBinding;
  runtime: ReturnType<typeof resolveAvatarRuntimeContext>;
  context: FrozenExecutionContext;
  appendPrompt?: string;
}

export function createPhamiliarChatBinding(pet: PhamiliarLike, capability: PhamiliarCapabilityLike, at: string): PhamiliarChatBindingSnapshot {
  if (!pet?.id || !capability?.id || !capability.provider || !capability.modelId) throw new Error('Phamiliar capability requires pet, capability, provider, and model identity.');
  const revision = String(pet.version ?? pet.updatedAt ?? 'legacy');
  const visual = { schema: 'hapa.entity-ref.v1' as const, kind: 'avatar' as const, id: pet.id, label: pet.name ?? pet.id, availability: 'available' as const, revision, source: pet.coreName ?? 'pet-core' };
  const binding: ResponsibilityBinding = {
    schema: 'hapa.responsibility-binding.v1', id: `chat:${pet.id}:${capability.id}`, principal: visual,
    scope: { process: CHAT_PROCESS_ADAPTER.process, role: 'responder', permissions: ['chat.respond'] }, status: 'active', createdAt: at, createdBy: 'active-phamiliar-selection', activatedAt: at, activatedBy: 'active-phamiliar-selection',
    provenance: { source: pet.coreName ?? `pet:${pet.id}`, revision },
  };
  const runtime = resolveAvatarRuntimeContext({
    visualAvatar: visual, executableAgent: visual,
    personality: { prompt: capability.systemPrompt?.trim() || 'Use the selected Phamiliar capability without additional personality overrides.', revision: `${revision}:${capability.id}`, owner: pet.id },
    capability: { id: capability.id, revision, owner: pet.id }, provider: capability.provider, model: capability.modelId,
    tools: [], decks: [], memoryScopes: [], settings: capability.config ?? {},
  }, at);
  if (runtime.status !== 'ready') throw new Error(runtime.issues.join(' '));
  const context = resolveExecutionContext({ adapter: CHAT_PROCESS_ADAPTER, binding, runtime, memoryMode: 'none', processOverrides: capability.config ?? {}, resolvedAt: at, snapshotId: `chat-context:${pet.id}:${capability.id}:${revision}` });
  return { schema: 'hapa.phamiliar-chat-binding.v1', binding, runtime, context, appendPrompt: capability.appendPrompt?.trim() || undefined };
}

export function applyPhamiliarChatContext(snapshot: PhamiliarChatBindingSnapshot | undefined, text: string): string {
  if (!snapshot || snapshot.binding.status !== 'active') return text;
  let result = text;
  const personality = runtimePersonalityPrompt(snapshot.context);
  if (personality) result = `${personality}\n\n${result}`;
  if (snapshot.appendPrompt) result = `${result}\n\n${snapshot.appendPrompt}`;
  return result;
}
