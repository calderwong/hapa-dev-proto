import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';

export type ExternalLoopVideoProvider = 'xai-grok-imagine' | 'openrouter-veo-3.1';

export const XAI_GROK_IMAGINE_VIDEO_MODEL = 'grok-imagine-video';
export const OPENROUTER_VEO_31_MODEL = 'google/veo-3.1';

const XAI_VIDEOS_GENERATIONS_ENDPOINT = 'https://api.x.ai/v1/videos/generations';
const XAI_VIDEOS_STATUS_ENDPOINT = 'https://api.x.ai/v1/videos';
const OPENROUTER_VIDEOS_ENDPOINT = 'https://openrouter.ai/api/v1/videos';

const XAI_GROK_IMAGINE_720P_SECONDS_RATE_USD = 0.07;
const XAI_GROK_IMAGINE_IMAGE_INPUT_USD = 0.002;
const OPENROUTER_VEO_31_720P_SECONDS_RATE_USD = 0.4;

export interface ExternalLoopVideoProgress {
  status?: string;
  message?: string;
  progress?: number;
}

export interface GenerateExternalLoopVideoOptions {
  sourceImagePath: string;
  outputDir: string;
  fileStem: string;
  prompt: string;
  apiKey: string;
  durationSeconds?: number;
  onProgress?: (payload: ExternalLoopVideoProgress) => void;
  log?: (message: string) => void;
}

export interface GenerateExternalLoopVideoResult {
  videoPath: string;
  referenceImagePath: string;
  jobId: string;
  model: string;
  provider: ExternalLoopVideoProvider;
  costUsd?: number;
  costCurrency?: string;
  costNote?: string;
  raw?: any;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const pickFirstString = (...values: any[]): string | undefined => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
};

const asObject = (value: any): any => value && typeof value === 'object' ? value : {};

const readJsonResponse = async (response: Response): Promise<any> => {
  const text = await response.text().catch(() => '');
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
};

const getResponseErrorDetail = (data: any, fallback: string): string => {
  return pickFirstString(
    data?.error?.message,
    data?.error,
    data?.message,
    data?.detail,
    data?.raw,
    fallback,
  ) || fallback;
};

const normalizeCost = (value: any): number | undefined => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
};

export const prepareLoopReferenceImage = (
  sourceImagePath: string,
  outputDir: string,
  fileStem: string,
  label: string,
): string => {
  const preparedDir = path.join(outputDir, 'external-loop-references');
  fs.mkdirSync(preparedDir, { recursive: true });
  const converted = path.join(preparedDir, `${fileStem}-${label}-source.jpg`);
  const resized = path.join(preparedDir, `${fileStem}-${label}-resized.jpg`);
  const prepared = path.join(preparedDir, `${fileStem}-${label}-1280x720.jpg`);

  const convert = spawnSync('sips', ['-s', 'format', 'jpeg', sourceImagePath, '--out', converted], { encoding: 'utf8' });
  if (convert.status !== 0) {
    throw new Error(`Could not prepare ${label} reference image: ${convert.stderr || convert.stdout || 'sips conversion failed'}`);
  }
  const resize = spawnSync('sips', ['-Z', '720', converted, '--out', resized], { encoding: 'utf8' });
  if (resize.status !== 0) {
    throw new Error(`Could not resize ${label} reference image: ${resize.stderr || resize.stdout || 'sips resize failed'}`);
  }
  const pad = spawnSync('sips', ['-p', '720', '1280', '--padColor', '101722', resized, '--out', prepared], { encoding: 'utf8' });
  if (pad.status !== 0) {
    throw new Error(`Could not pad ${label} reference image: ${pad.stderr || pad.stdout || 'sips pad failed'}`);
  }

  return prepared;
};

const imagePathToDataUri = async (imagePath: string): Promise<string> => {
  const buffer = await fs.promises.readFile(imagePath);
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
};

const downloadVideoToPath = async (
  url: string,
  videoPath: string,
  headers?: Record<string, string>,
): Promise<void> => {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`Video download failed (${response.status}): ${detail.slice(0, 500)}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length <= 0) {
    throw new Error('Video download returned an empty file');
  }
  await fs.promises.writeFile(videoPath, buffer);
};

const pollXaiVideo = async (
  requestId: string,
  apiKey: string,
  onProgress?: (payload: ExternalLoopVideoProgress) => void,
): Promise<any> => {
  const startedAt = Date.now();
  const timeoutMs = 30 * 60_000;
  let lastStatus = '';

  while (Date.now() - startedAt < timeoutMs) {
    const response = await fetch(`${XAI_VIDEOS_STATUS_ENDPOINT}/${encodeURIComponent(requestId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const data = await readJsonResponse(response);
    if (!response.ok) {
      throw new Error(`xAI Grok Imagine status failed (${response.status}): ${getResponseErrorDetail(data, response.statusText)}`);
    }

    const status = String(data?.status || '').toLowerCase();
    if (status && status !== lastStatus) {
      onProgress?.({ status: 'generating', message: `xAI Grok Imagine status: ${status}` });
      lastStatus = status;
    }
    if (status === 'done' || status === 'completed' || status === 'succeeded') return data;
    if (status === 'failed' || status === 'expired' || status === 'cancelled') {
      throw new Error(`xAI Grok Imagine request ${status}: ${getResponseErrorDetail(data, JSON.stringify(data || {}).slice(0, 500))}`);
    }

    await sleep(5_000);
  }

  throw new Error('xAI Grok Imagine job timed out after 30 minutes');
};

const pollOpenRouterVideo = async (
  pollingUrl: string,
  apiKey: string,
  onProgress?: (payload: ExternalLoopVideoProgress) => void,
): Promise<any> => {
  const startedAt = Date.now();
  const timeoutMs = 30 * 60_000;
  let lastStatus = '';

  while (Date.now() - startedAt < timeoutMs) {
    const response = await fetch(pollingUrl, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    const data = await readJsonResponse(response);
    if (!response.ok) {
      throw new Error(`OpenRouter video status failed (${response.status}): ${getResponseErrorDetail(data, response.statusText)}`);
    }

    const payload = asObject(data?.data?.status ? data.data : data);
    const status = String(payload.status || '').toLowerCase();
    if (status && status !== lastStatus) {
      onProgress?.({ status: 'generating', message: `OpenRouter Veo status: ${status}` });
      lastStatus = status;
    }
    if (status === 'completed') return payload;
    if (status === 'failed' || status === 'expired' || status === 'cancelled') {
      throw new Error(`OpenRouter Veo request ${status}: ${getResponseErrorDetail(payload, JSON.stringify(payload || {}).slice(0, 500))}`);
    }

    await sleep(15_000);
  }

  throw new Error('OpenRouter Veo job timed out after 30 minutes');
};

export const generateXaiGrokImagineLoopVideo = async (
  options: GenerateExternalLoopVideoOptions,
): Promise<GenerateExternalLoopVideoResult> => {
  if (!options.apiKey.trim()) throw new Error('xAI API key is required');
  if (!fs.existsSync(options.sourceImagePath)) throw new Error(`Source image not found: ${options.sourceImagePath}`);

  const durationSeconds = Math.max(1, Math.floor(options.durationSeconds || 4));
  await fs.promises.mkdir(options.outputDir, { recursive: true });
  const referenceImagePath = prepareLoopReferenceImage(options.sourceImagePath, options.outputDir, options.fileStem, 'xai');
  const imageDataUri = await imagePathToDataUri(referenceImagePath);
  const videoPath = path.join(options.outputDir, `${options.fileStem}-xai-grok-imagine.mp4`);

  options.onProgress?.({ status: 'generating', message: 'Submitting xAI Grok Imagine loop request' });
  const createResponse = await fetch(XAI_VIDEOS_GENERATIONS_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: XAI_GROK_IMAGINE_VIDEO_MODEL,
      prompt: options.prompt,
      image: { url: imageDataUri },
      duration: durationSeconds,
    }),
  });
  const created = await readJsonResponse(createResponse);
  if (!createResponse.ok) {
    throw new Error(`xAI Grok Imagine create failed (${createResponse.status}): ${getResponseErrorDetail(created, createResponse.statusText)}`);
  }

  const requestId = pickFirstString(created?.request_id, created?.id, created?.video?.id);
  if (!requestId) throw new Error('xAI Grok Imagine did not return a request id');

  const completed = await pollXaiVideo(requestId, options.apiKey, options.onProgress);
  const videoUrl = pickFirstString(
    completed?.video?.url,
    completed?.video_url,
    completed?.url,
    Array.isArray(completed?.output) ? completed.output[0]?.url : undefined,
  );
  if (!videoUrl) throw new Error('xAI Grok Imagine completed without a video URL');

  const authHeaders = videoUrl.includes('api.x.ai') ? { Authorization: `Bearer ${options.apiKey}` } : undefined;
  await downloadVideoToPath(videoUrl, videoPath, authHeaders);
  options.log?.(`[xAI Grok Imagine] loop saved: ${videoPath}`);

  const estimatedCost = Number((durationSeconds * XAI_GROK_IMAGINE_720P_SECONDS_RATE_USD + XAI_GROK_IMAGINE_IMAGE_INPUT_USD).toFixed(4));
  return {
    provider: 'xai-grok-imagine',
    model: XAI_GROK_IMAGINE_VIDEO_MODEL,
    videoPath,
    referenceImagePath,
    jobId: requestId,
    costUsd: estimatedCost,
    costCurrency: 'USD',
    costNote: `Estimated from xAI 720p image-to-video public rate ($${XAI_GROK_IMAGINE_720P_SECONDS_RATE_USD.toFixed(2)}/sec + $${XAI_GROK_IMAGINE_IMAGE_INPUT_USD.toFixed(3)} image input) for ${durationSeconds}s; per-request usage was not returned.`,
    raw: completed,
  };
};

export const generateOpenRouterVeo31LoopVideo = async (
  options: GenerateExternalLoopVideoOptions,
): Promise<GenerateExternalLoopVideoResult> => {
  if (!options.apiKey.trim()) throw new Error('OpenRouter API key is required');
  if (!fs.existsSync(options.sourceImagePath)) throw new Error(`Source image not found: ${options.sourceImagePath}`);

  const durationSeconds = Math.max(1, Math.floor(options.durationSeconds || 4));
  await fs.promises.mkdir(options.outputDir, { recursive: true });
  const referenceImagePath = prepareLoopReferenceImage(options.sourceImagePath, options.outputDir, options.fileStem, 'openrouter');
  const imageDataUri = await imagePathToDataUri(referenceImagePath);
  const videoPath = path.join(options.outputDir, `${options.fileStem}-openrouter-veo-31.mp4`);

  options.onProgress?.({ status: 'generating', message: 'Submitting OpenRouter Veo 3.1 loop request' });
  const createResponse = await fetch(OPENROUTER_VIDEOS_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://hapa.local',
      'X-Title': 'Hapa',
    },
    body: JSON.stringify({
      model: OPENROUTER_VEO_31_MODEL,
      prompt: options.prompt,
      duration: durationSeconds,
      resolution: '720p',
      aspect_ratio: '16:9',
      generate_audio: false,
      frame_images: [
        {
          type: 'image_url',
          image_url: { url: imageDataUri },
          frame_type: 'first_frame',
        },
      ],
    }),
  });
  const created = await readJsonResponse(createResponse);
  if (!createResponse.ok) {
    throw new Error(`OpenRouter Veo create failed (${createResponse.status}): ${getResponseErrorDetail(created, createResponse.statusText)}`);
  }

  const jobId = pickFirstString(created?.id, created?.job_id, created?.data?.id);
  if (!jobId) throw new Error('OpenRouter Veo did not return a job id');
  const pollingUrl = pickFirstString(created?.polling_url, created?.data?.polling_url)
    || `${OPENROUTER_VIDEOS_ENDPOINT}/${encodeURIComponent(jobId)}`;

  const completed = await pollOpenRouterVideo(pollingUrl, options.apiKey, options.onProgress);
  const unsignedUrl = pickFirstString(
    Array.isArray(completed?.unsigned_urls) ? completed.unsigned_urls[0] : undefined,
    Array.isArray(completed?.output) ? completed.output[0]?.url : undefined,
    completed?.video?.url,
    completed?.url,
  );
  const contentUrl = unsignedUrl || `${OPENROUTER_VIDEOS_ENDPOINT}/${encodeURIComponent(jobId)}/content?index=0`;
  const authHeaders = contentUrl.includes('/api/v1/videos/') ? { Authorization: `Bearer ${options.apiKey}` } : undefined;
  await downloadVideoToPath(contentUrl, videoPath, authHeaders);
  options.log?.(`[OpenRouter Veo 3.1] loop saved: ${videoPath}`);

  const reportedCost = normalizeCost(completed?.usage?.cost);
  const estimatedCost = Number((durationSeconds * OPENROUTER_VEO_31_720P_SECONDS_RATE_USD).toFixed(4));
  return {
    provider: 'openrouter-veo-3.1',
    model: OPENROUTER_VEO_31_MODEL,
    videoPath,
    referenceImagePath,
    jobId,
    costUsd: reportedCost ?? estimatedCost,
    costCurrency: 'USD',
    costNote: reportedCost !== undefined
      ? 'Reported by OpenRouter usage.cost.'
      : `Estimated from OpenRouter Veo 3.1 720p public rate ($${OPENROUTER_VEO_31_720P_SECONDS_RATE_USD.toFixed(2)}/sec) for ${durationSeconds}s; usage.cost was not returned.`,
    raw: completed,
  };
};
