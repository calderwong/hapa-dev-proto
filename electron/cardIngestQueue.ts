import * as fs from 'fs';
import * as path from 'path';

import { appendToCore, createCore, getCoreLength, getStorageDir, readCore } from './p2p';

const CARD_LIBRARY_CORE_NAME = 'card-library';
const CARD_SETS_CORE_NAME = 'card-sets';
const WORMHOLE_INGEST_SET_ID = 'set-wormhole-ingests';

const TASK_LOG_CORE_NAME = 'card-ingest-queue-tasks';
const ACK_LOG_CORE_NAME = 'card-ingest-queue-acks';

export type CardIngestTaskType = 'ingest-hell-week-card';

export interface CardIngestTask {
  type: CardIngestTaskType;
  taskId: string;
  createdAt: string;

  cardId: string;
  coreName: string;

  reason?: 'recovery' | string;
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

export interface CardIngestQueueStatus {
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

  lastError?: string;
}

const safeJsonParse = (raw: string): any | null => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const stableTaskId = (coreName: string): string => {
  return `ingest:${coreName}`;
};

const shouldIndexCore = (coreName: string): boolean => {
  if (!coreName) return false;
  const lc = coreName.toLowerCase();
  if (lc === TASK_LOG_CORE_NAME) return false;
  if (lc === ACK_LOG_CORE_NAME) return false;
  if (lc === CARD_LIBRARY_CORE_NAME) return false;
  if (lc === CARD_SETS_CORE_NAME) return false;
  if (lc === 'chat-archives') return false;
  if (lc === 'wormhole-wiki-entries') return false;
  if (lc === 'wormhole-wiki-terms') return false;
  if (lc === 'wormhole-wiki-meta') return false;

  return (
    lc.startsWith('hell-week-card-') ||
    lc.startsWith('card-') ||
    lc.startsWith('set-') ||
    lc.startsWith('msg-') ||
    lc.startsWith('avatar-')
  );
};

const extractCardRecord = (records: string[]): any | null => {
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const raw = records[i];
    if (typeof raw !== 'string') continue;
    const parsed = safeJsonParse(raw);
    if (!parsed) continue;
    if (parsed.type === 'card-state' && parsed.card) return parsed.card;
    if (parsed.cardId || parsed.cardData || parsed.kind || parsed.message || parsed.image || parsed.video || parsed.audio) {
      return parsed;
    }
  }
  return null;
};

const toMediaKind = (cardRecord: any): 'image' | 'video' | 'audio' | 'message' | 'pet' | undefined => {
  if (!cardRecord) return undefined;
  if (cardRecord.kind === 'message' || cardRecord.message) return 'message';
  if (cardRecord.mediaKind === 'pet' || cardRecord.type === 'pet') return 'pet';
  if (cardRecord.video || cardRecord.mediaKind === 'video') return 'video';
  if (cardRecord.audio || cardRecord.mediaKind === 'audio') return 'audio';
  if (cardRecord.image || cardRecord.mediaKind === 'image') return 'image';
  return undefined;
};

const toMediaLocalPath = (cardRecord: any): string | undefined => {
  if (!cardRecord) return undefined;
  if (cardRecord.image?.localPath) return cardRecord.image.localPath;
  if (cardRecord.video?.localPath) return cardRecord.video.localPath;
  if (cardRecord.audio?.localPath) return cardRecord.audio.localPath;
  if (typeof cardRecord.mediaLocalPath === 'string') return cardRecord.mediaLocalPath;
  if (typeof cardRecord.mediaPrompts?.generated_image_local === 'string') return cardRecord.mediaPrompts.generated_image_local;
  if (typeof cardRecord.imagePath === 'string') return cardRecord.imagePath;
  if (typeof cardRecord.mediaPath === 'string') return cardRecord.mediaPath;
  return undefined;
};

const firstNonEmptyString = (...values: any[]): string | undefined => {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return undefined;
};

const toRepresentativeThumbnail = (cardRecord: any): string | undefined => {
  if (!cardRecord) return undefined;
  const children = Array.isArray(cardRecord.children) ? cardRecord.children : [];
  const imageChild = children.find((child: any) => firstNonEmptyString(child?.thumbnail, child?.imageUrl, child?.imagePath, child?.localPath));
  return firstNonEmptyString(
    cardRecord.thumbnail,
    cardRecord.image?.imageUrl,
    cardRecord.image?.url,
    cardRecord.image?.remoteUrl,
    cardRecord.image?.localPath,
    cardRecord.mediaPrompts?.generated_image_local,
    cardRecord.sourceImage?.imagePath,
    cardRecord.sourceImage?.localPath,
    imageChild?.thumbnail,
    imageChild?.imageUrl,
    imageChild?.imagePath,
    imageChild?.localPath,
  );
};

const toRepresentativeMediaLocalPath = (cardRecord: any): string | undefined => {
  if (!cardRecord) return undefined;
  const children = Array.isArray(cardRecord.children) ? cardRecord.children : [];
  const imageChild = children.find((child: any) => firstNonEmptyString(child?.localPath, child?.imagePath));
  const videoChild = children.find((child: any) => firstNonEmptyString(child?.videoPath, child?.localPath));
  return firstNonEmptyString(
    toMediaLocalPath(cardRecord),
    cardRecord.sourceImage?.localPath,
    cardRecord.sourceImage?.imagePath,
    imageChild?.localPath,
    imageChild?.imagePath,
    videoChild?.videoPath,
    videoChild?.localPath,
  );
};

const getCardName = (cardRecord: any, fallbackId: string): string => {
  return (
    cardRecord?.cardData?.name ||
    cardRecord?.name ||
    cardRecord?.pet?.name ||
    cardRecord?.message?.title ||
    `Card ${fallbackId.slice(-6)}`
  );
};

const isWormholeProvider = (cardRecord: any): boolean => {
  if (!cardRecord) return false;
  const provider = typeof cardRecord.provider === 'string' ? cardRecord.provider : undefined;
  const source = typeof cardRecord.source === 'string' ? cardRecord.source : undefined;
  return provider === 'wormhole' || source === 'wormhole';
};

const getLatestCoreRecord = async (coreName: string): Promise<any | null> => {
  try {
    const records = await readCore(coreName);
    if (!Array.isArray(records) || records.length === 0) return null;
    for (let i = records.length - 1; i >= 0; i -= 1) {
      const raw = records[i];
      if (!raw || typeof raw !== 'string') continue;
      const parsed = safeJsonParse(raw);
      if (parsed) return parsed;
    }
    return null;
  } catch {
    return null;
  }
};

const ensureWormholeIngestSetExists = async (options?: { existingCardIds?: Set<string> }): Promise<void> => {
  const now = new Date().toISOString();
  const setName = 'Wormhole Ingests';

  await createCore(WORMHOLE_INGEST_SET_ID);

  const existing = await getLatestCoreRecord(WORMHOLE_INGEST_SET_ID);
  if (!existing || !(existing.type === 'card' || existing.cardType === 'set' || existing.kind === 'set')) {
    const setCardRecord = {
      type: 'card',
      kind: 'set',
      id: WORMHOLE_INGEST_SET_ID,
      cardId: WORMHOLE_INGEST_SET_ID,
      name: setName,
      createdAt: now,
      updatedAt: now,
      cardType: 'set',
      mediaKind: 'image',
      memberOfSets: [],
      containedCards: [],
      containedCardCount: 0,
      skills: [
        { id: 'contain', name: 'Contain', type: 'passive', description: 'Holds and organizes cards.', icon: '📦' },
        { id: 'consume', name: 'Consume', type: 'active', description: 'Add a card to this set.', icon: '🔮' },
      ],
      source: 'wormhole',
      provider: 'wormhole',
    };
    await appendToCore(WORMHOLE_INGEST_SET_ID, JSON.stringify(setCardRecord));
  }

  await createCore(CARD_SETS_CORE_NAME);
  try {
    const setRecords = await readCore(CARD_SETS_CORE_NAME);
    let hasSet = false;
    for (const raw of setRecords || []) {
      if (!raw || typeof raw !== 'string') continue;
      const parsed = safeJsonParse(raw);
      if (parsed && parsed.type === 'card-set' && parsed.setId === WORMHOLE_INGEST_SET_ID) {
        hasSet = true;
        break;
      }
    }

    if (!hasSet) {
      await appendToCore(
        CARD_SETS_CORE_NAME,
        JSON.stringify({
          type: 'card-set',
          setId: WORMHOLE_INGEST_SET_ID,
          name: setName,
          description: 'Automatically collected Wormhole ingests.',
          artifactName: 'Wormhole',
          runId: 'wormhole',
          createdAt: now,
          cardIds: [],
          cardCount: 0,
          imageCount: 0,
          videoCount: 0,
        }),
      );
    }
  } catch {
    // ignore
  }

  await createCore(CARD_LIBRARY_CORE_NAME);
  const existingIds = options?.existingCardIds;
  const alreadyIndexed = !!existingIds && existingIds.has(WORMHOLE_INGEST_SET_ID);
  if (!alreadyIndexed) {
    await appendToCore(
      CARD_LIBRARY_CORE_NAME,
      JSON.stringify({
        type: 'card-index',
        cardId: WORMHOLE_INGEST_SET_ID,
        createdAt: now,
        provider: 'wormhole',
        model: 'system',
        coreName: WORMHOLE_INGEST_SET_ID,
        name: setName,
        cardType: 'set',
        mediaKind: 'image',
        memberOfSets: [],
        containedCards: [],
        containedCardCount: 0,
      }),
    );
    if (existingIds) existingIds.add(WORMHOLE_INGEST_SET_ID);
  }
};

const addCardToWormholeIngestSet = async (params: { cardId: string; cardName?: string; addedAt: string }) => {
  const { cardId, cardName, addedAt } = params;
  await createCore(WORMHOLE_INGEST_SET_ID);

  const latest = await getLatestCoreRecord(WORMHOLE_INGEST_SET_ID);
  const contained = Array.isArray(latest?.containedCards) ? latest.containedCards : [];
  const existingIds = new Set(contained.map((c: any) => String(c?.cardId || '')).filter(Boolean));
  if (existingIds.has(cardId)) return;

  const now = new Date().toISOString();
  const nextContainedCards = [
    ...contained,
    {
      cardId,
      cardName: cardName || undefined,
      addedAt: addedAt || now,
      addedBy: 'consume',
      order: contained.length,
    },
  ];

  const nextSetRecord = {
    ...(latest && typeof latest === 'object' ? latest : {}),
    type: 'card',
    kind: 'set',
    id: WORMHOLE_INGEST_SET_ID,
    cardId: WORMHOLE_INGEST_SET_ID,
    name: (latest && latest.name) || 'Wormhole Ingests',
    createdAt: (latest && latest.createdAt) || now,
    updatedAt: now,
    cardType: 'set',
    mediaKind: 'image',
    containedCards: nextContainedCards,
    containedCardCount: nextContainedCards.length,
  };

  await appendToCore(WORMHOLE_INGEST_SET_ID, JSON.stringify(nextSetRecord));

  try {
    await createCore(CARD_SETS_CORE_NAME);
    const setRecords = await readCore(CARD_SETS_CORE_NAME);
    let lastRecord: any = null;
    for (let i = setRecords.length - 1; i >= 0; i -= 1) {
      const raw = setRecords[i];
      if (!raw || typeof raw !== 'string') continue;
      const parsed = safeJsonParse(raw);
      if (parsed && parsed.type === 'card-set' && parsed.setId === WORMHOLE_INGEST_SET_ID) {
        lastRecord = parsed;
        break;
      }
    }

    const existingIds2 = Array.isArray(lastRecord?.cardIds) ? (lastRecord.cardIds as any[]) : [];
    const nextIds = [...new Set(existingIds2.map(String).filter(Boolean).concat([cardId]))];

    const nowIso = new Date().toISOString();
    await appendToCore(
      CARD_SETS_CORE_NAME,
      JSON.stringify({
        ...(lastRecord || {}),
        type: 'card-set',
        setId: WORMHOLE_INGEST_SET_ID,
        name: (lastRecord && lastRecord.name) || 'Wormhole Ingests',
        description: (lastRecord && lastRecord.description) || 'Automatically collected Wormhole ingests.',
        artifactName: (lastRecord && lastRecord.artifactName) || 'Wormhole',
        runId: (lastRecord && lastRecord.runId) || 'wormhole',
        createdAt: (lastRecord && lastRecord.createdAt) || nowIso,
        cardIds: nextIds,
        cardCount: nextIds.length,
        imageCount: typeof lastRecord?.imageCount === 'number' ? lastRecord.imageCount : 0,
        videoCount: typeof lastRecord?.videoCount === 'number' ? lastRecord.videoCount : 0,
      }),
    );
  } catch {
    // ignore
  }
};

class CardIngestQueue {
  private initialized = false;
  private running = false;
  private stopping = false;
  private wormholeSetEnsured = false;

  private processed = 0;
  private skipped = 0;
  private errors = 0;
  private lastError?: string;

  private cursor = 0;
  private existingCardIds: Set<string> | null = null;
  private pendingTaskIds: Set<string> | null = null;

  async init(): Promise<void> {
    if (this.initialized) return;
    await createCore(TASK_LOG_CORE_NAME);
    await createCore(ACK_LOG_CORE_NAME);
    await createCore(CARD_LIBRARY_CORE_NAME);

    this.cursor = await this.readCheckpointCursor();
    this.pendingTaskIds = await this.loadPendingTaskIds();
    this.initialized = true;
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
      // ignore
    }
  }

  private async refreshExistingCardIds(): Promise<void> {
    this.existingCardIds = await this.loadExistingCardIds();
  }

  private async loadPendingTaskIds(): Promise<Set<string>> {
    const ids = new Set<string>();
    try {
      await createCore(TASK_LOG_CORE_NAME);
      const len = await getCoreLength(TASK_LOG_CORE_NAME);
      if (!len || len <= this.cursor) return ids;
      const records = await readCore(TASK_LOG_CORE_NAME, { start: this.cursor, end: len });
      for (const raw of records) {
        if (!raw || typeof raw !== 'string') continue;
        const parsed = safeJsonParse(raw) as CardIngestTask | null;
        const taskId = typeof parsed?.taskId === 'string'
          ? parsed.taskId
          : typeof parsed?.coreName === 'string'
            ? stableTaskId(parsed.coreName)
            : '';
        if (taskId) ids.add(taskId);
      }
    } catch {
      // ignore
    }
    return ids;
  }

  private async refreshPendingTaskIds(): Promise<void> {
    this.pendingTaskIds = await this.loadPendingTaskIds();
  }

  async enqueue(task: Omit<CardIngestTask, 'taskId' | 'createdAt'>): Promise<{ ok: true; taskId: string } | { ok: false; error: string }> {
    try {
      await createCore(TASK_LOG_CORE_NAME);
      const now = new Date().toISOString();
      const taskId = stableTaskId(task.coreName);
      const full: CardIngestTask = {
        ...task,
        type: 'ingest-hell-week-card',
        taskId,
        createdAt: now,
      };
      await appendToCore(TASK_LOG_CORE_NAME, JSON.stringify(full));
      return { ok: true, taskId };
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async enqueueDiscoveredCores(params: { reason?: string; prefix?: string; dryRun?: boolean } = {}): Promise<{ ok: boolean; discovered: number; enqueued: number; skippedIndexed: number; skippedPending: number; dryRun: boolean; errors: string[] }> {
    const errors: string[] = [];
    let discovered = 0;
    let enqueued = 0;
    let skippedIndexed = 0;
    let skippedPending = 0;

    const prefix = typeof params.prefix === 'string' ? params.prefix : 'hell-week-card-';
    const dryRun = params.dryRun === true;

    await this.refreshExistingCardIds();
    await this.refreshPendingTaskIds();
    const indexedIds = this.existingCardIds || new Set<string>();
    const pendingTaskIds = this.pendingTaskIds || new Set<string>();

    const storageDir = getStorageDir();
    if (!storageDir || !fs.existsSync(storageDir)) {
      return { ok: false, discovered: 0, enqueued: 0, skippedIndexed: 0, skippedPending: 0, dryRun, errors: ['Storage directory not found'] };
    }

    let dirs: fs.Dirent[] = [];
    try {
      dirs = fs.readdirSync(storageDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    } catch (err: any) {
      return { ok: false, discovered: 0, enqueued: 0, skippedIndexed: 0, skippedPending: 0, dryRun, errors: [err?.message || String(err)] };
    }

    for (const dirent of dirs) {
      const coreName = dirent.name;
      try {
        if (!shouldIndexCore(coreName)) continue;
        if (prefix && !coreName.startsWith(prefix)) continue;
        discovered += 1;

        const cardId = coreName.startsWith('hell-week-card-') ? coreName.replace('hell-week-card-', '') : coreName;
        const taskId = stableTaskId(coreName);

        if (indexedIds.has(cardId)) {
          skippedIndexed += 1;
          continue;
        }

        if (pendingTaskIds.has(taskId)) {
          skippedPending += 1;
          continue;
        }

        if (dryRun) {
          enqueued += 1;
          pendingTaskIds.add(taskId);
          continue;
        }

        const res = await this.enqueue({
          type: 'ingest-hell-week-card',
          cardId,
          coreName,
          reason: params.reason || 'recovery',
        });
        if (res.ok) {
          enqueued += 1;
          pendingTaskIds.add(taskId);
        } else {
          errors.push(`[enqueue] ${res.error}`);
        }
      } catch (err: any) {
        errors.push(`${coreName}: ${err?.message || String(err)}`);
      }
    }

    return { ok: errors.length === 0, discovered, enqueued, skippedIndexed, skippedPending, dryRun, errors };
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.stopping = false;
    this.lastError = undefined;

    await this.refreshExistingCardIds();
    await this.refreshPendingTaskIds();

    void this.drainLoop();
  }

  private async ensureWormholeSetReady(): Promise<void> {
    if (this.wormholeSetEnsured) return;
    await ensureWormholeIngestSetExists({ existingCardIds: this.existingCardIds || undefined });
    this.wormholeSetEnsured = true;
  }

  async stop(): Promise<void> {
    this.stopping = true;
  }

  async drain(): Promise<{ ok: boolean; processed: number; skipped: number; errors: number; lastError?: string }> {
    if (!this.running) {
      await this.start();
    }

    while (this.running) {
      await new Promise((r) => setTimeout(r, 100));
      const status = await this.getStatus();
      if (status.ok && status.pending <= 0) break;
      if (status.ok && status.lastError) break;
      if (this.stopping) break;
    }

    return {
      ok: !this.lastError,
      processed: this.processed,
      skipped: this.skipped,
      errors: this.errors,
      lastError: this.lastError,
    };
  }

  async getStatus(): Promise<CardIngestQueueStatus> {
    try {
      const taskLogLength = await getCoreLength(TASK_LOG_CORE_NAME);
      const cursor = this.cursor;
      const pending = Math.max(0, taskLogLength - cursor);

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
        lastError: this.lastError,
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
        lastError: err?.message || String(err),
      };
    }
  }

  private async loadExistingCardIds(): Promise<Set<string>> {
    const ids = new Set<string>();
    try {
      await createCore(CARD_LIBRARY_CORE_NAME);
      const all = await readCore(CARD_LIBRARY_CORE_NAME);
      for (const raw of all) {
        if (!raw || typeof raw !== 'string') continue;
        const parsed = safeJsonParse(raw);
        if (parsed && parsed.cardId) {
          ids.add(String(parsed.cardId));
        }
      }
    } catch {
      // ignore
    }
    return ids;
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

        const seq = this.cursor;
        const rawArr = await readCore(TASK_LOG_CORE_NAME, { start: seq, end: seq + 1 });
        const raw = rawArr && rawArr.length > 0 ? rawArr[0] : undefined;
        if (!raw) {
          this.cursor += 1;
          await this.writeCheckpointCursor(this.cursor);
          continue;
        }

        const task = safeJsonParse(raw) as CardIngestTask | null;
        if (!task || typeof task.coreName !== 'string') {
          this.cursor += 1;
          await this.writeCheckpointCursor(this.cursor);
          continue;
        }

        try {
          await this.processTask(task);
          if (this.pendingTaskIds && typeof task.taskId === 'string') {
            this.pendingTaskIds.delete(task.taskId);
          }
          this.cursor += 1;
          await this.writeCheckpointCursor(this.cursor);
        } catch (err: any) {
          this.errors += 1;
          const msg = err?.message || String(err);
          this.lastError = msg;
          await this.writeErrorRecord({ cursor: this.cursor, taskId: task.taskId, taskSeq: seq, message: msg });
          this.running = false;
          break;
        }
      }
    } catch (err: any) {
      this.errors += 1;
      const msg = err?.message || String(err);
      this.lastError = msg;
      try {
        await this.writeErrorRecord({ cursor: this.cursor, message: msg });
      } catch {
        // ignore
      }
      this.running = false;
    } finally {
      this.stopping = false;
      this.running = false;
    }
  }

  private async processTask(task: CardIngestTask): Promise<void> {
    const coreName = task.coreName;
    const cardId = typeof task.cardId === 'string' && task.cardId.trim().length > 0
      ? task.cardId
      : coreName.startsWith('hell-week-card-')
        ? coreName.replace('hell-week-card-', '')
        : coreName;

    const alreadyIndexed = !!this.existingCardIds && this.existingCardIds.has(cardId);

    const len = await getCoreLength(coreName);
    if (!len || len <= 0) {
      this.skipped += 1;
      return;
    }

    const start = Math.max(0, len - 12);
    const records = await readCore(coreName, { start, end: len });
    if (!records || records.length === 0) {
      this.skipped += 1;
      return;
    }

    const cardRecord: any = extractCardRecord(records);
    if (!cardRecord) {
      this.skipped += 1;
      return;
    }

    const cardName = getCardName(cardRecord, cardId);
    const mediaKind = toMediaKind(cardRecord);
    const mediaLocalPath = toMediaLocalPath(cardRecord);
    const representativeThumbnail = toRepresentativeThumbnail(cardRecord);
    const representativeMediaLocalPath = toRepresentativeMediaLocalPath(cardRecord);

    const cardIndexEntry = {
      type: 'card-index',
      cardId,
      name: cardName,
      createdAt: cardRecord.createdAt || new Date().toISOString(),
      coreName,
      thumbnail: representativeThumbnail || mediaLocalPath,
      mediaKind,
      mediaLocalPath,
      representativeThumbnail,
      representativeMediaLocalPath,
      parentCardId: typeof cardRecord.parentCardId === 'string' ? cardRecord.parentCardId : undefined,
      runId: cardRecord.runId,
      lore: cardRecord.cardData?.lore?.substring(0, 200),
      sourceFile: 'CardIngestQueue',
      cardType: cardRecord.cardData?.stats?.type,
      state: cardRecord.state,
      provider: cardRecord.provider,
    };

    if (!alreadyIndexed) {
      await createCore(CARD_LIBRARY_CORE_NAME);
      await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(cardIndexEntry));
      if (this.existingCardIds) {
        this.existingCardIds.add(cardId);
      }
      this.processed += 1;
    } else {
      this.skipped += 1;
    }

    if (isWormholeProvider(cardRecord)) {
      try {
        await this.ensureWormholeSetReady();
        await addCardToWormholeIngestSet({
          cardId,
          cardName,
          addedAt: new Date().toISOString(),
        });
      } catch {
        // ignore
      }
    }
  }
}

let singleton: CardIngestQueue | null = null;

export function getCardIngestQueue(): CardIngestQueue {
  if (!singleton) singleton = new CardIngestQueue();
  return singleton;
}

export async function initCardIngestQueue(): Promise<CardIngestQueue> {
  const q = getCardIngestQueue();
  await q.init();
  return q;
}
