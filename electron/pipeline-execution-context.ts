import { validateRuntimeContext, type RuntimeContext } from '@hapa/overcard/core';

export type PipelineExecutionContext = RuntimeContext;

function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) freeze(child);
  }
  return value;
}

export function validatePipelineExecutionContext(input: unknown): PipelineExecutionContext | undefined {
  if (input == null) return undefined;
  const result = validateRuntimeContext(input);
  if (!result.ok) throw new Error(`Invalid canonical RuntimeContext: ${result.issues.map((issue) => `${issue.path} ${issue.message}`).join('; ')}`);
  const value = result.value;
  if (value.process.sourceSystem !== 'hapa-dev-proto' || value.process.entityId !== 'hell-week' || value.processVersion !== '1.0.0') throw new Error('RuntimeContext does not target this Hell Week adapter version.');
  if (value.role && !new Set(['manager', 'context', 'card-author', 'media', 'reviewer', 'policy', 'output']).has(value.role)) throw new Error(`Unsupported Hell Week responsibility role: ${value.role}.`);
  if (value.binding && (!value.principal?.entityId || value.principal.availability === 'unavailable')) throw new Error('Bound Hell Week RuntimeContext requires an available executable principal.');
  return freeze(structuredClone(value));
}

export function pipelineExecutionContextSummary(context?: PipelineExecutionContext) {
  if (!context) return { mode: 'defaults', label: 'Hell Week defaults', status: 'ready' };
  return {
    mode: context.binding ? 'binding' : 'defaults', snapshotId: context.snapshotId, bindingId: context.binding?.id,
    formationId: context.formation?.id, formationRevision: context.formation?.revision,
    principalId: context.principal?.entityId, principalLabel: context.principal?.label, role: context.role,
    model: context.provider && context.model ? `${context.provider}/${context.model}` : 'Hell Week default',
    memoryMode: context.memory.mode, deckRevisions: context.collectionRefs.map((deck) => `${deck.id}@${deck.revision}`),
    sourceRevisions: context.sourceRevisions, status: 'ready',
  };
}

function personalityPrompt(context: PipelineExecutionContext) {
  const value = context.settings.personalityPrompt;
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export function scopedPipelinePrompt(context: PipelineExecutionContext | undefined, stage: 'leo' | 'thor' | 'media'): string {
  if (!context?.binding) return '';
  const common = [`ACTIVE RESPONSIBILITY SNAPSHOT: ${context.snapshotId}`, `Responsible identity: ${context.principal?.label || context.principal?.entityId}`, `Role: ${context.role}`, `Formation: ${context.formation?.id || 'none'}@${context.formation?.revision ?? 'n/a'}`];
  const personality = personalityPrompt(context);
  if (stage !== 'media' && personality) common.push(`Scoped personality guidance: ${personality}`);
  if (stage === 'leo') common.push(`Memory mode: ${context.memory.mode}; permitted memory scopes: ${context.memory.scopes.join(', ') || 'none'}`, `Context Deck revisions: ${context.collectionRefs.map((deck) => `${deck.id}@${deck.revision}`).join(', ') || 'none'}`);
  if (stage === 'thor') common.push(`Permitted tools: ${context.toolRefs.map((tool) => tool.entityId).join(', ') || 'none'}`, `Policy/settings snapshot: ${JSON.stringify(context.settings)}`);
  if (stage === 'media') common.push(`Media settings snapshot: ${JSON.stringify(context.settings)}`);
  common.push('Use only the scoped fields above for this stage. Do not infer additional authority, memory, tools, or secrets.');
  return `\n\n${common.join('\n')}\n`;
}
