import { ipcMain, BrowserWindow, app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import Store from 'electron-store';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { spawnSync } from 'child_process';
import { createCore, appendToCore } from './p2p';
import { initCardIngestQueue } from './cardIngestQueue';
import { initCardImageQueue } from './card-image-queue';
import { initCardLoopQueue } from './card-loop-queue';
import {
  getVertexAIClient,
  isVertexAIConfigured,
  getVertexAISettings,
  VertexAIClient,
  ModelProvenance,
  createModelProvenance,
  MODEL_SHORTHAND_MAP
} from './vertexai';
import { emitCardEvents } from './persistence';
import {
  cardManager,
  HellWeekCard,
  CardState,
  LeoContext,
  ParentArtifact
} from './cardManager';
import {
  copyHapaLtxJobArtifact,
  createHapaLtxErnieTurboImageJob,
  createHapaLtxImageLoopJob,
  HAPA_LTX_ERNIE_TURBO_MODEL,
  HAPA_LTX_MEDIUM_VIDEO_MODEL,
  ensureHapaLtxNodeRunning,
} from './hapa-ltx-node-client';
import {
  generateOpenRouterVeo31LoopVideo,
  generateXaiGrokImagineLoopVideo,
} from './external-loop-video-providers';
import {
  getHapaMediaNodeBaseUrl,
  getHapaMediaNodeToken,
  hapaMediaNodeDownloadAsset,
  hapaMediaNodeEnqueueImage,
  waitForHapaMediaNodeTask,
  type HapaMediaImageGenerationRequest,
  ensureHapaMediaNodeRunning,
} from './hapa-media-node-client';
import { renderGenerationPromptTemplate, resolveGenerationTemplate } from './generation-templates';
import { pipelineExecutionContextSummary, scopedPipelinePrompt, validatePipelineExecutionContext, type PipelineExecutionContext } from './pipeline-execution-context';
import { appendExecutionTelemetryEvent, type PipelineExecutionEventKind } from './execution-telemetry';
import { consumePendingHellWeekContext } from './hell-week-run-context';

const store: any = new Store();

function buildArtifactSnippet(text: string, maxChars: number): string {
  const raw = String(text ?? '');
  if (raw.length <= maxChars) return raw;

  // Representative sampling for huge artifacts: head + mid + tail.
  // Keeps prompts stable across file sizes while supporting "any type of text" input.
  const headLen = Math.floor(maxChars * 0.4);
  const midLen = Math.floor(maxChars * 0.2);
  const tailLen = maxChars - headLen - midLen;

  const head = raw.slice(0, headLen);
  const midStart = Math.max(0, Math.floor(raw.length / 2) - Math.floor(midLen / 2));
  const mid = raw.slice(midStart, midStart + midLen);
  const tail = raw.slice(Math.max(0, raw.length - tailLen));

  return [
    `[[ARTIFACT_TRUNCATED total_chars=${raw.length} included_chars=${maxChars}]]`,
    `[[HEAD]]\n${head}`,
    `[[MIDDLE]]\n${mid}`,
    `[[TAIL]]\n${tail}`,
    `[[/ARTIFACT_TRUNCATED]]`,
  ].join('\n\n');
}

function tryParseJsonFromText(raw: string, options?: { allowTextFallback?: boolean }): any {
  const stripFences = (input: string) => {
    const trimmed = input.trim();
    const fenced = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n```\s*$/);
    if (fenced && fenced[1]) return fenced[1].trim();

    const start = trimmed.indexOf('```');
    if (start >= 0) {
      const end = trimmed.lastIndexOf('```');
      if (end > start) {
        const inner = trimmed.slice(start + 3, end);
        const firstNewline = inner.indexOf('\n');
        if (firstNewline >= 0) return inner.slice(firstNewline + 1).trim();
        return inner.trim();
      }
    }

    return trimmed;
  };

  const stripComments = (input: string) => {
    // Best-effort JSONC-ish support (common in model output).
    // This is intentionally conservative to avoid mangling strings.
    const withoutBlock = input.replace(/\/\*[\s\S]*?\*\//g, '');
    const withoutLine = withoutBlock.replace(/^\s*\/\/.*$/gm, '');
    return withoutLine;
  };

  const removeTrailingCommas = (input: string) => {
    // Turns {"a":1,} into {"a":1} and [1,2,] into [1,2]
    return input.replace(/,(\s*[}\]])/g, '$1');
  };

  const basicRepair = (input: string) => {
    // Remove BOM + common JSON violations
    const noBom = input.replace(/^\uFEFF/, '');
    return removeTrailingCommas(stripComments(noBom));
  };

  const stripLeadingJsonWord = (input: string) => {
    const trimmed = input.trimStart();
    const m = trimmed.match(/^(json|JSON)\s*\n/);
    if (m) return trimmed.slice(m[0].length).trimStart();
    return trimmed;
  };

  const extractFirstJson = (input: string) => {
    const firstObj = input.indexOf('{');
    const firstArr = input.indexOf('[');
    const start =
      firstObj === -1
        ? firstArr
        : firstArr === -1
          ? firstObj
          : Math.min(firstObj, firstArr);
    if (start < 0) return null;

    const open = input[start];
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < input.length; i++) {
      const ch = input[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        continue;
      }

      if (ch === open) depth++;
      if (ch === close) depth--;
      if (depth === 0) return input.slice(start, i + 1);
    }
    return null;
  };

  const candidates: string[] = [];
  candidates.push(raw ?? '');
  candidates.push(stripFences(raw ?? ''));
  candidates.push(stripLeadingJsonWord(stripFences(raw ?? '')));
  candidates.push(basicRepair(stripLeadingJsonWord(stripFences(raw ?? ''))));

  for (const candidate of candidates) {
    const trimmed = (candidate ?? '').trim();
    if (!trimmed) continue;
    try {
      return JSON.parse(trimmed);
    } catch (_) {
      const extracted = extractFirstJson(trimmed);
      if (extracted) {
        const repaired = basicRepair(extracted);
        return JSON.parse(repaired);
      }
    }
  }

  if (options?.allowTextFallback) {
    const txt = String(raw ?? '').trim();
    return {
      summary: txt,
      audience_profiles: [],
      objectives: [],
      yarn_context: '',
      _parseFallback: true,
    };
  }

  throw new Error('Unable to parse JSON from model output');
}

function makeCardFingerprint(cardData: any): string {
  try {
    const lore = String(cardData?.lore ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
    const skills = Array.isArray(cardData?.skills)
      ? cardData.skills
        .map((s: any) => `${String(s?.name ?? '').toLowerCase().trim()}::${String(s?.description ?? '').toLowerCase().trim()}`)
        .sort()
        .join('|')
      : '';
    return `${lore}||${skills}`;
  } catch {
    return '';
  }
}

// Pipeline settings key
const PIPELINE_SETTINGS_KEY = 'pipelineSettings';
const OPENAI_RESPONSES_ENDPOINT = 'https://api.openai.com/v1/responses';
const OPENAI_IMAGES_ENDPOINT = 'https://api.openai.com/v1/images/generations';
const OPENAI_VIDEOS_ENDPOINT = 'https://api.openai.com/v1/videos';
const OPENAI_HELL_WEEK_MODEL_MAP: Record<'fast-llm' | 'smart-llm', string[]> = {
  'fast-llm': ['gpt-4o-mini'],
  'smart-llm': ['gpt-4o'],
};
const MTPLX_CHAT_ENDPOINT_DEFAULT = 'http://127.0.0.1:8000/v1/chat/completions';
const MTPLX_MODEL_DEFAULT = 'mtplx-qwen36-27b-optimized-speed';

type HellWeekLlmProvider = 'cloud-auto' | 'local-mtplx-qwen36';
type HellWeekImageProvider = 'hapa-ltx' | 'openai-image' | 'hapa-media';
type HellWeekVideoLoopProvider = 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1' | 'hapa-ltx-and-sora-2';

interface PipelineSettings {
  llmProvider: HellWeekLlmProvider;
  thorModel: 'fast-llm' | 'smart-llm';  // Toggle between Fast and Smart LLM for Thor
  thorThrottleMs: number;
  mediaThrottleMs: number;
  imageProvider: HellWeekImageProvider;
  videoLoopProvider: HellWeekVideoLoopProvider;
  openAIImageModel: string;
  localLlmModel: string;
  localLlmEndpoint: string;
}

const DEFAULT_PIPELINE_SETTINGS: PipelineSettings = {
  llmProvider: 'cloud-auto',
  thorModel: 'fast-llm',  // Default to Fast LLM
  thorThrottleMs: 2000,
  mediaThrottleMs: 3000,
  imageProvider: 'hapa-media',
  videoLoopProvider: 'hapa-ltx',
  openAIImageModel: 'gpt-image-2',
  localLlmModel: MTPLX_MODEL_DEFAULT,
  localLlmEndpoint: MTPLX_CHAT_ENDPOINT_DEFAULT,
};

const normalizePipelineSettings = (stored: Partial<PipelineSettings> | undefined): PipelineSettings => {
  const next = { ...DEFAULT_PIPELINE_SETTINGS, ...(stored || {}) };
  if (next.llmProvider !== 'local-mtplx-qwen36' && next.llmProvider !== 'cloud-auto') {
    next.llmProvider = DEFAULT_PIPELINE_SETTINGS.llmProvider;
  }
  if (next.thorModel !== 'smart-llm' && next.thorModel !== 'fast-llm') next.thorModel = DEFAULT_PIPELINE_SETTINGS.thorModel;
  if (!['hapa-ltx', 'openai-image', 'hapa-media'].includes(next.imageProvider)) {
    next.imageProvider = DEFAULT_PIPELINE_SETTINGS.imageProvider;
  }
  if (!['hapa-ltx', 'sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1', 'hapa-ltx-and-sora-2'].includes(next.videoLoopProvider)) {
    next.videoLoopProvider = DEFAULT_PIPELINE_SETTINGS.videoLoopProvider;
  }
  if (typeof next.openAIImageModel !== 'string' || !next.openAIImageModel.trim()) {
    next.openAIImageModel = DEFAULT_PIPELINE_SETTINGS.openAIImageModel;
  } else {
    next.openAIImageModel = next.openAIImageModel.trim();
  }
  if (typeof next.localLlmModel !== 'string' || !next.localLlmModel.trim()) {
    next.localLlmModel = DEFAULT_PIPELINE_SETTINGS.localLlmModel;
  } else {
    next.localLlmModel = next.localLlmModel.trim();
  }
  if (typeof next.localLlmEndpoint !== 'string' || !next.localLlmEndpoint.trim()) {
    next.localLlmEndpoint = DEFAULT_PIPELINE_SETTINGS.localLlmEndpoint;
  } else {
    next.localLlmEndpoint = next.localLlmEndpoint.trim();
  }
  next.thorThrottleMs = Math.max(0, Number(next.thorThrottleMs) || 0);
  next.mediaThrottleMs = Math.max(0, Number(next.mediaThrottleMs) || 0);
  return next;
};

// Get/Save pipeline settings
export function getPipelineSettings(): PipelineSettings {
  const stored = store.get(PIPELINE_SETTINGS_KEY) as Partial<PipelineSettings> | undefined;
  const next = normalizePipelineSettings(stored);
  const imageTemplate = resolveGenerationTemplate('hell-week', 'image');
  const videoTemplate = resolveGenerationTemplate('hell-week', 'video');
  if (['hapa-ltx', 'openai-image', 'hapa-media'].includes(imageTemplate.node)) {
    next.imageProvider = imageTemplate.node as HellWeekImageProvider;
  }
  if (['hapa-ltx', 'sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1', 'hapa-ltx-and-sora-2'].includes(videoTemplate.node)) {
    next.videoLoopProvider = videoTemplate.node as HellWeekVideoLoopProvider;
  }
  if (next.imageProvider === 'openai-image' && imageTemplate.model) {
    next.openAIImageModel = imageTemplate.model;
  }
  return next;
}

export function savePipelineSettings(settings: Partial<PipelineSettings>): void {
  const current = getPipelineSettings();
  store.set(PIPELINE_SETTINGS_KEY, normalizePipelineSettings({ ...current, ...settings }));
}

interface PipelineState {
  status: 'IDLE' | 'LEO_ANALYSIS' | 'LEO_REVIEW' | 'THOR_CHUNKING' | 'THOR_PROCESSING' | 'THOR_MEDIA_PENDING' | 'THOR_MEDIA_GENERATING' | 'THOR_REVIEW' | 'CONVICTION_FINALIZING' | 'COMPLETE' | 'ERROR';
  currentStep: string;
  progress: number;
  logs: string[];
  leoOutput: any | null;
  chunks: string[];
  cards: any[];  // Legacy format for UI compatibility
  collectionKey?: string;
  // New: Track model provenance
  leoProvenance?: ModelProvenance;
  thorModel: 'fast-llm' | 'smart-llm';
  // Card-centric architecture
  runId: string;
  hellWeekCards: HellWeekCard[];
  parentArtifact?: ParentArtifact;
  leoContext?: LeoContext;
  // Card Set (created on completion)
  createdSetId?: string;
  createdSetName?: string;
  executionContext?: ReturnType<typeof pipelineExecutionContextSummary>;
  executionEvents?: Array<{ id: string; kind: PipelineExecutionEventKind; at: string; stage?: string; model?: string; outputRefs?: string[]; error?: string }>;
}

class PipelineManager {
  private window: BrowserWindow | null = null;
  private currentFilePath: string = '';
  private rawText: string = '';
  private emitTimer: NodeJS.Timeout | null = null;
  private executionContext: PipelineExecutionContext | undefined;
  private executionEventCounter = 0;

  private emitExecutionEvent(kind: PipelineExecutionEventKind, details: { stage?: 'leo' | 'thor' | 'media' | 'conviction'; model?: string; tool?: string; inputRefs?: string[]; outputRefs?: string[]; error?: string; latencyMs?: number; costUsd?: number } = {}) {
    if (!this.state.runId) return;
    const at = new Date().toISOString();
    const id = `${this.state.runId}:${++this.executionEventCounter}:${kind}`;
    const event = {
      schema: 'hapa.execution-event.v1' as const,
      id,
      runId: this.state.runId,
      bindingId: this.executionContext?.binding?.id || 'process-defaults',
      contextSnapshotId: this.executionContext?.snapshotId || `${this.state.runId}:defaults`,
      kind,
      at,
      traceId: this.executionContext?.traceId || this.state.runId,
      sourceRevisions: this.executionContext?.sourceRevisions,
      ...details,
    };
    try { appendExecutionTelemetryEvent(app.getPath('userData'), event); } catch (error) { console.warn('[Pipeline] execution telemetry append failed', error); }
    const summary = { id, kind, at, stage: details.stage, model: details.model, outputRefs: details.outputRefs, error: details.error };
    this.updateState({ executionEvents: [...(this.state.executionEvents ?? []), summary].slice(-50) });
  }

  private getDefaultGeminiImageModel(): string {
    try {
      const adminSettings = store.get('adminSettings') as any;
      const model = adminSettings?.imageGenSettings?.defaultImageModel;
      if (typeof model === 'string' && model.trim().length > 0) {
        return model.trim();
      }
    } catch {
    }
    return 'gemini-2.0-flash-exp';
  }

  private async generateImageWithGeminiAIStudio(prompt: string): Promise<{ base64: string; mimeType: string; model: string }> {
    const apiKey = store.get('geminiKey') as string | undefined;
    if (!apiKey) {
      throw new Error('Gemini API Key not found. Please configure Google AI Studio in Settings.');
    }

    const model = this.getDefaultGeminiImageModel();
    const imageUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const timeoutMs = 120000;
    const maxRetries = 2;
    const retryInitialDelayMs = 1000;
    const maxAttempts = Math.max(1, maxRetries + 1);

    let lastError: any;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const imageResponse = await fetch(imageUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
          }),
          signal: controller.signal,
        });

        const rawText = await imageResponse.text();

        if (!imageResponse.ok) {
          const err: any = new Error(`Google AI Studio image generation failed (${imageResponse.status}): ${rawText}`);
          err.status = imageResponse.status;
          throw err;
        }

        let imageData: any;
        try {
          imageData = JSON.parse(rawText);
        } catch (e) {
          throw new Error('Failed to parse Google AI Studio image response.');
        }

        const parts = imageData.candidates?.[0]?.content?.parts || [];
        for (const part of parts) {
          if (part.inlineData?.data) {
            return {
              base64: part.inlineData.data,
              mimeType: part.inlineData.mimeType || 'image/png',
              model,
            };
          }
        }

        const textContent = parts.find((p: any) => p.text)?.text || '';
        const base64Match = textContent.match(/data:image\/[^;]+;base64,([A-Za-z0-9+/=]+)/);
        if (base64Match) {
          return {
            base64: base64Match[1],
            mimeType: 'image/png',
            model,
          };
        }

        throw new Error('No image data in Google AI Studio response. The selected model may not support image generation.');
      } catch (error: any) {
        let err: any = error;
        if (err?.name === 'AbortError') {
          err = new Error(`Google AI Studio image generation timed out after ${timeoutMs}ms`);
          err.code = 'ETIMEDOUT';
        }

        lastError = err;
        const status = err?.status;
        const code = err?.code;
        const retryable =
          code === 'ETIMEDOUT' ||
          status === 408 ||
          status === 429 ||
          (typeof status === 'number' && status >= 500);

        if (attempt < maxAttempts - 1 && retryable) {
          const backoffMs = retryInitialDelayMs * Math.pow(2, attempt);
          this.log(`[ImageGen] Google AI Studio attempt ${attempt + 1}/${maxAttempts} failed (${status || code || err?.message}); retrying in ${backoffMs}ms`);
          clearTimeout(t);
          await new Promise(r => setTimeout(r, backoffMs));
          continue;
        }

        throw err;
      } finally {
        clearTimeout(t);
      }
    }

    throw lastError;
  }

  private state: PipelineState = {
    status: 'IDLE',
    currentStep: 'Ready',
    progress: 0,
    logs: [],
    leoOutput: null,
    chunks: [],
    cards: [],
    thorModel: getPipelineSettings().thorModel,
    runId: '',
    hellWeekCards: [],
  };

  constructor() {}

  public setWindow(window: BrowserWindow) {
    this.window = window;
  }

  private getRendererState(): PipelineState {
    const MAX_LOGS = 250;
    const logs = this.state.logs.length > MAX_LOGS ? this.state.logs.slice(-MAX_LOGS) : this.state.logs;

    const chunks = this.state.chunks.length > 0 ? new Array(this.state.chunks.length).fill('') : [];

    const { hellWeekCards: _hellWeekCards, ...rest } = this.state as any;
    return {
      ...rest,
      logs,
      chunks,
    } as PipelineState;
  }

  private emitState(): void {
    if (!this.window) return;
    if (this.window.isDestroyed()) return;
    const wc = this.window.webContents;
    if (!wc || wc.isDestroyed()) return;

    try {
      wc.send('pipeline:update', this.getRendererState());
    } catch (err) {
      console.error('[Pipeline] Failed to send pipeline:update:', err);
    }
  }

  private scheduleEmitState(): void {
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.emitState();
    }, 100);
  }

  private updateState(updates: Partial<PipelineState>) {
    this.state = { ...this.state, ...updates };
    this.scheduleEmitState();
  }

  private log(message: string) {
    const timestamp = new Date().toLocaleTimeString();
    const logMessage = `[${timestamp}] ${message}`;
    console.log(`[Pipeline] ${message}`);
    const MAX_LOGS = 250;
    const nextLogs = [...this.state.logs, logMessage];
    this.updateState({ logs: nextLogs.length > MAX_LOGS ? nextLogs.slice(-MAX_LOGS) : nextLogs });
  }

  private buildLocalLoopPrompt(cardName: string | undefined, imagePrompt: string, videoPrompt?: string): string {
    const label = cardName && cardName.trim() ? cardName.trim() : 'this Hapa card';
    const baseMotion = videoPrompt && videoPrompt.trim()
      ? videoPrompt.trim()
      : 'subtle cinematic camera drift, breathing interface light, soft particle motion, seamless ambient loop';
    const sourceIntent = imagePrompt ? ` Source image intent: ${imagePrompt}` : '';
    return `${`Create a seamless 4-second looping animation for ${label}. The provided image is both the required first frame and last frame, so the motion must return to the exact starting composition. ${baseMotion}. Keep the central card art stable and readable; use cyclic, gentle motion only, no cuts, no scene changes, no fast camera moves, and no end-frame drift.${sourceIntent}`.slice(0, 950)}${scopedPipelinePrompt(this.executionContext, 'media')}`;
  }

  private scopedMediaPrompt(prompt: string): string {
    return `${prompt}${scopedPipelinePrompt(this.executionContext, 'media')}`;
  }

  private async createLocalHapaImageForCard(options: {
    cardId: string;
    cardName?: string;
    prompt: string;
    outputDir: string;
    fileStem: string;
  }): Promise<{ imagePath: string; jobId: string }> {
    await fs.promises.mkdir(options.outputDir, { recursive: true });
    this.log(`[Local Media] ERNIE Turbo image: ${options.cardName || options.cardId}`);

    await ensureHapaLtxNodeRunning();

    const imageJob = await createHapaLtxErnieTurboImageJob(this.scopedMediaPrompt(options.prompt), {
      width: 1024,
      height: 1024,
      tags: ['hell-week', 'image'],
      metadata: {
        runId: this.state.runId,
        cardId: options.cardId,
        cardName: options.cardName,
        workflow: 'hell-week-image-loop',
      },
    });

    const imagePath = path.join(options.outputDir, `${options.fileStem}.png`);
    await copyHapaLtxJobArtifact(imageJob, imagePath, 'image');

    const imageProvenance = createModelProvenance(
      'ERNIE Image Turbo',
      'Hapa LTX Node',
      HAPA_LTX_ERNIE_TURBO_MODEL,
      imageJob.id,
    );
    await cardManager.updateCardWithImage(options.cardId, imagePath, imageProvenance);

    this.log(`[Local Media] ERNIE image saved: ${imagePath}`);
    return { imagePath, jobId: imageJob.id };
  }

  private normalizeImageMimeType(mimeType: string | null | undefined): string {
    const normalized = String(mimeType || '').trim().toLowerCase();
    return normalized.startsWith('image/') ? normalized : 'image/png';
  }

  private getImageExtension(mimeType: string | null | undefined): string {
    const normalized = this.normalizeImageMimeType(mimeType);
    if (normalized === 'image/jpeg') return 'jpg';
    if (normalized === 'image/webp') return 'webp';
    return 'png';
  }

  private async createOpenAIImageForCard(options: {
    cardId: string;
    cardName?: string;
    prompt: string;
    outputDir: string;
    fileStem: string;
    model: string;
  }): Promise<{ imagePath: string; model: string }> {
    const apiKey = this.getOpenAIApiKey();
    if (!apiKey) throw new Error('OpenAI API Key not found. Please configure it in Settings.');
    await fs.promises.mkdir(options.outputDir, { recursive: true });
    this.log(`[OpenAI Image] ${options.model}: ${options.cardName || options.cardId}`);

    const response = await fetch(OPENAI_IMAGES_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: options.model,
        prompt: this.scopedMediaPrompt(options.prompt),
        size: '1024x1024',
      }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = data?.error?.message || data?.message || response.statusText;
      throw new Error(`OpenAI Image failed (${response.status}): ${detail}`);
    }

    const base64 = data?.data?.[0]?.b64_json;
    if (typeof base64 !== 'string' || !base64.trim()) {
      throw new Error('OpenAI Image returned no b64_json image data');
    }

    const imagePath = path.join(options.outputDir, `${options.fileStem}.png`);
    await fs.promises.writeFile(imagePath, Buffer.from(base64, 'base64'));

    const imageProvenance = createModelProvenance(
      'GPT Image',
      'OpenAI',
      options.model,
    );
    await cardManager.updateCardWithImage(options.cardId, imagePath, imageProvenance);

    this.log(`[OpenAI Image] saved: ${imagePath}`);
    return { imagePath, model: options.model };
  }

  private async createHapaMediaImageForCard(options: {
    cardId: string;
    cardName?: string;
    prompt: string;
    outputDir: string;
    fileStem: string;
  }): Promise<{ imagePath: string; model: string }> {
    await fs.promises.mkdir(options.outputDir, { recursive: true });
    this.log(`[Hapa Media] Flux.2 Klein 9B: ${options.cardName || options.cardId}`);

    await ensureHapaMediaNodeRunning();

    const baseUrl = getHapaMediaNodeBaseUrl();
    const token = getHapaMediaNodeToken();
    const payload: HapaMediaImageGenerationRequest = {
      mode: 'txt2img',
      prompt: this.scopedMediaPrompt(options.prompt),
      model: 'flux2-klein-9b',
      width: 1024,
      height: 1024,
      steps: 8,
      quantize: 8,
      guidance: 1.0,
      low_ram: false,
    };

    const enqueue = await hapaMediaNodeEnqueueImage(payload, {
      baseUrl,
      token,
      timeoutMs: 60_000,
    });
    const { assetId } = await waitForHapaMediaNodeTask(enqueue.task_id, {
      baseUrl,
      token,
      timeoutMs: 8 * 60_000,
      pollIntervalMs: 1000,
    });
    const download = await hapaMediaNodeDownloadAsset(assetId, {
      baseUrl,
      token,
      timeoutMs: 60_000,
    });

    const mimeType = this.normalizeImageMimeType(download.contentType);
    const imagePath = path.join(options.outputDir, `${options.fileStem}.${this.getImageExtension(mimeType)}`);
    await fs.promises.writeFile(imagePath, download.buffer);

    const imageProvenance = createModelProvenance(
      'Flux.2 Klein 9B',
      'Hapa Media Node',
      'flux2-klein-9b',
      enqueue.task_id,
    );
    await cardManager.updateCardWithImage(options.cardId, imagePath, imageProvenance);

    this.log(`[Hapa Media] image saved: ${imagePath}`);
    return { imagePath, model: 'flux2-klein-9b' };
  }

  private async createImageForCardWithProvider(options: {
    provider: HellWeekImageProvider;
    cardId: string;
    cardName?: string;
    prompt: string;
    outputDir: string;
    fileStem: string;
    openAIImageModel: string;
  }): Promise<{ imagePath: string; provider: HellWeekImageProvider; model: string; jobId?: string }> {
    if (options.provider === 'openai-image') {
      const result = await this.createOpenAIImageForCard({
        cardId: options.cardId,
        cardName: options.cardName,
        prompt: this.scopedMediaPrompt(options.prompt),
        outputDir: options.outputDir,
        fileStem: options.fileStem,
        model: options.openAIImageModel,
      });
      return { ...result, provider: options.provider };
    }

    if (options.provider === 'hapa-media') {
      const result = await this.createHapaMediaImageForCard({
        cardId: options.cardId,
        cardName: options.cardName,
        prompt: this.scopedMediaPrompt(options.prompt),
        outputDir: options.outputDir,
        fileStem: options.fileStem,
      });
      return { ...result, provider: options.provider };
    }

    const result = await this.createLocalHapaImageForCard({
      cardId: options.cardId,
      cardName: options.cardName,
      prompt: this.scopedMediaPrompt(options.prompt),
      outputDir: options.outputDir,
      fileStem: options.fileStem,
    });
    return { imagePath: result.imagePath, jobId: result.jobId, provider: 'hapa-ltx', model: HAPA_LTX_ERNIE_TURBO_MODEL };
  }

  private async createLocalHapaLoopForCard(options: {
    cardId: string;
    cardName?: string;
    sourceImagePath: string;
    imagePrompt: string;
    videoPrompt?: string;
    outputDir: string;
    fileStem: string;
  }): Promise<{ videoPath: string; jobId: string; loopPrompt: string }> {
    await fs.promises.mkdir(options.outputDir, { recursive: true });
    const loopPrompt = this.buildLocalLoopPrompt(options.cardName, options.imagePrompt, options.videoPrompt);
    this.log(`[Local Media] LTX 2.3 loop: ${options.cardName || options.cardId}`);

    await ensureHapaLtxNodeRunning();

    const videoJob = await createHapaLtxImageLoopJob({
      sourceImage: options.sourceImagePath,
      firstFrame: options.sourceImagePath,
      lastFrame: options.sourceImagePath,
      prompt: loopPrompt,
      width: 704,
      height: 480,
      seconds: 4,
      fps: 24,
      tags: ['hell-week', 'loop'],
      metadata: {
        runId: this.state.runId,
        cardId: options.cardId,
        cardName: options.cardName,
        workflow: 'hell-week-image-loop',
      },
    });

    const videoPath = path.join(options.outputDir, `${options.fileStem}-loop.mp4`);
    await copyHapaLtxJobArtifact(videoJob, videoPath, 'video');

    const videoProvenance = createModelProvenance(
      'LTX 2.3 Loop',
      'Hapa LTX Node',
      HAPA_LTX_MEDIUM_VIDEO_MODEL,
      videoJob.id,
    );
    await cardManager.updateCardWithVideo(options.cardId, videoPath, videoProvenance);

    this.log(`[Local Media] LTX loop saved: ${videoPath}`);
    return { videoPath, jobId: videoJob.id, loopPrompt };
  }

  private prepareSoraReferenceImage(sourceImagePath: string, outputDir: string, fileStem: string): string {
    const preparedDir = path.join(outputDir, 'sora-references');
    fs.mkdirSync(preparedDir, { recursive: true });
    const converted = path.join(preparedDir, `${fileStem}-sora-source.jpg`);
    const resized = path.join(preparedDir, `${fileStem}-sora-resized.jpg`);
    const prepared = path.join(preparedDir, `${fileStem}-sora-1280x720.jpg`);

    const convert = spawnSync('sips', ['-s', 'format', 'jpeg', sourceImagePath, '--out', converted], { encoding: 'utf8' });
    if (convert.status !== 0) {
      throw new Error(`Could not prepare Sora reference image: ${convert.stderr || convert.stdout || 'sips conversion failed'}`);
    }
    const resize = spawnSync('sips', ['-Z', '720', converted, '--out', resized], { encoding: 'utf8' });
    if (resize.status !== 0) {
      throw new Error(`Could not resize Sora reference image: ${resize.stderr || resize.stdout || 'sips resize failed'}`);
    }
    const pad = spawnSync('sips', ['-p', '720', '1280', '--padColor', '101722', resized, '--out', prepared], { encoding: 'utf8' });
    if (pad.status !== 0) {
      throw new Error(`Could not pad Sora reference image: ${pad.stderr || pad.stdout || 'sips pad failed'}`);
    }
    return prepared;
  }

  private async pollOpenAIVideo(videoId: string, apiKey: string): Promise<any> {
    const startedAt = Date.now();
    const timeoutMs = 30 * 60_000;
    let lastStatus = '';

    while (Date.now() - startedAt < timeoutMs) {
      const response = await fetch(`${OPENAI_VIDEOS_ENDPOINT}/${encodeURIComponent(videoId)}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = data?.error?.message || data?.message || response.statusText;
        throw new Error(`OpenAI video status failed (${response.status}): ${detail}`);
      }

      const status = String(data?.status || '').toLowerCase();
      if (status && status !== lastStatus) {
        this.log(`[OpenAI Sora] ${videoId}: ${status}${typeof data?.progress === 'number' ? ` ${data.progress}%` : ''}`);
        lastStatus = status;
      }
      if (status === 'completed') return data;
      if (status === 'failed') {
        const detail = data?.error?.message || JSON.stringify(data?.error || data).slice(0, 500);
        throw new Error(`OpenAI Sora failed: ${detail}`);
      }

      await new Promise(resolve => setTimeout(resolve, 15_000));
    }

    throw new Error(`OpenAI Sora job timed out after ${Math.round(timeoutMs / 60000)} minutes`);
  }

  private async createOpenAISoraLoopForCard(options: {
    cardId: string;
    cardName?: string;
    sourceImagePath: string;
    imagePrompt: string;
    videoPrompt?: string;
    outputDir: string;
    fileStem: string;
    model: 'sora-2' | 'sora-2-pro';
  }): Promise<{ videoPath: string; jobId: string; loopPrompt: string; model: string }> {
    const apiKey = this.getOpenAIApiKey();
    if (!apiKey) throw new Error('OpenAI API Key not found. Please configure it in Settings.');
    await fs.promises.mkdir(options.outputDir, { recursive: true });

    const loopPrompt = this.buildLocalLoopPrompt(options.cardName, options.imagePrompt, options.videoPrompt);
    const referencePath = this.prepareSoraReferenceImage(options.sourceImagePath, options.outputDir, options.fileStem);
    this.log(`[OpenAI Sora] ${options.model} loop: ${options.cardName || options.cardId}`);

    const referenceBuffer = await fs.promises.readFile(referencePath);
    const form = new FormData();
    form.append('model', options.model);
    form.append('prompt', loopPrompt);
    form.append('size', '1280x720');
    form.append('seconds', '4');
    form.append('input_reference', new Blob([new Uint8Array(referenceBuffer)], { type: 'image/jpeg' }), 'hapa-sora-reference.jpg');

    const createResponse = await fetch(OPENAI_VIDEOS_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form as any,
    });
    const created = await createResponse.json().catch(() => null);
    if (!createResponse.ok) {
      const detail = created?.error?.message || created?.message || createResponse.statusText;
      throw new Error(`OpenAI Sora create failed (${createResponse.status}): ${detail}`);
    }
    const videoId = String(created?.id || '').trim();
    if (!videoId) throw new Error('OpenAI Sora did not return a video id');

    await this.pollOpenAIVideo(videoId, apiKey);

    const download = await fetch(`${OPENAI_VIDEOS_ENDPOINT}/${encodeURIComponent(videoId)}/content`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!download.ok) {
      const detail = await download.text().catch(() => download.statusText);
      throw new Error(`OpenAI Sora download failed (${download.status}): ${detail.slice(0, 500)}`);
    }

    const videoPath = path.join(options.outputDir, `${options.fileStem}-${options.model}-loop.mp4`);
    await fs.promises.writeFile(videoPath, Buffer.from(await download.arrayBuffer()));

    const videoProvenance = createModelProvenance(
      options.model === 'sora-2-pro' ? 'Sora 2 Pro Loop' : 'Sora 2 Loop',
      'OpenAI',
      options.model,
      videoId,
    );
    await cardManager.updateCardWithVideo(options.cardId, videoPath, videoProvenance);

    this.log(`[OpenAI Sora] loop saved: ${videoPath}`);
    return { videoPath, jobId: videoId, loopPrompt, model: options.model };
  }

  private async createXaiGrokImagineLoopForCard(options: {
    cardId: string;
    cardName?: string;
    sourceImagePath: string;
    imagePrompt: string;
    videoPrompt?: string;
    outputDir: string;
    fileStem: string;
  }): Promise<{ videoPath: string; jobId: string; loopPrompt: string; model: string }> {
    const apiKey = this.getXaiApiKey();
    if (!apiKey) throw new Error('xAI API Key not found. Please configure it in Settings.');
    const loopPrompt = this.buildLocalLoopPrompt(options.cardName, options.imagePrompt, options.videoPrompt);
    this.log(`[xAI Grok Imagine] loop: ${options.cardName || options.cardId}`);
    const result = await generateXaiGrokImagineLoopVideo({
      sourceImagePath: options.sourceImagePath,
      outputDir: options.outputDir,
      fileStem: options.fileStem,
      prompt: loopPrompt,
      apiKey,
      durationSeconds: 4,
      onProgress: (payload) => payload.message && this.log(`[xAI Grok Imagine] ${payload.message}`),
      log: (message) => this.log(message),
    });
    const videoProvenance = createModelProvenance(
      'Grok Imagine Loop',
      'xAI',
      result.model,
      result.jobId,
    );
    await cardManager.updateCardWithVideo(options.cardId, result.videoPath, videoProvenance);
    return { videoPath: result.videoPath, jobId: result.jobId, loopPrompt, model: result.model };
  }

  private async createOpenRouterVeo31LoopForCard(options: {
    cardId: string;
    cardName?: string;
    sourceImagePath: string;
    imagePrompt: string;
    videoPrompt?: string;
    outputDir: string;
    fileStem: string;
  }): Promise<{ videoPath: string; jobId: string; loopPrompt: string; model: string }> {
    const apiKey = this.getOpenRouterApiKey();
    if (!apiKey) throw new Error('OpenRouter API Key not found. Please configure it in Settings.');
    const loopPrompt = this.buildLocalLoopPrompt(options.cardName, options.imagePrompt, options.videoPrompt);
    this.log(`[OpenRouter Veo 3.1] loop: ${options.cardName || options.cardId}`);
    const result = await generateOpenRouterVeo31LoopVideo({
      sourceImagePath: options.sourceImagePath,
      outputDir: options.outputDir,
      fileStem: options.fileStem,
      prompt: loopPrompt,
      apiKey,
      durationSeconds: 4,
      onProgress: (payload) => payload.message && this.log(`[OpenRouter Veo 3.1] ${payload.message}`),
      log: (message) => this.log(message),
    });
    const videoProvenance = createModelProvenance(
      'OpenRouter Veo 3.1 Loop',
      'OpenRouter',
      result.model,
      result.jobId,
    );
    await cardManager.updateCardWithVideo(options.cardId, result.videoPath, videoProvenance);
    return { videoPath: result.videoPath, jobId: result.jobId, loopPrompt, model: result.model };
  }

  private async createLoopForCardWithProvider(options: {
    provider: HellWeekVideoLoopProvider;
    cardId: string;
    cardName?: string;
    sourceImagePath: string;
    imagePrompt: string;
    videoPrompt?: string;
    outputDir: string;
    fileStem: string;
  }): Promise<{
    videoPath?: string;
    provider: HellWeekVideoLoopProvider;
    model?: string;
    jobId?: string;
    loopPrompt?: string;
    alternates?: Array<{ provider: string; model: string; videoPath: string; jobId: string }>;
  }> {
    if (options.provider === 'sora-2' || options.provider === 'sora-2-pro') {
      const result = await this.createOpenAISoraLoopForCard({ ...options, model: options.provider });
      return { ...result, provider: options.provider };
    }

    if (options.provider === 'xai-grok-imagine') {
      const result = await this.createXaiGrokImagineLoopForCard(options);
      return { ...result, provider: options.provider };
    }

    if (options.provider === 'openrouter-veo-3.1') {
      const result = await this.createOpenRouterVeo31LoopForCard(options);
      return { ...result, provider: options.provider };
    }

    if (options.provider === 'hapa-ltx-and-sora-2') {
      const primary = await this.createLocalHapaLoopForCard(options);
      const alternates: Array<{ provider: string; model: string; videoPath: string; jobId: string }> = [];
      try {
        const sora = await this.createOpenAISoraLoopForCard({
          ...options,
          fileStem: `${options.fileStem}-alt`,
          model: 'sora-2',
        });
        alternates.push({ provider: 'sora-2', model: sora.model, videoPath: sora.videoPath, jobId: sora.jobId });
      } catch (error: any) {
        this.log(`[OpenAI Sora] alternate failed for ${options.cardName || options.cardId}: ${error.message}`);
      }
      return {
        videoPath: primary.videoPath,
        provider: options.provider,
        model: HAPA_LTX_MEDIUM_VIDEO_MODEL,
        jobId: primary.jobId,
        loopPrompt: primary.loopPrompt,
        alternates,
      };
    }

    const result = await this.createLocalHapaLoopForCard(options);
    return {
      videoPath: result.videoPath,
      provider: 'hapa-ltx',
      model: HAPA_LTX_MEDIUM_VIDEO_MODEL,
      jobId: result.jobId,
      loopPrompt: result.loopPrompt,
    };
  }

  /**
   * Set up the image queue callback for streaming image generation
   * This allows images to be generated in parallel with Thor processing
   */
  private setupImageQueueCallback(): void {
    cardManager.setImageQueueCallback(async (cardId: string, readyToProcess: boolean) => {
      if (!readyToProcess) return;

      const card = cardManager.getCard(cardId);
      if (!card || !card.mediaPrompts?.base_image) {
        cardManager.completeImageGeneration(cardId, false, undefined, 'No image prompt found');
        return;
      }

      try {
        const cardName = card.cardData?.name || cardId;
        const mediaSettings = getPipelineSettings();
        this.log(`[Streaming] Creating media for ${cardName} (image=${mediaSettings.imageProvider}, loop=${mediaSettings.videoLoopProvider})`);

        const userDataDir = app.getPath('userData');
        const assetsDir = path.join(userDataDir, 'wormhole', 'pipeline-assets', this.state.runId);
        const fileStem = `card-${cardId}-${Date.now()}`;
        const imageResult = await this.createImageForCardWithProvider({
          provider: mediaSettings.imageProvider,
          cardId,
          cardName,
          prompt: card.mediaPrompts.base_image,
          outputDir: assetsDir,
          fileStem,
          openAIImageModel: mediaSettings.openAIImageModel,
        });

        const cardIndex = this.state.hellWeekCards.findIndex(c => c.cardId === cardId);
        const legacyIndex = cardIndex >= 0 ? cardIndex : this.state.cards.findIndex((legacy: any) => legacy?.card_data?.name === card.cardData?.name);
        if (legacyIndex >= 0 && this.state.cards[legacyIndex]?.media_prompts) {
          this.state.cards[legacyIndex].media_prompts.generated_image_path = `file://${imageResult.imagePath}`;
          this.state.cards[legacyIndex].media_prompts.generated_image_local = imageResult.imagePath;
          this.state.cards[legacyIndex].media_prompts.generated_image_provider = imageResult.provider;
          this.state.cards[legacyIndex].media_prompts.generated_image_model = imageResult.model;
        }

        const loopResult = await this.createLoopForCardWithProvider({
          provider: mediaSettings.videoLoopProvider,
          cardId,
          cardName,
          sourceImagePath: imageResult.imagePath,
          imagePrompt: card.mediaPrompts.base_image,
          videoPrompt: card.mediaPrompts.video_loop,
          outputDir: assetsDir,
          fileStem,
        });

        if (loopResult.videoPath && legacyIndex >= 0 && this.state.cards[legacyIndex]?.media_prompts) {
          this.state.cards[legacyIndex].media_prompts.generated_video_local = loopResult.videoPath;
          this.state.cards[legacyIndex].media_prompts.generated_video_path = `file://${loopResult.videoPath}`;
          this.state.cards[legacyIndex].media_prompts.generated_video_provider = loopResult.provider;
          this.state.cards[legacyIndex].media_prompts.generated_video_model = loopResult.model;
          if (Array.isArray(loopResult.alternates) && loopResult.alternates.length > 0) {
            this.state.cards[legacyIndex].media_prompts.generated_video_alternates = loopResult.alternates;
          }
        }

        cardManager.completeImageGeneration(cardId, true, imageResult.imagePath);
        this.log(`[Streaming] Media complete for: ${cardName}`);

        const updatedCard = cardManager.getCard(cardId);
        if (updatedCard && cardIndex >= 0) {
          this.state.hellWeekCards[cardIndex] = updatedCard;
        }
        this.updateState({
          hellWeekCards: [...this.state.hellWeekCards],
          cards: [...this.state.cards],
        });
      } catch (error: any) {
        this.log(`[Streaming] Local image + loop failed for ${cardId}: ${error.message}`);
        cardManager.completeImageGeneration(cardId, false, undefined, error.message);
      }
    });
  }

  public async startPipeline(filePath: string, executionContext?: unknown) {
    try {
      const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const queuedContext = executionContext == null ? await consumePendingHellWeekContext(app.getPath('userData'), runId) : undefined;
      this.executionContext = validatePipelineExecutionContext(executionContext ?? queuedContext);
      this.currentFilePath = filePath;
      this.log(`Starting pipeline for: ${filePath}`);
      const pipelineSettings = getPipelineSettings();

      // Create parent artifact record
      const parentArtifact: ParentArtifact = {
        id: `artifact-${Date.now()}`,
        name: path.basename(filePath),
        type: path.extname(filePath).slice(1) || 'txt',
      };

      // Clear any previous cards for this run
      if (this.state.runId) {
        cardManager.clearRun(this.state.runId);
      }

      // Clear and set up image queue for streaming generation
      cardManager.clearImageQueue();
      this.setupImageQueueCallback();

      this.updateState({
        status: 'LEO_ANALYSIS',
        currentStep: 'Ingesting Artifact...',
        progress: 5,
        logs: [], // Clear logs on new run
        leoOutput: null,
        chunks: [],
        cards: [],
        collectionKey: undefined,
        thorModel: pipelineSettings.thorModel,
        leoProvenance: undefined,
        runId,
        hellWeekCards: [],
        parentArtifact,
        leoContext: undefined,
        executionContext: pipelineExecutionContextSummary(this.executionContext),
        executionEvents: [],
      });
      this.executionEventCounter = 0;
      this.emitExecutionEvent('started', { inputRefs: [parentArtifact.id] });

      // 1. Read File
      this.rawText = await fs.promises.readFile(filePath, 'utf-8');
      this.log(`File read successfully. Length: ${this.rawText.length} characters.`);
      this.log(`Run ID: ${runId}`);
      this.log(this.executionContext?.binding ? `Responsibility: ${this.executionContext.principal?.label || this.executionContext.principal?.entityId} via ${this.executionContext.binding.id} (${this.executionContext.snapshotId})` : 'Responsibility: Hell Week defaults');

      // 2. Leo Analysis
      await this.runLeoStep(this.rawText);

    } catch (error: any) {
      this.emitExecutionEvent('failed', { error: error.message });
      this.log(`CRITICAL ERROR: ${error.message}`);
      this.updateState({ currentStep: 'ERROR: ' + error.message });
    }
  }

  // Alternative entry point when file content is provided directly (e.g., from drag-drop without file.path)
  public async startPipelineWithContent(fileName: string, content: string, executionContext?: unknown) {
    try {
      const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const queuedContext = executionContext == null ? await consumePendingHellWeekContext(app.getPath('userData'), runId) : undefined;
      this.executionContext = validatePipelineExecutionContext(executionContext ?? queuedContext);
      this.currentFilePath = fileName; // Use filename as identifier
      this.log(`Starting pipeline with content from: ${fileName}`);
      const pipelineSettings = getPipelineSettings();

      // Create parent artifact record
      const parentArtifact: ParentArtifact = {
        id: `artifact-${Date.now()}`,
        name: fileName,
        type: fileName.split('.').pop() || 'txt',
      };

      // Clear any previous cards for this run
      if (this.state.runId) {
        cardManager.clearRun(this.state.runId);
      }

      // Clear and set up image queue for streaming generation
      cardManager.clearImageQueue();
      this.setupImageQueueCallback();

      this.updateState({
        status: 'LEO_ANALYSIS',
        currentStep: 'Ingesting Artifact...',
        progress: 5,
        logs: [], // Clear logs on new run
        leoOutput: null,
        chunks: [],
        cards: [],
        collectionKey: undefined,
        thorModel: pipelineSettings.thorModel,
        leoProvenance: undefined,
        runId,
        hellWeekCards: [],
        parentArtifact,
        leoContext: undefined,
        executionContext: pipelineExecutionContextSummary(this.executionContext),
        executionEvents: [],
      });
      this.executionEventCounter = 0;
      this.emitExecutionEvent('started', { inputRefs: [parentArtifact.id] });

      // Content already provided, no need to read file
      this.rawText = content;
      this.log(`Content received. Length: ${this.rawText.length} characters.`);
      this.log(`Run ID: ${runId}`);
      this.log(this.executionContext?.binding ? `Responsibility: ${this.executionContext.principal?.label || this.executionContext.principal?.entityId} via ${this.executionContext.binding.id} (${this.executionContext.snapshotId})` : 'Responsibility: Hell Week defaults');

      // Leo Analysis
      await this.runLeoStep(this.rawText);

    } catch (error: any) {
      this.emitExecutionEvent('failed', { error: error.message });
      this.log(`CRITICAL ERROR: ${error.message}`);
      this.updateState({
        status: 'ERROR',
        currentStep: 'ERROR: ' + error.message
      });
    }
  }

  private getDefaultGeminiModel(): string {
    const wormholeSettings = store.get('wormholeSettings') as any;
    // Use summarization model as the default for pipeline operations
    // Fall back through the chain: summarization -> keyTerms -> wikiUpdate -> hardcoded default
    const model = wormholeSettings?.summarization?.model
      || wormholeSettings?.keyTerms?.model
      || wormholeSettings?.wikiUpdate?.model
      || 'gemini-2.0-flash';
    return model;
  }

  private getOpenAIApiKey(): string | undefined {
    const fromEnv = process.env.OPENAI_API_KEY || process.env.HAPA_OPENAI_API_KEY;
    if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
    const direct = store.get('openaiKey') as string | undefined;
    if (typeof direct === 'string' && direct.trim()) return direct.trim();
    const settingsObj = (store.get('settings') as any) || {};
    const nested = settingsObj.openaiKey;
    return typeof nested === 'string' && nested.trim() ? nested.trim() : undefined;
  }

  private getXaiApiKey(): string | undefined {
    const fromEnv = process.env.XAI_API_KEY || process.env.HAPA_XAI_API_KEY || process.env.GROK_API_KEY;
    if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
    const direct = store.get('xaiKey') as string | undefined;
    if (typeof direct === 'string' && direct.trim()) return direct.trim();
    const settingsObj = (store.get('settings') as any) || {};
    const nested = settingsObj.xaiKey || settingsObj.grokKey;
    return typeof nested === 'string' && nested.trim() ? nested.trim() : undefined;
  }

  private getOpenRouterApiKey(): string | undefined {
    const fromEnv = process.env.OPENROUTER_API_KEY || process.env.HAPA_OPENROUTER_API_KEY;
    if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
    const direct = store.get('openrouterKey') as string | undefined;
    if (typeof direct === 'string' && direct.trim()) return direct.trim();
    const settingsObj = (store.get('settings') as any) || {};
    const nested = settingsObj.openrouterKey;
    return typeof nested === 'string' && nested.trim() ? nested.trim() : undefined;
  }

  private isOpenAIConfigured(): boolean {
    return !!this.getOpenAIApiKey();
  }

  private uniqueModelCandidates(candidates: string[]): string[] {
    return Array.from(new Set(candidates.map((candidate) => candidate.trim()).filter(Boolean)));
  }

  private getHellWeekOpenAIModelCandidates(modelKind: 'fast-llm' | 'smart-llm'): string[] {
    const envKey = modelKind === 'fast-llm'
      ? 'HAPA_HELLWEEK_OPENAI_FAST_MODEL'
      : 'HAPA_HELLWEEK_OPENAI_SMART_MODEL';
    const fromEnv = process.env[envKey];
    if (typeof fromEnv === 'string' && fromEnv.trim()) {
      return this.uniqueModelCandidates([fromEnv, ...OPENAI_HELL_WEEK_MODEL_MAP[modelKind]]);
    }
    return OPENAI_HELL_WEEK_MODEL_MAP[modelKind];
  }

  private getHellWeekOpenAIModel(modelKind: 'fast-llm' | 'smart-llm'): string {
    return this.getHellWeekOpenAIModelCandidates(modelKind)[0];
  }

  private isModelNotFoundError(error: any): boolean {
    const text = [
      error?.message,
      error?.name,
      error?.code,
      error?.status,
    ].map((part) => String(part ?? '')).join(' ').toLowerCase();
    return text.includes('model not found') ||
      text.includes('notfoundexception') ||
      text.includes('not found') ||
      text.includes('404');
  }

  private isOpenAIModelAccessError(error: any): boolean {
    const text = [
      error?.message,
      error?.name,
      error?.code,
      error?.status,
    ].map((part) => String(part ?? '')).join(' ').toLowerCase();
    return text.includes('does not have access to model') ||
      text.includes('model access') ||
      text.includes('permission') ||
      text.includes('403');
  }

  private getOpenAIReasoningEffort(modelKind: 'fast-llm' | 'smart-llm', modelName: string): 'low' | 'medium' | 'high' {
    if (modelName.includes('-pro')) return 'high';
    return modelKind === 'fast-llm' ? 'low' : 'medium';
  }

  private supportsOpenAIReasoning(modelName: string): boolean {
    return /^(gpt-5|o[0-9])/.test(modelName);
  }

  private supportsOpenAITextVerbosity(modelName: string): boolean {
    return modelName.startsWith('gpt-5');
  }

  private extractOpenAIResponseText(data: any): string {
    if (typeof data?.output_text === 'string' && data.output_text.trim()) {
      return data.output_text.trim();
    }

    const segments: string[] = [];
    const output = Array.isArray(data?.output) ? data.output : [];
    for (const item of output) {
      const content = Array.isArray(item?.content) ? item.content : [];
      for (const part of content) {
        if (typeof part?.text === 'string') segments.push(part.text);
      }
    }

    return segments.join('').trim();
  }

  private async generateOpenAIJson(
    prompt: string,
    modelName: string,
    modelKind: 'fast-llm' | 'smart-llm',
    maxTokens: number,
  ): Promise<string> {
    const apiKey = this.getOpenAIApiKey();
    if (!apiKey) {
      throw new Error('OpenAI API Key not found. Please configure it in Settings.');
    }

    const payload: any = {
      model: modelName,
      instructions: 'Return only valid JSON. Do not wrap the response in code fences.',
      input: prompt,
      text: {
        format: {
          type: 'json_object',
        },
      },
      max_output_tokens: maxTokens,
    };

    if (this.supportsOpenAIReasoning(modelName)) {
      payload.reasoning = {
        effort: this.getOpenAIReasoningEffort(modelKind, modelName),
      };
    }

    if (this.supportsOpenAITextVerbosity(modelName)) {
      payload.text.verbosity = 'low';
    }

    const response = await fetch(OPENAI_RESPONSES_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = data?.error?.message || data?.message || response.statusText;
      if (response.status === 403 && String(detail).toLowerCase().includes('does not have access to model')) {
        throw new Error(`OpenAI project model access issue (${modelName}): ${detail}`);
      }
      throw new Error(`OpenAI Error (${response.status}): ${detail}`);
    }

    if (data?.status === 'incomplete') {
      throw new Error(`OpenAI response incomplete: ${data?.incomplete_details?.reason || 'unknown reason'}`);
    }
    if (data?.error) {
      const detail = data.error?.message || JSON.stringify(data.error);
      throw new Error(`OpenAI Error: ${detail}`);
    }

    const text = this.extractOpenAIResponseText(data);
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('OpenAI returned no text content');
    }
    return text.trim();
  }

  private async generateOpenAIJsonWithFallback(
    prompt: string,
    modelKind: 'fast-llm' | 'smart-llm',
    maxTokens: number,
  ): Promise<{ content: string; modelName: string }> {
    const candidates = this.getHellWeekOpenAIModelCandidates(modelKind);
    let lastError: any;

    for (let i = 0; i < candidates.length; i++) {
      const modelName = candidates[i];
      try {
        return {
          content: await this.generateOpenAIJson(prompt, modelName, modelKind, maxTokens),
          modelName,
        };
      } catch (error: any) {
        lastError = error;
        if (i < candidates.length - 1 && (this.isModelNotFoundError(error) || this.isOpenAIModelAccessError(error))) {
          this.log(`OpenAI model unavailable (${modelName}); trying ${candidates[i + 1]}.`);
          continue;
        }
        throw error;
      }
    }

    throw lastError;
  }

  private getLocalMtplxEndpoint(settings: PipelineSettings = getPipelineSettings()): string {
    return (
      process.env.HAPA_MTPLX_CHAT_ENDPOINT ||
      process.env.MTPLX_CHAT_ENDPOINT ||
      settings.localLlmEndpoint ||
      MTPLX_CHAT_ENDPOINT_DEFAULT
    ).trim();
  }

  private getLocalMtplxModelName(settings: PipelineSettings = getPipelineSettings()): string {
    return (
      process.env.HAPA_MTPLX_MODEL ||
      process.env.MTPLX_MODEL ||
      settings.localLlmModel ||
      MTPLX_MODEL_DEFAULT
    ).trim();
  }

  private extractOpenAIChatResponseText(data: any): string {
    const choice = Array.isArray(data?.choices) ? data.choices[0] : null;
    const content = choice?.message?.content;
    if (typeof content === 'string' && content.trim()) {
      return content.trim();
    }
    if (Array.isArray(content)) {
      return content
        .map((part: any) => {
          if (typeof part === 'string') return part;
          if (typeof part?.text === 'string') return part.text;
          if (typeof part?.content === 'string') return part.content;
          return '';
        })
        .join('')
        .trim();
    }
    if (typeof choice?.text === 'string' && choice.text.trim()) {
      return choice.text.trim();
    }
    if (typeof data?.output_text === 'string' && data.output_text.trim()) {
      return data.output_text.trim();
    }
    if (typeof data?.text === 'string' && data.text.trim()) {
      return data.text.trim();
    }
    return '';
  }

  private async postLocalMtplxJson(endpoint: string, payload: any): Promise<{ response: Response; data: any }> {
    const authToken = (
      process.env.HAPA_MTPLX_API_KEY ||
      process.env.MTPLX_API_KEY ||
      process.env.HAPA_MTPLX_AUTH_TOKEN ||
      ''
    ).trim();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authToken) {
      headers.Authorization = authToken.startsWith('Bearer ') ? authToken : `Bearer ${authToken}`;
    }

    const timeoutMs = Math.max(60000, Number(process.env.HAPA_MTPLX_TIMEOUT_MS || process.env.MTPLX_TIMEOUT_MS) || 900000);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      return { response, data };
    } catch (error: any) {
      if (error?.name === 'AbortError') {
        throw new Error(`Local MTPLX Qwen 3.6 timed out after ${Math.round(timeoutMs / 1000)}s`);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async generateLocalMtplxJson(
    prompt: string,
    maxTokens: number,
    settings: PipelineSettings = getPipelineSettings(),
  ): Promise<{ content: string; modelName: string }> {
    const endpoint = this.getLocalMtplxEndpoint(settings);
    const modelName = this.getLocalMtplxModelName(settings);
    const payload: any = {
      model: modelName,
      messages: [
        {
          role: 'system',
          content: 'Return only valid JSON. Do not wrap the response in code fences. Keep reasoning private and answer with the JSON object only.',
        },
        { role: 'user', content: prompt },
      ],
      temperature: 0.2,
      max_tokens: maxTokens,
      stream: false,
      response_format: { type: 'json_object' },
      enable_thinking: false,
    };

    let { response, data } = await this.postLocalMtplxJson(endpoint, payload);
    if (!response.ok && response.status === 400) {
      const detail = String(data?.error?.message || data?.message || response.statusText || '').toLowerCase();
      if (detail.includes('response_format') || detail.includes('extra')) {
        const compatiblePayload = { ...payload };
        delete compatiblePayload.response_format;
        ({ response, data } = await this.postLocalMtplxJson(endpoint, compatiblePayload));
        if (!response.ok && response.status === 400) {
          const retryDetail = String(data?.error?.message || data?.message || response.statusText || '').toLowerCase();
          if (retryDetail.includes('enable_thinking') || retryDetail.includes('extra')) {
            delete compatiblePayload.enable_thinking;
            ({ response, data } = await this.postLocalMtplxJson(endpoint, compatiblePayload));
          }
        }
      }
    }

    if (!response.ok) {
      const detail = data?.error?.message || data?.message || response.statusText;
      throw new Error(`Local MTPLX Qwen 3.6 error (${response.status}) at ${endpoint}: ${detail}`);
    }
    if (data?.error) {
      const detail = data.error?.message || JSON.stringify(data.error);
      throw new Error(`Local MTPLX Qwen 3.6 error: ${detail}`);
    }

    const content = this.extractOpenAIChatResponseText(data);
    if (!content) {
      throw new Error('Local MTPLX Qwen 3.6 returned no text content');
    }
    return { content, modelName };
  }


  // Note: getPipelineSettings is now an exported function at the top of this file

  private async throttle(ms: number): Promise<void> {
    if (ms > 0) {
      await new Promise(resolve => setTimeout(resolve, ms));
    }
  }

  private async runLeoStep(text: string) {
    this.updateState({ currentStep: 'Leo: Reading & Contextualizing...', progress: 10 });

    const artifactSnippet = buildArtifactSnippet(text, 100000);
    this.log(`Leo artifact snippet: ${artifactSnippet.length} chars (from ${String(text ?? '').length} total)`);

    const prompt = `
      You are "Leo" 🐕, the Retrieval & Context Phamiliar for the Hapa Protocol.
      ${scopedPipelinePrompt(this.executionContext, 'leo')}
      Your task is to review the following Artifact and produce a high-level summary and context object.

      INSTRUCTIONS:
      1. Summarize the artifact's core meaning and "Why".
      2. Identify specific audience profiles this content appeals to.
      3. Extract key "Objectives" (what does this text want to achieve?).
      4. Create a "Yarn" - a contextual wrapper that explains how this fits into the Hapa Node.
      5. Suggest a concise, memorable "Set Name" for the collection of cards that will be created (2-5 words, like "Protocol Architecture Guide" or "Q4 Roadmap").

      OUTPUT JSON FORMAT:
      {
        "summary": "High level summary string",
        "audience_profiles": ["Profile 1", "Profile 2"],
        "objectives": [
          {"id": "obj_1", "description": "Objective description"}
        ],
        "yarn_context": "The Yarn string...",
        "suggested_set_name": "Short Memorable Name",
        "suggested_set_description": "One sentence describing what this collection represents"
      }

      IMPORTANT OUTPUT RULES:
      - Output ONLY valid JSON
      - Do NOT wrap in code fences
      - Do NOT prefix with the word "json"
      - Do NOT include any commentary outside the JSON object

      ARTIFACT CONTENT:
      ${artifactSnippet}
    `;

    let jsonText: string;
    let leoProvenance: ModelProvenance;

    // Debug: Log which providers are configured
    const pipelineSettings = getPipelineSettings();
    const useLocalMtplx = pipelineSettings.llmProvider === 'local-mtplx-qwen36';
    const openAIConfigured = this.isOpenAIConfigured();
    const vertexConfigured = isVertexAIConfigured();
    this.log(`Provider check: Local MTPLX=${useLocalMtplx}, OpenAI=${openAIConfigured}, Vertex=${vertexConfigured}`);

    // Local mode intentionally bypasses cloud providers.
    if (useLocalMtplx) {
      const modelName = this.getLocalMtplxModelName(pipelineSettings);
      this.log(`Using Local MTPLX Qwen 3.6 (${modelName})...`);

      const result = await this.generateLocalMtplxJson(prompt, 8000, pipelineSettings);
      leoProvenance = createModelProvenance('Local MTPLX Qwen 3.6', 'MTPLX', result.modelName);
      jsonText = result.content;
    }
    // PRIORITY 1: Use OpenAI as the default Hell Week LLM provider.
    else if (openAIConfigured) {
      const modelName = this.getHellWeekOpenAIModel('smart-llm');
      this.log(`Using OpenAI (Smart LLM - ${modelName})...`);

      const result = await this.generateOpenAIJsonWithFallback(prompt, 'smart-llm', 8000);
      leoProvenance = createModelProvenance('Smart LLM', 'OpenAI', result.modelName);
      jsonText = result.content;
    }
    // PRIORITY 2: Fallback to Vertex AI if configured
    else if (isVertexAIConfigured()) {
      const modelName = MODEL_SHORTHAND_MAP['smart-llm'];
      this.log(`Using Vertex AI (Smart LLM - ${modelName})...`);

      // Create provenance record
      leoProvenance = createModelProvenance('Smart LLM', 'Vertex AI', modelName);

      const vertexClient = getVertexAIClient();
      const result = await vertexClient.generateContent(prompt, 'smart-llm', {
        responseMimeType: 'application/json'
      });
      jsonText = result.text;
    } else {
      // PRIORITY 3: Fallback to Google AI Studio
      const apiKey = store.get('geminiKey') as string | undefined;
      if (!apiKey) {
        throw new Error('No AI provider configured for Hell Week. Please set up OpenAI in Settings. Vertex AI or Google AI Studio remain fallback options.');
      }

      const modelName = this.getDefaultGeminiModel();
      this.log(`Using Google AI Studio (${modelName})...`);

      // Create provenance record
      leoProvenance = createModelProvenance('Smart LLM', 'Google AI Studio', modelName);

      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: {
              responseMimeType: "application/json"
          }
      });

      const result = await model.generateContent(prompt);
      const response = await result.response;
      jsonText = response.text();
    }

    this.log(`Leo finished thinking. Model: ${leoProvenance.modelName} via ${leoProvenance.provider}`);
    this.emitExecutionEvent('model', { stage: 'leo', model: `${leoProvenance.provider}/${leoProvenance.modelName}` });

    // Debug preview: helps diagnose provider formatting changes (code fences, leading "json", etc.)
    // Keep it small to avoid log bloat / exposing full artifacts.
    try {
      const s = String(jsonText ?? '');
      const head = s.slice(0, 240).replace(/\s+/g, ' ').trim();
      const tail = s.length > 240 ? s.slice(Math.max(0, s.length - 240)).replace(/\s+/g, ' ').trim() : '';
      this.log(`Leo raw output preview (len=${s.length}): head="${head}"${tail ? ` tail="${tail}"` : ''}`);
    } catch {
      // ignore
    }

    let parsedOutput;
    try {
        parsedOutput = tryParseJsonFromText(jsonText, { allowTextFallback: true });
    } catch (e) {
        this.log('Failed to parse JSON from Leo. Falling back to raw text.');
        parsedOutput = { summary: jsonText, error: "JSON Parse Failed" };
    }

    // Create LeoContext for card-centric architecture
    const leoContext: LeoContext = {
      summary: parsedOutput.summary || parsedOutput.core_summary || '',
      audience_profiles: parsedOutput.audience_profiles || [],
      objectives: parsedOutput.objectives || [],
      yarn_context: parsedOutput.yarn_context || '',
      provenance: leoProvenance,
      // Card Set naming
      suggested_set_name: parsedOutput.suggested_set_name || undefined,
      suggested_set_description: parsedOutput.suggested_set_description || undefined,
    };

    this.updateState({
        status: 'LEO_REVIEW',
        currentStep: 'Waiting for User Approval',
        progress: 25,
        leoOutput: parsedOutput,
        leoProvenance: leoProvenance,
        leoContext: leoContext,
    });

    this.log('Leo Step Complete. Waiting for approval.');
  }

  public async advanceStep() {
      if (this.state.status === 'LEO_REVIEW') {
          // Transition to Thor Phase
          await this.runThorChunking();
      } else if (this.state.status === 'THOR_MEDIA_PENDING') {
          // Start Media Generation
          await this.runThorMediaGeneration();
      } else if (this.state.status === 'THOR_REVIEW') {
          // Transition to Conviction Phase
          await this.runConvictionFinalizing();
      } else if (this.state.status === 'THOR_PROCESSING') {
          this.log('Already in Thor Processing...');
      } else {
          this.log(`Advance clicked in state ${this.state.status} - No action defined.`);
      }
  }

  // ==========================================================================
  // PHASE 2: THOR (TRUTH)
  // ==========================================================================

  private async runThorChunking() {
      this.log('Advancing to Thor Phase: Chunking...');
      this.updateState({ status: 'THOR_CHUNKING', currentStep: 'Thor: Splitting Artifact...', progress: 30 });

      // Simple Chunking Logic: Split by double newlines or headers
      // Ideally, this should be smarter, but for now, we chunk by ~1000 words or major sections

      const chunks: string[] = [];
      const lines = this.rawText.split('\n');
      let currentChunk = '';

      for (const line of lines) {
          currentChunk += line + '\n';
          if (currentChunk.length > 3000 && line.trim() === '') {
             // Break on paragraph end after 3000 chars
             chunks.push(currentChunk);
             currentChunk = '';
          }
      }
      if (currentChunk.length > 0) {
          chunks.push(currentChunk);
      }

      this.log(`Thor created ${chunks.length} chunks.`);

      // Card-Centric: Create cards from blobs immediately
      // Cards are created in 'blob' state and will be processed by Thor
      const hellWeekCards: HellWeekCard[] = [];

      for (let i = 0; i < chunks.length; i++) {
        const card = await cardManager.createCardFromBlob(
          {
            text: chunks[i],
            chunkIndex: i,
            totalChunks: chunks.length,
          },
          this.state.parentArtifact!,
          this.state.runId,
          this.state.leoContext
        );
        hellWeekCards.push(card);
        this.log(`Created card blob ${i + 1}/${chunks.length}: ${card.cardId}`);
      }

      this.log(`Created ${hellWeekCards.length} card blobs ready for processing.`);
      this.updateState({ chunks, hellWeekCards, progress: 35 });

      // Immediately start processing chunks
      await this.runThorProcessing();
  }

  private async runThorProcessing() {
      this.updateState({ status: 'THOR_PROCESSING', currentStep: 'Thor: Forging Cards...', progress: 40 });

      const pipelineSettings = getPipelineSettings();
      const useLocalMtplx = pipelineSettings.llmProvider === 'local-mtplx-qwen36';
      this.emitExecutionEvent('model', { stage: 'thor', model: this.executionContext?.model || pipelineSettings.thorModel });
      const useOpenAI = !useLocalMtplx && this.isOpenAIConfigured();
      const useVertex = !useLocalMtplx && !useOpenAI && isVertexAIConfigured();

      // Get the configured Thor model (fast-llm or smart-llm)
      const thorModelShorthand = this.state.thorModel || pipelineSettings.thorModel;
      const thorCommonName = useLocalMtplx ? 'Local MTPLX Qwen 3.6' : thorModelShorthand === 'fast-llm' ? 'Fast LLM' : 'Smart LLM';

      // Set up the appropriate client based on priority: OpenAI > Vertex > Google AI Studio
      let vertexClient: VertexAIClient | null = null;
      let genAI: GoogleGenerativeAI | null = null;
      let model: any = null;
      let provider: string;
      let thorModelName: string;

      if (useLocalMtplx) {
        thorModelName = this.getLocalMtplxModelName(pipelineSettings);
        this.log(`Thor using Local MTPLX Qwen 3.6 (${thorModelName}) (throttle: ${pipelineSettings.thorThrottleMs}ms)`);
        provider = 'MTPLX';
      } else if (useOpenAI) {
        // PRIORITY 1: OpenAI
        thorModelName = this.getHellWeekOpenAIModel(thorModelShorthand);
        this.log(`Thor using OpenAI (${thorCommonName} - ${thorModelName}) (throttle: ${pipelineSettings.thorThrottleMs}ms)`);
        provider = 'OpenAI';
      } else if (useVertex) {
        // PRIORITY 2: Vertex AI
        thorModelName = MODEL_SHORTHAND_MAP[thorModelShorthand];
        this.log(`Thor using Vertex AI (${thorCommonName} - ${thorModelName}) (throttle: ${pipelineSettings.thorThrottleMs}ms)`);
        vertexClient = getVertexAIClient();
        provider = 'Vertex AI';
      } else {
        // PRIORITY 3: Google AI Studio
        const apiKey = store.get('geminiKey') as string | undefined;
        if (!apiKey) {
          this.log('Error: No AI provider configured for Hell Week. Please set up OpenAI in Settings. Vertex AI or Google AI Studio remain fallback options.');
          this.updateState({ status: 'ERROR', currentStep: 'No AI provider configured' });
          return;
        }
        thorModelName = this.getDefaultGeminiModel();
        this.log(`Thor using Google AI Studio (${thorModelName}) (throttle: ${pipelineSettings.thorThrottleMs}ms)`);
        genAI = new GoogleGenerativeAI(apiKey);
        model = genAI.getGenerativeModel({
          model: thorModelName,
          generationConfig: { responseMimeType: "application/json" }
        });
        provider = 'Google AI Studio';
      }

      const processedCards: any[] = [];
      let processedCount = 0;
      const seenFingerprints = new Set<string>();

      for (let i = 0; i < this.state.chunks.length; i++) {
          // Throttle between chunks to avoid rate limiting
          if (i > 0) {
            await this.throttle(pipelineSettings.thorThrottleMs);
          }

          const chunk = this.state.chunks[i];
          this.log(`Processing Chunk ${i + 1}/${this.state.chunks.length}...`);
          this.updateState({ currentStep: `Thor: Analyzing Chunk ${i + 1}/${this.state.chunks.length}` });

          const leoContextLite = this.state.leoContext
            ? {
              summary: this.state.leoContext.summary,
              audience_profiles: this.state.leoContext.audience_profiles,
              objectives: this.state.leoContext.objectives,
              yarn_context: this.state.leoContext.yarn_context,
              suggested_set_name: this.state.leoContext.suggested_set_name,
              suggested_set_description: this.state.leoContext.suggested_set_description,
            }
            : this.state.leoOutput;

          const priorDigests = processedCards
            .slice(-8)
            .map((c) => {
              const name = String(c?.card_data?.name ?? '').slice(0, 60);
              const lore = String(c?.card_data?.lore ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
              const skills = Array.isArray(c?.card_data?.skills)
                ? c.card_data.skills.map((s: any) => String(s?.name ?? '')).filter(Boolean).slice(0, 4).join(', ')
                : '';
              return `- ${name} | skills=[${skills}] | lore="${lore}"`;
            })
            .join('\n');

          const chunkPrimary = buildArtifactSnippet(chunk, 12000);

          const thorTemplate = resolveGenerationTemplate('hell-week', 'image', 'hell-week-thor-media-authoring');
          const basePrompt = `${renderGenerationPromptTemplate(thorTemplate.promptTemplate, {
            chunkIndex: i + 1,
            chunkCount: this.state.chunks.length,
            chunkId: i,
            context: chunkPrimary,
            leoContext: JSON.stringify(leoContextLite, null, 2),
            priorCards: priorDigests || '(none)',
          })}${scopedPipelinePrompt(this.executionContext, 'thor')}`;

          try {
              let jsonText = '';
              let actualModelName = thorModelName;
              let cardData: any = null;
              let attempt = 0;

              while (attempt < 2) {
                const prompt = attempt === 0
                  ? basePrompt
                  : `${basePrompt}\n\nCRITICAL RETRY: Your previous output was too similar to earlier cards. You MUST change lore and skills to reflect unique details from the PRIMARY TEXT CHUNK.`;

                if (useLocalMtplx) {
                  const result = await this.generateLocalMtplxJson(prompt, 4000, pipelineSettings);
                  jsonText = result.content;
                  actualModelName = result.modelName;
                } else if (useOpenAI) {
                  const result = await this.generateOpenAIJsonWithFallback(prompt, thorModelShorthand, 4000);
                  jsonText = result.content;
                  actualModelName = result.modelName;
                } else if (useVertex && vertexClient) {
                  const result = await vertexClient.generateContent(prompt, thorModelShorthand, {
                    responseMimeType: 'application/json'
                  });
                  jsonText = result.text;
                  actualModelName = thorModelName;
                } else if (model) {
                  const result = await model.generateContent(prompt);
                  const response = await result.response;
                  jsonText = response.text();
                  actualModelName = this.getDefaultGeminiModel();
                } else {
                  throw new Error('No AI model available');
                }

                cardData = tryParseJsonFromText(jsonText);
                const fp = makeCardFingerprint(cardData?.card_data);
                if (fp && seenFingerprints.has(fp)) {
                  attempt++;
                  continue;
                }
                break;
              }

              if (!cardData) {
                throw new Error('No Thor output');
              }

              const thorProvenance = createModelProvenance(thorCommonName, provider, actualModelName);

              // Add provenance to the card (legacy format)
              cardData.provenance = {
                thor: thorProvenance,
                leo: this.state.leoProvenance,
              };

              // Card-Centric: Update the HellWeekCard via cardManager
              const hellWeekCard = this.state.hellWeekCards[i];
              if (hellWeekCard) {
                await cardManager.updateCardWithThorData(
                  hellWeekCard.cardId,
                  cardData.card_data,
                  cardData.truth_analysis,
                  cardData.media_prompts,
                  thorProvenance
                );
                // Refresh the card in state
                const updatedCard = cardManager.getCard(hellWeekCard.cardId);
                if (updatedCard) {
                  this.state.hellWeekCards[i] = updatedCard;

                  // STREAMING: Queue image generation immediately after sorting
                  // Don't wait for all Thor processing to complete
                  if (cardData.media_prompts?.base_image) {
                    cardManager.queueCardForImageGeneration(
                      updatedCard.cardId,
                      cardData.media_prompts.base_image
                    );
                    this.log(`Queued image generation for: ${cardData.card_data.name}`);
                  }
                }
              }

              processedCards.push(cardData);
              const fp = makeCardFingerprint(cardData?.card_data);
              if (fp) seenFingerprints.add(fp);
              processedCount++;

              // Update progress
              const progress = 40 + Math.floor((processedCount / this.state.chunks.length) * 30); // 40 -> 70%
              this.updateState({
                  cards: processedCards,
                  hellWeekCards: [...this.state.hellWeekCards],
                  progress: progress,
                  logs: [...this.state.logs, `Generated Card: ${cardData.card_data.name} (${thorCommonName})`]
              });

          } catch (err: any) {
              this.log(`Failed to process chunk ${i}: ${err.message}`);
              // Mark quest as failed for card-centric tracking
              const hellWeekCard = this.state.hellWeekCards[i];
              if (hellWeekCard) {
                const thorQuest = hellWeekCard.quests.find(q => q.questType === 'thor-sort');
                if (thorQuest) {
                  cardManager.markQuestFailed(hellWeekCard.cardId, thorQuest.questId, err.message);
                }
              }
          }
      }

      this.log('Thor Processing Complete.');
      const mediaSettings = getPipelineSettings();
      this.log(`Automatically generating media: llm=${mediaSettings.llmProvider}, image=${mediaSettings.imageProvider}, loop=${mediaSettings.videoLoopProvider}.`);
      await this.runThorMediaGeneration();
  }

  // ==========================================================================
  // PHASE 3: MEDIA GENERATION
  // ==========================================================================

  private async runThorMediaGeneration() {
      const mediaSettings = getPipelineSettings();
      this.updateState({ status: 'THOR_MEDIA_GENERATING', currentStep: 'Thor: Forging Image + Loops...', progress: 70 });
      this.emitExecutionEvent('tool', { stage: 'media', tool: 'media.generate' });
      this.log(`Waiting for media queue to finish (llm=${mediaSettings.llmProvider}, image=${mediaSettings.imageProvider}, loop=${mediaSettings.videoLoopProvider}).`);

      const startedAt = Date.now();
      const maxWaitMs = 60 * 60_000;
      let lastSummary = '';

      while (Date.now() - startedAt < maxWaitMs) {
        const queue = cardManager.getImageQueueStatus();
        const total = Math.max(queue.total, 1);
        const finished = queue.completed + queue.failed;
        const progress = 70 + Math.floor((finished / total) * 20);
        const summary = `pending=${queue.pending}, processing=${queue.processing}, completed=${queue.completed}, failed=${queue.failed}`;

        if (summary !== lastSummary) {
          this.log(`Local media queue: ${summary}`);
          lastSummary = summary;
        }

        for (let i = 0; i < this.state.hellWeekCards.length; i++) {
          const hellWeekCard = this.state.hellWeekCards[i];
          const refreshed = cardManager.getCard(hellWeekCard.cardId);
          if (!refreshed) continue;
          this.state.hellWeekCards[i] = refreshed;
          if (this.state.cards[i]?.media_prompts && refreshed.mediaPrompts) {
            this.state.cards[i].media_prompts.generated_image_local = refreshed.mediaPrompts.generated_image_local;
            this.state.cards[i].media_prompts.generated_video_local = refreshed.mediaPrompts.generated_video_local;
            this.state.cards[i].media_prompts.generated_image_provider = (refreshed.mediaPrompts as any).generated_image_provider || this.state.cards[i].media_prompts.generated_image_provider;
            this.state.cards[i].media_prompts.generated_image_model = (refreshed.mediaPrompts as any).generated_image_model || this.state.cards[i].media_prompts.generated_image_model;
            this.state.cards[i].media_prompts.generated_video_provider = (refreshed.mediaPrompts as any).generated_video_provider || this.state.cards[i].media_prompts.generated_video_provider;
            this.state.cards[i].media_prompts.generated_video_model = (refreshed.mediaPrompts as any).generated_video_model || this.state.cards[i].media_prompts.generated_video_model;
            if (refreshed.mediaPrompts.generated_image_local) {
              this.state.cards[i].media_prompts.generated_image_path = `file://${refreshed.mediaPrompts.generated_image_local}`;
            }
            if (refreshed.mediaPrompts.generated_video_local) {
              this.state.cards[i].media_prompts.generated_video_path = `file://${refreshed.mediaPrompts.generated_video_local}`;
            }
          }
        }

        this.updateState({
          currentStep: `Thor: Local media queue (${summary})`,
          progress,
          cards: [...this.state.cards],
          hellWeekCards: [...this.state.hellWeekCards],
        });

        if (queue.total === 0 || (queue.pending === 0 && queue.processing === 0)) {
          break;
        }

        await new Promise(resolve => setTimeout(resolve, 2000));
      }

      const queue = cardManager.getImageQueueStatus();
      if (queue.pending > 0 || queue.processing > 0) {
        throw new Error('Timed out waiting for local media queue to finish');
      }

      this.log(`Thor Local Media Complete. ${queue.completed} succeeded, ${queue.failed} failed.`);
      this.updateState({
          status: 'THOR_REVIEW',
          currentStep: queue.failed > 0 ? 'Review Local Media Failures...' : 'Waiting for Final Review...',
          progress: 90,
          cards: [...this.state.cards],
          hellWeekCards: [...this.state.hellWeekCards],
      });
  }

  // ==========================================================================
  // PHASE 4: CONVICTION (DO)
  // ==========================================================================

  private async runConvictionFinalizing() {
      this.updateState({ status: 'CONVICTION_FINALIZING', currentStep: 'Conviction: Minting to Vault...', progress: 90 });
      this.log('Beginning Conviction Phase: Writing to Hypercore...');

      // 1. Create a new Collection Core
      const collectionName = `hell-week-run-${Date.now()}`;
      const coreInfo = await createCore(collectionName);

      this.log(`Created new Hypercore: ${collectionName}`);
      this.log(`Discovery Key: ${coreInfo.discoveryKey}`);

      // 2. Create Collection Header Block
      const headerBlock = {
          type: 'collection-header',
          name: path.basename(this.currentFilePath),
          sourcePath: this.currentFilePath,
          createdAt: new Date().toISOString(),
          leoContext: this.state.leoOutput,
          leoProvenance: this.state.leoProvenance,
          totalCards: this.state.cards.length,
          runId: this.state.runId,
          parentArtifact: this.state.parentArtifact,
          thorModel: this.state.thorModel,
      };
      await appendToCore(collectionName, JSON.stringify(headerBlock));

      // 3. Mint Cards
      const totalCards = this.state.cards.length;
      for (let i = 0; i < totalCards; i++) {
          const card = this.state.cards[i];
          const hellWeekCard = this.state.hellWeekCards[i];
          this.updateState({ currentStep: `Conviction: Minting Card ${i + 1}/${totalCards}` });

          const cardBlock = {
              type: 'card',
              id: hellWeekCard?.cardId || `card-${Date.now()}-${i}`,
              name: card.card_data.name,
              lore: card.card_data.lore,
              skills: card.card_data.skills,
              stats: card.card_data.stats,
          media: {
                  image: card.media_prompts.generated_image_local,
                  video: card.media_prompts.generated_video_local,
                  prompts: card.media_prompts
              },
              truthAnalysis: card.truth_analysis,
              parentCollection: coreInfo.key,
              // Full provenance tracking
              provenance: card.provenance,
              // Card-centric metadata
              runId: this.state.runId,
              hypercoreKey: hellWeekCard?.hypercoreKey,
              evolutions: hellWeekCard?.evolutions,
          };

          await appendToCore(collectionName, JSON.stringify(cardBlock));

          // Card-Centric: Mark the card as committed
          if (hellWeekCard) {
            await cardManager.commitCard(hellWeekCard.cardId);
            // Refresh the card in state
            const committedCard = cardManager.getCard(hellWeekCard.cardId);
            if (committedCard) {
              this.state.hellWeekCards[i] = committedCard;
            }
          }

          this.log(`Minted card: ${card.card_data.name}`);

          // Update progress
          const progress = 90 + Math.floor(((i + 1) / totalCards) * 10);
          this.updateState({ progress, hellWeekCards: [...this.state.hellWeekCards] });
      }

      // 4. Create Set Card ID and metadata
      const setCardId = `set-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const setName = this.state.leoContext?.suggested_set_name ||
                      this.state.leoOutput?.suggested_set_name ||
                      `Set from ${path.basename(this.currentFilePath)}`;
      const setDescription = this.state.leoContext?.suggested_set_description ||
                             this.state.leoOutput?.suggested_set_description ||
                             `Cards generated from ${path.basename(this.currentFilePath)}`;
      const nowIso = new Date().toISOString();

      this.log(`Creating Set Card: "${setName}" (${setCardId})`);

      // 5. Write card-index entries to card-library for Card Library display
      this.log('Indexing cards in Card Library...');
      const cardLibraryCoreName = 'card-library';
      const cardIds: string[] = [];
      const containedCards: Array<{ cardId: string; cardName?: string; addedAt: string; addedBy: 'pipeline'; order: number }> = [];

      // Ensure card-library core exists
      try {
        await createCore(cardLibraryCoreName);
      } catch (e: any) {
        // Core might already exist, that's fine
        if (!e.message?.includes('already exists')) {
          this.log(`Note: Card library core creation: ${e.message}`);
        }
      }

      // SetMembership reference for all cards in this set
      const setMembership = {
        setCardId: setCardId,
        setName: setName,
        joinedAt: nowIso,
        addedBy: 'pipeline' as const,
      };

      for (let i = 0; i < totalCards; i++) {
        const card = this.state.cards[i];
        const hellWeekCard = this.state.hellWeekCards[i];
        const cardId = hellWeekCard?.cardId || `card-${Date.now()}-${i}`;
        cardIds.push(cardId);

        // Build containedCards entry for the Set Card
        containedCards.push({
          cardId: cardId,
          cardName: card.card_data.name,
          addedAt: nowIso,
          addedBy: 'pipeline',
          order: i,
        });

        const generatedImageLocal = card.media_prompts?.generated_image_local;
        const generatedVideoLocal = card.media_prompts?.generated_video_local;
        const loopVideoCardId = generatedVideoLocal ? `loop-video-${cardId}` : undefined;
        const childLoopVideos = loopVideoCardId ? [{
          type: 'loop-video',
          cardId: loopVideoCardId,
          label: 'Hell Week Loop Video',
          videoPath: generatedVideoLocal,
          createdAt: nowIso,
        }] : [];

        if (generatedVideoLocal && loopVideoCardId) {
          const loopVideoRecord = {
            cardId: loopVideoCardId,
            name: `${card.card_data.name} - Hell Week Loop`,
            title: `${card.card_data.name} - Hell Week Loop`,
            mediaKind: 'video',
            subType: 'loop-video',
            mediaLocalPath: generatedVideoLocal,
            createdAt: nowIso,
            parentCardId: cardId,
            parentType: 'hell-week-card',
            sourceImage: {
              cardId,
              imagePath: generatedImageLocal,
              craftedPrompt: card.media_prompts?.base_image,
            },
            generationParams: {
              model: card.media_prompts?.generated_video_model || HAPA_LTX_MEDIUM_VIDEO_MODEL,
              provider: card.media_prompts?.generated_video_provider || 'Hapa LTX Node',
              durationSeconds: 4,
              fps: ['sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1'].includes(card.media_prompts?.generated_video_provider || '') ? undefined : 24,
              width: ['sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1'].includes(card.media_prompts?.generated_video_provider || '') ? 1280 : 704,
              height: ['sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1'].includes(card.media_prompts?.generated_video_provider || '') ? 720 : 480,
              loopMode: true,
              loopPrompt: card.media_prompts?.video_loop,
              alternates: card.media_prompts?.generated_video_alternates,
            },
            runId: this.state.runId,
          };
          await createCore(loopVideoCardId);
          await appendToCore(loopVideoCardId, JSON.stringify(loopVideoRecord));
          await appendToCore(cardLibraryCoreName, JSON.stringify({
            type: 'card-index',
            cardId: loopVideoCardId,
            name: loopVideoRecord.name,
            mediaKind: 'video',
            subType: 'loop-video',
            createdAt: nowIso,
            parentCardId: cardId,
            coreName: loopVideoCardId,
            thumbnail: generatedImageLocal,
            mediaLocalPath: generatedVideoLocal,
            runId: this.state.runId,
          }));
        }

        // Create card-index entry with self-contained relationships
        const cardIndexEntry = {
          type: 'card-index',
          cardId: cardId,
          cardType: 'standard',  // NEW: Card type
          name: card.card_data.name,
          createdAt: nowIso,
          coreName: collectionName,
          coreKey: coreInfo.key,
          coreDiscoveryKey: coreInfo.discoveryKey,
          thumbnail: generatedImageLocal,
          mediaKind: 'image',
          mediaLocalPath: generatedImageLocal,
          loopVideoLocalPath: generatedVideoLocal,
          tier: card.card_data.tier || 1,
          cardRecord: {
            children: childLoopVideos,
          },
          // Self-contained relationships (NEW)
          memberOfSets: [setMembership],  // CRITICAL: Card knows its sets
          parentCardId: setCardId,  // FIX: Set Card is the parent
          // Hell Week card data (skills, lore, stats)
          cardData: {
            name: card.card_data.name,
            lore: card.card_data.lore,
            skills: card.card_data.skills || [],
            stats: card.card_data.stats || {},
            abilities: card.card_data.abilities || [],
            flavor_text: card.card_data.flavor_text,
            type: card.card_data.type,
            element: card.card_data.element,
            rarity: card.card_data.rarity,
          },
          // Media prompts for regeneration
          mediaPrompts: {
            base_image: card.media_prompts?.base_image,
            video_loop: card.media_prompts?.video_loop,
            generated_image_local: generatedImageLocal,
            generated_video_local: generatedVideoLocal,
            generated_image_provider: card.media_prompts?.generated_image_provider,
            generated_image_model: card.media_prompts?.generated_image_model,
            generated_video_provider: card.media_prompts?.generated_video_provider,
            generated_video_model: card.media_prompts?.generated_video_model,
            generated_video_alternates: card.media_prompts?.generated_video_alternates,
          },
          // Additional metadata
          runId: this.state.runId,
          sourceFile: path.basename(this.currentFilePath),
          lore: card.card_data.lore?.substring(0, 200),
          // Legacy field (deprecated but kept for compatibility)
          setId: setCardId,
        };

        await appendToCore(cardLibraryCoreName, JSON.stringify(cardIndexEntry));
      }
      this.log(`Added ${totalCards} cards to Card Library index.`);

      // Emit to persistence layer (batch for efficiency)
      const persistenceEvents = this.state.cards.map(card => ({
        type: 'CARD_CREATED' as const,
        data: {
          id: card.id,
          type: 'standard',
          mediaKind: 'image',
          name: card.card_data.name,
          tier: 1,
          hellweekRunId: this.state.runId,
          parentId: setCardId,
          lore: card.card_data.lore,
          createdAt: nowIso,
        }
      }));
      emitCardEvents(persistenceEvents);

      // 6. Create the Set Card (as a card-index entry, not separate metadata)
      // Set Cards are REAL cards that appear in the Card Library
      const setCardThumbnail = this.state.cards[0]?.media_prompts?.generated_image_local || undefined;

      const setCardIndexEntry = {
        type: 'card-index',
        cardId: setCardId,
        cardType: 'set',  // This is a Set Card
        name: setName,
        description: setDescription,
        createdAt: nowIso,
        coreName: collectionName,
        coreKey: coreInfo.key,
        coreDiscoveryKey: coreInfo.discoveryKey,
        thumbnail: setCardThumbnail,
        mediaKind: 'image',
        mediaLocalPath: setCardThumbnail,
        tier: 1,  // Set tier (can be calculated from contained cards)
        // Self-contained relationships
        memberOfSets: [],  // Sets can be in other sets
        // Set-specific data
        containedCards: containedCards,  // CRITICAL: Set knows its cards
        containedCardCount: totalCards,
        skills: [
          { id: 'contain', name: 'Contain', type: 'passive', description: 'Holds and organizes cards. Contained cards gain +10% XP when used.', icon: '📦' },
          { id: 'consume', name: 'Consume', type: 'active', description: 'Add a card to this set.', icon: '🔮' },
        ],
        // Source
        runId: this.state.runId,
        artifactName: path.basename(this.currentFilePath),
        leoContext: this.state.leoOutput,
      };

      await appendToCore(cardLibraryCoreName, JSON.stringify(setCardIndexEntry));
      this.log(`Created Set Card: "${setName}" with ${totalCards} contained cards`);

      // Emit set card to persistence layer
      emitCardEvents([{
        type: 'CARD_CREATED',
        data: {
          id: setCardId,
          type: 'set',
          mediaKind: 'image',
          name: setName,
          tier: 1,
          hellweekRunId: this.state.runId,
          createdAt: nowIso,
        }
      }]);

      // 7. Also write to legacy card-sets core for backwards compatibility
      const cardSetsCoreName = 'card-sets';
      try {
        await createCore(cardSetsCoreName);
      } catch (e: any) {
        // Core might already exist
      }

      const legacyCardSet = {
        type: 'card-set',
        setId: setCardId,
        name: setName,
        description: setDescription,
        artifactName: path.basename(this.currentFilePath),
        runId: this.state.runId,
        createdAt: nowIso,
        leoContext: this.state.leoOutput,
        cardIds: cardIds,
        cardCount: totalCards,
        imageCount: this.state.cards.filter((c: any) => c.media_prompts?.generated_image_local).length,
        videoCount: this.state.cards.filter((c: any) => c.media_prompts?.generated_video_local).length,
        thumbnail: setCardThumbnail,
      };

      await appendToCore(cardSetsCoreName, JSON.stringify(legacyCardSet));

      // 8. Finalize
      const runStats = cardManager.getRunStats(this.state.runId);
      this.log(`All cards minted successfully. Stats: ${JSON.stringify(runStats)}`);
      this.updateState({
          status: 'COMPLETE',
          currentStep: 'Run Complete. Cards Vaulted.',
          progress: 100,
          collectionKey: coreInfo.key,
          hellWeekCards: [...this.state.hellWeekCards],
          // Card Set info for navigation
          createdSetId: setCardId,
          createdSetName: setName,
      });
      this.emitExecutionEvent('output', { stage: 'conviction', outputRefs: [setCardId, ...cardIds].map((id) => `card:${id}`) });
      this.emitExecutionEvent('completed', { stage: 'conviction', outputRefs: [`set:${setCardId}`] });
  }

  /**
   * Get the count of cards with failed image generation
   */
  public getFailedImageCount(): number {
    return this.state.cards.filter(
      (card: any) => !card.media_prompts?.generated_image_local
    ).length;
  }

  /**
   * Skip media generation entirely and proceed directly to Conviction
   * Useful when user doesn't want to generate images
   */
  public async skipMediaAndAdvance() {
    if (this.state.status !== 'THOR_MEDIA_PENDING') {
      this.log('Cannot skip media: not in THOR_MEDIA_PENDING state');
      return;
    }
    this.log('Skipping media generation, proceeding directly to Conviction.');
    await this.runConvictionFinalizing();
  }

  /**
   * Skip failed images and proceed to Conviction
   * Records failures in metadata for later retry
   */
  public async skipFailedAndContinue() {
    const failedCount = this.getFailedImageCount();
    this.log(`Skipping ${failedCount} cards without images, proceeding to Conviction.`);

    // Store failed card info in state for metadata
    const failedCards = this.state.cards
      .map((card: any, i: number) => ({ card, index: i }))
      .filter(({ card }) => !card.media_prompts?.generated_image_local)
      .map(({ card, index }) => ({
        index,
        name: card.card_data?.name,
        cardId: this.state.hellWeekCards[index]?.cardId,
      }));

    // Log failed cards
    for (const fc of failedCards) {
      this.log(`Skipped (no image): ${fc.name || fc.cardId}`);
    }

    // Proceed to Conviction
    await this.runConvictionFinalizing();
  }

  /**
   * Retry image generation for failed cards only
   */
  public async retryFailedImages() {
    const cardsToRetry = this.state.cards
      .map((card: any, i: number) => ({ card, index: i }))
      .filter(({ card }) => !card.media_prompts?.generated_image_local);

    if (cardsToRetry.length === 0) {
      this.log('No failed images to retry.');
      return;
    }

    this.log(`Retrying image generation for ${cardsToRetry.length} cards...`);
    this.updateState({
      status: 'THOR_MEDIA_GENERATING',
      currentStep: `Retrying ${cardsToRetry.length} failed images...`
    });

    const userDataDir = app.getPath('userData');
    const imagesDir = path.join(userDataDir, 'wormhole', 'pipeline-assets', this.state.runId);
    await fs.promises.mkdir(imagesDir, { recursive: true });

    for (const { card, index } of cardsToRetry) {
      const prompt = card.media_prompts?.base_image;
      if (!prompt) continue;

      try {
        const mediaSettings = getPipelineSettings();
        this.log(`Retrying media for ${card.card_data.name} (image=${mediaSettings.imageProvider}, loop=${mediaSettings.videoLoopProvider})`);
        const hellWeekCard = this.state.hellWeekCards[index];
        if (!hellWeekCard) {
          throw new Error('Hell Week card record not found');
        }

        const fileStem = `card-${index}-retry-${Date.now()}`;
        const imageResult = await this.createImageForCardWithProvider({
          provider: mediaSettings.imageProvider,
          cardId: hellWeekCard.cardId,
          cardName: card.card_data.name,
          prompt,
          outputDir: imagesDir,
          fileStem,
          openAIImageModel: mediaSettings.openAIImageModel,
        });

        card.media_prompts.generated_image_path = `file://${imageResult.imagePath}`;
        card.media_prompts.generated_image_local = imageResult.imagePath;
        card.media_prompts.generated_image_provider = imageResult.provider;
        card.media_prompts.generated_image_model = imageResult.model;

        const loopResult = await this.createLoopForCardWithProvider({
          provider: mediaSettings.videoLoopProvider,
          cardId: hellWeekCard.cardId,
          cardName: card.card_data.name,
          sourceImagePath: imageResult.imagePath,
          imagePrompt: prompt,
          videoPrompt: card.media_prompts?.video_loop,
          outputDir: imagesDir,
          fileStem,
        });

        if (loopResult.videoPath) {
          card.media_prompts.generated_video_path = `file://${loopResult.videoPath}`;
          card.media_prompts.generated_video_local = loopResult.videoPath;
          card.media_prompts.generated_video_provider = loopResult.provider;
          card.media_prompts.generated_video_model = loopResult.model;
        }
        if (Array.isArray(loopResult.alternates) && loopResult.alternates.length > 0) {
          card.media_prompts.generated_video_alternates = loopResult.alternates;
        }

        const updatedCard = cardManager.getCard(hellWeekCard.cardId);
        if (updatedCard) {
          this.state.hellWeekCards[index] = updatedCard;
        }

        this.log(`Retry successful for: ${card.card_data.name}`);
      } catch (err: any) {
        this.log(`Retry failed for ${card.card_data.name}: ${err.message}`);
      }

      // Small delay between retries
      await new Promise(r => setTimeout(r, 1000));
    }

    this.updateState({
      status: 'THOR_REVIEW',
      currentStep: 'Retry complete. Waiting for review...',
      cards: [...this.state.cards],
      hellWeekCards: [...this.state.hellWeekCards],
    });

    const remaining = this.getFailedImageCount();
    this.log(`Retry complete. ${remaining} cards still without images.`);
  }
}

export const pipelineManager = new PipelineManager();

export function initPipeline(mainWindow: BrowserWindow) {
  pipelineManager.setWindow(mainWindow);

  ipcMain.handle('pipeline:start', async (_, payload) => {
    const filePath = typeof payload === 'string' ? payload : payload?.filePath;
    return pipelineManager.startPipeline(filePath, typeof payload === 'string' ? undefined : payload?.executionContext);
  });

  ipcMain.handle('pipeline:start-with-content', async (_, { fileName, content, executionContext }) => {
    return pipelineManager.startPipelineWithContent(fileName, content, executionContext);
  });

  ipcMain.handle('pipeline:advance', async () => {
    return pipelineManager.advanceStep();
  });

  // Pipeline settings handlers
  ipcMain.handle('pipeline:get-settings', async () => {
    return getPipelineSettings();
  });

  ipcMain.handle('pipeline:save-settings', async (_, settings) => {
    savePipelineSettings(settings);
    return getPipelineSettings();
  });

  ipcMain.handle('pipeline:set-thor-model', async (_, model: 'fast-llm' | 'smart-llm') => {
    savePipelineSettings({ thorModel: model });
    return getPipelineSettings();
  });

  ipcMain.handle('pipeline:skip-media', async () => {
    return pipelineManager.skipMediaAndAdvance();
  });

  ipcMain.handle('pipeline:skip-failed', async () => {
    return pipelineManager.skipFailedAndContinue();
  });

  ipcMain.handle('pipeline:retry-failed', async () => {
    return pipelineManager.retryFailedImages();
  });

  ipcMain.handle('pipeline:get-failed-count', async () => {
    return pipelineManager.getFailedImageCount();
  });

  // Recovery function to index orphaned Hell Week cards
  ipcMain.handle('pipeline:recover-cards', async () => {
    return recoverOrphanedHellWeekCards();
  });

  ipcMain.handle('card-ingest-queue:status', async () => {
    const q = await initCardIngestQueue();
    return q.getStatus();
  });

  ipcMain.handle('card-ingest-queue:preview-recovery', async (_, payload: any) => {
    const q = await initCardIngestQueue();
    const prefix = typeof payload?.prefix === 'string' && payload.prefix.trim().length > 0
      ? payload.prefix.trim()
      : 'hell-week-card-';
    const reason = typeof payload?.reason === 'string' && payload.reason.trim().length > 0
      ? payload.reason.trim()
      : 'recovery';
    return q.enqueueDiscoveredCores({ reason, prefix, dryRun: true });
  });

  ipcMain.handle('card-ingest-queue:start', async () => {
    const q = await initCardIngestQueue();
    await q.start();
    return q.getStatus();
  });

  ipcMain.handle('card-ingest-queue:stop', async () => {
    const q = await initCardIngestQueue();
    await q.stop();
    return q.getStatus();
  });

  ipcMain.handle('card-ingest-queue:drain', async () => {
    const q = await initCardIngestQueue();
    return q.drain();
  });

  ipcMain.handle('card-image-queue:status', async () => {
    const q = await initCardImageQueue();
    return q.getStatus();
  });

  ipcMain.handle('card-image-queue:start', async (_, payload: any) => {
    const q = await initCardImageQueue();
    await q.start(payload || {});
    return q.getStatus();
  });

  ipcMain.handle('card-image-queue:stop', async () => {
    const q = await initCardImageQueue();
    await q.stop();
    return q.getStatus();
  });

  ipcMain.handle('card-image-queue:drain', async (_, payload: any) => {
    const q = await initCardImageQueue();
    return q.drain(payload || {});
  });

  ipcMain.handle('card-image-queue:enqueue-missing', async (_, payload: any) => {
    const q = await initCardImageQueue();
    return q.enqueueMissingImageCandidates(payload || {});
  });

  ipcMain.handle('card-loop-queue:status', async () => {
    const q = await initCardLoopQueue();
    return q.getStatus();
  });

  ipcMain.handle('card-loop-queue:start', async (_, payload: any) => {
    const q = await initCardLoopQueue();
    await q.start(payload || {});
    return q.getStatus();
  });

  ipcMain.handle('card-loop-queue:stop', async () => {
    const q = await initCardLoopQueue();
    await q.stop();
    return q.getStatus();
  });

  ipcMain.handle('card-loop-queue:drain', async (_, payload: any) => {
    const q = await initCardLoopQueue();
    return q.drain(payload || {});
  });

  ipcMain.handle('card-loop-queue:enqueue-missing', async (_, payload: any) => {
    const q = await initCardLoopQueue();
    return q.enqueueMissingLoopCandidates(payload || {});
  });

  ipcMain.handle('card-loop-queue:add', async (_, payload: any) => {
    const q = await initCardLoopQueue();
    return q.enqueue(payload || {});
  });

  ipcMain.handle('card-loop-queue:update', async (_, payload: any) => {
    const q = await initCardLoopQueue();
    return q.updateTask(payload?.taskId, payload?.patch || {});
  });

  ipcMain.handle('card-loop-queue:delete', async (_, payload: any) => {
    const q = await initCardLoopQueue();
    return q.deleteTask(payload?.taskId, payload?.reason || 'admin-ui');
  });
}

/**
 * Recover orphaned Hell Week cards that were created but never indexed
 * Scans storage for hell-week-card-* hypercores and indexes them to card-library
 */
async function recoverOrphanedHellWeekCards(): Promise<{ recovered: number; errors: string[] }> {
  const errors: string[] = [];
  try {
    const q = await initCardIngestQueue();
    const before = await q.getStatus();
    const enq = await q.enqueueDiscoveredCores({ reason: 'recovery', prefix: 'hell-week-card-' });
    if (Array.isArray(enq.errors) && enq.errors.length > 0) {
      errors.push(...enq.errors);
    }

    const drain = await q.drain();
    if (drain && drain.lastError) {
      errors.push(String(drain.lastError));
    }

    const after = await q.getStatus();
    const recovered = Math.max(0, after.processed - before.processed);
    const skipped = Math.max(0, after.skipped - before.skipped);
    return {
      recovered,
      errors,
      discovered: enq.discovered,
      enqueued: enq.enqueued,
      skipped,
      queue: {
        cursor: after.cursor,
        pending: after.pending,
        taskLogLength: after.taskLogLength,
      },
    } as any;
  } catch (err: any) {
    errors.push(err?.message || String(err));
    return { recovered: 0, errors };
  }
}

// Export for use
async function readCore(name: string, options?: { tail?: number }): Promise<string[]> {
  const Hypercore = require('hypercore');
  const { getStorageDir } = require('./p2p');
  const storageDir = (typeof getStorageDir === 'function' ? getStorageDir() : './storage');
  const core = new Hypercore(require('path').join(storageDir, name));
  await core.ready();
  const length = core.length;
  const results: string[] = [];

  const tail = typeof options?.tail === 'number' ? options.tail : undefined;
  const start = typeof tail === 'number' ? Math.max(0, length - Math.max(1, tail)) : 0;

  for (let i = start; i < length; i++) {
    const data = await core.get(i);
    if (data) {
      results.push(data.toString());
    }
  }
  return results;
}
