import { execFile } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { promisify } from 'util';
import { GoogleGenerativeAI } from '@google/generative-ai';
import type { AtlasStore } from './atlas-store';

const execFileAsync = promisify(execFile);
const LOCAL_INSPECTOR_MODEL = 'hapa-local-media-inspector-v1';
const DEFAULT_GEMINI_VISION_MODEL = 'gemini-2.5-flash';

const getFfprobePath = () => {
  try {
    return require('@ffprobe-installer/ffprobe').path || 'ffprobe';
  } catch {
    return 'ffprobe';
  }
};

const readHead = async (filePath: string, bytes = 512 * 1024) => {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
};

const sha256File = async (filePath: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });

const parsePngDimensions = (buffer: Buffer) => {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
};

const parseGifDimensions = (buffer: Buffer) => {
  const signature = buffer.toString('ascii', 0, 6);
  if (buffer.length < 10 || (signature !== 'GIF87a' && signature !== 'GIF89a')) return null;
  return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
};

const parseJpegDimensions = (buffer: Buffer) => {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  const sofMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    offset += 2;
    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 2 > buffer.length) break;
    const length = buffer.readUInt16BE(offset);
    if (length < 2 || offset + length > buffer.length) break;
    if (sofMarkers.has(marker)) {
      return {
        width: buffer.readUInt16BE(offset + 5),
        height: buffer.readUInt16BE(offset + 3),
      };
    }
    offset += length;
  }
  return null;
};

const parseWebpDimensions = (buffer: Buffer) => {
  if (buffer.length < 30 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }
  let offset = 12;
  while (offset + 8 < buffer.length) {
    const chunkType = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (chunkType === 'VP8X' && data + 10 <= buffer.length) {
      const width = 1 + buffer.readUIntLE(data + 4, 3);
      const height = 1 + buffer.readUIntLE(data + 7, 3);
      return { width, height };
    }
    if (chunkType === 'VP8 ' && data + 10 <= buffer.length) {
      return {
        width: buffer.readUInt16LE(data + 6) & 0x3fff,
        height: buffer.readUInt16LE(data + 8) & 0x3fff,
      };
    }
    if (chunkType === 'VP8L' && data + 5 <= buffer.length && buffer[data] === 0x2f) {
      const b1 = buffer[data + 1];
      const b2 = buffer[data + 2];
      const b3 = buffer[data + 3];
      const b4 = buffer[data + 4];
      return {
        width: 1 + (((b2 & 0x3f) << 8) | b1),
        height: 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6)),
      };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return null;
};

const parseSvgDimensions = async (filePath: string) => {
  const text = await fs.promises.readFile(filePath, 'utf8').catch(() => '');
  const head = text.slice(0, 65536);
  const width = Number(head.match(/\bwidth=["']?([\d.]+)/i)?.[1]);
  const height = Number(head.match(/\bheight=["']?([\d.]+)/i)?.[1]);
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
    return { width, height };
  }
  const viewBox = head.match(/\bviewBox=["']?([\d.\s-]+)/i)?.[1]?.trim().split(/\s+/).map(Number);
  if (viewBox && viewBox.length === 4 && Number.isFinite(viewBox[2]) && Number.isFinite(viewBox[3])) {
    return { width: viewBox[2], height: viewBox[3] };
  }
  return null;
};

const imageDimensions = async (filePath: string, mimeType = '') => {
  if (mimeType.includes('svg') || path.extname(filePath).toLowerCase() === '.svg') return parseSvgDimensions(filePath);
  const head = await readHead(filePath);
  return parsePngDimensions(head)
    || parseJpegDimensions(head)
    || parseGifDimensions(head)
    || parseWebpDimensions(head);
};

const durationLabel = (seconds?: number) => {
  if (!seconds || !Number.isFinite(seconds)) return undefined;
  if (seconds < 5) return 'duration:short';
  if (seconds < 30) return 'duration:medium';
  return 'duration:long';
};

const sizeLabel = (bytes?: number) => {
  if (!bytes || !Number.isFinite(bytes)) return undefined;
  if (bytes < 1024 * 1024) return 'size:small';
  if (bytes < 50 * 1024 * 1024) return 'size:medium';
  return 'size:large';
};

const orientationLabel = (width?: number, height?: number) => {
  if (!width || !height) return undefined;
  if (width === height) return 'orientation:square';
  return width > height ? 'orientation:landscape' : 'orientation:portrait';
};

const inspectAvAsset = async (filePath: string) => {
  const { stdout } = await execFileAsync(getFfprobePath(), [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ], { timeout: 20_000, maxBuffer: 8 * 1024 * 1024 });
  const raw = JSON.parse(stdout || '{}');
  const streams = Array.isArray(raw.streams) ? raw.streams : [];
  const video = streams.find((stream: any) => stream.codec_type === 'video');
  const audio = streams.find((stream: any) => stream.codec_type === 'audio');
  const format = raw.format || {};
  const duration = Number(video?.duration || audio?.duration || format.duration || 0) || undefined;
  return {
    raw,
    durationSeconds: duration,
    width: Number(video?.width || 0) || undefined,
    height: Number(video?.height || 0) || undefined,
    codec: video?.codec_name || audio?.codec_name || format.format_name,
    bitrate: Number(video?.bit_rate || audio?.bit_rate || format.bit_rate || 0) || undefined,
    streamCount: streams.length,
  };
};

const inspectTextAsset = async (filePath: string) => {
  const text = await fs.promises.readFile(filePath, 'utf8').catch(() => '');
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lines = text ? text.split(/\r?\n/).length : 0;
  return {
    words,
    lines,
    preview: text.slice(0, 500),
  };
};

const buildDescription = (entity: any, metadata: Record<string, any>) => {
  const name = entity.name || path.basename(entity.path || '') || entity.id;
  const type = entity.subtype || entity.mimeType || 'asset';
  const dimensions = metadata.width && metadata.height ? `${metadata.width}x${metadata.height}` : '';
  const duration = metadata.durationSeconds ? `${metadata.durationSeconds.toFixed(2)}s` : '';
  return [type, 'asset', name, dimensions, duration].filter(Boolean).join(' ');
};

const cleanJsonResponse = (text: string) => {
  const cleaned = text
    .replace(/^\s*```(?:json)?/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
};

const parseSemanticJson = (rawText: string) => {
  try {
    return JSON.parse(cleanJsonResponse(rawText));
  } catch {
    return {
      description: rawText.slice(0, 2000),
      summary: rawText.slice(0, 500),
      colors: [],
      themes: [],
      mood: 'unknown',
      technicalStyle: 'unknown',
      people: null,
      textContent: null,
    };
  }
};

const buildSemanticLabels = (parsed: any, modality: string) => {
  const labels = [`modality:${modality}`, 'analysis:semantic'];
  for (const color of Array.isArray(parsed.colors) ? parsed.colors : []) {
    if (color) labels.push(`color:${String(color).toLowerCase().replace(/\s+/g, '-')}`);
  }
  for (const theme of Array.isArray(parsed.themes) ? parsed.themes : []) {
    if (theme) labels.push(`theme:${String(theme).toLowerCase().replace(/\s+/g, '-')}`);
  }
  if (parsed.mood) labels.push(`mood:${String(parsed.mood).toLowerCase().replace(/\s+/g, '-')}`);
  if (parsed.technicalStyle) labels.push(`style:${String(parsed.technicalStyle).toLowerCase().replace(/\s+/g, '-')}`);
  if (parsed.people) labels.push('contains:people-or-characters');
  if (parsed.textContent) labels.push('contains:text');
  return [...new Set(labels)].slice(0, 80);
};

const semanticPrompt = (modality: string, context = '') => `Analyze this ${modality} for Hapa Atlas, a local card/media/worldbuilding asset database.

Return ONLY valid JSON with this shape:
{
  "description": "Detailed description of subjects, scene, composition, action, style, and notable details",
  "summary": "Two to four sentence reusable summary",
  "colors": ["dominant or notable colors"],
  "themes": ["worldbuilding, gameplay, visual, or narrative themes"],
  "mood": "overall mood",
  "people": "description of people/characters if present, otherwise null",
  "textContent": "visible text, symbols, titles, or spoken/dialogue content if present, otherwise null",
  "technicalStyle": "photo, illustration, 3D render, screen capture, animation, pixel art, etc.",
  "reuseNotes": "how this asset could be reused for cards, games, wiki pages, or app UI"
}

Prefer concrete searchable nouns over vague adjectives. Do not invent names, lore, or game mechanics that are not visible.${context ? `\n\nKnown local context:\n${context.slice(0, 4000)}` : ''}`;

const geminiMimeType = (entity: any) => {
  if (entity.mimeType) return entity.mimeType;
  const ext = path.extname(entity.path || '').toLowerCase();
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
  };
  return map[ext] || 'application/octet-stream';
};

const inspectAssetWithGemini = async (
  entity: any,
  options: { apiKey?: string; model?: string; context?: string; maxBytes?: number },
) => {
  if (!options.apiKey) {
    throw new Error('Gemini API Key not found. Please configure it in Settings.');
  }
  const filePath = entity.path;
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`Asset file is missing: ${filePath || entity.id}`);
  }

  const stat = await fs.promises.stat(filePath);
  const mimeType = geminiMimeType(entity);
  const modality = mimeType.startsWith('video/') || entity.subtype === 'video'
    ? 'video'
    : mimeType.startsWith('image/') || entity.subtype === 'image'
      ? 'image'
      : 'asset';
  if (modality !== 'image' && modality !== 'video') {
    throw new Error(`Gemini semantic analysis currently supports image/video assets, not ${entity.subtype || mimeType || 'unknown'}.`);
  }

  const maxBytes = Math.max(1, options.maxBytes || (modality === 'video' ? 20 * 1024 * 1024 : 12 * 1024 * 1024));
  if (stat.size > maxBytes) {
    throw new Error(`${modality} is ${(stat.size / (1024 * 1024)).toFixed(1)} MB; max inline Gemini analysis size is ${(maxBytes / (1024 * 1024)).toFixed(1)} MB.`);
  }

  const genAI = new GoogleGenerativeAI(options.apiKey);
  const modelName = options.model || DEFAULT_GEMINI_VISION_MODEL;
  const model = genAI.getGenerativeModel({ model: modelName });
  const data = (await fs.promises.readFile(filePath)).toString('base64');
  const result = await model.generateContent([
    { text: semanticPrompt(modality, options.context) },
    {
      inlineData: {
        mimeType,
        data,
      },
    },
  ]);
  const response = await result.response;
  const rawText = ((response as any).text?.() as string) || '';
  const parsed = parseSemanticJson(rawText);
  const description = String(parsed.description || parsed.summary || rawText || '').trim();
  const summary = String(parsed.summary || description.slice(0, 500)).trim();

  return {
    entityId: entity.id,
    modality,
    model: modelName,
    status: 'complete',
    description: summary || description,
    labels: buildSemanticLabels(parsed, modality),
    metadata: {
      provider: 'gemini',
      mimeType,
      sizeBytes: stat.size,
      fileName: path.basename(filePath),
      rawText,
      parsed,
      description,
      summary,
    },
    source: 'atlas-gemini-vision',
  };
};

const inspectAsset = async (entity: any) => {
  const filePath = entity.path;
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`Asset file is missing: ${filePath || entity.id}`);
  }
  const stat = await fs.promises.stat(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = entity.mimeType || '';
  const modality =
    entity.subtype === 'video' || mimeType.startsWith('video/')
      ? 'video'
      : entity.subtype === 'audio' || mimeType.startsWith('audio/')
        ? 'audio'
        : entity.subtype === 'image' || mimeType.startsWith('image/')
          ? 'image'
          : mimeType.startsWith('text/') || mimeType.includes('json') || ext === '.md'
            ? 'document'
            : entity.subtype || 'asset';

  const metadata: Record<string, any> = {
    fileName: path.basename(filePath),
    ext,
    mimeType,
    sizeBytes: stat.size,
    mtimeMs: stat.mtimeMs,
    sha256: stat.size <= 256 * 1024 * 1024 ? await sha256File(filePath) : entity.sha256,
  };

  if (modality === 'image') {
    const dimensions = await imageDimensions(filePath, mimeType);
    if (dimensions) Object.assign(metadata, dimensions);
  } else if (modality === 'video' || modality === 'audio') {
    Object.assign(metadata, await inspectAvAsset(filePath));
  } else if (modality === 'document') {
    Object.assign(metadata, await inspectTextAsset(filePath));
  }

  const labels = [
    `modality:${modality}`,
    ext ? `ext:${ext.slice(1)}` : undefined,
    sizeLabel(stat.size),
    orientationLabel(metadata.width, metadata.height),
    durationLabel(metadata.durationSeconds),
    metadata.width && metadata.height ? `dimensions:${metadata.width}x${metadata.height}` : undefined,
  ].filter(Boolean);

  return {
    entityId: entity.id,
    modality,
    model: LOCAL_INSPECTOR_MODEL,
    status: 'complete',
    description: buildDescription(entity, metadata),
    labels,
    metadata,
    source: 'atlas-local-inspector',
  };
};

export const runAtlasAssetAnalysis = async (
  store: AtlasStore,
  options: {
    limit?: number;
    force?: boolean;
    entityIds?: string[];
    model?: string;
    provider?: 'local' | 'gemini';
    geminiApiKey?: string;
    context?: string;
    maxBytes?: number;
  } = {},
) => {
  const limit = Math.max(1, Math.min(Number(options.limit) || 25, 250));
  const provider = options.provider === 'gemini' ? 'gemini' : 'local';
  const model = options.model || (provider === 'gemini' ? DEFAULT_GEMINI_VISION_MODEL : LOCAL_INSPECTOR_MODEL);
  const queued = store.queueAssetAnalysisJobs({
    entityIds: options.entityIds,
    model,
    limit,
    force: options.force,
    source: provider === 'gemini' ? 'atlas-gemini-vision' : 'atlas-analysis-run',
  });
  const jobs = store.claimAnalysisJobs({ limit, model, entityIds: options.entityIds });
  const results: any[] = [];
  let succeeded = 0;
  let failed = 0;

  for (const job of jobs) {
    const entity = store.getEntity(job.entityId);
    if (!entity) {
      failed += 1;
      store.completeAnalysisJob(job.id, { ok: false, error: 'entity_not_found' });
      results.push({ jobId: job.id, ok: false, error: 'entity_not_found' });
      continue;
    }
    try {
      const analysis = provider === 'gemini'
        ? await inspectAssetWithGemini(entity, {
          apiKey: options.geminiApiKey,
          model,
          context: options.context,
          maxBytes: options.maxBytes,
        })
        : await inspectAsset(entity);
      const saved = store.upsertAssetAnalysis({ ...analysis, model });
      const completed = store.completeAnalysisJob(job.id, { ok: true });
      succeeded += 1;
      results.push({ jobId: job.id, ok: true, analysis: saved, job: completed });
    } catch (err: any) {
      const error = err?.message || String(err);
      store.upsertAssetAnalysis({
        entityId: job.entityId,
        modality: job.modality,
        model,
        status: 'failed',
        description: error,
        labels: [`modality:${job.modality}`, 'analysis:failed'],
        metadata: { error, provider },
        source: provider === 'gemini' ? 'atlas-gemini-vision' : 'atlas-local-inspector',
      });
      const completed = store.completeAnalysisJob(job.id, { ok: false, error });
      failed += 1;
      results.push({ jobId: job.id, ok: false, error, job: completed });
    }
  }

  return {
    ok: true,
    queued,
    provider,
    model,
    claimed: jobs.length,
    succeeded,
    failed,
    results,
    queue: store.getAnalysisQueueStats(),
    stats: store.getStats(),
  };
};
