import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ChildProcess, spawn } from 'child_process';


const normalizeToken = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.toLowerCase().startsWith('bearer ')
    ? trimmed.slice('bearer '.length).trim()
    : trimmed;
};

const readTextFile = (filePath: string): string | undefined => {
  try {
    const text = fs.readFileSync(filePath, 'utf-8').trim();
    return text || undefined;
  } catch {
    return undefined;
  }
};

const trimBaseUrl = (value: unknown): string => {
  return String(value || '').trim().replace(/\/+$/g, '');
};

const joinUrl = (base: string, pathname: string): string => {
  const baseTrimmed = base.replace(/\/+$/, '');
  const pathTrimmed = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${baseTrimmed}${pathTrimmed}`;
};

const fetchWithTimeout = async (
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> => {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(t);
  }
};

export const getHapaMediaNodeBaseUrl = (): string => {
  const explicit = typeof process.env.HAPA_MEDIA_NODE_BASE_URL === 'string'
    ? process.env.HAPA_MEDIA_NODE_BASE_URL.trim()
    : '';
  if (explicit) return trimBaseUrl(explicit);

  const host = typeof process.env.HAPA_MEDIA_NODE_HOST === 'string'
    ? process.env.HAPA_MEDIA_NODE_HOST.trim() || '127.0.0.1'
    : '127.0.0.1';

  const portRaw = typeof process.env.HAPA_MEDIA_NODE_PORT === 'string'
    ? process.env.HAPA_MEDIA_NODE_PORT.trim()
    : '8723';
  const port = Number.parseInt(portRaw, 10);
  const safePort = Number.isFinite(port) && port > 0 ? port : 8723;

  return `http://${host}:${safePort}`;
};

export const getHapaMediaNodeToken = (): string => {
  const direct = normalizeToken(process.env.HAPA_MEDIA_NODE_TOKEN);
  if (direct) return direct;

  const filePath = typeof process.env.HAPA_MEDIA_NODE_TOKEN_FILE === 'string'
    ? process.env.HAPA_MEDIA_NODE_TOKEN_FILE.trim()
    : '';
  if (filePath) {
    const fromFile = normalizeToken(readTextFile(filePath));
    if (fromFile) return fromFile;
  }

  const homeCandidate = path.join(os.homedir(), 'hapa-mlx-station', '.node_token');
  const fromHome = normalizeToken(readTextFile(homeCandidate));
  if (fromHome) return fromHome;

  throw new Error(
    'Hapa Media Node token not configured. Set HAPA_MEDIA_NODE_TOKEN (or HAPA_MEDIA_NODE_TOKEN_FILE).',
  );
};

export const isHapaMediaNodeConfigured = (): boolean => {
  try {
    getHapaMediaNodeToken();
    return true;
  } catch {
    return false;
  }
};

export type HapaMediaImageGenerationRequest = {
  mode: string;
  prompt: string;
  negative_prompt?: string;
  model?: string;
  base_model?: string;
  steps?: number;
  seed?: number;
  width?: number;
  height?: number;
  quantize?: number;
  guidance?: number;
  low_ram?: boolean;
  lora_style?: string;
  lora_paths?: string[];
  lora_scales?: number[];
  [key: string]: unknown;
};

export type HapaMediaEnqueueResponse = {
  api_version?: string;
  time?: string;
  task_id: string;
};

export type HapaMediaTaskResponse = {
  api_version?: string;
  time?: string;
  task_id: string;
  status: string;
  stage?: string;
  progress?: number;
  error?: unknown;
  result?: {
    asset_id?: string;
    download_url?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export type HapaMediaDownloadResponse = {
  buffer: Buffer;
  contentType: string | null;
};

const requestJson = async <T>(
  method: 'GET' | 'POST',
  pathname: string,
  options: {
    baseUrl?: string;
    token?: string;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<T> => {
  const baseUrl = trimBaseUrl(options.baseUrl || getHapaMediaNodeBaseUrl());
  const token = options.token || getHapaMediaNodeToken();
  const url = joinUrl(baseUrl, pathname);
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 60_000;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };

  let body: string | undefined;
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body ?? {});
  }

  const res = await fetchWithTimeout(
    url,
    {
      method,
      headers,
      body,
    },
    timeoutMs,
  );

  const text = await res.text();
  let json: any;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const detail = json?.detail || json?.error || json || text;
    const suffix =
      typeof detail === 'string'
        ? detail.slice(0, 800)
        : detail
          ? JSON.stringify(detail).slice(0, 800)
          : '';
    throw new Error(`Hapa Media Node request failed (${res.status}${res.statusText ? ` ${res.statusText}` : ''})${suffix ? `: ${suffix}` : ''}`);
  }

  return (json ?? {}) as T;
};

const requestBinary = async (
  pathname: string,
  options: {
    baseUrl?: string;
    token?: string;
    timeoutMs?: number;
  } = {},
): Promise<HapaMediaDownloadResponse> => {
  const baseUrl = trimBaseUrl(options.baseUrl || getHapaMediaNodeBaseUrl());
  const token = options.token || getHapaMediaNodeToken();
  const url = joinUrl(baseUrl, pathname);
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 60_000;

  const res = await fetchWithTimeout(
    url,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    timeoutMs,
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Hapa Media Node download failed (${res.status}${res.statusText ? ` ${res.statusText}` : ''}): ${errText.slice(0, 800)}`);
  }

  const arr = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    contentType: res.headers.get('content-type'),
  };
};

export const hapaMediaNodeEnqueueImage = async (
  payload: HapaMediaImageGenerationRequest,
  options?: { baseUrl?: string; token?: string; timeoutMs?: number },
): Promise<HapaMediaEnqueueResponse> => {
  return requestJson<HapaMediaEnqueueResponse>('POST', '/v1/images/generations', {
    ...options,
    body: payload,
  });
};

export const hapaMediaNodeGetTask = async (
  taskId: string,
  options?: { baseUrl?: string; token?: string; timeoutMs?: number },
): Promise<HapaMediaTaskResponse> => {
  const safeId = String(taskId || '').trim();
  if (!safeId) throw new Error('taskId is required');
  return requestJson<HapaMediaTaskResponse>('GET', `/v1/tasks/${encodeURIComponent(safeId)}`, {
    ...options,
  });
};

export const hapaMediaNodeDownloadAsset = async (
  assetId: string,
  options?: { baseUrl?: string; token?: string; timeoutMs?: number },
): Promise<HapaMediaDownloadResponse> => {
  const safeId = String(assetId || '').trim();
  if (!safeId) throw new Error('assetId is required');
  return requestBinary(`/v1/assets/${encodeURIComponent(safeId)}/download`, { ...options });
};

export const waitForHapaMediaNodeTask = async (
  taskId: string,
  options: {
    baseUrl?: string;
    token?: string;
    timeoutMs?: number;
    pollIntervalMs?: number;
  } = {},
): Promise<{ task: HapaMediaTaskResponse; assetId: string }> => {
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 5 * 60_000;
  const pollIntervalMs =
    typeof options.pollIntervalMs === 'number' && options.pollIntervalMs > 0 ? options.pollIntervalMs : 750;

  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const task = await hapaMediaNodeGetTask(taskId, {
      baseUrl: options.baseUrl,
      token: options.token,
      timeoutMs: 30_000,
    });

    const status = String(task?.status || '').toLowerCase();
    if (status === 'succeeded') {
      const assetId = String(task?.result?.asset_id || '').trim();
      if (!assetId) {
        throw new Error('Hapa Media Node task succeeded but no asset_id was returned');
      }
      return { task, assetId };
    }

    if (status === 'failed' || status === 'cancelled') {
      const err = task?.error ? JSON.stringify(task.error).slice(0, 800) : '';
      throw new Error(`Hapa Media Node task ${status}${err ? `: ${err}` : ''}`);
    }

    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  throw new Error(`Hapa Media Node task timed out after ${timeoutMs}ms`);
};

let hapaMediaNodeProcess: ChildProcess | null = null;
let hapaMediaNodeLastError: string | undefined;
let hapaMediaNodeStartPromise: Promise<void> | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const getHapaMediaNodeProcess = () => hapaMediaNodeProcess;
export const setHapaMediaNodeProcess = (proc: ChildProcess | null) => { hapaMediaNodeProcess = proc; };
export const getHapaMediaNodeLastError = () => hapaMediaNodeLastError;
export const setHapaMediaNodeLastError = (err: string | undefined) => { hapaMediaNodeLastError = err; };

export const checkHapaMediaNodeHealth = async (): Promise<boolean> => {
  const baseUrl = getHapaMediaNodeBaseUrl();
  try {
    const response = await fetch(`${baseUrl}/health`, { method: 'GET' });
    if (!response.ok) return false;
    const data = await response.json().catch(() => null);
    return data?.ok === true;
  } catch {
    return false;
  }
};

const getHapaMediaNodeLaunchConfigInternal = () => {
  const baseUrl = getHapaMediaNodeBaseUrl();
  const parsed = new URL(baseUrl);
  const hostname = String(parsed.hostname || '').trim() || '127.0.0.1';
  if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
    throw new Error(`Auto-launch only supports local Hapa Media Node hosts. Current host: ${hostname}`);
  }

  const installDir = path.join(os.homedir(), 'hapa-mlx-station');
  const port = Number.parseInt(parsed.port || '8723', 10);
  const safePort = Number.isFinite(port) && port > 0 ? port : 8723;
  const token = getHapaMediaNodeToken();
  const pythonCandidates = [
    path.join(installDir, '.venv', 'bin', 'python3'),
    path.join(installDir, '.venv', 'bin', 'python'),
  ];
  const pythonPath = pythonCandidates.find((candidate) => fs.existsSync(candidate)) || 'python3';

  return {
    installDir,
    pythonPath,
    host: hostname,
    port: safePort,
    token,
  };
};

export const ensureHapaMediaNodeRunning = async (): Promise<void> => {
  if (await checkHapaMediaNodeHealth()) return;
  if (hapaMediaNodeStartPromise) {
    await hapaMediaNodeStartPromise;
    return;
  }

  hapaMediaNodeStartPromise = (async () => {
    if (await checkHapaMediaNodeHealth()) return;

    const launch = getHapaMediaNodeLaunchConfigInternal();
    const moduleEntry = path.join(launch.installDir, 'hapa_media_node', '__main__.py');
    if (!fs.existsSync(moduleEntry)) {
      throw new Error(`Hapa Media Node install not found at ${launch.installDir}`);
    }

    if (!hapaMediaNodeProcess || hapaMediaNodeProcess.killed || hapaMediaNodeProcess.exitCode !== null) {
      console.log('[HapaMedia] Auto-starting local Hapa Media Node', {
        host: launch.host,
        port: launch.port,
        installDir: launch.installDir,
        pythonPath: launch.pythonPath,
      });

      const child = spawn(
        launch.pythonPath,
        ['-m', 'hapa_media_node', 'serve', '--host', launch.host, '--port', String(launch.port), '--token', launch.token],
        {
          cwd: launch.installDir,
          detached: false,
          stdio: 'pipe',
          env: {
            ...process.env,
            PYTHONUNBUFFERED: '1',
            HAPA_MEDIA_NODE_HOST: launch.host,
            HAPA_MEDIA_NODE_PORT: String(launch.port),
            HAPA_MEDIA_NODE_TOKEN: launch.token,
          },
        },
      );

      hapaMediaNodeProcess = child;
      hapaMediaNodeLastError = undefined;

      if (child.stdout) {
        child.stdout.on('data', (data) => {
          console.log(`[HapaMedia]: ${data.toString().trim()}`);
        });
      }
      if (child.stderr) {
        child.stderr.on('data', (data) => {
          console.error(`[HapaMedia Err]: ${data.toString().trim()}`);
        });
      }

      child.on('exit', (code, signal) => {
        hapaMediaNodeProcess = null;
        hapaMediaNodeLastError =
          code && code !== 0
            ? `Hapa Media Node exited with code ${code}${signal ? ` (signal ${signal})` : ''}`
            : hapaMediaNodeLastError;
      });

      child.on('error', (err) => {
        hapaMediaNodeProcess = null;
        hapaMediaNodeLastError = err.message;
      });
    }

    const start = Date.now();
    while (Date.now() - start < 60_000) {
      if (await checkHapaMediaNodeHealth()) return;
      if (hapaMediaNodeProcess && hapaMediaNodeProcess.exitCode !== null) break;
      await sleep(750);
    }
  })();

  try {
    await hapaMediaNodeStartPromise;
  } finally {
    hapaMediaNodeStartPromise = null;
  }
};

export const stopHapaMediaNode = async (): Promise<boolean> => {
  if (hapaMediaNodeProcess && !hapaMediaNodeProcess.killed && hapaMediaNodeProcess.exitCode === null) {
    hapaMediaNodeProcess.kill();
    hapaMediaNodeProcess = null;
    return true;
  }
  return false;
};
