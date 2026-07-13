import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { randomBytes } from 'crypto';

export const DEFAULT_OVERWATCH_PROJECT_ID = 'hapa-app-hapa-dev-proto';

export type OverwatchBoardEventType =
  | 'task_created'
  | 'task_status_changed'
  | 'task_moved'
  | 'task_comment'
  | 'checkpoint'
  | 'protocol_note';

export type OverwatchBoardLink = {
  label: string;
  href: string;
};

export type OverwatchBoardProtocol = {
  truthStatus: string;
  recordOwner: string;
  source: string;
  [key: string]: unknown;
};

export type OverwatchBoardEventInput = {
  id?: string;
  projectId?: string;
  ts?: string;
  actor?: string;
  type?: OverwatchBoardEventType;
  taskId?: string | null;
  parentEventId?: string | null;
  visibility?: 'project' | 'private';
  protocol?: Partial<OverwatchBoardProtocol> & Record<string, unknown>;
  links?: OverwatchBoardLink[];
  payload?: Record<string, unknown>;
  dryRun?: boolean;
};

export type OverwatchBoardEvent = {
  id: string;
  project_id: string;
  ts: string;
  actor: string;
  type: OverwatchBoardEventType;
  task_id: string | null;
  parent_event_id: string | null;
  visibility: 'project' | 'private';
  protocol: OverwatchBoardProtocol;
  links?: OverwatchBoardLink[];
  payload: Record<string, unknown>;
};

export type OverwatchBoardWritebackResult =
  | {
      ok: true;
      root: string;
      eventsPath: string;
      projectId: string;
      dryRun: boolean;
      event: OverwatchBoardEvent;
      bytes: number;
    }
  | { ok: false; root: string; projectId?: string; eventsPath?: string; error: string; message?: string };

export type OverwatchBoardStatus =
  | {
      ok: true;
      root: string;
      projectId: string;
      eventsPath: string;
      dataDirExists: boolean;
      projectDirExists: boolean;
      eventLogExists: boolean;
      writable: boolean;
      error?: string;
    }
  | {
      ok: false;
      root: string;
      projectId: string;
      eventsPath?: string;
      dataDirExists: boolean;
      projectDirExists: boolean;
      eventLogExists: boolean;
      writable: false;
      error: string;
      message?: string;
    };

const ALLOWED_EVENT_TYPES = new Set<OverwatchBoardEventType>([
  'task_created',
  'task_status_changed',
  'task_moved',
  'task_comment',
  'checkpoint',
  'protocol_note',
]);

const MAX_EVENT_BYTES = 128 * 1024;
const MAX_LINKS = 24;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const isValidProjectId = (projectId: string): boolean =>
  /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,127}$/.test(projectId) &&
  !projectId.includes('..') &&
  !projectId.includes('/') &&
  !projectId.includes('\\');

const normalizeString = (value: unknown, fallback: string, max: number): string => {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return fallback;
  return raw.slice(0, max);
};

const safeJsonSize = (value: unknown): number => Buffer.byteLength(JSON.stringify(value ?? null), 'utf8');

export const resolveOverwatchKanbanRoot = (): string => {
  const candidates = [
    process.env.HAPA_OVERWATCH_KANBAN_ROOT,
    path.join(os.homedir(), 'Documents', 'Codex', '2026-05-27', 'can-you-generate-me-some-concept', 'hapa-overwatch-kanban'),
    path.join(os.homedir(), 'Desktop', 'hapa-overwatch-kanban'),
    path.join(process.cwd(), 'hapa-overwatch-kanban'),
    path.join(process.cwd(), '..', 'hapa-overwatch-kanban'),
  ].filter((candidate): candidate is string => typeof candidate === 'string' && candidate.trim().length > 0);

  const found = candidates.find((candidate) => {
    try {
      return fs.existsSync(candidate) && fs.statSync(candidate).isDirectory();
    } catch {
      return false;
    }
  });

  return path.resolve(found || candidates[0] || path.join(os.homedir(), 'Desktop', 'hapa-overwatch-kanban'));
};

export const getOverwatchBoardEventsPath = (
  rootAbs: string,
  projectId: string = DEFAULT_OVERWATCH_PROJECT_ID,
): string | null => {
  if (!isValidProjectId(projectId)) return null;
  const root = path.resolve(rootAbs);
  const eventsPath = path.resolve(root, 'data', projectId, 'events.ndjson');
  if (!eventsPath.startsWith(root + path.sep)) return null;
  return eventsPath;
};

export const getOverwatchBoardWritebackStatus = (
  rootAbs: string = resolveOverwatchKanbanRoot(),
  projectId: string = DEFAULT_OVERWATCH_PROJECT_ID,
): OverwatchBoardStatus => {
  const root = path.resolve(rootAbs);
  const eventsPath = getOverwatchBoardEventsPath(root, projectId);
  if (!eventsPath) {
    return {
      ok: false,
      root,
      projectId,
      dataDirExists: false,
      projectDirExists: false,
      eventLogExists: false,
      writable: false,
      error: 'project_id_invalid',
    };
  }

  const dataDir = path.dirname(path.dirname(eventsPath));
  const projectDir = path.dirname(eventsPath);

  const dataDirExists = fs.existsSync(dataDir);
  const projectDirExists = fs.existsSync(projectDir);
  const eventLogExists = fs.existsSync(eventsPath);

  try {
    const rootStat = fs.statSync(root);
    if (!rootStat.isDirectory()) {
      return {
        ok: false,
        root,
        projectId,
        eventsPath,
        dataDirExists,
        projectDirExists,
        eventLogExists,
        writable: false,
        error: 'root_not_directory',
      };
    }
  } catch (err) {
    return {
      ok: false,
      root,
      projectId,
      eventsPath,
      dataDirExists,
      projectDirExists,
      eventLogExists,
      writable: false,
      error: 'root_not_found',
      message: err instanceof Error ? err.message : String(err),
    };
  }

  if (!dataDirExists || !projectDirExists || !eventLogExists) {
    return {
      ok: false,
      root,
      projectId,
      eventsPath,
      dataDirExists,
      projectDirExists,
      eventLogExists,
      writable: false,
      error: !dataDirExists ? 'data_dir_not_found' : !projectDirExists ? 'project_dir_not_found' : 'event_log_not_found',
    };
  }

  try {
    fs.accessSync(eventsPath, fs.constants.W_OK);
    return {
      ok: true,
      root,
      projectId,
      eventsPath,
      dataDirExists,
      projectDirExists,
      eventLogExists,
      writable: true,
    };
  } catch (err) {
    return {
      ok: false,
      root,
      projectId,
      eventsPath,
      dataDirExists,
      projectDirExists,
      eventLogExists,
      writable: false,
      error: 'event_log_not_writable',
      message: err instanceof Error ? err.message : String(err),
    };
  }
};

const normalizeLinks = (links: unknown): OverwatchBoardLink[] | null => {
  if (typeof links === 'undefined') return [];
  if (!Array.isArray(links)) return null;
  if (links.length > MAX_LINKS) return null;

  const out: OverwatchBoardLink[] = [];
  for (const link of links) {
    if (!isPlainObject(link)) return null;
    const label = normalizeString(link.label, '', 120);
    const href = normalizeString(link.href, '', 1000);
    if (!label || !href) return null;
    out.push({ label, href });
  }
  return out;
};

const normalizeProtocol = (protocol: unknown): OverwatchBoardProtocol | null => {
  if (typeof protocol !== 'undefined' && !isPlainObject(protocol)) return null;
  const input = isPlainObject(protocol) ? protocol : {};
  return {
    ...input,
    truthStatus: normalizeString(input.truthStatus, 'app_reported', 120),
    recordOwner: normalizeString(input.recordOwner, 'hapa-overwatch-kanban', 120),
    source: normalizeString(input.source, 'hapa-dev-proto-board-writeback', 160),
  };
};

const validateEventInput = (input: OverwatchBoardEventInput): { ok: true } | { ok: false; error: string } => {
  const type = input.type;
  if (!type || !ALLOWED_EVENT_TYPES.has(type)) return { ok: false, error: 'event_type_invalid' };

  const payload = input.payload;
  if (typeof payload !== 'undefined' && !isPlainObject(payload)) return { ok: false, error: 'payload_invalid' };
  if (safeJsonSize(payload || {}) > MAX_EVENT_BYTES) return { ok: false, error: 'payload_too_large' };

  const requiresTask = type === 'task_created' || type === 'task_status_changed' || type === 'task_moved' || type === 'task_comment';
  if (requiresTask && !normalizeString(input.taskId, '', 180)) return { ok: false, error: 'task_id_required' };

  if (type === 'task_created' && !normalizeString(payload?.title, '', 240)) return { ok: false, error: 'task_title_required' };
  if (type === 'task_status_changed' && !normalizeString(payload?.status || payload?.column || payload?.to, '', 80)) {
    return { ok: false, error: 'task_status_required' };
  }
  if (type === 'task_moved' && !normalizeString(payload?.to || payload?.column || payload?.status, '', 80)) {
    return { ok: false, error: 'task_destination_required' };
  }
  if (type === 'task_comment' && !normalizeString(payload?.body || payload?.summary || payload?.note, '', 8_000)) {
    return { ok: false, error: 'task_comment_body_required' };
  }

  if (normalizeLinks(input.links) === null) return { ok: false, error: 'links_invalid' };
  if (normalizeProtocol(input.protocol) === null) return { ok: false, error: 'protocol_invalid' };
  return { ok: true };
};

export const buildOverwatchBoardEvent = (
  input: OverwatchBoardEventInput,
  projectId: string = DEFAULT_OVERWATCH_PROJECT_ID,
  now: Date = new Date(),
): OverwatchBoardWritebackResult => {
  const normalizedProjectId = normalizeString(input.projectId, projectId, 128);
  const root = resolveOverwatchKanbanRoot();
  if (!isValidProjectId(normalizedProjectId)) {
    return { ok: false, root, projectId: normalizedProjectId, error: 'project_id_invalid' };
  }

  const validation = validateEventInput(input);
  if (!validation.ok) {
    return { ok: false, root, projectId: normalizedProjectId, error: validation.error };
  }

  const type = input.type as OverwatchBoardEventType;
  const payload = isPlainObject(input.payload) ? input.payload : {};
  const protocol = normalizeProtocol(input.protocol);
  const links = normalizeLinks(input.links);
  if (!protocol || !links) {
    return { ok: false, root, projectId: normalizedProjectId, error: !protocol ? 'protocol_invalid' : 'links_invalid' };
  }

  const tsCandidate = normalizeString(input.ts, '', 80);
  const ts = tsCandidate && !Number.isNaN(Date.parse(tsCandidate)) ? new Date(tsCandidate).toISOString() : now.toISOString();

  const event: OverwatchBoardEvent = {
    id: normalizeString(input.id, `evt_${now.getTime()}_${randomBytes(4).toString('hex')}`, 220),
    project_id: normalizedProjectId,
    ts,
    actor: normalizeString(input.actor, 'hapa-dev-proto', 120),
    type,
    task_id: normalizeString(input.taskId, '', 180) || null,
    parent_event_id: normalizeString(input.parentEventId, '', 220) || null,
    visibility: input.visibility === 'private' ? 'private' : 'project',
    protocol,
    payload,
  };

  if (links.length > 0) event.links = links;

  const bytes = safeJsonSize(event) + 1;
  if (bytes > MAX_EVENT_BYTES) {
    return { ok: false, root, projectId: normalizedProjectId, error: 'event_too_large' };
  }

  return {
    ok: true,
    root,
    eventsPath: '',
    projectId: normalizedProjectId,
    dryRun: true,
    event,
    bytes,
  };
};

export const appendOverwatchBoardEvent = (
  input: OverwatchBoardEventInput,
  options: { rootAbs?: string; projectId?: string; now?: Date; dryRun?: boolean } = {},
): OverwatchBoardWritebackResult => {
  const projectId = normalizeString(input.projectId, options.projectId || DEFAULT_OVERWATCH_PROJECT_ID, 128);
  const root = path.resolve(options.rootAbs || resolveOverwatchKanbanRoot());
  if (!isValidProjectId(projectId)) {
    return { ok: false, root, projectId, error: 'project_id_invalid' };
  }

  const built = buildOverwatchBoardEvent({ ...input, projectId }, projectId, options.now || new Date());
  if (!built.ok) return { ...built, root, projectId };

  const eventsPath = getOverwatchBoardEventsPath(root, projectId);
  if (!eventsPath) return { ok: false, root, projectId, error: 'project_id_invalid' };

  const status = getOverwatchBoardWritebackStatus(root, projectId);
  if (!status.ok) {
    return { ok: false, root, projectId, eventsPath, error: status.error, message: status.message };
  }

  const event = { ...built.event, project_id: projectId };
  const line = `${JSON.stringify(event)}\n`;
  const bytes = Buffer.byteLength(line, 'utf8');
  if (bytes > MAX_EVENT_BYTES) return { ok: false, root, projectId, eventsPath, error: 'event_too_large' };

  const dryRun = input.dryRun === true || options.dryRun === true;
  if (!dryRun) {
    try {
      fs.appendFileSync(eventsPath, line, { encoding: 'utf8', flag: 'a' });
    } catch (err) {
      return {
        ok: false,
        root,
        projectId,
        eventsPath,
        error: 'append_failed',
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return {
    ok: true,
    root,
    eventsPath,
    projectId,
    dryRun,
    event,
    bytes,
  };
};
