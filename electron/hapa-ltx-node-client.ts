import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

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

export type HapaLtxJobRequest = {
  mode: string;
  prompt: string;
  negative_prompt?: string;
  backend?: string;
  model?: string;
  mlx_model?: string;
  z_model?: string;
  ernie_model?: string;
  pipeline?: string;
  width?: number;
  height?: number;
  seconds?: number;
  fps?: number;
  image_steps?: number;
  image_guidance?: number;
  quantize?: number;
  seed?: number;
  source_image?: string;
  source_audio?: string;
  source_video?: string;
  first_frame?: string;
  last_frame?: string;
  image_frame_index?: number;
  image_strength?: number;
  start_strength?: number;
  end_strength?: number;
  cfg_scale?: number;
  stg_scale?: number;
  dev_transformer?: string;
  distilled_lora?: string;
  lora_strength?: number;
  steps?: number;
  stage1_steps?: number;
  stage2_steps?: number;
  low_ram?: boolean;
  use_prompt_enhancer?: boolean;
  loras?: Array<{ name?: string; path: string; scale?: number; target?: string }>;
  project?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};

export type HapaLtxOutputAsset = {
  name?: string;
  path?: string;
  url?: string;
  bytes?: number;
  media_type?: string;
  [key: string]: unknown;
};

export type HapaLtxJob = {
  id: string;
  status: string;
  backend?: string;
  mode?: string;
  model?: string;
  prompt?: string;
  request?: HapaLtxJobRequest;
  artifact_path?: string | null;
  artifact_url?: string | null;
  error?: unknown;
  output_assets?: HapaLtxOutputAsset[];
  duration_seconds?: number;
  [key: string]: unknown;
};

export const HAPA_LTX_ERNIE_TURBO_MODEL = 'baidu/ERNIE-Image-Turbo';
export const HAPA_LTX_MEDIUM_VIDEO_MODEL = 'dgrauet/ltx-2.3-mlx-q8';

export const getHapaLtxNodeBaseUrl = (): string => {
  const explicit = typeof process.env.HAPA_LTX_NODE_BASE_URL === 'string'
    ? process.env.HAPA_LTX_NODE_BASE_URL.trim()
    : '';
  if (explicit) return trimBaseUrl(explicit);

  const host = typeof process.env.HAPA_LTX_NODE_HOST === 'string'
    ? process.env.HAPA_LTX_NODE_HOST.trim() || '127.0.0.1'
    : '127.0.0.1';

  const portRaw = typeof process.env.HAPA_LTX_NODE_PORT === 'string'
    ? process.env.HAPA_LTX_NODE_PORT.trim()
    : '8753';
  const port = Number.parseInt(portRaw, 10);
  const safePort = Number.isFinite(port) && port > 0 ? port : 8753;

  return `http://${host}:${safePort}`;
};

export const getHapaLtxNodeToken = (): string => {
  const direct = normalizeToken(process.env.HAPA_LTX_NODE_TOKEN);
  if (direct) return direct;

  const filePath = typeof process.env.HAPA_LTX_NODE_TOKEN_FILE === 'string'
    ? process.env.HAPA_LTX_NODE_TOKEN_FILE.trim()
    : '';
  if (filePath) {
    const fromFile = normalizeToken(readTextFile(filePath));
    if (fromFile) return fromFile;
  }

  const home = os.homedir();
  const candidates = [
    path.join(home, 'Documents', 'Codex', '2026-05-19', 'thoroughly-review-the-hapa-worldbuilding-wiki', 'hapa-ltx-node', '.node_token'),
    path.join(home, 'Desktop', 'hapa-ltx-node', '.node_token'),
    path.join(home, 'hapa-ltx-node', '.node_token'),
  ];

  for (const candidate of candidates) {
    const fromFile = normalizeToken(readTextFile(candidate));
    if (fromFile) return fromFile;
  }

  throw new Error(
    'Hapa LTX Node token not configured. Set HAPA_LTX_NODE_TOKEN or HAPA_LTX_NODE_TOKEN_FILE.',
  );
};

export const isHapaLtxNodeConfigured = (): boolean => {
  try {
    getHapaLtxNodeToken();
    return true;
  } catch {
    return false;
  }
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
  const baseUrl = trimBaseUrl(options.baseUrl || getHapaLtxNodeBaseUrl());
  const token = options.token || getHapaLtxNodeToken();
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

  const res = await fetchWithTimeout(url, { method, headers, body }, timeoutMs);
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
    throw new Error(`Hapa LTX Node request failed (${res.status}${res.statusText ? ` ${res.statusText}` : ''})${suffix ? `: ${suffix}` : ''}`);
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
): Promise<Buffer> => {
  const baseUrl = trimBaseUrl(options.baseUrl || getHapaLtxNodeBaseUrl());
  const token = options.token || getHapaLtxNodeToken();
  const url = joinUrl(baseUrl, pathname);
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 60_000;

  const res = await fetchWithTimeout(
    url,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    },
    timeoutMs,
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Hapa LTX Node artifact download failed (${res.status}${res.statusText ? ` ${res.statusText}` : ''}): ${errText.slice(0, 800)}`);
  }

  return Buffer.from(await res.arrayBuffer());
};

export const hapaLtxNodeCreateJob = async (
  payload: HapaLtxJobRequest,
  options?: { baseUrl?: string; token?: string; timeoutMs?: number },
): Promise<HapaLtxJob> => {
  return requestJson<HapaLtxJob>('POST', '/v1/jobs', {
    ...options,
    body: payload,
  });
};

export const hapaLtxNodeGetJob = async (
  jobId: string,
  options?: { baseUrl?: string; token?: string; timeoutMs?: number },
): Promise<HapaLtxJob> => {
  const safeId = String(jobId || '').trim();
  if (!safeId) throw new Error('jobId is required');
  return requestJson<HapaLtxJob>('GET', `/v1/jobs/${encodeURIComponent(safeId)}`, {
    ...options,
  });
};

export const waitForHapaLtxNodeJob = async (
  jobId: string,
  options: {
    baseUrl?: string;
    token?: string;
    timeoutMs?: number;
    pollIntervalMs?: number;
    onPoll?: (job: HapaLtxJob) => void;
  } = {},
): Promise<HapaLtxJob> => {
  const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 15 * 60_000;
  const pollIntervalMs =
    typeof options.pollIntervalMs === 'number' && options.pollIntervalMs > 0 ? options.pollIntervalMs : 1500;

  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const job = await hapaLtxNodeGetJob(jobId, {
      baseUrl: options.baseUrl,
      token: options.token,
      timeoutMs: 30_000,
    });
    options.onPoll?.(job);

    const status = String(job?.status || '').toLowerCase();
    if (status === 'succeeded') return job;
    if (status === 'failed' || status === 'cancelled') {
      const err = job?.error
        ? typeof job.error === 'string'
          ? job.error
          : JSON.stringify(job.error).slice(0, 800)
        : '';
      throw new Error(`Hapa LTX Node job ${status}${err ? `: ${err}` : ''}`);
    }

    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  throw new Error(`Hapa LTX Node job timed out after ${timeoutMs}ms`);
};

export const getHapaLtxJobArtifactPath = (job: HapaLtxJob, mediaType?: 'image' | 'video'): string | undefined => {
  const outputs = Array.isArray(job.output_assets) ? job.output_assets : [];
  const byMediaType = mediaType
    ? outputs.find((asset) => asset.media_type === mediaType && typeof asset.path === 'string')
    : undefined;
  const first = byMediaType || outputs.find((asset) => typeof asset.path === 'string');
  const candidate = first?.path || job.artifact_path || undefined;
  return typeof candidate === 'string' && candidate.trim() ? candidate : undefined;
};

export const copyHapaLtxJobArtifact = async (
  job: HapaLtxJob,
  destinationPath: string,
  mediaType?: 'image' | 'video',
): Promise<string> => {
  await fs.promises.mkdir(path.dirname(destinationPath), { recursive: true });
  const sourcePath = getHapaLtxJobArtifactPath(job, mediaType);
  if (sourcePath && fs.existsSync(sourcePath)) {
    await fs.promises.copyFile(sourcePath, destinationPath);
    return destinationPath;
  }

  const artifactUrl = typeof job.artifact_url === 'string' ? job.artifact_url : '';
  if (!artifactUrl) {
    throw new Error(`Hapa LTX Node job ${job.id} did not return a readable artifact path`);
  }

  const buffer = await requestBinary(artifactUrl);
  await fs.promises.writeFile(destinationPath, buffer);
  return destinationPath;
};

export const createHapaLtxErnieTurboImageJob = async (
  prompt: string,
  options: {
    width?: number;
    height?: number;
    seed?: number;
    tags?: string[];
    metadata?: Record<string, unknown>;
  } = {},
): Promise<HapaLtxJob> => {
  const created = await hapaLtxNodeCreateJob({
    mode: 'text-to-image',
    prompt,
    negative_prompt: '',
    backend: 'ernie_image_diffusers',
    ernie_model: HAPA_LTX_ERNIE_TURBO_MODEL,
    width: options.width || 1024,
    height: options.height || 1024,
    image_steps: 8,
    image_guidance: 1,
    low_ram: true,
    use_prompt_enhancer: true,
    seed: options.seed,
    project: 'hapa',
    tags: ['hapa-dev-proto', 'ernie-turbo', ...(options.tags || [])],
    metadata: options.metadata || {},
  }, { timeoutMs: 60_000 });

  return waitForHapaLtxNodeJob(created.id, { timeoutMs: 15 * 60_000, pollIntervalMs: 1500 });
};

export const createHapaLtxImageLoopJob = async (
  options: {
    sourceImage: string;
    firstFrame?: string;
    lastFrame?: string;
    prompt: string;
    seed?: number;
    width?: number;
    height?: number;
    seconds?: number;
    fps?: number;
    tags?: string[];
    metadata?: Record<string, unknown>;
  },
): Promise<HapaLtxJob> => {
  const firstFrame = options.firstFrame || options.sourceImage;
  const lastFrame = options.lastFrame || options.sourceImage;
  const created = await hapaLtxNodeCreateJob({
    mode: 'first-last-frame',
    prompt: options.prompt,
    negative_prompt: 'blurry, low quality, flicker, text distortion, warped letters, abrupt cuts, scene changes, jump cuts, visible start/end mismatch',
    backend: 'local_mlx',
    mlx_model: HAPA_LTX_MEDIUM_VIDEO_MODEL,
    pipeline: 'two-stage',
    width: options.width || 704,
    height: options.height || 480,
    seconds: options.seconds || 4,
    fps: options.fps || 24,
    source_image: options.sourceImage,
    first_frame: firstFrame,
    last_frame: lastFrame,
    image_frame_index: 0,
    image_strength: 1,
    start_strength: 1,
    end_strength: 1,
    cfg_scale: 3,
    dev_transformer: 'transformer-dev.safetensors',
    distilled_lora: 'ltx-2.3-22b-distilled-lora-384.safetensors',
    lora_strength: 1,
    steps: 12,
    stage1_steps: 12,
    stage2_steps: 3,
    low_ram: true,
    use_prompt_enhancer: true,
    seed: options.seed,
    project: 'hapa',
    tags: ['hapa-dev-proto', 'ltx-2.3-loop', ...(options.tags || [])],
    metadata: {
      ...(options.metadata || {}),
      ltxMode: 'first-last-frame',
      loopBoundaryMode: 'same-image-first-last-frame',
    },
  }, { timeoutMs: 60_000 });

  return waitForHapaLtxNodeJob(created.id, { timeoutMs: 20 * 60_000, pollIntervalMs: 2000 });
};
