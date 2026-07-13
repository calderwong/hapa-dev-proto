import { app, ipcMain } from 'electron';
import { promises as fs } from 'fs';
import * as path from 'path';
import { readExecutionTelemetryEvents } from './execution-telemetry';
import { LOCAL_FORMATION_NODE_CAPABILITIES } from './formation-capabilities';

export const FORMATION_STORE_SCHEMA = 'hapa.formation-control-plane.v1';
export const FORMATION_CAPABILITIES = LOCAL_FORMATION_NODE_CAPABILITIES;

const unsafe = /(secret|password|api[_-]?key|credential)/i;
function validateState(value: any) {
  if (!value || value.schema !== FORMATION_STORE_SCHEMA || !value.handDeck || !value.formations) throw new Error('Formation control-plane state is invalid.');
  const raw = JSON.stringify(value); if (Buffer.byteLength(raw) > 5 * 1024 * 1024) throw new Error('Formation control-plane state exceeds 5 MB.');
  const walk = (input: unknown, at = 'state') => { if (!input || typeof input !== 'object') return; for (const [key, child] of Object.entries(input as Record<string, unknown>)) { if (unsafe.test(key)) throw new Error(`${at}.${key} must not contain secret material.`); walk(child, `${at}.${key}`); } };
  walk(value); return JSON.parse(raw);
}

const paths = () => { const dir = path.join(app.getPath('userData'), 'formations'); return { dir, state: path.join(dir, 'control-plane.json'), events: path.join(dir, 'events.ndjson') }; };

export async function readFormationState() { try { return validateState(JSON.parse(await fs.readFile(paths().state, 'utf8'))); } catch (error: any) { if (error?.code === 'ENOENT') return null; throw error; } }
export async function writeFormationState(value: unknown, actor = 'renderer') {
  const state = validateState(value); const p = paths(); await fs.mkdir(p.dir, { recursive: true, mode: 0o700 });
  const temp = `${p.state}.${process.pid}.tmp`; await fs.writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 }); await fs.rename(temp, p.state);
  const event = { schema: 'hapa.formation-store-event.v1', id: `formation-event-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, actor, type: 'state_committed', at: new Date().toISOString(), activeFormationId: state.activeFormationId, formationRevisions: Object.fromEntries(Object.values(state.formations as Record<string, any>).map((formation: any) => [formation.id, formation.revision])) };
  await fs.appendFile(p.events, `${JSON.stringify(event)}\n`, { mode: 0o600 }); return { ok: true, event, capabilities: FORMATION_CAPABILITIES };
}

export function initFormationStore() {
  ipcMain.handle('formation:get-state', () => readFormationState());
  ipcMain.handle('formation:put-state', (_event, state) => writeFormationState(state));
  ipcMain.handle('formation:get-capabilities', () => FORMATION_CAPABILITIES);
  ipcMain.handle('formation:list-execution-events', (_event, limit) => readExecutionTelemetryEvents(app.getPath('userData'), Number(limit) || 100));
}
