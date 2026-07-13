import { promises as fs } from 'fs';
import * as path from 'path';
import { validatePipelineExecutionContext, type PipelineExecutionContext } from './pipeline-execution-context.ts';

export const HELL_WEEK_RUN_INBOX_SCHEMA = 'hapa.hell-week-run-inbox.v1';
export type HellWeekBindingControl = 'active' | 'paused' | 'revoked' | 'removed';
type Inbox = { schema: typeof HELL_WEEK_RUN_INBOX_SCHEMA; revision: number; pending?: PipelineExecutionContext; pendingBindingStatus?: HellWeekBindingControl; consumed?: { snapshotId: string; runId: string; at: string }; updatedAt: string };

const files = (root: string) => { const dir = path.join(root, 'overcard', 'hell-week'); return { dir, inbox: path.join(dir, 'run-inbox.json'), events: path.join(dir, 'events.ndjson') }; };
const empty = (): Inbox => ({ schema: HELL_WEEK_RUN_INBOX_SCHEMA, revision: 0, updatedAt: new Date(0).toISOString() });

export async function readHellWeekRunInbox(root: string): Promise<Inbox> {
  try { const value = JSON.parse(await fs.readFile(files(root).inbox, 'utf8')); return value?.schema === HELL_WEEK_RUN_INBOX_SCHEMA ? value : empty(); }
  catch (error: any) { if (error?.code === 'ENOENT') return empty(); throw error; }
}

export async function stageHellWeekRunContext(root: string, input: unknown, actor = 'hapa-avatar-builder', at = new Date().toISOString()) {
  const context = validatePipelineExecutionContext(input);
  if (!context?.binding) throw new Error('Next-run context requires an active responsibility binding.');
  const current = await readHellWeekRunInbox(root);
  const next: Inbox = { schema: HELL_WEEK_RUN_INBOX_SCHEMA, revision: current.revision + 1, pending: context, pendingBindingStatus: 'active', consumed: current.consumed, updatedAt: at };
  await persist(root, next, { type: 'next_run_staged', actor, at, snapshotId: context.snapshotId, bindingId: context.binding.id, formation: context.formation, sourceRevisions: context.sourceRevisions, traceId: context.traceId });
  return summary(next);
}

export async function controlHellWeekBinding(root: string, input: { bindingId: string; status: HellWeekBindingControl; actor: string; at: string }) {
  if (!['active', 'paused', 'revoked', 'removed'].includes(input.status)) throw new Error('Unsupported Hell Week binding status.');
  const current = await readHellWeekRunInbox(root);
  const matches = current.pending?.binding?.id === input.bindingId;
  const next: Inbox = { ...current, revision: current.revision + 1, pendingBindingStatus: input.status, ...(input.status === 'active' ? {} : { pending: undefined }), updatedAt: input.at };
  await persist(root, next, { type: `binding_${input.status}`, actor: input.actor, at: input.at, bindingId: input.bindingId, pendingMatched: matches, currentRun: input.status === 'paused' ? 'pause-at-checkpoint' : 'immutable-until-complete', nextRun: input.status === 'active' ? 'bound-if-staged' : 'process-defaults' });
  return { ...summary(next), currentRun: input.status === 'paused' ? 'pause-at-checkpoint' : 'immutable-until-complete', nextRun: input.status === 'active' ? 'bound-if-staged' : 'process-defaults' };
}

export async function consumePendingHellWeekContext(root: string, runId: string, at = new Date().toISOString()): Promise<PipelineExecutionContext | undefined> {
  const current = await readHellWeekRunInbox(root);
  if (!current.pending || current.pendingBindingStatus !== 'active') return undefined;
  const context = current.pending;
  const next: Inbox = { schema: HELL_WEEK_RUN_INBOX_SCHEMA, revision: current.revision + 1, pendingBindingStatus: current.pendingBindingStatus, consumed: { snapshotId: context.snapshotId, runId, at }, updatedAt: at };
  await persist(root, next, { type: 'next_run_consumed', actor: 'hapa-dev-proto', at, runId, snapshotId: context.snapshotId, bindingId: context.binding?.id, sourceRevisions: context.sourceRevisions, traceId: context.traceId });
  return context;
}

function summary(value: Inbox) { return { schema: value.schema, revision: value.revision, pending: value.pending ? { snapshotId: value.pending.snapshotId, bindingId: value.pending.binding?.id, principalId: value.pending.principal?.entityId, formation: value.pending.formation, collectionRefs: value.pending.collectionRefs.map((item) => ({ id: item.id, revision: item.revision })), sourceRevisions: value.pending.sourceRevisions, traceId: value.pending.traceId } : null, pendingBindingStatus: value.pendingBindingStatus, consumed: value.consumed, fallback: value.pending ? 'bound-next-run' : 'process-defaults', updatedAt: value.updatedAt } as const; }

async function persist(root: string, inbox: Inbox, event: Record<string, unknown>) {
  const target = files(root); await fs.mkdir(target.dir, { recursive: true, mode: 0o700 });
  const temp = `${target.inbox}.${process.pid}.tmp`; await fs.writeFile(temp, `${JSON.stringify(inbox, null, 2)}\n`, { mode: 0o600 }); await fs.rename(temp, target.inbox);
  await fs.appendFile(target.events, `${JSON.stringify({ schema: 'hapa.hell-week-run-event.v1', id: `hell-week-run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ...event })}\n`, { mode: 0o600 });
}
