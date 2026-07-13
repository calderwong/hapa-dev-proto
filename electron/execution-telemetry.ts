import * as fs from 'fs';
import * as path from 'path';
import { validateExecutionEvent, type ExecutionEvent } from '@hapa/overcard/core';

export type PipelineExecutionEventKind = ExecutionEvent['kind'];
export type PipelineExecutionEvent = ExecutionEvent;

const capRefs = (refs?: string[]) => [...new Set((refs ?? []).filter((ref) => typeof ref === 'string').map((ref) => ref.slice(0, 300)))].slice(0, 512);

export function validateExecutionTelemetryEvent(input: unknown): PipelineExecutionEvent {
  const result = validateExecutionEvent(input);
  if (!result.ok) throw new Error(`Execution telemetry event is invalid and cannot contain unknown or raw fields: ${result.issues.map((issue) => issue.path).join(', ')}.`);
  const value = result.value;
  return {
    ...value,
    ...(value.model ? { model: value.model.slice(0, 200) } : {}),
    ...(value.tool ? { tool: value.tool.slice(0, 200) } : {}),
    ...(value.error ? { error: value.error.slice(0, 1000) } : {}),
    ...(value.inputRefs ? { inputRefs: capRefs(value.inputRefs) } : {}),
    ...(value.outputRefs ? { outputRefs: capRefs(value.outputRefs) } : {}),
    ...(value.sourceRevisions ? { sourceRevisions: Object.fromEntries(Object.entries(value.sourceRevisions).slice(0, 128).map(([key, revision]) => [key.slice(0, 160), String(revision).slice(0, 160)])) } : {}),
  };
}

export function appendExecutionTelemetryEvent(root: string, input: unknown): string {
  const event = validateExecutionTelemetryEvent(input);
  const directory = path.join(root, 'telemetry', 'execution');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, 'events.ndjson');
  fs.appendFileSync(file, `${JSON.stringify(event)}\n`, { encoding: 'utf8', mode: 0o600 });
  return file;
}

export function readExecutionTelemetryEvents(root: string, limit = 100): PipelineExecutionEvent[] {
  const file = path.join(root, 'telemetry', 'execution', 'events.ndjson');
  try {
    return fs.readFileSync(file, 'utf8').split(/\n/).filter(Boolean).slice(-Math.max(1, Math.min(1000, limit))).map((line) => validateExecutionTelemetryEvent(JSON.parse(line)));
  } catch (error: any) { if (error?.code === 'ENOENT') return []; throw error; }
}
