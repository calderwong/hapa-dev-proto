import { appendToCore, createCore, getCoreLength, readCore } from './p2p';
import { getPersistence } from './persistence';

const CARD_LIBRARY_CORE_NAME = 'card-library';
const TASK_LOG_CORE_NAME = 'card-image-queue-tasks';
const ACK_LOG_CORE_NAME = 'card-image-queue-acks';

export type CardImageQueueProvider = 'hapa-ltx' | 'openai-image' | 'hapa-media' | 'gemini' | 'local-vision';
export type QueuePreviewKind = 'image' | 'video' | 'audio' | 'card';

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

export interface CardImageQueueTask {
  type: 'generate-card-images';
  taskId: string;
  createdAt: string;
  cardId: string;
  coreName: string;
  provider: CardImageQueueProvider;
  targetImagesPerCard: number;
  allowFallback: boolean;
  paidBlast?: boolean;
  maxQueue?: boolean;
  reason?: string;
  cardName?: string;
  previewPath?: string;
  previewKind?: QueuePreviewKind;
  previewText?: string;
}

interface AckCheckpointRecord {
  type: 'checkpoint';
  cursor: number;
  updatedAt: string;
}

interface AckErrorRecord {
  type: 'error';
  cursor: number;
  taskId?: string;
  taskSeq?: number;
  message: string;
  updatedAt: string;
}

interface AckCompletionRecord {
  type: 'completion';
  cursor: number;
  taskId?: string;
  taskSeq?: number;
  completion: CardImageQueueCompletion;
  updatedAt: string;
}

export interface CardImageQueueCompletion {
  cardId: string;
  parentCardId: string;
  cardName?: string;
  imageCardId?: string;
  imageLocalPath?: string;
  outputPreviewPath?: string;
  outputPreviewKind?: QueuePreviewKind;
  outputPreviewText?: string;
  completedAt: string;
  imageNumber: number;
  provider: CardImageQueueProvider;
  telemetry?: QueueOutputTelemetry;
}

export interface CardImageQueueActiveTask {
  taskId: string;
  cardId: string;
  coreName: string;
  cardName?: string;
  provider: CardImageQueueProvider;
  startedAt: string;
  stage?: string;
  message?: string;
  currentImageCount: number;
  targetImagesPerCard: number;
  currentImageNumber?: number;
  generatedThisTask: number;
  previewPath?: string;
  previewKind?: QueuePreviewKind;
  previewText?: string;
  paidBlast?: boolean;
  maxQueue?: boolean;
}

export interface CardImageQueueTaskView extends CardImageQueueTask {
  status: 'queued' | 'running';
  queueIndex: number;
}

export interface CardImageQueueStatus {
  ok: boolean;
  running: boolean;
  stopping: boolean;
  taskCoreName: string;
  ackCoreName: string;
  taskLogLength: number;
  cursor: number;
  pending: number;
  processed: number;
  skipped: number;
  errors: number;
  runningTasks: number;
  paidBlast: boolean;
  maxQueue: boolean;
  maxConcurrency: number;
  lastError?: string;
  activeTask: CardImageQueueActiveTask | null;
  activeTasks: CardImageQueueActiveTask[];
  tasks: CardImageQueueTaskView[];
  recentCompletions: CardImageQueueCompletion[];
  totalGeneratedImages: number;
  updatedAt: string;
}

export interface CardImageQueueProgress {
  stage?: string;
  message?: string;
  cardName?: string;
  currentImageCount?: number;
  targetImagesPerCard?: number;
  currentImageNumber?: number;
  generatedThisTask?: number;
}

export interface CardImageQueueProcessResult {
  status: 'processed' | 'skipped';
  generatedCount: number;
  completions?: CardImageQueueCompletion[];
  message?: string;
}

export interface EnqueueMissingImageCandidatesParams {
  targetImagesPerCard?: number;
  provider?: CardImageQueueProvider;
  allowFallback?: boolean;
  paidBlast?: boolean;
  maxQueue?: boolean;
  maxConcurrency?: number;
  reason?: string;
  cardIds?: string[];
}

export interface CardImageQueueStartOptions {
  paidBlast?: boolean;
  maxQueue?: boolean;
  maxConcurrency?: number;
  provider?: CardImageQueueProvider;
  allowFallback?: boolean;
}

export interface EnqueueMissingImageCandidatesResult {
  ok: boolean;
  scanned: number;
  eligible: number;
  enqueued: number;
  skippedExisting: number;
  skippedUnsupported: number;
  errors: string[];
  breakdown: EnqueueMissingImageCandidatesDebugBreakdown;
}

export type CardImageQueueProcessor = (
  task: CardImageQueueTask,
  reporter: (progress: CardImageQueueProgress) => void,
) => Promise<CardImageQueueProcessResult>;

type StatusListener = (status: CardImageQueueStatus) => void;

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
};

const pickString = (...values: unknown[]): string | undefined => {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
};

const inferPreviewKind = (
  mediaKind: unknown,
  previewPath: unknown,
): 'image' | 'video' | 'audio' | 'card' => {
  const normalizedKind = String(mediaKind || '').trim().toLowerCase();
  if (normalizedKind === 'image' || normalizedKind === 'video' || normalizedKind === 'audio') {
    return normalizedKind;
  }

  const path = String(previewPath || '').trim().toLowerCase().split('?')[0];
  if (/\.(png|jpe?g|webp|gif|avif|heic|heif)$/.test(path)) return 'image';
  if (/\.(mp4|mov|m4v|webm)$/.test(path)) return 'video';
  if (/\.(mp3|wav|m4a|aac|aiff|flac|ogg)$/.test(path)) return 'audio';
  return 'card';
};

const safeJsonParse = (raw: string): any | null => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const stableTaskId = (cardId: string, targetImagesPerCard: number): string => {
  return `card-image:${cardId}:upto:${targetImagesPerCard}`;
};

const normalizePaidImageProvider = (provider: CardImageQueueProvider | undefined): CardImageQueueProvider => {
  if (provider === 'openai-image' || provider === 'gemini' || provider === 'hapa-media') return provider;
  return 'openai-image';
};

const resolveImageQueueProvider = (
  provider: CardImageQueueProvider | undefined,
  paidBlast: boolean,
  maxQueue: boolean,
): CardImageQueueProvider => {
  const normalized = provider || 'hapa-media';
  return paidBlast && maxQueue ? normalizePaidImageProvider(normalized) : normalized;
};

const resolveQueueConcurrency = (
  maxConcurrency: number | undefined,
  paidBlast: boolean,
  maxQueue: boolean,
): number => {
  if (!paidBlast || !maxQueue) return 1;
  const requested = Math.floor(Number(maxConcurrency) || 4);
  return Math.max(1, Math.min(4, requested));
};

const normalizeCoreNameCandidates = (entry: QueueIndexEntry): string[] => {
  const out: string[] = [];
  const pushUnique = (value: unknown) => {
    const next = typeof value === 'string' ? value.trim() : '';
    if (!next) return;
    if (out.includes(next)) return;
    out.push(next);
  };

  pushUnique(entry.coreName);
  pushUnique(entry.cardId);
  if (entry.cardId && !entry.cardId.startsWith('hell-week-card-')) {
    pushUnique(`hell-week-card-${entry.cardId}`);
  }

  return out;
};

const unwrapCardRecord = (rawRecord: any): any | null => {
  if (!rawRecord || typeof rawRecord !== 'object') return null;
  if (rawRecord.type === 'card-state' && rawRecord.card && typeof rawRecord.card === 'object') {
    return rawRecord.card;
  }
  return rawRecord;
};

const getNestedCardData = (cardRecord: any): any | null => {
  if (!cardRecord || typeof cardRecord !== 'object') return null;
  if (cardRecord.cardData && typeof cardRecord.cardData === 'object') {
    return cardRecord.cardData;
  }
  return null;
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

const getTextSummary = (cardRecord: any): string => {
  if (!cardRecord || typeof cardRecord !== 'object') return '';
  const cardData = getNestedCardData(cardRecord);
  const direct = [
    cardRecord.text,
    cardRecord.content,
    cardRecord.summary,
    cardRecord.description,
    cardRecord.bio,
    cardRecord.lore,
    cardRecord.messageContent,
    cardRecord.message?.content,
    cardRecord.generationParams?.loopPrompt,
    cardRecord.sourceImage?.craftedPrompt,
    cardData?.text,
    cardData?.content,
    cardData?.summary,
    cardData?.description,
    cardData?.bio,
    cardData?.lore,
  ]
    .filter((value) => typeof value === 'string' && value.trim().length > 0)
    .map((value) => String(value).trim());

  if (direct.length > 0) return direct.join('\n\n');

  if (Array.isArray(cardRecord.summaries)) {
    const summaryText = cardRecord.summaries
      .map((item: any) => {
        if (!item || typeof item !== 'object') return '';
        return item.text || item.medium || item.short || '';
      })
      .filter((value: unknown) => typeof value === 'string' && String(value).trim().length > 0)
      .slice(0, 3)
      .join('\n\n');
    if (summaryText) return summaryText;
  }

  return '';
};

const buildPreviewDescriptor = (
  entry: QueueIndexEntry,
  cardRecord: any,
): Pick<CardImageQueueTask, 'previewPath' | 'previewKind' | 'previewText'> => {
  const cardData = getNestedCardData(cardRecord);
  const mediaPrompts = cardRecord?.mediaPrompts || cardRecord?.media_prompts || cardData?.mediaPrompts || cardData?.media_prompts || {};
  const mediaKind = String(entry.mediaKind || cardRecord?.mediaKind || cardData?.mediaKind || '').trim().toLowerCase();
  const previewPath = pickString(
    entry.thumbnail,
    entry.mediaLocalPath,
    cardRecord?.thumbnail,
    cardRecord?.mediaLocalPath,
    cardRecord?.image?.localPath,
    cardRecord?.video?.localPath,
    cardRecord?.audio?.localPath,
    cardRecord?.wormhole?.ingest?.originalPath,
    mediaPrompts.generated_image_local,
    mediaPrompts.generated_video_local,
  );
  const previewText = getTextSummary(cardRecord).replace(/\s+/g, ' ').trim().slice(0, 220);

  return {
    previewPath,
    previewKind: inferPreviewKind(mediaKind, previewPath),
    previewText,
  };
};

const getTagCount = (cardRecord: any): number => {
  if (!cardRecord || typeof cardRecord !== 'object') return 0;
  const cardData = getNestedCardData(cardRecord);
  const tags = Array.isArray(cardRecord.tags) ? cardRecord.tags.length : 0;
  const keyTerms = Array.isArray(cardRecord.keyTerms) ? cardRecord.keyTerms.length : 0;
  const nestedTags = Array.isArray(cardData?.tags) ? cardData.tags.length : 0;
  const nestedKeyTerms = Array.isArray(cardData?.keyTerms) ? cardData.keyTerms.length : 0;
  const nestedKeywords = Array.isArray(cardData?.keywords) ? cardData.keywords.length : 0;
  return tags + keyTerms + nestedTags + nestedKeyTerms + nestedKeywords;
};

const getExistingImageCount = (entry: QueueIndexEntry, cardRecord: any): number => {
  const cardData = getNestedCardData(cardRecord);
  if (Array.isArray(cardRecord?.children)) {
    const childImages = cardRecord.children.filter((child: any) => child && child.type === 'image');
    if (childImages.length > 0) return childImages.length;
  }

  if (Array.isArray(cardRecord?.imageSet?.images) && cardRecord.imageSet.images.length > 0) {
    return cardRecord.imageSet.images.length;
  }

  if (typeof cardRecord?.image?.localPath === 'string' && cardRecord.image.localPath.trim().length > 0) {
    return 1;
  }

  if (typeof cardData?.image?.localPath === 'string' && cardData.image.localPath.trim().length > 0) {
    return 1;
  }

  if (
    typeof cardRecord?.mediaPrompts?.generated_image_local === 'string' &&
    cardRecord.mediaPrompts.generated_image_local.trim().length > 0
  ) {
    return 1;
  }

  if (
    typeof cardData?.mediaPrompts?.generated_image_local === 'string' &&
    cardData.mediaPrompts.generated_image_local.trim().length > 0
  ) {
    return 1;
  }

  if (typeof entry.thumbnail === 'string' && entry.thumbnail.trim().length > 0) {
    return 1;
  }

  if (typeof entry.mediaLocalPath === 'string' && entry.mediaLocalPath.trim().length > 0) {
    return 1;
  }

  if (String(entry.mediaKind || '').trim().toLowerCase() === 'image') {
    return 1;
  }

  return 0;
};

const isUnsupportedCardForImageQueue = (entry: QueueIndexEntry, cardRecord: any): boolean => {
  const cardData = getNestedCardData(cardRecord);
  const cardType = String(
    entry.cardType || cardRecord?.cardType || cardRecord?.kind || cardData?.cardType || cardData?.kind || '',
  )
    .trim()
    .toLowerCase();
  const mediaKind = String(entry.mediaKind || cardRecord?.mediaKind || cardData?.mediaKind || '').trim().toLowerCase();
  const subType = String(cardRecord?.subType || '').trim().toLowerCase();

  if (cardType === 'set' || cardType === 'merged-set' || cardType === 'system') return true;
  if (mediaKind === 'image') return true;
  if (subType === 'generated') return true;

  return false;
};

const hasPromptableContext = (entry: QueueIndexEntry, cardRecord: any): boolean => {
  const name = getCardName(entry, cardRecord);
  const text = getTextSummary(cardRecord);
  const tagCount = getTagCount(cardRecord);
  return !!name || !!text || tagCount > 0;
};

const pushDebugSample = (
  breakdown: EnqueueMissingImageCandidatesDebugBreakdown,
  sample: EnqueueMissingImageCandidatesDebugSample,
): void => {
  if (breakdown.samples.length >= 10) return;
  breakdown.samples.push(sample);
};

export interface EnqueueMissingImageCandidatesDebugSample {
  cardId: string;
  coreName?: string;
  reason: 'no-record' | 'unsupported-type' | 'no-promptable-context' | 'existing-images';
  detail?: string;
}

export interface EnqueueMissingImageCandidatesDebugBreakdown {
  noRecord: number;
  unsupportedType: number;
  noPromptableContext: number;
  existingImages: number;
  samples: EnqueueMissingImageCandidatesDebugSample[];
}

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
    });
  }

  return Array.from(latestById.values());
};

const loadAllIndexEntries = async (): Promise<QueueIndexEntry[]> => {
  const fromPersistence = await loadIndexEntriesFromPersistence();
  if (fromPersistence.length > 0) return fromPersistence;
  return loadIndexEntriesFromCardLibrary();
};

const readLatestCardRecord = async (entry: QueueIndexEntry): Promise<{ coreName: string; rawRecord: any | null; cardRecord: any | null }> => {
  const coreNames = normalizeCoreNameCandidates(entry);
  for (const coreName of coreNames) {
    const length = await getCoreLength(coreName);
    if (!length || length <= 0) continue;
    const records = await readCore(coreName, { reverse: true, limit: 24 });
    for (const raw of records) {
      if (!raw || typeof raw !== 'string') continue;
      const parsed = safeJsonParse(raw);
      if (!parsed) continue;
      const cardRecord = unwrapCardRecord(parsed);
      if (!cardRecord) continue;
      return { coreName, rawRecord: parsed, cardRecord };
    }
  }

  return { coreName: entry.coreName || entry.cardId, rawRecord: null, cardRecord: null };
};

class CardImageQueue {
  private initialized = false;
  private running = false;
  private stopping = false;
  private processed = 0;
  private skipped = 0;
  private errors = 0;
  private lastError?: string;
  private cursor = 0;
  private activeTasks = new Map<string, CardImageQueueActiveTask>();
  private recentCompletions: CardImageQueueCompletion[] = [];
  private totalGeneratedImages = 0;
  private updatedAt = new Date().toISOString();
  private processor: CardImageQueueProcessor | null = null;
  private statusListener: StatusListener | null = null;
  private paidBlast = false;
  private maxQueue = false;
  private maxConcurrency = 1;
  private runtimeProvider?: CardImageQueueProvider;
  private runtimeAllowFallback?: boolean;

  async init(): Promise<void> {
    if (this.initialized) return;
    await createCore(TASK_LOG_CORE_NAME);
    await createCore(ACK_LOG_CORE_NAME);
    this.cursor = await this.readCheckpointCursor();
    this.initialized = true;
    await this.emitStatus();
  }

  setProcessor(processor: CardImageQueueProcessor | null): void {
    this.processor = processor;
  }

  setStatusListener(listener: StatusListener | null): void {
    this.statusListener = listener;
  }

  private async readCheckpointCursor(): Promise<number> {
    try {
      const ackLen = await getCoreLength(ACK_LOG_CORE_NAME);
      if (ackLen <= 0) return 0;
      const tail = await readCore(ACK_LOG_CORE_NAME, {
        start: Math.max(0, ackLen - 50),
        end: ackLen,
        reverse: true,
      });
      for (const raw of tail) {
        if (!raw || typeof raw !== 'string') continue;
        const parsed = safeJsonParse(raw);
        if (parsed && parsed.type === 'checkpoint' && typeof parsed.cursor === 'number') {
          return Math.max(0, Math.floor(parsed.cursor));
        }
      }
      return 0;
    } catch {
      return 0;
    }
  }

  private async writeCheckpointCursor(nextCursor: number): Promise<void> {
    const record: AckCheckpointRecord = {
      type: 'checkpoint',
      cursor: nextCursor,
      updatedAt: new Date().toISOString(),
    };
    await appendToCore(ACK_LOG_CORE_NAME, JSON.stringify(record));
  }

  private async writeErrorRecord(params: { cursor: number; taskId?: string; taskSeq?: number; message: string }): Promise<void> {
    const record: AckErrorRecord = {
      type: 'error',
      cursor: params.cursor,
      taskId: params.taskId,
      taskSeq: params.taskSeq,
      message: params.message,
      updatedAt: new Date().toISOString(),
    };
    try {
      await appendToCore(ACK_LOG_CORE_NAME, JSON.stringify(record));
    } catch {
      return;
    }
  }

  private async writeCompletionRecords(params: { cursor: number; taskId?: string; taskSeq?: number; completions: CardImageQueueCompletion[] }): Promise<void> {
    for (const completion of params.completions) {
      const record: AckCompletionRecord = {
        type: 'completion',
        cursor: params.cursor,
        taskId: params.taskId,
        taskSeq: params.taskSeq,
        completion,
        updatedAt: new Date().toISOString(),
      };
      await appendToCore(ACK_LOG_CORE_NAME, JSON.stringify(record));
    }
  }

  private async readRecentCompletionsFromAck(): Promise<CardImageQueueCompletion[]> {
    const ackLen = await getCoreLength(ACK_LOG_CORE_NAME);
    if (ackLen <= 0) return [];
    const rawRecords = await readCore(ACK_LOG_CORE_NAME, {
      start: Math.max(0, ackLen - 250),
      end: ackLen,
      reverse: true,
    });
    const completions: CardImageQueueCompletion[] = [];
    for (const raw of rawRecords) {
      if (!raw || typeof raw !== 'string') continue;
      const parsed = safeJsonParse(raw);
      if (!parsed || parsed.type !== 'completion' || !parsed.completion) continue;
      completions.push(parsed.completion as CardImageQueueCompletion);
      if (completions.length >= 20) break;
    }
    return completions;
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

  private async readPendingTasks(taskLogLength: number): Promise<CardImageQueueTaskView[]> {
    const start = Math.max(0, this.cursor);
    const end = Math.min(taskLogLength, start + 100);
    if (end <= start) return [];

    const rawRecords = await readCore(TASK_LOG_CORE_NAME, { start, end });
    return rawRecords
      .map((raw, index) => {
        const task = safeJsonParse(raw) as CardImageQueueTask | null;
        if (!task || task.type !== 'generate-card-images' || !task.taskId) return null;
        const status = this.activeTasks.has(task.taskId) ? 'running' : 'queued';
        return {
          ...task,
          status,
          queueIndex: start + index,
        } as CardImageQueueTaskView;
      })
      .filter(Boolean) as CardImageQueueTaskView[];
  }

  async enqueue(task: Omit<CardImageQueueTask, 'type' | 'taskId' | 'createdAt'>): Promise<{ ok: true; taskId: string } | { ok: false; error: string }> {
    try {
      await createCore(TASK_LOG_CORE_NAME);
      const now = new Date().toISOString();
      const targetImagesPerCard = Math.max(1, Math.floor(task.targetImagesPerCard || 1));
      const taskId = stableTaskId(task.cardId, targetImagesPerCard);
      const full: CardImageQueueTask = {
        type: 'generate-card-images',
        taskId,
        createdAt: now,
        cardId: task.cardId,
        coreName: task.coreName,
        provider: resolveImageQueueProvider(task.provider, task.paidBlast === true, task.maxQueue === true),
        targetImagesPerCard,
        allowFallback: task.allowFallback || (task.paidBlast === true && task.maxQueue === true),
        paidBlast: task.paidBlast === true,
        maxQueue: task.maxQueue === true,
        reason: task.reason,
        cardName: task.cardName,
        previewPath: task.previewPath,
        previewKind: task.previewKind,
        previewText: task.previewText,
      };
      await appendToCore(TASK_LOG_CORE_NAME, JSON.stringify(full));
      await this.emitStatus();
      return { ok: true, taskId };
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async enqueueMissingImageCandidates(params: EnqueueMissingImageCandidatesParams = {}): Promise<EnqueueMissingImageCandidatesResult> {
    const targetImagesPerCard = Math.max(1, Math.floor(params.targetImagesPerCard || 1));
    const paidBlast = params.paidBlast === true;
    const maxQueue = params.maxQueue === true;
    const provider = resolveImageQueueProvider(params.provider, paidBlast, maxQueue);
    const allowFallback = params.allowFallback === true || (paidBlast && maxQueue);
    const includeCardIds = Array.isArray(params.cardIds) && params.cardIds.length > 0
      ? new Set(params.cardIds.map((value) => String(value || '').trim()).filter(Boolean))
      : null;

    const errors: string[] = [];
    let scanned = 0;
    let eligible = 0;
    let enqueued = 0;
    let skippedExisting = 0;
    let skippedUnsupported = 0;
    const breakdown: EnqueueMissingImageCandidatesDebugBreakdown = {
      noRecord: 0,
      unsupportedType: 0,
      noPromptableContext: 0,
      existingImages: 0,
      samples: [],
    };

    const entries = await loadAllIndexEntries();
    for (const entry of entries) {
      try {
        if (!entry.cardId) continue;
        if (includeCardIds && !includeCardIds.has(entry.cardId)) continue;
        scanned += 1;

        const latest = await readLatestCardRecord(entry);
        const cardRecord = latest.cardRecord;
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

        if (isUnsupportedCardForImageQueue(entry, cardRecord)) {
          skippedUnsupported += 1;
          breakdown.unsupportedType += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'unsupported-type',
            detail: `${String(entry.cardType || cardRecord?.cardType || cardRecord?.kind || '').trim() || 'unknown'} / ${String(entry.mediaKind || cardRecord?.mediaKind || getNestedCardData(cardRecord)?.mediaKind || '').trim() || 'unknown'}`,
          });
          continue;
        }

        if (!hasPromptableContext(entry, cardRecord)) {
          skippedUnsupported += 1;
          breakdown.noPromptableContext += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'no-promptable-context',
            detail: `name=${getCardName(entry, cardRecord) ? 'yes' : 'no'} text=${getTextSummary(cardRecord) ? 'yes' : 'no'} tags=${getTagCount(cardRecord)}`,
          });
          continue;
        }

        const existingCount = getExistingImageCount(entry, cardRecord);
        if (existingCount >= targetImagesPerCard) {
          skippedExisting += 1;
          breakdown.existingImages += 1;
          pushDebugSample(breakdown, {
            cardId: entry.cardId,
            coreName: latest.coreName || entry.coreName,
            reason: 'existing-images',
            detail: `count=${existingCount}`,
          });
          continue;
        }

        eligible += 1;
        const preview = buildPreviewDescriptor(entry, cardRecord);
        const result = await this.enqueue({
          cardId: entry.cardId,
          coreName: latest.coreName || entry.coreName || entry.cardId,
          provider,
          targetImagesPerCard,
          allowFallback,
          paidBlast,
          maxQueue,
          reason: params.reason || 'backfill',
          cardName: entry.name || cardRecord.name || cardRecord.title,
          ...preview,
        });
        if (result.ok) {
          enqueued += 1;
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
      skippedExisting,
      skippedUnsupported,
      errors,
      breakdown,
    };
  }

  async start(options: CardImageQueueStartOptions = {}): Promise<void> {
    this.paidBlast = options.paidBlast === true;
    this.maxQueue = options.maxQueue === true;
    this.maxConcurrency = resolveQueueConcurrency(options.maxConcurrency, this.paidBlast, this.maxQueue);
    this.runtimeProvider = options.provider;
    this.runtimeAllowFallback = typeof options.allowFallback === 'boolean' ? options.allowFallback : undefined;
    if (this.running) return;
    this.running = true;
    this.stopping = false;
    this.lastError = undefined;
    await this.emitStatus();
    void this.drainLoop();
  }

  async stop(): Promise<void> {
    this.stopping = true;
    await this.emitStatus();
  }

  async drain(options: CardImageQueueStartOptions = {}): Promise<{ ok: boolean; processed: number; skipped: number; errors: number; lastError?: string }> {
    if (!this.running) {
      await this.start(options);
    }

    while (this.running) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const status = await this.getStatus();
      if (status.ok && status.pending <= 0 && status.runningTasks <= 0) break;
      if (this.stopping) break;
    }

    return {
      ok: this.errors === 0,
      processed: this.processed,
      skipped: this.skipped,
      errors: this.errors,
      lastError: this.lastError,
    };
  }

  async getStatus(): Promise<CardImageQueueStatus> {
    try {
      const taskLogLength = await getCoreLength(TASK_LOG_CORE_NAME);
      const cursor = this.cursor;
      const pending = Math.max(0, taskLogLength - cursor);
      const tasks = await this.readPendingTasks(taskLogLength);
      const persistedCompletions = await this.readRecentCompletionsFromAck().catch(() => []);
      const seenCompletions = new Set<string>();
      const recentCompletions = [...this.recentCompletions, ...persistedCompletions].filter((completion) => {
        const key = `${completion.imageCardId || completion.imageLocalPath || completion.cardId}-${completion.completedAt}`;
        if (seenCompletions.has(key)) return false;
        seenCompletions.add(key);
        return true;
      }).slice(0, 20);
      return {
        ok: true,
        running: this.running,
        stopping: this.stopping,
        taskCoreName: TASK_LOG_CORE_NAME,
        ackCoreName: ACK_LOG_CORE_NAME,
        taskLogLength,
        cursor,
        pending,
        processed: this.processed,
        skipped: this.skipped,
        errors: this.errors,
        runningTasks: this.activeTasks.size,
        paidBlast: this.paidBlast,
        maxQueue: this.maxQueue,
        maxConcurrency: this.maxConcurrency,
        lastError: this.lastError,
        activeTask: Array.from(this.activeTasks.values())[0] || null,
        activeTasks: Array.from(this.activeTasks.values()),
        tasks,
        recentCompletions,
        totalGeneratedImages: this.totalGeneratedImages,
        updatedAt: this.updatedAt,
      };
    } catch (err: any) {
      return {
        ok: false,
        running: this.running,
        stopping: this.stopping,
        taskCoreName: TASK_LOG_CORE_NAME,
        ackCoreName: ACK_LOG_CORE_NAME,
        taskLogLength: 0,
        cursor: this.cursor,
        pending: 0,
        processed: this.processed,
        skipped: this.skipped,
        errors: this.errors,
        runningTasks: this.activeTasks.size,
        paidBlast: this.paidBlast,
        maxQueue: this.maxQueue,
        maxConcurrency: this.maxConcurrency,
        lastError: err?.message || String(err),
        activeTask: Array.from(this.activeTasks.values())[0] || null,
        activeTasks: Array.from(this.activeTasks.values()),
        tasks: [],
        recentCompletions: [...this.recentCompletions],
        totalGeneratedImages: this.totalGeneratedImages,
        updatedAt: this.updatedAt,
      };
    }
  }

  private updateActiveTask(base: CardImageQueueActiveTask, progress: CardImageQueueProgress): void {
    this.activeTasks.set(base.taskId, {
      ...base,
      cardName: progress.cardName || base.cardName,
      stage: progress.stage ?? base.stage,
      message: progress.message ?? base.message,
      currentImageCount:
        typeof progress.currentImageCount === 'number' ? progress.currentImageCount : base.currentImageCount,
      targetImagesPerCard:
        typeof progress.targetImagesPerCard === 'number' ? progress.targetImagesPerCard : base.targetImagesPerCard,
      currentImageNumber:
        typeof progress.currentImageNumber === 'number' ? progress.currentImageNumber : base.currentImageNumber,
      generatedThisTask:
        typeof progress.generatedThisTask === 'number' ? progress.generatedThisTask : base.generatedThisTask,
    });
  }

  private buildRuntimeTask(task: CardImageQueueTask): CardImageQueueTask {
    const paidBlast = this.paidBlast || task.paidBlast === true;
    const maxQueue = this.maxQueue || task.maxQueue === true;
    const requestedProvider = this.runtimeProvider || task.provider;
    const provider = resolveImageQueueProvider(requestedProvider, paidBlast, maxQueue);
    const allowFallback = this.runtimeAllowFallback ?? task.allowFallback;
    return {
      ...task,
      provider,
      allowFallback: allowFallback || (paidBlast && maxQueue),
      paidBlast,
      maxQueue,
    };
  }

  private async processTask(task: CardImageQueueTask, seq: number): Promise<void> {
    const runtimeTask = this.buildRuntimeTask(task);
    const baseActiveTask: CardImageQueueActiveTask = {
      taskId: runtimeTask.taskId,
      cardId: runtimeTask.cardId,
      coreName: runtimeTask.coreName,
      cardName: runtimeTask.cardName,
      provider: runtimeTask.provider,
      startedAt: new Date().toISOString(),
      currentImageCount: 0,
      targetImagesPerCard: runtimeTask.targetImagesPerCard,
      generatedThisTask: 0,
      previewPath: runtimeTask.previewPath,
      previewKind: runtimeTask.previewKind,
      previewText: runtimeTask.previewText,
      paidBlast: runtimeTask.paidBlast,
      maxQueue: runtimeTask.maxQueue,
    };
    this.activeTasks.set(runtimeTask.taskId, baseActiveTask);
    await this.emitStatus();

    try {
      if (!this.processor) {
        throw new Error('Card image queue processor is not configured');
      }

      const result = await this.processor(runtimeTask, (progress) => {
        this.updateActiveTask(baseActiveTask, progress);
        void this.emitStatus();
      });

      if (result.status === 'processed') {
        this.processed += 1;
      } else {
        this.skipped += 1;
      }

      const generatedCount = Math.max(0, Math.floor(result.generatedCount || 0));
      if (generatedCount > 0) {
        this.totalGeneratedImages += generatedCount;
      }
      if (Array.isArray(result.completions) && result.completions.length > 0) {
        const merged = [...result.completions, ...this.recentCompletions];
        this.recentCompletions = merged.slice(0, 20);
        await this.writeCompletionRecords({
          cursor: seq,
          taskId: runtimeTask.taskId,
          taskSeq: seq,
          completions: result.completions,
        });
      }

      this.activeTasks.delete(runtimeTask.taskId);
      await this.emitStatus();
    } catch (err: any) {
      this.errors += 1;
      const baseMessage = err?.message || String(err);
      const message = `${runtimeTask.cardId} (${runtimeTask.provider}): ${baseMessage}`;
      this.lastError = message;
      const active = this.activeTasks.get(runtimeTask.taskId);
      if (active) {
        this.activeTasks.set(runtimeTask.taskId, { ...active, stage: 'error', message });
      }
      await this.writeErrorRecord({ cursor: seq, taskId: runtimeTask.taskId, taskSeq: seq, message });
      this.activeTasks.delete(runtimeTask.taskId);
      await this.emitStatus();
    }
  }

  private async drainLoop(): Promise<void> {
    try {
      while (this.running) {
        if (this.stopping) {
          this.running = false;
          break;
        }

        const taskLogLength = await getCoreLength(TASK_LOG_CORE_NAME);
        if (this.cursor >= taskLogLength) {
          this.running = false;
          break;
        }

        const batchStart = this.cursor;
        const batchEnd = Math.min(taskLogLength, batchStart + this.maxConcurrency);
        const rawRecords = await readCore(TASK_LOG_CORE_NAME, { start: batchStart, end: batchEnd });
        const work: Array<{ seq: number; task: CardImageQueueTask }> = [];
        rawRecords.forEach((raw, index) => {
          const seq = batchStart + index;
          if (!raw) return;
          const task = safeJsonParse(raw) as CardImageQueueTask | null;
          if (!task || task.type !== 'generate-card-images' || typeof task.coreName !== 'string' || typeof task.cardId !== 'string') {
            return;
          }
          work.push({ seq, task });
        });

        if (work.length > 0) {
          await Promise.all(work.map(({ seq, task }) => this.processTask(task, seq)));
        }

        this.cursor = batchEnd;
        await this.writeCheckpointCursor(this.cursor);
        await this.emitStatus();
      }
    } catch (err: any) {
      this.errors += 1;
      const message = err?.message || String(err);
      this.lastError = message;
      try {
        await this.writeErrorRecord({ cursor: this.cursor, message });
      } catch {
        return;
      }
    } finally {
      this.stopping = false;
      this.running = false;
      this.activeTasks.clear();
      await this.emitStatus();
    }
  }
}

let singleton: CardImageQueue | null = null;

export function getCardImageQueue(): CardImageQueue {
  if (!singleton) singleton = new CardImageQueue();
  return singleton;
}

export async function initCardImageQueue(): Promise<CardImageQueue> {
  const queue = getCardImageQueue();
  await queue.init();
  return queue;
}

export async function setCardImageQueueProcessor(processor: CardImageQueueProcessor | null): Promise<void> {
  const queue = await initCardImageQueue();
  queue.setProcessor(processor);
}

export async function setCardImageQueueStatusListener(listener: StatusListener | null): Promise<void> {
  const queue = await initCardImageQueue();
  queue.setStatusListener(listener);
}
