import * as fs from 'fs';
import { appendToCore, createCore, getCoreLength, readCore } from './p2p';
import { getPersistence } from './persistence';
import { hapaLtxNodeListJobs, isHapaLtxNodeConfigured } from './hapa-ltx-node-client';

const CARD_LIBRARY_CORE_NAME = 'card-library';
const TASK_LOG_CORE_NAME = 'card-loop-queue-tasks';
const ACK_LOG_CORE_NAME = 'card-loop-queue-acks';

export type CardLoopQueueProvider = 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';
export type QueuePreviewKind = 'image' | 'video' | 'audio' | 'card';
export type CardLoopProviderNumberMap = Partial<Record<CardLoopQueueProvider, number>>;
export interface QueueOutputTelemetry {
  modelPath?: string;
  provider?: string;
  costUsd?: number;
  costCurrency?: string;
  costNote?: string;
  durationMs?: number;
  startedAt?: string;
  completedAt?: string;
}
export type CardLoopQueueTaskStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'skipped'
  | 'deleted';

export interface CardLoopQueueTask {
  type: 'create-card-loop';
  taskId: string;
  createdAt: string;
  updatedAt: string;
  cardId: string;
  coreName: string;
  parentCardId: string;
  imageId: string;
  imagePath: string;
  provider: CardLoopQueueProvider;
  allowFallback: boolean;
  paidBlast?: boolean;
  maxQueue?: boolean;
  maxAttempts: number;
  priority: number;
  reason?: string;
  cardName?: string;
  originalPrompt?: string;
  imageOrder?: number;
}

interface TaskUpsertRecord {
  type: 'task-upsert';
  task: CardLoopQueueTask;
  updatedAt: string;
}

interface TaskDeleteRecord {
  type: 'task-delete';
  taskId: string;
  deletedAt: string;
  reason?: string;
}

type TaskLogRecord = TaskUpsertRecord | TaskDeleteRecord;

interface AckRecord {
  type: 'attempt-started' | 'attempt-failed' | 'attempt-succeeded' | 'attempt-skipped';
  taskId: string;
  taskSeq?: number;
  attempt: number;
  provider?: CardLoopQueueProvider;
  message?: string;
  videoCardId?: string;
  videoPath?: string;
  loopPrompt?: string;
  outputPreviewPath?: string;
  outputPreviewKind?: QueuePreviewKind;
  outputPreviewText?: string;
  telemetry?: QueueOutputTelemetry;
  updatedAt: string;
  durationMs?: number;
}

export interface CardLoopQueueCompletion {
  taskId: string;
  cardId: string;
  parentCardId: string;
  imageId: string;
  imagePath: string;
  cardName?: string;
  provider: CardLoopQueueProvider;
  videoCardId?: string;
  videoPath?: string;
  loopPrompt?: string;
  outputPreviewPath?: string;
  outputPreviewKind?: QueuePreviewKind;
  outputPreviewText?: string;
  completedAt: string;
  durationMs?: number;
  telemetry?: QueueOutputTelemetry;
}

export interface CardLoopQueueActiveTask {
  taskId: string;
  cardId: string;
  coreName: string;
  parentCardId: string;
  imageId: string;
  imagePath: string;
  cardName?: string;
  provider: CardLoopQueueProvider;
  attempt: number;
  startedAt: string;
  stage?: string;
  message?: string;
  paidBlast?: boolean;
  maxQueue?: boolean;
}

export interface CardLoopQueueTaskView extends CardLoopQueueTask {
  status: CardLoopQueueTaskStatus;
  attempts: number;
  lastError?: string;
  lastAttemptAt?: string;
  completedAt?: string;
  videoCardId?: string;
  videoPath?: string;
  outputPreviewPath?: string;
  outputPreviewKind?: QueuePreviewKind;
  outputPreviewText?: string;
  telemetry?: QueueOutputTelemetry;
  deletedAt?: string;
}

export interface CardLoopQueueStatus {
  ok: boolean;
  running: boolean;
  stopping: boolean;
  keepAlive: boolean;
  autoScan: boolean;
  taskCoreName: string;
  ackCoreName: string;
  taskLogLength: number;
  ackLogLength: number;
  queued: number;
  pending: number;
  runningTasks: number;
  succeeded: number;
  failed: number;
  skipped: number;
  deleted: number;
  errors: number;
  processed: number;
  paidBlast: boolean;
  maxQueue: boolean;
  maxConcurrency: number;
  paidBlastProviders: CardLoopQueueProvider[];
  providerCaps: CardLoopProviderNumberMap;
  providerConcurrency: CardLoopProviderNumberMap;
  providerStats: CardLoopQueueProviderStats[];
  lastError?: string;
  activeTask: CardLoopQueueActiveTask | null;
  activeTasks: CardLoopQueueActiveTask[];
  tasks: CardLoopQueueTaskView[];
  recentCompletions: CardLoopQueueCompletion[];
  totalGeneratedVideos: number;
  updatedAt: string;
  lastAutoScanAt?: string;
}

export interface CardLoopQueueProgress {
  stage?: string;
  message?: string;
  cardName?: string;
}

export interface CardLoopQueueProcessResult {
  status: 'processed' | 'skipped';
  provider: CardLoopQueueProvider;
  videoCardId?: string;
  videoPath?: string;
  loopPrompt?: string;
  message?: string;
  telemetry?: QueueOutputTelemetry;
}

export interface EnqueueMissingLoopCandidatesParams {
  provider?: CardLoopQueueProvider;
  paidBlastProviders?: CardLoopQueueProvider[];
  providerCaps?: CardLoopProviderNumberMap;
  providerConcurrency?: CardLoopProviderNumberMap;
  allowFallback?: boolean;
  reason?: string;
  cardIds?: string[];
  maxAttempts?: number;
  paidBlast?: boolean;
  maxQueue?: boolean;
  maxConcurrency?: number;
}

export interface CardLoopQueueStartOptions {
  keepAlive?: boolean;
  autoScan?: boolean;
  scanIntervalMs?: number;
  provider?: CardLoopQueueProvider;
  paidBlastProviders?: CardLoopQueueProvider[];
  providerCaps?: CardLoopProviderNumberMap;
  providerConcurrency?: CardLoopProviderNumberMap;
  allowFallback?: boolean;
  paidBlast?: boolean;
  maxQueue?: boolean;
  maxConcurrency?: number;
}

export interface EnqueueMissingLoopCandidatesResult {
  ok: boolean;
  scanned: number;
  eligible: number;
  enqueued: number;
  updated: number;
  skippedExistingVideo: number;
  skippedAlreadyQueued: number;
  skippedUnsupported: number;
  skippedProviderCap: number;
  providerPlan?: CardLoopQueueProviderPlan[];
  errors: string[];
  breakdown: EnqueueMissingLoopCandidatesDebugBreakdown;
}

export interface CardLoopQueueProviderPlan {
  provider: CardLoopQueueProvider;
  enabled: boolean;
  cap: number;
  concurrency: number;
  assigned: number;
  remaining: number;
}

export interface CardLoopQueueProviderStats {
  provider: CardLoopQueueProvider;
  enabled: boolean;
  cap: number;
  concurrency: number;
  queued: number;
  running: number;
  succeeded: number;
  failed: number;
  skipped: number;
  deleted: number;
  completedThisRun: number;
  remainingThisRun: number;
}

export interface EnqueueMissingLoopCandidatesDebugSample {
  cardId: string;
  coreName?: string;
  reason: 'no-record' | 'not-image' | 'no-local-image' | 'existing-video' | 'already-queued';
  detail?: string;
}

export interface EnqueueMissingLoopCandidatesDebugBreakdown {
  noRecord: number;
  notImage: number;
  noLocalImage: number;
  existingVideo: number;
  alreadyQueued: number;
  samples: EnqueueMissingLoopCandidatesDebugSample[];
}

export type CardLoopQueueProcessor = (
  task: CardLoopQueueTask,
  reporter: (progress: CardLoopQueueProgress) => void,
) => Promise<CardLoopQueueProcessResult>;

type StatusListener = (status: CardLoopQueueStatus) => void;

type QueueIndexEntry = {
  cardId: string;
  coreName?: string;
  name?: string;
  mediaKind?: string;
  parentCardId?: string;
  cardType?: string;
  createdAt?: string;
  updatedAt?: string;
  thumbnail?: string;
  mediaLocalPath?: string;
  loopVideoLocalPath?: string;
  representativeThumbnail?: string;
  representativeMediaLocalPath?: string;
  representativeMediaKind?: string;
  cardRecord?: any;
  mediaPrompts?: any;
};

type Snapshot = {
  tasks: Map<string, CardLoopQueueTaskView>;
  ordered: CardLoopQueueTaskView[];
  recentCompletions: CardLoopQueueCompletion[];
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const safeJsonParse = (raw: string): any | null => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const pushDebugSample = (
  breakdown: EnqueueMissingLoopCandidatesDebugBreakdown,
  sample: EnqueueMissingLoopCandidatesDebugSample,
): void => {
  if (breakdown.samples.length >= 10) return;
  breakdown.samples.push(sample);
};

const ALL_LOOP_PROVIDERS: CardLoopQueueProvider[] = ['hapa-ltx', 'sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1'];
const DEFAULT_PAID_BLAST_PROVIDERS: CardLoopQueueProvider[] = ['sora-2', 'xai-grok-imagine', 'openrouter-veo-3.1', 'hapa-ltx'];
const DEFAULT_PROVIDER_CAPS: Record<CardLoopQueueProvider, number> = {
  'hapa-ltx': 100,
  'sora-2': 100,
  'sora-2-pro': 0,
  'xai-grok-imagine': 100,
  'openrouter-veo-3.1': 100,
};
const DEFAULT_PROVIDER_CONCURRENCY: Record<CardLoopQueueProvider, number> = {
  'hapa-ltx': 1,
  'sora-2': 4,
  'sora-2-pro': 2,
  'xai-grok-imagine': 4,
  'openrouter-veo-3.1': 4,
};

const normalizeProvider = (value: unknown): CardLoopQueueProvider => {
  return value === 'sora-2'
    || value === 'sora-2-pro'
    || value === 'xai-grok-imagine'
    || value === 'openrouter-veo-3.1'
    ? value
    : 'hapa-ltx';
};

const normalizePaidLoopProvider = (provider: CardLoopQueueProvider | undefined): CardLoopQueueProvider => {
  return provider && ALL_LOOP_PROVIDERS.includes(provider) ? provider : 'sora-2';
};

const normalizeProviderList = (
  values: unknown,
  fallback: CardLoopQueueProvider[] = DEFAULT_PAID_BLAST_PROVIDERS,
): CardLoopQueueProvider[] => {
  const raw = Array.isArray(values) ? values : [];
  const normalized = raw
    .map((value) => normalizeProvider(value))
    .filter((provider, index, array) => array.indexOf(provider) === index);
  return normalized.length > 0 ? normalized : fallback;
};

const normalizeNumberMap = (
  input: unknown,
  defaults: Record<CardLoopQueueProvider, number>,
  maxValue: number,
): Record<CardLoopQueueProvider, number> => {
  const raw = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  return ALL_LOOP_PROVIDERS.reduce((acc, provider) => {
    const value = Math.floor(Number(raw[provider] ?? defaults[provider]));
    acc[provider] = Number.isFinite(value) ? Math.max(0, Math.min(maxValue, value)) : defaults[provider];
    return acc;
  }, {} as Record<CardLoopQueueProvider, number>);
};

const sumProviderConcurrency = (
  providers: CardLoopQueueProvider[],
  providerConcurrency: Record<CardLoopQueueProvider, number>,
): number => {
  const total = providers.reduce((sum, provider) => sum + Math.max(0, providerConcurrency[provider] || 0), 0);
  return Math.max(1, total || 1);
};

const resolveLoopQueueProvider = (
  provider: CardLoopQueueProvider | undefined,
  paidBlast: boolean,
  _maxQueue: boolean,
): CardLoopQueueProvider => {
  const normalized = normalizeProvider(provider);
  return paidBlast ? normalizePaidLoopProvider(normalized) : normalized;
};

const resolveQueueConcurrency = (
  maxConcurrency: number | undefined,
  paidBlast: boolean,
  _maxQueue: boolean,
): number => {
  if (!paidBlast) return 1;
  const requested = Math.floor(Number(maxConcurrency) || 4);
  return Math.max(1, Math.min(64, requested));
};

const normalizeLocalPath = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  if (raw.startsWith('file://')) {
    try {
      return decodeURIComponent(new URL(raw).pathname);
    } catch {
      return raw.replace(/^file:\/\//, '');
    }
  }
  if (/^https?:\/\//i.test(raw) || raw.startsWith('data:')) return undefined;
  return raw;
};

const pathExists = (value: unknown): boolean => {
  const p = normalizeLocalPath(value);
  if (!p) return false;
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
};

const pickString = (...values: unknown[]): string | undefined => {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
};

const getNestedCardData = (cardRecord: any): any | null => {
  if (!cardRecord || typeof cardRecord !== 'object') return null;
  if (cardRecord.cardData && typeof cardRecord.cardData === 'object') return cardRecord.cardData;
  if (cardRecord.card_data && typeof cardRecord.card_data === 'object') return cardRecord.card_data;
  return null;
};

const unwrapCardRecord = (rawRecord: any): any | null => {
  if (!rawRecord || typeof rawRecord !== 'object') return null;
  if (rawRecord.type === 'card-state' && rawRecord.card && typeof rawRecord.card === 'object') {
    return rawRecord.card;
  }
  return rawRecord;
};

const normalizeCoreNameCandidates = (entry: QueueIndexEntry): string[] => {
  const out: string[] = [];
  const pushUnique = (value: unknown) => {
    const next = typeof value === 'string' ? value.trim() : '';
    if (!next || out.includes(next)) return;
    out.push(next);
  };

  pushUnique(entry.coreName);
  pushUnique(entry.cardId);
  if (entry.cardId && !entry.cardId.startsWith('hell-week-card-')) {
    pushUnique(`hell-week-card-${entry.cardId}`);
  }

  return out;
};

const getCardName = (entry: QueueIndexEntry, cardRecord: any): string => {
  const cardData = getNestedCardData(cardRecord);
  return String(
    entry.name ||
      cardRecord?.name ||
      cardRecord?.title ||
      cardData?.name ||
      cardData?.title ||
      '',
  ).trim();
};

const getPrompt = (entry: QueueIndexEntry, cardRecord: any): string | undefined => {
  const cardData = getNestedCardData(cardRecord);
  const mediaPrompts = cardRecord?.mediaPrompts || cardRecord?.media_prompts || entry.mediaPrompts || {};
  return pickString(
    mediaPrompts.video_loop,
    mediaPrompts.base_image,
    mediaPrompts.generated_image_prompt,
    cardRecord?.generationPrompt,
    cardRecord?.imagePrompt,
    cardRecord?.prompt,
    cardData?.lore,
    cardRecord?.lore,
    cardRecord?.summary,
    cardRecord?.description,
  );
};

const getMediaKind = (entry: QueueIndexEntry, cardRecord: any): string => {
  const cardData = getNestedCardData(cardRecord);
  return String(
    entry.mediaKind ||
      cardRecord?.mediaKind ||
      cardRecord?.mediaType ||
      cardData?.mediaKind ||
      cardData?.mediaType ||
      '',
  )
    .trim()
    .toLowerCase();
};

const getCandidateImagePath = (entry: QueueIndexEntry, cardRecord: any): string | undefined => {
  const cardData = getNestedCardData(cardRecord);
  const mediaPrompts = cardRecord?.mediaPrompts || cardRecord?.media_prompts || entry.mediaPrompts || {};
  const mediaKind = getMediaKind(entry, cardRecord);
  const candidate = pickString(
    mediaKind === 'image' ? entry.mediaLocalPath : undefined,
    mediaKind === 'image' ? cardRecord?.mediaLocalPath : undefined,
    cardRecord?.image?.localPath,
    cardRecord?.wormhole?.ingest?.originalPath,
    mediaPrompts.generated_image_local,
    cardData?.mediaPrompts?.generated_image_local,
    cardData?.media_prompts?.generated_image_local,
    entry.representativeMediaKind === 'image' ? entry.representativeMediaLocalPath : undefined,
    entry.thumbnail,
    entry.representativeThumbnail,
  );
  return normalizeLocalPath(candidate);
};

const getVideoPathFromChildren = (children: any[]): string | undefined => {
  for (const child of children) {
    if (!child || typeof child !== 'object') continue;
    if (child.type !== 'loop-video' && child.subType !== 'loop-video') continue;
    const pathValue = pickString(child.videoPath, child.localPath, child.mediaLocalPath, child.path);
    if (pathValue) return pathValue;
  }
  return undefined;
};

const hasLoopVideo = (entry: QueueIndexEntry, cardRecord: any): boolean => {
  const cardData = getNestedCardData(cardRecord);
  const mediaPrompts = cardRecord?.mediaPrompts || cardRecord?.media_prompts || entry.mediaPrompts || {};
  const direct = pickString(
    entry.loopVideoLocalPath,
    cardRecord?.loopVideoLocalPath,
    mediaPrompts.generated_video_local,
    mediaPrompts.generated_video_path,
    cardRecord?.loopVideo?.localPath,
    cardRecord?.video?.localPath,
    cardData?.mediaPrompts?.generated_video_local,
    cardData?.media_prompts?.generated_video_local,
  );
  if (direct) return true;

  const children = [
    ...(Array.isArray(cardRecord?.children) ? cardRecord.children : []),
    ...(Array.isArray(cardData?.children) ? cardData.children : []),
    ...(Array.isArray(entry.cardRecord?.children) ? entry.cardRecord.children : []),
  ];
  return !!getVideoPathFromChildren(children);
};

const stableTaskId = (cardId: string, imagePath: string): string => {
  const normalizedPath = normalizeLocalPath(imagePath) || imagePath;
  let hash = 0;
  for (let i = 0; i < normalizedPath.length; i += 1) {
    hash = ((hash << 5) - hash + normalizedPath.charCodeAt(i)) | 0;
  }
  return `card-loop:${cardId}:${Math.abs(hash).toString(36)}`;
};

const loadIndexEntriesFromPersistence = async (): Promise<QueueIndexEntry[]> => {
  const adapter: any = getPersistence();
  if (!adapter || !adapter.isReady || !adapter.isReady() || typeof adapter.listIndexPage !== 'function') {
    return [];
  }

  const out: QueueIndexEntry[] = [];
  const pageSize = 250;
  let offset = 0;

  while (true) {
    const page = adapter.listIndexPage({ offset, limit: pageSize });
    const items = Array.isArray(page?.items) ? page.items : [];
    if (!items.length) break;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      out.push({
        cardId: String(item.cardId || '').trim(),
        coreName: typeof item.coreName === 'string' ? item.coreName : undefined,
        name: typeof item.name === 'string' ? item.name : undefined,
        mediaKind: typeof item.mediaKind === 'string' ? item.mediaKind : undefined,
        parentCardId: typeof item.parentCardId === 'string' ? item.parentCardId : undefined,
        cardType: typeof item.cardType === 'string' ? item.cardType : undefined,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : undefined,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : undefined,
        thumbnail: typeof item.thumbnail === 'string' ? item.thumbnail : undefined,
        mediaLocalPath: typeof item.mediaLocalPath === 'string' ? item.mediaLocalPath : undefined,
        representativeThumbnail: typeof item.representativeThumbnail === 'string' ? item.representativeThumbnail : undefined,
        representativeMediaLocalPath: typeof item.representativeMediaLocalPath === 'string' ? item.representativeMediaLocalPath : undefined,
        representativeMediaKind: typeof item.representativeMediaKind === 'string' ? item.representativeMediaKind : undefined,
      });
    }
    offset += items.length;
    if (items.length < pageSize) break;
  }

  return out.filter((entry) => entry.cardId);
};

const loadIndexEntriesFromCardLibrary = async (): Promise<QueueIndexEntry[]> => {
  const length = await getCoreLength(CARD_LIBRARY_CORE_NAME);
  if (!length || length <= 0) return [];

  const records = await readCore(CARD_LIBRARY_CORE_NAME, { start: 0, end: length });
  const latestById = new Map<string, QueueIndexEntry>();

  for (let i = records.length - 1; i >= 0; i -= 1) {
    const parsed = safeJsonParse(records[i]);
    if (!parsed || typeof parsed !== 'object') continue;
    const recordType = typeof parsed.type === 'string' ? parsed.type.trim() : '';
    if (recordType && recordType !== 'card-index') continue;
    const cardId = String(parsed.cardId || parsed.id || parsed.coreName || '').trim();
    if (!cardId || latestById.has(cardId)) continue;
    const deleted = parsed.deleted === true || parsed.isDeleted === true || parsed.status === 'deleted';
    if (deleted) continue;

    latestById.set(cardId, {
      cardId,
      coreName: typeof parsed.coreName === 'string' ? parsed.coreName : undefined,
      name: typeof parsed.name === 'string' ? parsed.name : undefined,
      mediaKind: typeof parsed.mediaKind === 'string' ? parsed.mediaKind : undefined,
      parentCardId: typeof parsed.parentCardId === 'string' ? parsed.parentCardId : undefined,
      cardType: typeof parsed.cardType === 'string' ? parsed.cardType : undefined,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
      thumbnail: typeof parsed.thumbnail === 'string' ? parsed.thumbnail : undefined,
      mediaLocalPath: typeof parsed.mediaLocalPath === 'string' ? parsed.mediaLocalPath : undefined,
      loopVideoLocalPath: typeof parsed.loopVideoLocalPath === 'string' ? parsed.loopVideoLocalPath : undefined,
      cardRecord: parsed.cardRecord && typeof parsed.cardRecord === 'object' ? parsed.cardRecord : undefined,
      mediaPrompts: parsed.mediaPrompts && typeof parsed.mediaPrompts === 'object' ? parsed.mediaPrompts : undefined,
    });
  }

  return Array.from(latestById.values());
};

const loadAllIndexEntries = async (): Promise<QueueIndexEntry[]> => {
  const merged = new Map<string, QueueIndexEntry>();
  for (const entry of await loadIndexEntriesFromPersistence()) {
    merged.set(entry.cardId, entry);
  }
  for (const entry of await loadIndexEntriesFromCardLibrary()) {
    const existing = merged.get(entry.cardId) || { cardId: entry.cardId };
    merged.set(entry.cardId, { ...existing, ...entry });
  }
  return Array.from(merged.values());
};

const readLatestCardRecord = async (entry: QueueIndexEntry): Promise<{ coreName: string; cardRecord: any | null }> => {
  if (entry.cardRecord && typeof entry.cardRecord === 'object') {
    return { coreName: entry.coreName || entry.cardId, cardRecord: entry.cardRecord };
  }

  const coreNames = normalizeCoreNameCandidates(entry);
  for (const coreName of coreNames) {
    const length = await getCoreLength(coreName);
    if (!length || length <= 0) continue;
    const records = await readCore(coreName, { reverse: true, limit: 24 });
    for (const raw of records) {
      if (!raw || typeof raw !== 'string') continue;
      const parsed = safeJsonParse(raw);
      const cardRecord = unwrapCardRecord(parsed);
      if (!cardRecord) continue;
      return { coreName, cardRecord };
    }
  }

  return { coreName: entry.coreName || entry.cardId, cardRecord: null };
};

const readTaskRecords = async (): Promise<TaskLogRecord[]> => {
  const length = await getCoreLength(TASK_LOG_CORE_NAME);
  if (!length || length <= 0) return [];
  const rawRecords = await readCore(TASK_LOG_CORE_NAME, { start: 0, end: length });
  return rawRecords
    .map((raw) => safeJsonParse(raw))
    .filter((record) => record && (record.type === 'task-upsert' || record.type === 'task-delete')) as TaskLogRecord[];
};

const readAckRecords = async (): Promise<AckRecord[]> => {
  const length = await getCoreLength(ACK_LOG_CORE_NAME);
  if (!length || length <= 0) return [];
  const rawRecords = await readCore(ACK_LOG_CORE_NAME, { start: 0, end: length });
  return rawRecords
    .map((raw) => safeJsonParse(raw))
    .filter((record) => record && String(record.type || '').startsWith('attempt-')) as AckRecord[];
};

class CardLoopQueue {
  private initialized = false;
  private running = false;
  private stopping = false;
  private keepAlive = false;
  private autoScan = false;
  private autoScanIntervalMs = 60_000;
  private lastAutoScanAt?: string;
  private processed = 0;
  private errors = 0;
  private lastError?: string;
  private activeTasks = new Map<string, CardLoopQueueActiveTask>();
  private recentCompletions: CardLoopQueueCompletion[] = [];
  private totalGeneratedVideos = 0;
  private updatedAt = new Date().toISOString();
  private processor: CardLoopQueueProcessor | null = null;
  private statusListener: StatusListener | null = null;
  private paidBlast = false;
  private maxQueue = false;
  private maxConcurrency = 1;
  private paidBlastProviders: CardLoopQueueProvider[] = [...DEFAULT_PAID_BLAST_PROVIDERS];
  private providerCaps: Record<CardLoopQueueProvider, number> = { ...DEFAULT_PROVIDER_CAPS };
  private providerConcurrency: Record<CardLoopQueueProvider, number> = { ...DEFAULT_PROVIDER_CONCURRENCY };
  private completedThisRunByProvider = new Map<CardLoopQueueProvider, number>();
  private runtimeProvider?: CardLoopQueueProvider;
  private runtimeAllowFallback?: boolean;

  async init(): Promise<void> {
    if (this.initialized) return;
    await createCore(TASK_LOG_CORE_NAME);
    await createCore(ACK_LOG_CORE_NAME);
    this.initialized = true;
    await this.emitStatus();
  }

  setProcessor(processor: CardLoopQueueProcessor | null): void {
    this.processor = processor;
  }

  setStatusListener(listener: StatusListener | null): void {
    this.statusListener = listener;
  }

  private async emitStatus(): Promise<void> {
    this.updatedAt = new Date().toISOString();
    if (!this.statusListener) return;
    try {
      this.statusListener(await this.getStatus());
    } catch {
      return;
    }
  }

  private async buildSnapshot(): Promise<Snapshot> {
    const taskRecords = await readTaskRecords();
    const ackRecords = await readAckRecords();
    const tasks = new Map<string, CardLoopQueueTaskView>();

    for (const record of taskRecords) {
      if (record.type === 'task-upsert') {
        const task = record.task;
        if (!task || !task.taskId) continue;
        const existing = tasks.get(task.taskId);
        tasks.set(task.taskId, {
          ...(existing || {}),
          ...task,
          status: existing?.status === 'deleted' ? 'deleted' : 'queued',
          attempts: existing?.attempts || 0,
          deletedAt: existing?.deletedAt,
          lastError: existing?.lastError,
          lastAttemptAt: existing?.lastAttemptAt,
          completedAt: existing?.completedAt,
          videoCardId: existing?.videoCardId,
          videoPath: existing?.videoPath,
          outputPreviewPath: existing?.outputPreviewPath,
          outputPreviewKind: existing?.outputPreviewKind,
          outputPreviewText: existing?.outputPreviewText,
          telemetry: existing?.telemetry,
        });
      } else if (record.type === 'task-delete') {
        const existing = tasks.get(record.taskId);
        if (existing) {
          tasks.set(record.taskId, {
            ...existing,
            status: 'deleted',
            deletedAt: record.deletedAt,
          });
        }
      }
    }

    const completions: CardLoopQueueCompletion[] = [];
    for (const ack of ackRecords) {
      const task = tasks.get(ack.taskId);
      if (!task) continue;
      const attempts = Math.max(task.attempts || 0, Math.max(0, Math.floor(ack.attempt || 0)));
      if (ack.type === 'attempt-started') {
        tasks.set(ack.taskId, {
          ...task,
          provider: ack.provider || task.provider,
          attempts,
          status: task.status === 'deleted' ? 'deleted' : 'queued',
          lastAttemptAt: ack.updatedAt,
        });
      } else if (ack.type === 'attempt-failed') {
        tasks.set(ack.taskId, {
          ...task,
          provider: ack.provider || task.provider,
          attempts,
          status: task.status === 'deleted' ? 'deleted' : attempts >= task.maxAttempts ? 'failed' : 'queued',
          lastError: ack.message,
          lastAttemptAt: ack.updatedAt,
        });
      } else if (ack.type === 'attempt-skipped') {
        tasks.set(ack.taskId, {
          ...task,
          provider: ack.provider || task.provider,
          attempts,
          status: task.status === 'deleted' ? 'deleted' : 'skipped',
          lastAttemptAt: ack.updatedAt,
          completedAt: ack.updatedAt,
        });
      } else if (ack.type === 'attempt-succeeded') {
        const nextTask = {
          ...task,
          provider: ack.provider || task.provider,
          attempts,
          status: task.status === 'deleted' ? 'deleted' : 'succeeded',
          lastAttemptAt: ack.updatedAt,
          completedAt: ack.updatedAt,
          videoCardId: ack.videoCardId,
          videoPath: ack.videoPath,
          outputPreviewPath: ack.outputPreviewPath || ack.videoPath,
          outputPreviewKind: ack.outputPreviewKind || (ack.videoPath ? 'video' : undefined),
          outputPreviewText: ack.outputPreviewText || ack.loopPrompt,
          telemetry: ack.telemetry,
        } as CardLoopQueueTaskView;
        tasks.set(ack.taskId, nextTask);
        completions.unshift({
          taskId: task.taskId,
          cardId: task.cardId,
          parentCardId: task.parentCardId,
          imageId: task.imageId,
          imagePath: task.imagePath,
          cardName: task.cardName,
          provider: ack.provider || task.provider,
          videoCardId: ack.videoCardId,
          videoPath: ack.videoPath,
          loopPrompt: ack.loopPrompt,
          outputPreviewPath: ack.outputPreviewPath || ack.videoPath,
          outputPreviewKind: ack.outputPreviewKind || (ack.videoPath ? 'video' : undefined),
          outputPreviewText: ack.outputPreviewText || ack.loopPrompt,
          completedAt: ack.updatedAt,
          durationMs: ack.durationMs,
          telemetry: ack.telemetry,
        });
      }
    }

    for (const activeTask of this.activeTasks.values()) {
      const task = tasks.get(activeTask.taskId);
      if (task && task.status !== 'deleted') {
        tasks.set(task.taskId, { ...task, provider: activeTask.provider, status: 'running' });
      }
    }

    const ordered = Array.from(tasks.values()).sort((a, b) => {
      const statusRank = (status: CardLoopQueueTaskStatus) => {
        if (status === 'running') return 0;
        if (status === 'queued') return 1;
        if (status === 'failed') return 2;
        if (status === 'succeeded') return 3;
        if (status === 'skipped') return 4;
        return 5;
      };
      const rank = statusRank(a.status) - statusRank(b.status);
      if (rank !== 0) return rank;
      if (a.priority !== b.priority) return b.priority - a.priority;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    return { tasks, ordered, recentCompletions: completions.slice(0, 20) };
  }

  private buildProviderStats(snapshot: Snapshot): CardLoopQueueProviderStats[] {
    const activeCounts = new Map<CardLoopQueueProvider, number>();
    for (const active of this.activeTasks.values()) {
      const provider = normalizeProvider(active.provider);
      activeCounts.set(provider, (activeCounts.get(provider) || 0) + 1);
    }

    return ALL_LOOP_PROVIDERS.map((provider) => {
      const tasks = snapshot.ordered.filter((task) => normalizeProvider(task.provider) === provider);
      const running = activeCounts.get(provider) || 0;
      const completedThisRun = this.completedThisRunByProvider.get(provider) || 0;
      const cap = this.providerCaps[provider] ?? DEFAULT_PROVIDER_CAPS[provider];
      return {
        provider,
        enabled: this.paidBlast ? this.paidBlastProviders.includes(provider) : (this.runtimeProvider || 'hapa-ltx') === provider,
        cap,
        concurrency: this.providerConcurrency[provider] ?? DEFAULT_PROVIDER_CONCURRENCY[provider],
        queued: tasks.filter((task) => task.status === 'queued').length,
        running,
        succeeded: tasks.filter((task) => task.status === 'succeeded').length,
        failed: tasks.filter((task) => task.status === 'failed').length,
        skipped: tasks.filter((task) => task.status === 'skipped').length,
        deleted: tasks.filter((task) => task.status === 'deleted').length,
        completedThisRun,
        remainingThisRun: cap > 0 ? Math.max(0, cap - completedThisRun - running) : 0,
      };
    });
  }

  async enqueue(taskInput: Partial<CardLoopQueueTask> & {
    cardId: string;
    coreName?: string;
    parentCardId?: string;
    imageId?: string;
    imagePath: string;
  }): Promise<{ ok: true; taskId: string; updated: boolean } | { ok: false; error: string }> {
    try {
      const imagePath = normalizeLocalPath(taskInput.imagePath);
      if (!imagePath) throw new Error('A local imagePath is required');
      const now = new Date().toISOString();
      const taskId = taskInput.taskId || stableTaskId(taskInput.cardId, imagePath);
      const snapshot = await this.buildSnapshot();
      const existing = snapshot.tasks.get(taskId);
      const paidBlast = taskInput.paidBlast === true;
      const maxQueue = taskInput.maxQueue === true;
      const task: CardLoopQueueTask = {
        type: 'create-card-loop',
        taskId,
        createdAt: existing?.createdAt || taskInput.createdAt || now,
        updatedAt: now,
        cardId: taskInput.cardId,
        coreName: taskInput.coreName || taskInput.cardId,
        parentCardId: taskInput.parentCardId || taskInput.cardId,
        imageId: taskInput.imageId || taskInput.cardId,
        imagePath,
        provider: resolveLoopQueueProvider(taskInput.provider, paidBlast, maxQueue),
	        allowFallback: taskInput.allowFallback === true,
        paidBlast,
        maxQueue,
        maxAttempts: Math.max(1, Math.floor(taskInput.maxAttempts || existing?.maxAttempts || 3)),
        priority: Math.max(0, Math.floor(taskInput.priority || existing?.priority || 0)),
        reason: taskInput.reason || existing?.reason,
        cardName: taskInput.cardName || existing?.cardName,
        originalPrompt: taskInput.originalPrompt || existing?.originalPrompt,
        imageOrder: typeof taskInput.imageOrder === 'number' ? taskInput.imageOrder : existing?.imageOrder || 0,
      };
      const record: TaskUpsertRecord = { type: 'task-upsert', task, updatedAt: now };
      await appendToCore(TASK_LOG_CORE_NAME, JSON.stringify(record));
      await this.emitStatus();
      return { ok: true, taskId, updated: !!existing };
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async updateTask(
    taskId: string,
    patch: Partial<Pick<CardLoopQueueTask, 'provider' | 'allowFallback' | 'maxAttempts' | 'priority' | 'reason' | 'cardName' | 'originalPrompt' | 'imagePath'>>,
  ): Promise<{ ok: true; taskId: string } | { ok: false; error: string }> {
    try {
      const snapshot = await this.buildSnapshot();
      const existing = snapshot.tasks.get(String(taskId || '').trim());
      if (!existing || existing.status === 'deleted') throw new Error('Task not found');
      if (existing.status === 'running') throw new Error('Running tasks cannot be edited until they finish or fail');
      if (existing.status === 'succeeded' || existing.status === 'skipped') throw new Error('Completed tasks cannot be edited');
      const next = {
        ...existing,
        ...patch,
        provider: patch.provider ? normalizeProvider(patch.provider) : existing.provider,
        imagePath: patch.imagePath ? normalizeLocalPath(patch.imagePath) || existing.imagePath : existing.imagePath,
      };
      const result = await this.enqueue(next);
      if (!result.ok) return result;
      return { ok: true, taskId };
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async deleteTask(taskId: string, reason?: string): Promise<{ ok: true; taskId: string } | { ok: false; error: string }> {
    try {
      const id = String(taskId || '').trim();
      if (!id) throw new Error('taskId is required');
      const record: TaskDeleteRecord = {
        type: 'task-delete',
        taskId: id,
        deletedAt: new Date().toISOString(),
        reason,
      };
      await appendToCore(TASK_LOG_CORE_NAME, JSON.stringify(record));
      await this.emitStatus();
      return { ok: true, taskId: id };
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

	  async enqueueMissingLoopCandidates(params: EnqueueMissingLoopCandidatesParams = {}): Promise<EnqueueMissingLoopCandidatesResult> {
	    const paidBlast = params.paidBlast === true;
	    const maxQueue = params.maxQueue === true;
	    const fallbackProvider = resolveLoopQueueProvider(params.provider, paidBlast, maxQueue);
	    const providerCaps = normalizeNumberMap(params.providerCaps, DEFAULT_PROVIDER_CAPS, 10_000);
	    const providerConcurrency = normalizeNumberMap(params.providerConcurrency, DEFAULT_PROVIDER_CONCURRENCY, 32);
	    const paidBlastProviders = paidBlast
	      ? normalizeProviderList(params.paidBlastProviders, [fallbackProvider]).filter((provider) => providerCaps[provider] > 0)
	      : [fallbackProvider];
	    const providerAssignments = new Map<CardLoopQueueProvider, number>();
	    const allowFallback = params.allowFallback === true;
	    const maxAttempts = Math.max(1, Math.floor(params.maxAttempts || 3));
    const includeCardIds = Array.isArray(params.cardIds) && params.cardIds.length > 0
      ? new Set(params.cardIds.map((value) => String(value || '').trim()).filter(Boolean))
      : null;
    const snapshot = await this.buildSnapshot();

    const errors: string[] = [];
    let scanned = 0;
    let eligible = 0;
    let enqueued = 0;
    let updated = 0;
	    let skippedExistingVideo = 0;
	    let skippedAlreadyQueued = 0;
	    let skippedUnsupported = 0;
	    let skippedProviderCap = 0;
    const breakdown: EnqueueMissingLoopCandidatesDebugBreakdown = {
      noRecord: 0,
      notImage: 0,
      noLocalImage: 0,
      existingVideo: 0,
      alreadyQueued: 0,
      samples: [],
    };

	    const seedProviderCounts = () => {
	      for (const task of snapshot.ordered) {
	        if (task.status === 'deleted' || task.status === 'failed' || task.status === 'skipped' || task.status === 'succeeded') continue;
	        const taskProvider = normalizeProvider(task.provider);
	        providerAssignments.set(taskProvider, (providerAssignments.get(taskProvider) || 0) + 1);
	      }
	    };
	    seedProviderCounts();
	    let providerCursor = 0;
	    const nextProviderForEnqueue = (): CardLoopQueueProvider | null => {
	      if (!paidBlastProviders.length) return null;
	      for (let i = 0; i < paidBlastProviders.length; i++) {
	        const provider = paidBlastProviders[(providerCursor + i) % paidBlastProviders.length];
	        const cap = providerCaps[provider];
	        const assigned = providerAssignments.get(provider) || 0;
	        if (cap > assigned) {
	          providerCursor = (providerCursor + i + 1) % paidBlastProviders.length;
	          return provider;
	        }
	      }
	      return null;
	    };

	    const activeLocalLtxJobCardIds = new Set<string>();
	    try {
	      if (isHapaLtxNodeConfigured()) {
	        const jobsResult = await hapaLtxNodeListJobs().catch(() => null);
	        if (jobsResult && Array.isArray(jobsResult.jobs)) {
	          for (const job of jobsResult.jobs) {
	            if (job.status === 'running' || job.status === 'pending') {
	              const metadata = job.request?.metadata;
	              const cardId = metadata?.cardId || metadata?.parentCardId || metadata?.imageId;
	              if (cardId) activeLocalLtxJobCardIds.add(String(cardId).trim());
	            }
	          }
	        }
	      }
	    } catch {
	      // Ignore if node is down/not responding
	    }

	    const entries = await loadAllIndexEntries();
	    for (const entry of entries) {
      try {
        if (!entry.cardId) continue;
        if (includeCardIds && !includeCardIds.has(entry.cardId)) continue;
        scanned += 1;

        const latest = await readLatestCardRecord(entry);
        const cardRecord = latest.cardRecord || entry.cardRecord;
        if (!cardRecord) {
          skippedUnsupported += 1;
          breakdown.noRecord += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'no-record',
          });
          continue;
        }

        const mediaKind = getMediaKind(entry, cardRecord);
        const imagePath = getCandidateImagePath(entry, cardRecord);
        const looksImageBacked = mediaKind === 'image' || !!imagePath;
        if (!looksImageBacked || mediaKind === 'video' || mediaKind === 'audio') {
          skippedUnsupported += 1;
          breakdown.notImage += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'not-image',
            detail: mediaKind || 'unknown',
          });
          continue;
        }

        if (!imagePath || !pathExists(imagePath)) {
          skippedUnsupported += 1;
          breakdown.noLocalImage += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'no-local-image',
            detail: imagePath || 'missing',
          });
          continue;
        }

        if (activeLocalLtxJobCardIds.has(entry.cardId)) {
          skippedAlreadyQueued += 1;
          breakdown.alreadyQueued += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'already-queued',
            detail: 'active-ltx-node-job',
          });
          continue;
        }

        if (hasLoopVideo(entry, cardRecord)) {
          skippedExistingVideo += 1;
          breakdown.existingVideo += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'existing-video',
          });
          continue;
        }

        const taskId = stableTaskId(entry.cardId, imagePath);
        const existing = snapshot.tasks.get(taskId);
        if (existing && existing.status !== 'deleted' && existing.status !== 'failed') {
          skippedAlreadyQueued += 1;
          breakdown.alreadyQueued += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'already-queued',
            detail: existing.status,
          });
          continue;
        }

	        eligible += 1;
	        const provider = nextProviderForEnqueue();
	        if (!provider) {
	          skippedProviderCap += 1;
	          continue;
	        }
	        const result = await this.enqueue({
          taskId,
          cardId: entry.cardId,
          coreName: latest.coreName || entry.coreName || entry.cardId,
          parentCardId: entry.cardId,
          imageId: entry.cardId,
          imagePath,
          provider,
          allowFallback,
          paidBlast,
          maxQueue,
          maxAttempts,
          reason: params.reason || 'loop-backfill',
          cardName: getCardName(entry, cardRecord) || entry.cardId,
          originalPrompt: getPrompt(entry, cardRecord),
          imageOrder: 0,
        });
	        if (result.ok) {
	          providerAssignments.set(provider, (providerAssignments.get(provider) || 0) + 1);
	          if (result.updated) updated += 1;
          else enqueued += 1;
        } else {
          errors.push(`[enqueue] ${result.error}`);
        }
      } catch (err: any) {
        errors.push(`${entry.cardId}: ${err?.message || String(err)}`);
      }
    }

    await this.emitStatus();
	    return {
      ok: errors.length === 0,
      scanned,
      eligible,
      enqueued,
      updated,
      skippedExistingVideo,
	      skippedAlreadyQueued,
	      skippedUnsupported,
	      skippedProviderCap,
	      providerPlan: paidBlastProviders.map((provider) => {
	        const assigned = providerAssignments.get(provider) || 0;
	        const cap = providerCaps[provider];
	        return {
	          provider,
	          enabled: true,
	          cap,
	          concurrency: providerConcurrency[provider],
	          assigned,
	          remaining: Math.max(0, cap - assigned),
	        };
	      }),
	      errors,
      breakdown,
    };
  }

	  async start(options: CardLoopQueueStartOptions = {}): Promise<void> {
	    this.keepAlive = options.keepAlive === true;
	    this.autoScan = options.autoScan === true;
	    this.paidBlast = options.paidBlast === true;
	    this.maxQueue = options.maxQueue === true;
	    this.providerCaps = normalizeNumberMap(options.providerCaps, DEFAULT_PROVIDER_CAPS, 10_000);
	    this.providerConcurrency = normalizeNumberMap(options.providerConcurrency, DEFAULT_PROVIDER_CONCURRENCY, 32);
	    const fallbackProvider = resolveLoopQueueProvider(options.provider, this.paidBlast, this.maxQueue);
	    this.paidBlastProviders = this.paidBlast
	      ? normalizeProviderList(options.paidBlastProviders, DEFAULT_PAID_BLAST_PROVIDERS).filter((provider) => this.providerCaps[provider] > 0)
	      : [fallbackProvider];
	    if (this.paidBlastProviders.length === 0) this.paidBlastProviders = [fallbackProvider];
	    this.maxConcurrency = this.paidBlast
	      ? sumProviderConcurrency(this.paidBlastProviders, this.providerConcurrency)
	      : resolveQueueConcurrency(options.maxConcurrency, this.paidBlast, this.maxQueue);
	    this.runtimeProvider = this.paidBlast ? undefined : options.provider;
	    this.runtimeAllowFallback = typeof options.allowFallback === 'boolean' ? options.allowFallback : undefined;
    if (typeof options.scanIntervalMs === 'number' && options.scanIntervalMs >= 5_000) {
      this.autoScanIntervalMs = Math.floor(options.scanIntervalMs);
    }
    if (this.running) {
      await this.emitStatus();
      return;
    }
	    this.running = true;
	    this.stopping = false;
	    this.lastError = undefined;
	    this.completedThisRunByProvider.clear();
	    await this.emitStatus();
	    void this.drainLoop({
	      provider: fallbackProvider,
	      paidBlastProviders: this.paidBlastProviders,
	      providerCaps: this.providerCaps,
	      providerConcurrency: this.providerConcurrency,
	      allowFallback: options.allowFallback === true,
	      paidBlast: this.paidBlast,
	      maxQueue: this.maxQueue,
      maxConcurrency: this.maxConcurrency,
    });
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.keepAlive = false;
    await this.emitStatus();
  }

  async drain(options: CardLoopQueueStartOptions = {}): Promise<{ ok: boolean; processed: number; errors: number; lastError?: string }> {
    if (!this.running) {
      await this.start({ ...options, keepAlive: false, autoScan: false });
    }

    while (this.running) {
      await sleep(100);
      const status = await this.getStatus();
      if (status.ok && status.pending <= 0 && status.runningTasks <= 0) break;
      if (this.stopping) break;
    }

    return {
      ok: this.errors === 0,
      processed: this.processed,
      errors: this.errors,
      lastError: this.lastError,
    };
  }

  async getStatus(): Promise<CardLoopQueueStatus> {
    try {
      const snapshot = await this.buildSnapshot();
      const taskLogLength = await getCoreLength(TASK_LOG_CORE_NAME);
	      const ackLogLength = await getCoreLength(ACK_LOG_CORE_NAME);
	      const tasks = snapshot.ordered.slice(0, 100);
	      const providerStats = this.buildProviderStats(snapshot);
	      const queued = snapshot.ordered.filter((task) => task.status === 'queued').length;
      const runningTasks = Math.max(this.activeTasks.size, snapshot.ordered.filter((task) => task.status === 'running').length);
      const succeeded = snapshot.ordered.filter((task) => task.status === 'succeeded').length;
      const failed = snapshot.ordered.filter((task) => task.status === 'failed').length;
      const skipped = snapshot.ordered.filter((task) => task.status === 'skipped').length;
      const deleted = snapshot.ordered.filter((task) => task.status === 'deleted').length;
      return {
        ok: true,
        running: this.running,
        stopping: this.stopping,
        keepAlive: this.keepAlive,
        autoScan: this.autoScan,
        taskCoreName: TASK_LOG_CORE_NAME,
        ackCoreName: ACK_LOG_CORE_NAME,
        taskLogLength,
        ackLogLength,
        queued,
        pending: queued,
        runningTasks,
        succeeded,
        failed,
        skipped,
        deleted,
        errors: this.errors,
        processed: this.processed,
	        paidBlast: this.paidBlast,
	        maxQueue: this.maxQueue,
	        maxConcurrency: this.maxConcurrency,
	        paidBlastProviders: [...this.paidBlastProviders],
	        providerCaps: { ...this.providerCaps },
	        providerConcurrency: { ...this.providerConcurrency },
	        providerStats,
	        lastError: this.lastError,
        activeTask: Array.from(this.activeTasks.values())[0] || null,
        activeTasks: Array.from(this.activeTasks.values()),
        tasks,
        recentCompletions: [...this.recentCompletions, ...snapshot.recentCompletions].slice(0, 20),
        totalGeneratedVideos: this.totalGeneratedVideos,
        updatedAt: this.updatedAt,
        lastAutoScanAt: this.lastAutoScanAt,
      };
    } catch (err: any) {
      return {
        ok: false,
        running: this.running,
        stopping: this.stopping,
        keepAlive: this.keepAlive,
        autoScan: this.autoScan,
        taskCoreName: TASK_LOG_CORE_NAME,
        ackCoreName: ACK_LOG_CORE_NAME,
        taskLogLength: 0,
        ackLogLength: 0,
        queued: 0,
        pending: 0,
        runningTasks: this.activeTasks.size,
        succeeded: 0,
        failed: 0,
        skipped: 0,
        deleted: 0,
        errors: this.errors,
        processed: this.processed,
	        paidBlast: this.paidBlast,
	        maxQueue: this.maxQueue,
	        maxConcurrency: this.maxConcurrency,
	        paidBlastProviders: [...this.paidBlastProviders],
	        providerCaps: { ...this.providerCaps },
	        providerConcurrency: { ...this.providerConcurrency },
	        providerStats: [],
	        lastError: err?.message || String(err),
        activeTask: Array.from(this.activeTasks.values())[0] || null,
        activeTasks: Array.from(this.activeTasks.values()),
        tasks: [],
        recentCompletions: [...this.recentCompletions],
        totalGeneratedVideos: this.totalGeneratedVideos,
        updatedAt: this.updatedAt,
        lastAutoScanAt: this.lastAutoScanAt,
      };
    }
  }

  private updateActiveTask(base: CardLoopQueueActiveTask, progress: CardLoopQueueProgress): void {
    this.activeTasks.set(base.taskId, {
      ...base,
      cardName: progress.cardName || base.cardName,
      stage: progress.stage ?? base.stage,
      message: progress.message ?? base.message,
    });
  }

  private async nextQueuedTasks(limit: number): Promise<CardLoopQueueTaskView[]> {
    const snapshot = await this.buildSnapshot();
    const activeIds = new Set(this.activeTasks.keys());
    return snapshot.ordered
      .filter((task) => task.status === 'queued' && task.attempts < task.maxAttempts && !activeIds.has(task.taskId))
      .slice(0, Math.max(1, limit));
  }

  private async nextProviderQueuedTasks(options: {
    providers: CardLoopQueueProvider[];
    providerCaps: Record<CardLoopQueueProvider, number>;
    providerConcurrency: Record<CardLoopQueueProvider, number>;
  }): Promise<CardLoopQueueTaskView[]> {
    const snapshot = await this.buildSnapshot();
    const activeIds = new Set(this.activeTasks.keys());
    const activeCounts = new Map<CardLoopQueueProvider, number>();
    for (const active of this.activeTasks.values()) {
      const provider = normalizeProvider(active.provider);
      activeCounts.set(provider, (activeCounts.get(provider) || 0) + 1);
    }

    const selected: CardLoopQueueTaskView[] = [];
    const selectedCounts = new Map<CardLoopQueueProvider, number>();
    const queued = snapshot.ordered.filter((task) => (
      task.status === 'queued'
      && task.attempts < task.maxAttempts
      && !activeIds.has(task.taskId)
    ));

    const takeTaskForProvider = (
      provider: CardLoopQueueProvider,
      take: number,
      assignedOnly: boolean,
    ) => {
      for (const task of queued) {
        if ((selectedCounts.get(provider) || 0) >= take) break;
        if (selected.some((candidate) => candidate.taskId === task.taskId)) continue;
        if (assignedOnly && normalizeProvider(task.provider) !== provider) continue;
        selected.push({ ...task, provider });
        selectedCounts.set(provider, (selectedCounts.get(provider) || 0) + 1);
      }
    };

    for (const provider of options.providers) {
      const concurrency = Math.max(0, options.providerConcurrency[provider] || 0);
      const cap = Math.max(0, options.providerCaps[provider] || 0);
      const active = activeCounts.get(provider) || 0;
      const completed = this.completedThisRunByProvider.get(provider) || 0;
      const slots = Math.max(0, concurrency - active);
      const remaining = Math.max(0, cap - completed - active);
      const take = Math.min(slots, remaining);
      if (take <= 0) continue;

      takeTaskForProvider(provider, take, true);
      takeTaskForProvider(provider, take, false);
    }

    return selected;
  }

  private async writeAck(record: Omit<AckRecord, 'updatedAt'>): Promise<void> {
    await appendToCore(ACK_LOG_CORE_NAME, JSON.stringify({ ...record, updatedAt: new Date().toISOString() }));
  }

  private async maybeAutoScan(options: {
    provider: CardLoopQueueProvider;
    allowFallback: boolean;
    paidBlast?: boolean;
    maxQueue?: boolean;
    paidBlastProviders?: CardLoopQueueProvider[];
    providerCaps?: CardLoopProviderNumberMap;
    providerConcurrency?: CardLoopProviderNumberMap;
  }): Promise<void> {
    if (!this.autoScan) return;
    const last = this.lastAutoScanAt ? new Date(this.lastAutoScanAt).getTime() : 0;
    if (Date.now() - last < this.autoScanIntervalMs) return;
    this.lastAutoScanAt = new Date().toISOString();
    await this.emitStatus();
    const result = await this.enqueueMissingLoopCandidates({
      provider: options.provider,
      allowFallback: options.allowFallback,
	      paidBlast: options.paidBlast,
	      maxQueue: options.maxQueue,
	      paidBlastProviders: options.paidBlastProviders,
	      providerCaps: options.providerCaps,
	      providerConcurrency: options.providerConcurrency,
	      reason: 'auto-scan',
	    });
    if (!result.ok && result.errors.length > 0) {
      this.lastError = result.errors.slice(0, 3).join(' | ');
    }
  }

  private buildRuntimeTask(task: CardLoopQueueTaskView): CardLoopQueueTaskView {
    const paidBlast = this.paidBlast || task.paidBlast === true;
    const maxQueue = this.maxQueue || task.maxQueue === true;
    const requestedProvider = this.runtimeProvider || task.provider;
    const provider = resolveLoopQueueProvider(requestedProvider, paidBlast, maxQueue);
    const allowFallback = this.runtimeAllowFallback ?? task.allowFallback;
    return {
      ...task,
      provider,
	      allowFallback,
      paidBlast,
      maxQueue,
    };
  }

  private async processTask(taskView: CardLoopQueueTaskView): Promise<void> {
    const task = this.buildRuntimeTask(taskView);
    const attempt = (task.attempts || 0) + 1;
    const baseActiveTask: CardLoopQueueActiveTask = {
      taskId: task.taskId,
      cardId: task.cardId,
      coreName: task.coreName,
      parentCardId: task.parentCardId,
      imageId: task.imageId,
      imagePath: task.imagePath,
      cardName: task.cardName,
      provider: task.provider,
      attempt,
      startedAt: new Date().toISOString(),
      stage: 'starting',
      paidBlast: task.paidBlast,
      maxQueue: task.maxQueue,
    };

    this.activeTasks.set(task.taskId, baseActiveTask);
    await this.writeAck({
      type: 'attempt-started',
      taskId: task.taskId,
      attempt,
      provider: task.provider,
    });
    await this.emitStatus();
    const startedMs = Date.now();

    try {
      if (!this.processor) {
        throw new Error('Card loop queue processor is not configured');
      }

      const result = await this.processor(task, (progress) => {
        this.updateActiveTask(baseActiveTask, progress);
        void this.emitStatus();
      });
      const durationMs = Date.now() - startedMs;
      const completedAt = new Date().toISOString();
      const telemetry: QueueOutputTelemetry = {
        ...(result.telemetry || {}),
        durationMs: result.telemetry?.durationMs ?? durationMs,
        startedAt: result.telemetry?.startedAt || baseActiveTask.startedAt,
        completedAt: result.telemetry?.completedAt || completedAt,
      };

	      if (result.status === 'processed') {
	        this.processed += 1;
	        this.totalGeneratedVideos += 1;
	        const resultProvider = normalizeProvider(result.provider);
	        this.completedThisRunByProvider.set(resultProvider, (this.completedThisRunByProvider.get(resultProvider) || 0) + 1);
	        await this.writeAck({
          type: 'attempt-succeeded',
          taskId: task.taskId,
          attempt,
          provider: result.provider,
          videoCardId: result.videoCardId,
          videoPath: result.videoPath,
          loopPrompt: result.loopPrompt,
          outputPreviewPath: result.videoPath,
          outputPreviewKind: result.videoPath ? 'video' : undefined,
          outputPreviewText: result.loopPrompt,
          telemetry,
          message: result.message,
          durationMs,
        });
        this.recentCompletions.unshift({
          taskId: task.taskId,
          cardId: task.cardId,
          parentCardId: task.parentCardId,
          imageId: task.imageId,
          imagePath: task.imagePath,
          cardName: task.cardName,
          provider: result.provider,
          videoCardId: result.videoCardId,
          videoPath: result.videoPath,
          loopPrompt: result.loopPrompt,
          outputPreviewPath: result.videoPath,
          outputPreviewKind: result.videoPath ? 'video' : undefined,
          outputPreviewText: result.loopPrompt,
          completedAt,
          durationMs,
          telemetry,
        });
        this.recentCompletions = this.recentCompletions.slice(0, 20);
      } else {
        await this.writeAck({
          type: 'attempt-skipped',
          taskId: task.taskId,
          attempt,
          provider: result.provider,
          videoPath: result.videoPath,
          outputPreviewPath: result.videoPath,
          outputPreviewKind: result.videoPath ? 'video' : undefined,
          outputPreviewText: result.message,
          telemetry,
          message: result.message,
          durationMs,
        });
      }

      this.activeTasks.delete(task.taskId);
      await this.emitStatus();
    } catch (err: any) {
      this.errors += 1;
      const message = `${task.cardId} (${task.provider}): ${err?.message || String(err)}`;
      this.lastError = message;
      const active = this.activeTasks.get(task.taskId);
      if (active) {
        this.activeTasks.set(task.taskId, { ...active, stage: 'error', message });
      }
      await this.writeAck({
        type: 'attempt-failed',
        taskId: task.taskId,
        attempt,
        provider: task.provider,
        message,
        durationMs: Date.now() - startedMs,
      });
      this.activeTasks.delete(task.taskId);
      await this.emitStatus();
    }
  }

  private async drainLoop(options: {
    provider: CardLoopQueueProvider;
    allowFallback: boolean;
    paidBlast?: boolean;
    maxQueue?: boolean;
    maxConcurrency?: number;
    paidBlastProviders?: CardLoopQueueProvider[];
    providerCaps?: CardLoopProviderNumberMap;
    providerConcurrency?: CardLoopProviderNumberMap;
  }): Promise<void> {
	    try {
	      while (this.running) {
        if (this.stopping) {
          this.running = false;
          break;
        }

        const paidBlast = this.paidBlast;
        const providerCaps = normalizeNumberMap(this.providerCaps, DEFAULT_PROVIDER_CAPS, 10_000);
        const providerConcurrency = normalizeNumberMap(this.providerConcurrency, DEFAULT_PROVIDER_CONCURRENCY, 32);
        const fallbackProvider = normalizeProvider(this.runtimeProvider || options.provider);
        const providers = paidBlast
          ? normalizeProviderList(this.paidBlastProviders, DEFAULT_PAID_BLAST_PROVIDERS).filter((provider) => providerCaps[provider] > 0 && providerConcurrency[provider] > 0)
          : [fallbackProvider];
        const runtimeOptions = {
          provider: fallbackProvider,
          allowFallback: this.runtimeAllowFallback ?? options.allowFallback,
          paidBlast,
          maxQueue: this.maxQueue,
          maxConcurrency: this.maxConcurrency || options.maxConcurrency || 1,
          paidBlastProviders: providers,
          providerCaps,
          providerConcurrency,
        };

	        let tasks = paidBlast
	          ? await this.nextProviderQueuedTasks({ providers, providerCaps, providerConcurrency })
	          : await this.nextQueuedTasks(runtimeOptions.maxConcurrency);
	        if (tasks.length === 0) {
	          if (this.keepAlive || this.autoScan) {
	            await this.maybeAutoScan(runtimeOptions);
	            tasks = paidBlast
	              ? await this.nextProviderQueuedTasks({ providers, providerCaps, providerConcurrency })
	              : await this.nextQueuedTasks(runtimeOptions.maxConcurrency);
	          }
	        }

        if (tasks.length === 0) {
          if (this.keepAlive || this.autoScan) {
            await sleep(5_000);
            continue;
          }
          this.running = false;
          break;
        }

        await Promise.all(tasks.map((task) => this.processTask(task)));
      }
    } catch (err: any) {
      this.errors += 1;
      this.lastError = err?.message || String(err);
    } finally {
      this.stopping = false;
      this.running = false;
      this.activeTasks.clear();
      await this.emitStatus();
    }
  }
}

let singleton: CardLoopQueue | null = null;

export function getCardLoopQueue(): CardLoopQueue {
  if (!singleton) singleton = new CardLoopQueue();
  return singleton;
}

export async function initCardLoopQueue(): Promise<CardLoopQueue> {
  const queue = getCardLoopQueue();
  await queue.init();
  return queue;
}

export async function setCardLoopQueueProcessor(processor: CardLoopQueueProcessor | null): Promise<void> {
  const queue = await initCardLoopQueue();
  queue.setProcessor(processor);
}

export async function setCardLoopQueueStatusListener(listener: StatusListener | null): Promise<void> {
  const queue = await initCardLoopQueue();
  queue.setStatusListener(listener);
}
