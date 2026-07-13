import { pipeline, Readable } from 'stream';
import { promisify } from 'util';
import { finished } from 'stream/promises';

const streamPipeline = promisify(pipeline);
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import * as http from 'http';
import * as https from 'https';
import { fileURLToPath, pathToFileURL } from 'url';
import { spawn, spawnSync, ChildProcess } from 'child_process';
import isDev from 'electron-is-dev';
import Store from 'electron-store';
import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  initP2P,
  createCore,
  appendToCore,
  readCore,
  getCoreLength,
  getP2PStats,
  setStorageDir,
  getStorageDir,
  openCoreByKey,
  openCoreByDiscoveryKey,
  startSyncCoreByKey,
  stopSyncCore,
  syncCardCoresFromIndex,
  listCores,
  getCoreStatus,
  getP2PConfig,
  getP2PNodeDirectorySnapshot,
  setP2PNodeTrust,
  shutdownP2P,
  sendP2PTransferPayloadToNode,
  listP2PTransferJobs,
  getP2PTransferJob,
  cancelP2PTransferJob,
  retryP2PTransferJob,
  getP2PObservabilitySnapshot,
  subscribeP2PObservability,
} from './p2p';
import { exportP2PSelection, importP2PSelection } from './p2p-transfer';
import { initPipeline } from './pipeline';
import { initFormationStore } from './formation-store';
import { initSkillCardForge } from './skill-card-forge';
import { initAtlasStore, getAtlasStore, upsertAtlasCardFromIndex } from './atlas';
import { getAtlasOverwindStatus, rebuildAtlasFromOverwind, syncAtlasFromOverwind } from './atlas-overwind';
import { getOverwindCard, getOverwindCardComments, getOverwindCardHistory, getOverwindCardLineage } from './card-library-overwind-client';
import { runAtlasAssetAnalysis } from './atlas-analysis';
import { initCardImageQueue, type CardImageQueueProgress, type CardImageQueueStatus, type CardImageQueueTask } from './card-image-queue';
import { initCardLoopQueue, type CardLoopQueueProgress, type CardLoopQueueProvider, type CardLoopQueueStatus, type CardLoopQueueTask } from './card-loop-queue';
import {
  estimateCardRate,
  extractCardRatesFromRecord,
  summarizeRateRecords,
  withCardRate,
  type HapaCardRateRecord,
} from './card-rates';
import {
  getHapaMediaNodeBaseUrl,
  getHapaMediaNodeToken,
  hapaMediaNodeDownloadAsset,
  hapaMediaNodeEnqueueImage,
  isHapaMediaNodeConfigured,
  type HapaMediaImageGenerationRequest,
  waitForHapaMediaNodeTask,
  getHapaMediaNodeProcess,
  setHapaMediaNodeProcess,
  getHapaMediaNodeLastError,
  setHapaMediaNodeLastError,
  checkHapaMediaNodeHealth,
  ensureHapaMediaNodeRunning,
  stopHapaMediaNode
} from './hapa-media-node-client';
import { getOverwatchFlow, listOverwatchFlows } from './overwatch-flows';
import {
  getGenerationTemplateSettings,
  renderGenerationPromptTemplate,
  resolveGenerationTemplate,
  saveGenerationTemplateSettings,
  type GenerationTemplate,
  type GenerationWorkflow,
} from './generation-templates';
import { DEFAULT_OVERWATCH_PROJECT_ID, appendOverwatchBoardEvent, getOverwatchBoardWritebackStatus, resolveOverwatchKanbanRoot } from './overwatch-board';
import { chatWithHermesHarness, getHermesHarnessBootContext, getHermesHarnessStatus, listHermesHarnessProfiles } from './hermes-harness';
import { createProviderIpcError } from './provider-errors';
import {
  copyHapaLtxJobArtifact,
  createHapaLtxErnieTurboImageJob,
  createHapaLtxImageLoopJob,
  getHapaLtxNodeBaseUrl,
  getHapaLtxNodeToken,
  HAPA_LTX_ERNIE_TURBO_MODEL,
  HAPA_LTX_MEDIUM_VIDEO_MODEL,
  isHapaLtxNodeConfigured,
  getHapaLtxNodeProcess,
  getHapaLtxNodeLastError,
  checkHapaLtxNodeHealth,
  ensureHapaLtxNodeRunning,
  stopHapaLtxNode
} from './hapa-ltx-node-client';
import {
  generateOpenRouterVeo31LoopVideo,
  generateXaiGrokImagineLoopVideo,
  OPENROUTER_VEO_31_MODEL,
  XAI_GROK_IMAGINE_VIDEO_MODEL,
} from './external-loop-video-providers';
import { thorsHammaManager } from './thors-hamma';
import { startHapaDebugApi, type HapaDebugApiHandle } from './hapa-debug-api';
import { startHapaPhoneBridge, type HapaPhoneBridgeHandle } from './phone-bridge';
import {
  ensureLocalOvercardHost,
  getConfiguredOvercardHostUrl,
  migrateDevProtoOvercardData,
  type LocalOvercardHostHandle,
} from './overcard-host';
import { getDiagnosticsSnapshot } from './diagnostics';
import {
  isVertexAIConfigured,
  getVertexAIClient,
  getVertexAISettings,
  resetVertexAIClient
} from './vertexai';
import {
  AimlApiClient,
  isAimlApiConfigured,
  AIMLAPI_MODEL_MAP
} from './aimlapi';
import {
  initPersistence,
  getPersistence,
  emitCardEvent,
  emitCardDeleted,
  buildCardIndexProjectionMetadata,
  getPersistenceMetaValue,
  setPersistenceMetaValue
} from './persistence';
import {
  reconcileCardLibraryIndexProjection,
  registerCardLibraryIndexRebuildHandler,
} from './card-library-index-rebuild';
import {
  getCardLibraryBackendStatus,
  getCardLibraryLocalFallbackReason,
  getCardLibraryOverwindConfig,
  makeCardLibraryQueryBackendFields,
  searchCardLibraryOverwind,
} from './card-library-overwind';
import { runCardLibrarySearch } from './card-library-search';
import { DEFAULT_MASTER_LEDGER_ARTIFACT_PATH, runCardLibraryMasterImport } from './card-library-master-import';
import {
  buildCardLibraryBatchOverlayPlan,
  buildCardLibraryOverlayRecord,
  buildCardLibraryPromotionIndexRecord,
} from './card-library-overlay-policy';
import { buildCardLibraryOpsSnapshot } from './card-library-ops-snapshot';

const store: any = new Store();

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let rendererBootReady = false;
let mainReadyToShow = false;
let debugApiHandle: HapaDebugApiHandle | null = null;
let phoneBridgeHandle: HapaPhoneBridgeHandle | null = null;
let overcardHostHandle: LocalOvercardHostHandle | null = null;

type OvercardRendererStartupStatus = {
  schema: 'hapa.dev-proto-overcard-startup.v1';
  allowed: boolean;
  state: 'starting' | 'ready' | 'migration-target-in-use' | 'migration-failed' | 'host-start-failed';
  reason: string | null;
  baseUrl: string | null;
  migrationStatus?: 'migrated' | 'already-migrated' | 'source-missing' | 'target-in-use';
};

let overcardRendererStartupStatus: OvercardRendererStartupStatus = {
  schema: 'hapa.dev-proto-overcard-startup.v1',
  allowed: false,
  state: 'starting',
  reason: 'Shared Hand startup has not completed yet.',
  baseUrl: null,
};

const setOvercardRendererStartupStatus = (status: OvercardRendererStartupStatus) => {
  overcardRendererStartupStatus = Object.freeze({ ...status });
};

ipcMain.handle('overcard:get-startup-status', async () => ({ ...overcardRendererStartupStatus }));
const isTrustedPackagedOvercardRenderer = (event: Electron.IpcMainInvokeEvent) => {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender.id !== mainWindow.webContents.id) return false;
  if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) return false;
  try {
    const senderUrl = new URL(event.senderFrame.url);
    if (senderUrl.protocol !== 'file:') return false;
    const expectedIndex = path.resolve(__dirname, '../dist-renderer/index.html');
    return path.resolve(fileURLToPath(senderUrl)) === expectedIndex;
  } catch {
    return false;
  }
};
ipcMain.handle('overcard:get-opaque-renderer-credential', async (event) => {
  // Development renderers have an ordinary exact loopback origin and do not
  // need the packaged file renderer's opaque-origin credential.
  if (isDev) return null;
  if (!isTrustedPackagedOvercardRenderer(event)) {
    throw new Error('Opaque Overcard credentials are available only to the packaged main renderer.');
  }
  const credential = overcardHostHandle?.opaqueRendererCredential;
  if (!credential) throw new Error('Packaged Overcard renderer credential is unavailable.');
  return credential;
});

const detachedStdioCodes = new Set(['EBADF', 'EIO', 'EPIPE']);
let stdioDetached = false;
let writingProcessDiagnostic = false;
let lastProcessDiagnostic = '';
let lastProcessDiagnosticAt = 0;

const isDetachedStdioError = (error: any) =>
  detachedStdioCodes.has(String(error?.code || error?.errno || '').toUpperCase());

const silenceDetachedConsole = () => {
  if (stdioDetached) return;
  stdioDetached = true;
  const noop = () => undefined;
  console.log = noop;
  console.info = noop;
  console.warn = noop;
  console.error = noop;
  console.debug = noop;
};

const appendProcessDiagnostic = (label: string, error: any) => {
  if (writingProcessDiagnostic) return;
  const fingerprint = `${label}:${error?.code || error?.errno || ''}:${error?.message || String(error)}`;
  const now = Date.now();
  if (fingerprint === lastProcessDiagnostic && now - lastProcessDiagnosticAt < 1000) return;
  lastProcessDiagnostic = fingerprint;
  lastProcessDiagnosticAt = now;
  writingProcessDiagnostic = true;
  try {
    const directory = app.isReady() ? app.getPath('userData') : os.tmpdir();
    fs.mkdirSync(directory, { recursive: true });
    fs.appendFileSync(path.join(directory, 'hapa-main-process-errors.ndjson'), `${JSON.stringify({
      at: new Date().toISOString(),
      label,
      message: error?.message || String(error),
      code: error?.code || error?.errno,
      stack: typeof error?.stack === 'string' ? error.stack.slice(0, 12_000) : undefined,
      cwd: process.cwd(),
    })}\n`, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // A diagnostic sink must never create another fatal-error loop.
  } finally {
    writingProcessDiagnostic = false;
  }
};

const handleProcessStreamError = (error: any) => {
  if (isDetachedStdioError(error)) {
    silenceDetachedConsole();
    return;
  }
  appendProcessDiagnostic('stdio-error', error);
};

process.stdout?.on('error', handleProcessStreamError);
process.stderr?.on('error', handleProcessStreamError);

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = mainWindow;
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  registerCardLibraryIndexRebuildHandler({
    ipcMain,
    getPersistence,
    getCoreLength,
    readCore,
    getPersistenceMetaValue,
    setPersistenceMetaValue,
    buildCardIndexProjectionMetadata,
    coreName: 'card-library',
  });
}

process.on('uncaughtException', (err: any) => {
  if (isDetachedStdioError(err)) return silenceDetachedConsole();
  appendProcessDiagnostic('uncaughtException', err);
});

process.on('unhandledRejection', (reason: any) => {
  if (isDetachedStdioError(reason)) return silenceDetachedConsole();
  appendProcessDiagnostic('unhandledRejection', reason);
});

const GEMINI_REQUEST_LOG_KEY = 'geminiRequestLog';
const GEMINI_REQUEST_LOG_MAX_ENTRIES = 200;
const ADMIN_SETTINGS_KEY = 'adminSettings';
const LLAMA_SETTINGS_KEY = 'llamaSettings';
const LOCAL_VISION_SETTINGS_KEY = 'localVisionSettings';
const WORMHOLE_SETTINGS_KEY = 'wormholeSettings';
const CARD_LIBRARY_CORE_NAME = 'card-library';
const CARD_SETS_CORE_NAME = 'card-sets';
const WIKI_CORE_NAME = 'wormhole-wiki-entries';
const NEXUS_SETTINGS_KEY = 'nexusSettings';

const HAPA_STRESS_MEMORY =
  process.env.HAPA_STRESS_MEMORY === '1' ||
  process.argv.includes('--stress-memory');

const HAPA_STRESS_HEADLESS =
  process.env.HAPA_STRESS_HEADLESS === '1' ||
  process.argv.includes('--stress-headless');
const HAPA_DEBUG_API =
  process.env.HAPA_DEBUG_API === '1' ||
  process.argv.includes('--debug-api');
const WORMHOLE_INGEST_SET_ID = 'set-wormhole-ingests';

type AudioMode = 'transcribe' | 'realtime';

interface ImageGenSettings {
  defaultImageModel: string;
  defaultPromptLLM: string;
}

interface PipelineSettings {
  thorThrottleMs: number;  // Delay between chunk processing (ms)
  mediaThrottleMs: number; // Delay between image generations (ms)
  llmProvider?: 'cloud-auto' | 'local-mtplx-qwen36';
  thorModel?: 'fast-llm' | 'smart-llm';
  imageProvider?: 'hapa-ltx' | 'openai-image' | 'hapa-media';
  videoLoopProvider?: 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1' | 'hapa-ltx-and-sora-2';
  openAIImageModel?: string;
  localLlmModel?: string;
  localLlmEndpoint?: string;
}

interface NexusSettings {
  globalRenderCap?: number;
  globalPageSize?: number;
}

interface AdminSettings {
  audioMode: AudioMode;
  imageGenSettings?: ImageGenSettings;
  pipelineSettings?: PipelineSettings;
}

const getNexusSettingsInternal = (): Required<NexusSettings> => {
  const stored = (store.get(NEXUS_SETTINGS_KEY, {}) as Partial<NexusSettings>) || {};
  return {
    globalRenderCap: typeof stored.globalRenderCap === 'number' && stored.globalRenderCap > 0 ? stored.globalRenderCap : 1000,
    globalPageSize: typeof stored.globalPageSize === 'number' && stored.globalPageSize > 0 ? stored.globalPageSize : 120,
  };
};

const saveNexusSettingsInternal = (settings: Partial<NexusSettings>) => {
  const current = getNexusSettingsInternal();
  const next = {
    ...current,
    ...settings,
  };
  store.set(NEXUS_SETTINGS_KEY, next);
  return next;
};

const getLatestCoreRecord = async (coreName: string): Promise<any | null> => {
  try {
    const records = await readCore(coreName);
    if (!Array.isArray(records) || records.length === 0) return null;
    for (let i = records.length - 1; i >= 0; i -= 1) {
      const raw = records[i];
      if (!raw || typeof raw !== 'string') continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed) return parsed;
      } catch {
        // ignore
      }
    }
    return null;
  } catch {
    return null;
  }
};

const getCardRateLedgerInternal = async (
  options?: {
    limit?: number;
    cardIds?: string[];
    includeRecords?: boolean;
  },
) => {
  const requestedLimit = typeof options?.limit === 'number' && options.limit > 0 ? Math.floor(options.limit) : 1000;
  const limit = Math.max(1, Math.min(requestedLimit, 5000));
  const includeRecords = options?.includeRecords !== false;
  const explicitCardIds = Array.isArray(options?.cardIds)
    ? Array.from(new Set(options.cardIds.map((id) => String(id || '').trim()).filter(Boolean))).slice(0, limit)
    : [];

  const candidates: Array<{ cardId: string; coreName: string; indexEntry?: any }> = [];
  const seenCards = new Set<string>();

  if (explicitCardIds.length > 0) {
    for (const cardId of explicitCardIds) {
      candidates.push({ cardId, coreName: cardId });
      seenCards.add(cardId);
    }
  } else {
    const windowSize = Math.max(limit * 4, 500);
    const records = await readCore(CARD_LIBRARY_CORE_NAME, { reverse: true, limit: windowSize }).catch(() => []);
    for (const raw of records || []) {
      if (candidates.length >= limit) break;
      if (!raw || typeof raw !== 'string') continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.type && parsed.type !== 'card-index') continue;
        const cardId = String(parsed?.cardId || parsed?.id || parsed?.coreName || '').trim();
        if (!cardId || seenCards.has(cardId)) continue;
        seenCards.add(cardId);
        if (parsed?.deleted === true || parsed?.isDeleted === true || parsed?.status === 'deleted') continue;
        candidates.push({
          cardId,
          coreName: String(parsed?.coreName || cardId).trim(),
          indexEntry: parsed,
        });
      } catch {
        // ignore malformed historical index rows
      }
    }
  }

  const ratesById = new Map<string, HapaCardRateRecord>();
  const recordsByCardId: Record<string, any> = {};

  for (const candidate of candidates) {
    const pushRates = (record: any) => {
      const rates = extractCardRatesFromRecord(record);
      for (const rate of rates) {
        const rateId = rate.rateId || `${candidate.cardId}:${rate.task}:${rate.generatedAt}`;
        ratesById.set(rateId, { ...rate, cardId: rate.cardId || candidate.cardId });
      }
    };

    pushRates(candidate.indexEntry);
    pushRates(candidate.indexEntry?.cardRecord);

    const latest = await getLatestCoreRecord(candidate.coreName || candidate.cardId);
    if (latest) {
      pushRates(latest);
      if (includeRecords) recordsByCardId[candidate.cardId] = latest;
    }
  }

  const rates = Array.from(ratesById.values()).sort((a, b) => String(b.generatedAt || '').localeCompare(String(a.generatedAt || '')));
  const summary = summarizeRateRecords(rates);
  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    scannedCards: candidates.length,
    rateCount: rates.length,
    summary,
    rates: includeRecords ? rates : undefined,
    recordsByCardId: includeRecords ? recordsByCardId : undefined,
  };
};

const attachMissingCardRatesInternal = async (
  options?: {
    limit?: number;
    dryRun?: boolean;
  },
) => {
  const requestedLimit = typeof options?.limit === 'number' && options.limit > 0 ? Math.floor(options.limit) : 250;
  const limit = Math.max(1, Math.min(requestedLimit, 2000));
  const dryRun = options?.dryRun !== false;
  const records = await readCore(CARD_LIBRARY_CORE_NAME, { reverse: true, limit: Math.max(limit * 4, 500) }).catch(() => []);
  const candidates: Array<{ cardId: string; coreName: string; indexEntry?: any }> = [];
  const seen = new Set<string>();

  for (const raw of records || []) {
    if (candidates.length >= limit) break;
    if (!raw || typeof raw !== 'string') continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.type && parsed.type !== 'card-index') continue;
      const cardId = String(parsed?.cardId || parsed?.id || parsed?.coreName || '').trim();
      if (!cardId || seen.has(cardId)) continue;
      seen.add(cardId);
      if (parsed?.deleted === true || parsed?.isDeleted === true || parsed?.status === 'deleted') continue;
      candidates.push({
        cardId,
        coreName: String(parsed?.coreName || cardId).trim(),
        indexEntry: parsed,
      });
    } catch {
      // ignore malformed historical index rows
    }
  }

  let attached = 0;
  let skippedExisting = 0;
  let skippedNoInference = 0;
  const samples: any[] = [];

  for (const candidate of candidates) {
    const latest = await getLatestCoreRecord(candidate.coreName || candidate.cardId);
    if (!latest || typeof latest !== 'object') {
      skippedNoInference += 1;
      continue;
    }
    if (Array.isArray(latest.rates) && latest.rates.some((rate: any) => rate?.type === 'hapa-card-rate')) {
      skippedExisting += 1;
      continue;
    }
    const inferredRates = extractCardRatesFromRecord(latest);
    if (!inferredRates.length) {
      skippedNoInference += 1;
      continue;
    }
    const nextRecord = {
      ...latest,
      updatedAt: new Date().toISOString(),
      rates: inferredRates,
      rateSummary: summarizeRateRecords(inferredRates),
    };
    attached += 1;
    if (samples.length < 10) {
      samples.push({
        cardId: candidate.cardId,
        coreName: candidate.coreName,
        rates: inferredRates.map((rate) => ({
          task: rate.task,
          provider: rate.provider,
          model: rate.model,
          costUsd: rate.costUsd,
          status: rate.status,
        })),
      });
    }
    if (dryRun) continue;

    await appendToCore(candidate.coreName || candidate.cardId, JSON.stringify(nextRecord));
    if (candidate.indexEntry) {
      await appendToCore(
        CARD_LIBRARY_CORE_NAME,
        JSON.stringify({
          ...candidate.indexEntry,
          updatedAt: nextRecord.updatedAt,
          rates: inferredRates,
          rateSummary: nextRecord.rateSummary,
          cardRecord: nextRecord,
        }),
      );
    }
  }

  return {
    ok: true,
    dryRun,
    scannedCards: candidates.length,
    attachable: attached,
    attached: dryRun ? 0 : attached,
    skippedExisting,
    skippedNoInference,
    samples,
  };
};

const ensureWormholeIngestSetExists = async (): Promise<{ setId: string; setName: string }> => {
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
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.type === 'card-set' && parsed.setId === WORMHOLE_INGEST_SET_ID) {
          hasSet = true;
          break;
        }
      } catch {
        // ignore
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

  return { setId: WORMHOLE_INGEST_SET_ID, setName };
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
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.type === 'card-set' && parsed.setId === WORMHOLE_INGEST_SET_ID) {
          lastRecord = parsed;
          break;
        }
      } catch {
        // ignore
      }
    }

    const existingIds = Array.isArray(lastRecord?.cardIds) ? (lastRecord.cardIds as any[]) : [];
    const nextIds = [...new Set(existingIds.map(String).filter(Boolean).concat([cardId]))];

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

interface LlamaSettingsInternal {
  serverPath: string;
  modelsDir: string;
  defaultModel: string;
  port: number;
  autoStart: boolean;
  favorites?: string[];
}

interface LlamaStatusInternal {
  running: boolean;
  pid?: number;
  model?: string;
  port?: number;
  lastError?: string;
}

interface LocalVisionSettingsInternal {
  pythonPath: string;
  modelsDir: string;
  activeModel: string;
  port: number;
  autoStart: boolean;
}

interface LocalVisionStatusInternal {
  running: boolean;
  pid?: number;
  port?: number;
  model?: string;
  lastError?: string;
}

type CardImageProvider = 'hapa-ltx' | 'openai-image' | 'gemini' | 'local-vision' | 'hapa-media';
type LoopVideoProvider = 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';

interface GenerateImageCardContextInput {
  name: string;
  mediaKind?: string;
  text?: string;
  tags?: string[];
  messageContent?: string;
  image?: string;
  mimeType?: string;
}

interface GenerateImageSeriesContextInput {
  imageNumber: number;
  previousPrompt?: string;
  previousImagePath?: string;
}

interface GenerateImageForCardPayload {
  cardContext: GenerateImageCardContextInput;
  seriesContext?: GenerateImageSeriesContextInput;
  provider?: CardImageProvider;
  workflow?: GenerationWorkflow;
  templateId?: string;
}

interface GenerateImageForCardResult {
  success: true;
  localPath: string;
  mimeType: string;
  craftedPrompt: string;
  provider: CardImageProvider;
  model?: string;
  rate?: HapaCardRateRecord;
  telemetry?: QueueOutputTelemetryInternal;
}

interface QueueOutputTelemetryInternal {
  modelPath?: string;
  provider?: string;
  costUsd?: number;
  costCurrency?: string;
  costNote?: string;
  durationMs?: number;
  startedAt?: string;
  completedAt?: string;
}

interface GeminiRequestLogEntry {
  id: string;
  createdAt: string;
  model: string;
  payload: {
    history: any[];
    parts: any[];
  };
  updatedAt?: string;
}

// ============================================================================
// MEMORY MANAGEMENT UTILITIES
// ============================================================================

/** Log memory usage for debugging memory issues */
const logMemory = (label: string) => {
  const used = process.memoryUsage();
  console.log(`[Memory] ${label}:`, {
    heapUsed: Math.round(used.heapUsed / 1024 / 1024) + 'MB',
    heapTotal: Math.round(used.heapTotal / 1024 / 1024) + 'MB',
    external: Math.round(used.external / 1024 / 1024) + 'MB',
    rss: Math.round(used.rss / 1024 / 1024) + 'MB',
  });
};

/** Hint to garbage collector if available (run with --expose-gc) */
const hintGC = () => {
  if (global.gc) {
    global.gc();
  }
};

/** Track active operations for memory debugging */
const activeOperations = new Map<string, { startTime: number; type: string; sizeMB?: number }>();

const startOperation = (id: string, type: string, sizeMB?: number) => {
  activeOperations.set(id, { startTime: Date.now(), type, sizeMB });
  if (activeOperations.size > 5) {
    console.warn(`[Ops] Warning: ${activeOperations.size} concurrent operations active`);
  }
};

const endOperation = (id: string) => {
  const op = activeOperations.get(id);
  if (op) {
    const duration = Date.now() - op.startTime;
    console.log(`[Ops] Completed ${op.type} (${id}) in ${duration}ms. Active ops: ${activeOperations.size - 1}`);
    activeOperations.delete(id);
  }
};

const parsePositiveInt = (value: any, fallback: number) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const i = Math.floor(n);
  return i > 0 ? i : fallback;
};

const ensurePhoneBridgeInternal = async (session?: string) => {
  if (!phoneBridgeHandle) {
    phoneBridgeHandle = await startHapaPhoneBridge({
      port: parsePositiveInt(process.env.HAPA_PHONE_BRIDGE_PORT, 0),
      httpsPort: parsePositiveInt(process.env.HAPA_PHONE_BRIDGE_HTTPS_PORT, 0),
      host: process.env.HAPA_PHONE_BRIDGE_HOST || '0.0.0.0',
      publicHost: process.env.HAPA_PHONE_BRIDGE_PUBLIC_HOST,
      certDir: path.join(app.getPath('userData'), 'phone-bridge-certs'),
      enableHttps: process.env.HAPA_PHONE_BRIDGE_HTTPS !== '0',
    });
    console.log('[PhoneBridge] Listening', {
      baseUrl: phoneBridgeHandle.baseUrl,
      publicHttpOrigin: phoneBridgeHandle.publicHttpOrigin,
      publicHttpsOrigin: phoneBridgeHandle.publicHttpsOrigin,
      certificateUrl: phoneBridgeHandle.certificateUrl,
    });
  }
  return phoneBridgeHandle.getInfo(session);
};

const closePhoneBridgeInternal = async () => {
  if (!phoneBridgeHandle) return { ok: true, closed: false };
  const handle = phoneBridgeHandle;
  phoneBridgeHandle = null;
  await handle.close();
  return { ok: true, closed: true };
};

const getRepoTempDir = () => {
  try {
    return path.join(process.cwd(), 'temp');
  } catch {
    return path.join(app.getPath('userData'), 'temp');
  }
};

const ensureDir = async (dirPath: string) => {
  try {
    await fs.promises.mkdir(dirPath, { recursive: true });
  } catch {
    // ignore
  }
};

const appendJsonl = async (filePath: string, payload: any) => {
  const line = JSON.stringify(payload) + '\n';
  await fs.promises.appendFile(filePath, line, { encoding: 'utf8' });
};

const getDefaultSeedImagePath = () => {
  const p = path.join(process.cwd(), 'public', 'Paramation_Logo.png');
  try {
    if (fs.existsSync(p)) return p;
  } catch {
    // ignore
  }
  return '';
};

let stressRunStarted = false;

const runMemoryStressTest = async (win: BrowserWindow) => {
  if (stressRunStarted) return;
  stressRunStarted = true;

  const imageCount = parsePositiveInt(process.env.HAPA_STRESS_IMAGE_COUNT, 50);
  const videoCount = parsePositiveInt(process.env.HAPA_STRESS_VIDEO_COUNT, 20);
  const sleepMs = parsePositiveInt(process.env.HAPA_STRESS_SLEEP_MS, 150);
  const seedImagePath =
    typeof process.env.HAPA_STRESS_SEED_IMAGE_PATH === 'string' && process.env.HAPA_STRESS_SEED_IMAGE_PATH.trim().length > 0
      ? process.env.HAPA_STRESS_SEED_IMAGE_PATH.trim()
      : getDefaultSeedImagePath();

  const reportDir = getRepoTempDir();
  await ensureDir(reportDir);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const reportPath = path.join(reportDir, `memory-stress-${stamp}.jsonl`);

  const snapshot = async (label: string, extra?: any) => {
    const used = process.memoryUsage();
    const payload = {
      t: new Date().toISOString(),
      label,
      rssMB: Math.round(used.rss / 1024 / 1024),
      heapUsedMB: Math.round(used.heapUsed / 1024 / 1024),
      heapTotalMB: Math.round(used.heapTotal / 1024 / 1024),
      externalMB: Math.round(used.external / 1024 / 1024),
      activeOps: activeOperations.size,
      ...extra,
    };
    await appendJsonl(reportPath, payload);
    logMemory(label);
  };

  const invokeRenderer = async <T,>(expr: string): Promise<T> => {
    return await win.webContents.executeJavaScript(expr, true);
  };

  await snapshot('StressTest Start', {
    imageCount,
    videoCount,
    seedImagePath: seedImagePath || undefined,
  });

  const generatedImages: Array<{ localPath: string; craftedPrompt?: string }> = [];
  for (let i = 1; i <= imageCount; i++) {
    await snapshot('StressTest Image Before', { i });
    try {
      const name = `Stress Image ${i}`;
      const text = `Memory stress test image generation iteration ${i}.`;
      const provider = process.env.HAPA_STRESS_IMAGE_PROVIDER || 'gemini';
      const result = await invokeRenderer<any>(
        `window.electronAPI.generateImageForCard({ cardContext: { name: ${JSON.stringify(name)}, mediaKind: 'text', text: ${JSON.stringify(text)}, tags: ['stress-test'] }, provider: ${JSON.stringify(provider)} })`
      );
      if (result?.success && result?.localPath) {
        generatedImages.push({ localPath: String(result.localPath), craftedPrompt: result.craftedPrompt });
      }
      await appendJsonl(reportPath, { t: new Date().toISOString(), phase: 'image', i, ok: true, localPath: result?.localPath });
    } catch (err: any) {
      await appendJsonl(reportPath, { t: new Date().toISOString(), phase: 'image', i, ok: false, error: err?.message || String(err) });
    }
    hintGC();
    await snapshot('StressTest Image After', { i, generated: generatedImages.length });
    if (sleepMs > 0) await new Promise((r) => setTimeout(r, sleepMs));
  }

  const parentCardId = `stress-parent-${Date.now()}`;
  try {
    await createCore(CARD_LIBRARY_CORE_NAME);
    await appendToCore(
      CARD_LIBRARY_CORE_NAME,
      JSON.stringify({
        type: 'card-index',
        cardId: parentCardId,
        name: 'Stress Parent',
        mediaKind: 'image',
        createdAt: new Date().toISOString(),
        coreName: parentCardId,
      })
    );
    await createCore(parentCardId);
    await appendToCore(
      parentCardId,
      JSON.stringify({
        type: 'card',
        cardId: parentCardId,
        name: 'Stress Parent',
        mediaKind: 'image',
        createdAt: new Date().toISOString(),
      })
    );
  } catch {
    // ignore
  }

  const loopSourcePaths = generatedImages.length > 0
    ? generatedImages.map((x) => x.localPath)
    : (seedImagePath ? [seedImagePath] : []);

  for (let i = 1; i <= videoCount; i++) {
    const sourcePath = loopSourcePaths.length > 0
      ? loopSourcePaths[(i - 1) % loopSourcePaths.length]
      : '';
    if (!sourcePath) {
      await appendJsonl(reportPath, { t: new Date().toISOString(), phase: 'video', i, ok: false, error: 'No source image path available' });
      break;
    }

    await snapshot('StressTest Video Before', { i, sourcePath });
    try {
      const imageId = `stress-image-${i}`;
      const originalPrompt = generatedImages[(i - 1) % Math.max(1, generatedImages.length)]?.craftedPrompt || 'Stress loop prompt';
      const result = await invokeRenderer<any>(
        `window.electronAPI.createLoopVideoForImage({ parentCardId: ${JSON.stringify(parentCardId)}, imageId: ${JSON.stringify(imageId)}, imagePath: ${JSON.stringify(sourcePath)}, originalPrompt: ${JSON.stringify(originalPrompt)}, cardName: 'Stress Parent', imageOrder: ${i - 1} })`
      );
      await appendJsonl(reportPath, { t: new Date().toISOString(), phase: 'video', i, ok: true, videoCardId: result?.videoCardId, videoPath: result?.videoPath });
    } catch (err: any) {
      await appendJsonl(reportPath, { t: new Date().toISOString(), phase: 'video', i, ok: false, error: err?.message || String(err) });
    }
    hintGC();
    await snapshot('StressTest Video After', { i });
    if (sleepMs > 0) await new Promise((r) => setTimeout(r, sleepMs));
  }

  await snapshot('StressTest Complete', { reportPath });
  console.log('[StressTest] Complete:', { reportPath });

  if (HAPA_STRESS_HEADLESS) {
    setTimeout(() => {
      try {
        app.quit();
      } catch {
        // ignore
      }
    }, 750);
  }
};

// ============================================================================

const appendGeminiRequestLog = (entry: GeminiRequestLogEntry) => {
  const current = (store.get(GEMINI_REQUEST_LOG_KEY, []) as GeminiRequestLogEntry[]) || [];
  const next = [...current, entry];
  const trimmed =
    next.length > GEMINI_REQUEST_LOG_MAX_ENTRIES
      ? next.slice(next.length - GEMINI_REQUEST_LOG_MAX_ENTRIES)
      : next;
  store.set(GEMINI_REQUEST_LOG_KEY, trimmed);
};

let llamaProcess: ChildProcess | null = null;
let llamaStatus: LlamaStatusInternal = { running: false };

const getLlamaSettingsInternal = (): LlamaSettingsInternal => {
  const stored = (store.get(LLAMA_SETTINGS_KEY, {}) as Partial<LlamaSettingsInternal>) || {};
  const modelsDir =
    typeof stored.modelsDir === 'string' && stored.modelsDir.length > 0
      ? stored.modelsDir
      : path.join(app.getPath('userData'), 'llama-models');
  const favorites = Array.isArray(stored.favorites)
    ? (stored.favorites as string[])
    : [];
  return {
    serverPath: stored.serverPath || '',
    modelsDir,
    defaultModel: stored.defaultModel || '',
    port: typeof stored.port === 'number' && stored.port > 0 ? stored.port : 8080,
    autoStart: stored.autoStart === true,
    favorites,
  };
};

const saveLlamaSettingsInternal = (settings: LlamaSettingsInternal) => {
  store.set(LLAMA_SETTINGS_KEY, settings);
};

const getLlamaStatusInternal = (): LlamaStatusInternal => {
  const running = !!llamaProcess && !llamaProcess.killed;
  return { ...llamaStatus, running };
};

const startLlamaServerInternal = async (): Promise<LlamaStatusInternal> => {
  if (llamaProcess && !llamaProcess.killed) {
    return getLlamaStatusInternal();
  }

  const settings = getLlamaSettingsInternal();
  if (!settings.serverPath) {
    const msg = 'Llama server path is not configured. Please set it in Local AI settings.';
    llamaStatus = { running: false, lastError: msg };
    throw new Error(msg);
  }

  const modelPath =
    settings.defaultModel && path.isAbsolute(settings.defaultModel)
      ? settings.defaultModel
      : settings.defaultModel
        ? path.join(settings.modelsDir, settings.defaultModel)
        : '';

  if (!modelPath) {
    const msg = 'Llama default model is not configured. Please set it in Local AI settings.';
    llamaStatus = { running: false, lastError: msg };
    throw new Error(msg);
  }

  try {
    const args = ['-m', modelPath, '--port', String(settings.port)];
    const child = spawn(settings.serverPath, args, {
      cwd: path.dirname(settings.serverPath),
      detached: false,
      stdio: 'ignore',
    });

    llamaProcess = child;
    llamaStatus = {
      running: true,
      pid: child.pid ?? undefined,
      model: modelPath,
      port: settings.port,
      lastError: undefined,
    };

    child.on('exit', (code, signal) => {
      llamaProcess = null;
      llamaStatus = {
        ...llamaStatus,
        running: false,
        lastError:
          code && code !== 0
            ? `Llama server exited with code ${code}${signal ? ` (signal ${signal})` : ''}`
            : llamaStatus.lastError,
      };
    });

    child.on('error', (err) => {
      llamaProcess = null;
      llamaStatus = { running: false, lastError: err.message };
    });

    return getLlamaStatusInternal();
  } catch (error: any) {
    const msg = error?.message || 'Failed to start llama server';
    llamaProcess = null;
    llamaStatus = { running: false, lastError: msg };
    throw new Error(msg);
  }
};

const stopLlamaServerInternal = (): LlamaStatusInternal => {
  if (llamaProcess && !llamaProcess.killed) {
    llamaProcess.kill();
  }
  llamaProcess = null;
  llamaStatus = { ...llamaStatus, running: false };
  return getLlamaStatusInternal();
};

const listLlamaLocalModelsInternal = async (): Promise<
  { name: string; path: string; sizeBytes?: number; mtime?: string }[]
> => {
  const settings = getLlamaSettingsInternal();
  const dir = settings.modelsDir;

  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    const results: { name: string; path: string; sizeBytes?: number; mtime?: string }[] = [];

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!entry.name.toLowerCase().endsWith('.gguf')) continue;

      const fullPath = path.join(dir, entry.name);
      try {
        const stat = await fs.promises.stat(fullPath);
        results.push({
          name: entry.name,
          path: fullPath,
          sizeBytes: stat.size,
          mtime: stat.mtime.toISOString(),
        });
      } catch {
        results.push({ name: entry.name, path: fullPath });
      }
    }

    return results;
  } catch (error: any) {
    if (error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
};

const deleteLlamaModelInternal = async (targetPath: string) => {
  const settings = getLlamaSettingsInternal();
  const modelsDir = path.resolve(settings.modelsDir);

  let toDelete = targetPath;
  if (!path.isAbsolute(toDelete)) {
    toDelete = path.join(modelsDir, toDelete);
  }

  const resolved = path.resolve(toDelete);
  if (!resolved.startsWith(modelsDir + path.sep)) {
    throw new Error('Refusing to delete file outside llama models directory.');
  }

  await fs.promises.unlink(resolved);
};

let visionProcess: ChildProcess | null = null;
let visionStatus: LocalVisionStatusInternal = { running: false };

const getLocalVisionSettingsInternal = (): LocalVisionSettingsInternal => {
  const stored = (store.get(LOCAL_VISION_SETTINGS_KEY, {}) as Partial<LocalVisionSettingsInternal>) || {};
  const modelsDir =
    typeof stored.modelsDir === 'string' && stored.modelsDir.length > 0
      ? stored.modelsDir
      : path.join(app.getPath('userData'), 'vision-models');

  return {
    pythonPath: stored.pythonPath || 'python', // Default to 'python' in PATH
    modelsDir,
    activeModel: stored.activeModel || 'Tongyi-MAI/Z-Image-Turbo',
    port: typeof stored.port === 'number' && stored.port > 0 ? stored.port : 11435,
    autoStart: stored.autoStart === true,
  };
};

const saveLocalVisionSettingsInternal = (settings: LocalVisionSettingsInternal) => {
  store.set(LOCAL_VISION_SETTINGS_KEY, settings);
};

const getLocalVisionStatusInternal = (): LocalVisionStatusInternal => {
  const running = !!visionProcess && !visionProcess.killed;
  return { ...visionStatus, running };
};

const startVisionServerInternal = async (): Promise<LocalVisionStatusInternal> => {
  if (visionProcess && !visionProcess.killed) {
    return getLocalVisionStatusInternal();
  }

  const settings = getLocalVisionSettingsInternal();
  if (!settings.pythonPath) {
    const msg = 'Python path is not configured. Please set it in Local Vision settings.';
    visionStatus = { running: false, lastError: msg };
    throw new Error(msg);
  }

  try {
    // Path to the python server script
    const serverScript = isDev
      ? path.join(__dirname, '../python/server.py')
      : path.join(process.resourcesPath, 'python/server.py'); // Assuming we package it here for prod

    // If running in dev but accessing via 'electron', __dirname might be dist-electron
    // We need to reliably find the python folder.
    // In dev: root/python/server.py
    // In prod: resources/python/server.py

    let scriptPath = '';
    if (isDev) {
      scriptPath = path.resolve(__dirname, '..', 'python', 'server.py');
    } else {
      // In production, we likely need to bundle the python script
      // For now, let's assume it's in resources
      scriptPath = path.join(process.resourcesPath, 'python', 'server.py');
    }

    if (!fs.existsSync(scriptPath)) {
      // Fallback check for dev environment relative to main.ts location
      scriptPath = path.resolve(__dirname, '../../python/server.py');
    }

    console.log('Starting Vision Server at:', scriptPath);

    const env = {
      ...process.env,
      HAPA_VISION_PORT: String(settings.port),
      HF_HOME: settings.modelsDir
    };

    const child = spawn(settings.pythonPath, [scriptPath], {
      env,
      detached: false,
      stdio: 'pipe', // Capture output for logging
    });

    visionProcess = child;
    visionStatus = {
      running: true,
      pid: child.pid ?? undefined,
      model: settings.activeModel,
      port: settings.port,
      lastError: undefined,
    };

    if (child.stdout) {
      child.stdout.on('data', (data) => {
        console.log(`[Vision]: ${data.toString().trim()}`);
      });
    }
    if (child.stderr) {
      child.stderr.on('data', (data) => {
        console.error(`[Vision Err]: ${data.toString().trim()}`);
      });
    }

    child.on('exit', (code, signal) => {
      visionProcess = null;
      visionStatus = {
        ...visionStatus,
        running: false,
        lastError:
          code && code !== 0
            ? `Vision server exited with code ${code}${signal ? ` (signal ${signal})` : ''}`
            : visionStatus.lastError,
      };
    });

    child.on('error', (err) => {
      visionProcess = null;
      visionStatus = { running: false, lastError: err.message };
    });

    return getLocalVisionStatusInternal();
  } catch (error: any) {
    const msg = error?.message || 'Failed to start vision server';
    visionProcess = null;
    visionStatus = { running: false, lastError: msg };
    throw new Error(msg);
  }
};

const stopVisionServerInternal = (): LocalVisionStatusInternal => {
  if (visionProcess && !visionProcess.killed) {
    visionProcess.kill();
  }
  visionProcess = null;
  visionStatus = { ...visionStatus, running: false };
  return getLocalVisionStatusInternal();
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const checkHapaMediaNodeHealthInternal = checkHapaMediaNodeHealth;
const ensureHapaMediaNodeRunningInternal = ensureHapaMediaNodeRunning;

type HapaMasterNodeKind = 'app' | 'service' | 'workspace';
type HapaMasterNodeStatus = 'running' | 'offline' | 'unknown' | 'error';
type HapaMasterControlKind = 'llama' | 'vision' | 'hapa-media' | 'hapa-ltx';
type HapaMasterControlAction = 'start' | 'stop' | 'restart';

interface HapaMasterNodeIconSet {
  slug: string;
  label?: string;
  type?: string;
  sourcePath?: string;
  wikiCard?: string | null;
  glyph: string;
  badge: string;
  card: string;
}

interface HapaMasterBridgeLink {
  label: string;
  href: string;
  kind?: string;
}

interface HapaMasterNodeDefinition {
  id: string;
  label: string;
  kind: HapaMasterNodeKind;
  category: string;
  description: string;
  icon: string;
  iconKey?: string;
  thumbnail?: string;
  iconSet?: HapaMasterNodeIconSet;
  route?: string;
  baseUrl?: string;
  uiUrl?: string;
  healthPath?: string;
  repoPath?: string;
  control?: HapaMasterControlKind;
  configured?: boolean;
  launch?: HapaMasterLaunchDefinition;
  protocol?: Record<string, any>;
  board?: Record<string, any>;
  ecosystem?: Record<string, any>;
  sourceFiles?: string[];
  links?: HapaMasterBridgeLink[];
}

interface HapaMasterLaunchDefinition {
  command: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
  waitHealthMs?: number;
}

interface HapaMasterManagedProcess {
  process: ChildProcess;
  startedAt: string;
  command: string;
  lastError?: string;
  logs: string[];
}

const hapaMasterManagedProcesses = new Map<string, HapaMasterManagedProcess>();

const normalizeHapaRoute = (route?: string) => {
  const value = String(route || '/').trim();
  if (!value || value === '/') return '/';
  return value.startsWith('/') ? value : `/${value}`;
};

const getRendererDevBaseUrl = () =>
  process.env.VITE_DEV_SERVER_URL ||
  process.env.ELECTRON_RENDERER_URL ||
  'http://localhost:5173';

const getHapaPreloadPath = () => path.join(__dirname, 'preload.js');
const getHapaWebviewPreloadUrl = () => pathToFileURL(getHapaPreloadPath()).toString();

const getRendererRouteUrl = (route?: string) => {
  const normalized = normalizeHapaRoute(route);
  if (isDev) {
    return `${getRendererDevBaseUrl()}#${normalized}`;
  }

  const indexPath = path.join(__dirname, '../dist-renderer/index.html');
  return `${pathToFileURL(indexPath).toString()}#${normalized}`;
};

const getRendererPublicAssetUrl = (assetPath: string) => {
  const clean = String(assetPath || '').replace(/^\/+/, '');
  if (isDev) return `${getRendererDevBaseUrl().replace(/\/+$/, '')}/${clean}`;
  const distPath = path.join(__dirname, '../dist-renderer', clean);
  if (fs.existsSync(distPath)) return pathToFileURL(distPath).toString();
  return pathToFileURL(path.join(__dirname, '../public', clean)).toString();
};

const normalizeHapaNodeIconKey = (value?: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const HAPA_MASTER_NODE_ICON_ALIASES = new Map<string, string>([
  ['app-chat', 'hapa-chat-app'],
  ['app-prototypes', 'hapa-dev-proto'],
  ['app-palmier-pro-video', 'hapa-video-desktop'],
  ['app-atlas', 'hapa-node-registry'],
  ['app-forge', 'hapa-anvil-node'],
  ['app-thors-hamma', 'wormhole-ingestion-node'],
  ['app-card-library', 'card-library-node'],
  ['app-nexus', 'silicon-nexus-node'],
  ['app-wormhole', 'wormhole-ingestion-node'],
  ['app-wiki', 'hapa-worldbuilding-wiki'],
  ['app-node-flows', 'node-graph-v2'],
  ['app-pipeline', 'media-generation-node'],
  ['app-flow-forger', 'node-graph-v2'],
  ['app-revid-media', 'hapa-video-generation-node'],
  ['app-operator', 'overwatch-node'],
  ['local-llama', 'hapa-llada-node'],
  ['local-vision', 'media-generation-node'],
  ['hapa-media-node', 'hapa-mlx-station'],
  ['hapa-media-hub', 'hapa-mlx-station'],
]);

let hapaNodeIconIndexCache: { byKey: Map<string, any>; manifestPath?: string } | null = null;

const getHapaNodeIconIndex = () => {
  if (hapaNodeIconIndexCache) return hapaNodeIconIndexCache;
  const manifestCandidates = [
    path.join(__dirname, '../public/hapa-node-icons/index.json'),
    path.join(process.cwd(), 'public/hapa-node-icons/index.json'),
    path.join(__dirname, '../dist-renderer/hapa-node-icons/index.json'),
    path.join(os.homedir(), 'Desktop', 'hapa', 'site', 'generated', 'node-icons', 'index.json'),
  ];
  const manifestPath = manifestCandidates.find(candidate => fs.existsSync(candidate));
  const byKey = new Map<string, any>();
  if (manifestPath) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const records = Array.isArray(manifest.nodes) ? manifest.nodes : [];
      const setKey = (value: string, record: any) => {
        const key = normalizeHapaNodeIconKey(value);
        if (key && !byKey.has(key)) byKey.set(key, record);
      };
      for (const record of records) {
        [record.slug, record.id, record.label].filter(Boolean).forEach(value => setKey(value, record));
      }
      for (const record of records) {
        [
          record.source_path,
          path.basename(record.source_path || '', path.extname(record.source_path || '')),
        ].filter(Boolean).forEach(value => setKey(value, record));
      }
    } catch (error) {
      console.warn('[HapaMaster] Could not read node icon manifest:', error);
    }
  }
  hapaNodeIconIndexCache = { byKey, manifestPath };
  return hapaNodeIconIndexCache;
};

const getHapaMasterNodeIconSet = (definition: HapaMasterNodeDefinition): HapaMasterNodeIconSet | undefined => {
  const index = getHapaNodeIconIndex();
  const candidates = [
    definition.iconKey,
    HAPA_MASTER_NODE_ICON_ALIASES.get(definition.id),
    definition.id,
    definition.label,
    definition.repoPath ? path.basename(definition.repoPath) : undefined,
  ].filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
  const record = candidates.map(normalizeHapaNodeIconKey).map(key => index.byKey.get(key)).find(Boolean);
  if (!record?.slug) return undefined;
  return {
    slug: record.slug,
    label: record.label,
    type: record.type || record.node_type,
    sourcePath: record.source_path,
    wikiCard: record.wiki?.card_record || record.wiki_paths?.card_record || null,
    glyph: getRendererPublicAssetUrl(`hapa-node-icons/${record.slug}/glyph.svg`),
    badge: getRendererPublicAssetUrl(`hapa-node-icons/${record.slug}/badge.svg`),
    card: getRendererPublicAssetUrl(`hapa-node-icons/${record.slug}/card.svg`),
  };
};

const withHapaMasterNodeIcon = (definition: HapaMasterNodeDefinition): HapaMasterNodeDefinition => {
  const iconSet = getHapaMasterNodeIconSet(definition);
  return iconSet ? { ...definition, iconSet, thumbnail: iconSet.badge } : definition;
};

const isPlainObject = (value: any): value is Record<string, any> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const maybeString = (value: any) => {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
};

const maybeBoolean = (value: any) => (typeof value === 'boolean' ? value : undefined);

const normalizeHapaMasterBridgeKind = (value: any): HapaMasterNodeKind => {
  if (value === 'app' || value === 'service' || value === 'workspace') return value;
  return 'workspace';
};

const normalizeHapaMasterBridgeNode = (node: any): HapaMasterNodeDefinition | null => {
  if (!isPlainObject(node)) return null;
  const id = maybeString(node.id);
  const label = maybeString(node.label);
  if (!id || !label) return null;
  const control =
    node.control === 'llama' || node.control === 'vision' || node.control === 'hapa-media' || node.control === 'hapa-ltx'
      ? node.control
      : undefined;
  const links = Array.isArray(node.links)
    ? (node.links
        .map((link: any) => {
          if (!isPlainObject(link)) return null;
          const linkLabel = maybeString(link.label);
          const href = maybeString(link.href);
          if (!linkLabel || !href) return null;
          return { label: linkLabel, href, kind: maybeString(link.kind) };
        })
        .filter(Boolean) as HapaMasterBridgeLink[])
    : undefined;

  return {
    id,
    label,
    kind: normalizeHapaMasterBridgeKind(node.kind),
    category: maybeString(node.category) || 'Workspace',
    description: maybeString(node.description) || 'Hapa bridge workspace.',
    icon: maybeString(node.icon) || 'apps',
    iconKey: maybeString(node.iconKey),
    thumbnail: maybeString(node.thumbnail),
    route: maybeString(node.route),
    baseUrl: maybeString(node.baseUrl),
    uiUrl: maybeString(node.uiUrl),
    healthPath: maybeString(node.healthPath),
    repoPath: maybeString(node.repoPath),
    control,
    configured: maybeBoolean(node.configured),
    protocol: isPlainObject(node.protocol) ? node.protocol : undefined,
    board: isPlainObject(node.board) ? node.board : undefined,
    ecosystem: isPlainObject(node.ecosystem) ? node.ecosystem : undefined,
    sourceFiles: Array.isArray(node.sourceFiles) ? node.sourceFiles.filter((item: any) => typeof item === 'string') : undefined,
    links,
  };
};

const getHapaMasterBridgeManifestPaths = () => [
  path.join(process.cwd(), 'data', 'atlas-sync', 'hapa-palmier-pro-video-node.json'),
  path.join(__dirname, '../data/atlas-sync/hapa-palmier-pro-video-node.json'),
  path.join(os.homedir(), 'Desktop', 'hapa-dev-proto', 'data', 'atlas-sync', 'hapa-palmier-pro-video-node.json'),
];

const getHapaMasterBridgeNodeDefinitions = (): HapaMasterNodeDefinition[] => {
  const manifestPath = getHapaMasterBridgeManifestPaths().find(candidate => fs.existsSync(candidate));
  if (!manifestPath) return [];
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
    const nodes: unknown[] = Array.isArray(manifest.nodes) ? manifest.nodes : [manifest.node].filter(Boolean);
    return nodes.map(normalizeHapaMasterBridgeNode).filter((node): node is HapaMasterNodeDefinition => Boolean(node));
  } catch (error) {
    console.warn('[HapaMaster] Could not read bridge node manifest:', error);
    return [];
  }
};

const loadHapaRouteInWindow = async (win: BrowserWindow, route?: string) => {
  const normalized = normalizeHapaRoute(route);
  if (isDev) {
    await win.loadURL(getRendererRouteUrl(normalized));
    return;
  }

  const hash = normalized === '/' ? undefined : normalized.replace(/^\//, '');
  await win.loadFile(path.join(__dirname, '../dist-renderer/index.html'), hash ? { hash } : undefined);
};

const getOverwatchRoot = () => {
  const candidates = [
    process.env.HAPA_OVERWATCH_ROOT,
    path.join(os.homedir(), 'Desktop', '.Overwatch'),
    path.join(process.cwd(), '.Overwatch'),
    path.join(process.cwd(), 'overwatch'),
  ].filter((candidate): candidate is string => typeof candidate === 'string' && candidate.trim().length > 0);

  const found = candidates.find((candidate) => {
    try {
      return fs.existsSync(candidate) && fs.statSync(candidate).isDirectory();
    } catch {
      return false;
    }
  });

  return found || candidates[0] || path.join(os.homedir(), 'Desktop', '.Overwatch');
};

const getAtlasDefaultRoots = () => {
  const roots = [
    path.join(app.getPath('userData'), 'wormhole'),
    path.join(app.getPath('userData'), 'card-images'),
    path.join(app.getPath('userData'), 'card-videos'),
    path.join(process.cwd(), 'docs'),
    path.join(process.cwd(), 'public'),
    path.join(os.homedir(), 'Desktop', 'Hapa_Worldbuilding_Wiki'),
    path.join(os.homedir(), 'Desktop', '.Overwatch'),
  ];

  return roots.filter((root, index, arr) => {
    if (arr.indexOf(root) !== index) return false;
    try {
      return fs.existsSync(root) && fs.statSync(root).isDirectory();
    } catch {
      return false;
    }
  });
};

const ATLAS_CARD_LIBRARY_CHECKPOINT_KEY = 'card_library_reconcile_last_seq';

const waitForNextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

const getAtlasCardCount = (stats: any): number => {
  const rows = Array.isArray(stats?.byKind) ? stats.byKind : [];
  const cardRow = rows.find((row: any) => row?.kind === 'card');
  const count = Number(cardRow?.count);
  return Number.isFinite(count) ? count : 0;
};

const reconcileAtlasCardLibraryInternal = async (options: { limit?: number; full?: boolean } = {}) => {
  const store = await initAtlasStore();
  if (!store || !store.isReady()) {
    return { ok: false, error: 'atlas_not_ready', indexed: 0, totalBlocks: 0 };
  }

  const limit = typeof options.limit === 'number' && options.limit > 0 ? Math.floor(options.limit) : Infinity;
  const len = await getCoreLength(CARD_LIBRARY_CORE_NAME).catch(() => 0);
  const end = typeof len === 'number' ? len : 0;
  const CHUNK_BLOCKS = 500;
  const useCheckpoint = options.full !== true;
  const lastSeqStr = useCheckpoint ? store.getMetaValue(ATLAS_CARD_LIBRARY_CHECKPOINT_KEY) : null;
  const lastSeq = lastSeqStr ? Number.parseInt(lastSeqStr, 10) : 0;
  const start = useCheckpoint && Number.isFinite(lastSeq) && lastSeq > 0 ? Math.min(lastSeq, end) : 0;

  if (useCheckpoint && !lastSeqStr && end > 0) {
    const stats = store.getStats();
    const existingCardCount = getAtlasCardCount(stats);
    if (existingCardCount > 0) {
      store.setMetaValue(ATLAS_CARD_LIBRARY_CHECKPOINT_KEY, String(end));
      return {
        ok: true,
        indexed: 0,
        totalBlocks: 0,
        cardLibraryLength: end,
        checkpoint: end,
        skippedInitialBackfill: true,
        existingCardCount,
      };
    }
  }

  let indexed = 0;
  let totalBlocks = 0;
  let checkpoint = start;

  for (let cursor = start; cursor < end && indexed < limit; cursor += CHUNK_BLOCKS) {
    const chunkEnd = Math.min(end, cursor + CHUNK_BLOCKS);
    const blocks = await readCore(CARD_LIBRARY_CORE_NAME, { start: cursor, end: chunkEnd }).catch(() => []);
    if (!Array.isArray(blocks)) continue;
    totalBlocks += blocks.length;

    store.runInTransaction(() => {
      for (let i = 0; i < blocks.length && indexed < limit; i += 1) {
        checkpoint = cursor + i + 1;
        const raw = blocks[i];
        if (!raw || typeof raw !== 'string') continue;
        let parsed: any = null;
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = null;
        }
        if (!parsed) continue;
        const recordType = typeof parsed.type === 'string' ? parsed.type.trim() : '';
        if (recordType && recordType !== 'card-index') continue;
        if (!recordType && !parsed.cardId && !parsed.coreName) continue;
        store.upsertCardFromIndex(parsed, cursor + i);
        indexed += 1;
      }

      if (useCheckpoint) {
        store.setMetaValue(ATLAS_CARD_LIBRARY_CHECKPOINT_KEY, String(checkpoint));
      }
    });

    await waitForNextTurn();
  }

  return { ok: true, indexed, totalBlocks, cardLibraryLength: end, checkpoint };
};

const getPythonForRepo = (repoPath: string) => {
  const candidates = [
    path.join(repoPath, '.venv', 'bin', 'python'),
    path.join(repoPath, '.venv', 'bin', 'python3'),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || 'python3';
};

const getNpmCommand = () => process.env.npm_execpath || 'npm';

const appendManagedProcessLog = (entry: HapaMasterManagedProcess, chunk: any) => {
  const text = Buffer.isBuffer(chunk) ? chunk.toString('utf-8') : String(chunk || '');
  if (!text.trim()) return;
  entry.logs.push(text.trim().slice(0, 2000));
  if (entry.logs.length > 50) entry.logs.splice(0, entry.logs.length - 50);
};

const isProcessPidAlive = (pid?: number) => {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const isManagedProcessRunning = (entry?: HapaMasterManagedProcess) =>
  !!entry &&
  !!entry.process &&
  !entry.process.killed &&
  entry.process.exitCode === null &&
  isProcessPidAlive(entry.process.pid);

const waitForManagedProcessExit = async (entry: HapaMasterManagedProcess, timeoutMs = 3000) => {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (!isManagedProcessRunning(entry)) return true;
    await sleep(100);
  }
  return !isManagedProcessRunning(entry);
};

const signalManagedProcessGroup = (entry: HapaMasterManagedProcess, signal: NodeJS.Signals) => {
  if (!entry.process.pid) return false;
  try {
    process.kill(-entry.process.pid, signal);
    return true;
  } catch {
    try {
      return entry.process.kill(signal);
    } catch {
      return false;
    }
  }
};

const getHapaMasterNodeDefinitions = (): HapaMasterNodeDefinition[] => {
  const desktopDir = path.join(os.homedir(), 'Desktop');
  const mediaStationDir = path.join(os.homedir(), 'hapa-mlx-station');
  const telemetryDir = path.join(desktopDir, 'hapa-telemetry-node');
  const overcardDir = path.join(desktopDir, 'hapa-overcard');
  const keysDir = path.join(desktopDir, 'hapa-keys-node');
  const openTasksDir = path.join(desktopDir, 'hapa-open-tasks-node');
  const agentRegistryDir = path.join(desktopDir, 'hapa-agent-registry-node');
  const avatarDir = path.join(desktopDir, 'hapa-avatar-node');
  const luminastemDir = path.join(desktopDir, 'hapa-luminastem-station');
  const loreDir = path.join(desktopDir, 'hapa-lore-node');
  const lladaDir = path.join(desktopDir, 'hapa-llada-node');
  const anvilDir = path.join(desktopDir, 'hapa-anvil-node');
  const lanceDir = path.join(desktopDir, 'hapa-lance-node');
  const janusDir = path.join(desktopDir, 'hapa-janus-world-node');
  const cryptoDir = path.join(desktopDir, 'hapa-crypto-node');

  const definitions: HapaMasterNodeDefinition[] = [
    {
      id: 'app-chat',
      label: 'Chat',
      kind: 'app',
      category: 'Core App',
      description: 'Primary Hapa conversation workspace.',
      icon: 'chat',
      route: '/',
    },
    {
      id: 'app-prototypes',
      label: 'Prototypes',
      kind: 'app',
      category: 'Creation',
      description: 'Saved prototypes and generated app surfaces.',
      icon: 'build',
      route: '/prototypes',
    },
    {
      id: 'app-atlas',
      label: 'Hapa Atlas',
      kind: 'app',
      category: 'Operations',
      description: 'Local source-of-truth inventory for cards, assets, documents, and context attributes.',
      icon: 'storage',
      route: '/atlas',
    },
    {
      id: 'app-forge',
      label: "Hapa's Forge",
      kind: 'app',
      category: 'Cards',
      description: 'Card generation and enrichment workspace.',
      icon: 'whatshot',
      route: '/forge',
    },
    {
      id: 'app-thors-hamma',
      label: "Thor's Hamma",
      kind: 'app',
      category: 'Ingest',
      description: 'URL and media intake surface.',
      icon: 'satellite',
      route: '/thors-hamma',
    },
    {
      id: 'app-card-library',
      label: 'Card Library',
      kind: 'app',
      category: 'Cards',
      description: 'Canonical local card library.',
      icon: 'photo-library',
      route: '/cards',
    },
    {
      id: 'app-nexus',
      label: '3D Nexus',
      kind: 'app',
      category: 'Cards',
      description: 'Paged card graph and visual browsing.',
      icon: 'visibility',
      route: '/nexus',
    },
    {
      id: 'app-wormhole',
      label: 'Wormhole',
      kind: 'app',
      category: 'Ingest',
      description: 'Document, audio, and video ingestion pipeline.',
      icon: 'cloud-download',
      route: '/wormhole',
    },
    {
      id: 'app-wiki',
      label: 'Wiki',
      kind: 'app',
      category: 'Knowledge',
      description: 'Worldbuilding wiki and persistence-backed knowledge view.',
      icon: 'library-books',
      route: '/wiki',
    },
    {
      id: 'app-node-flows',
      label: 'Node Flows',
      kind: 'app',
      category: 'Operations',
      description: 'Overwatch flow maps for node and ecosystem wiring.',
      icon: 'device-hub',
      route: '/node-flows',
    },
    {
      id: 'app-pipeline',
      label: 'Hell Week',
      kind: 'app',
      category: 'Creation',
      description: 'Batch card and media generation pipeline.',
      icon: 'satellite',
      route: '/pipeline',
    },
    {
      id: 'app-flow-forger',
      label: 'Flow Forger',
      kind: 'app',
      category: 'Creation',
      description: 'Visual flow creation surface.',
      icon: 'call-split',
      route: '/flow',
    },
    {
      id: 'app-revid-media',
      label: 'Revid Media',
      kind: 'app',
      category: 'Media',
      description: 'Remote media search and download workspace.',
      icon: 'movie',
      route: '/revid-media',
    },
    {
      id: 'app-operator',
      label: 'Operator',
      kind: 'app',
      category: 'Operations',
      description: 'Operator reality panel and system status surface.',
      icon: 'security',
      route: '/operator',
    },
    {
      id: 'local-llama',
      label: 'Local Llama',
      kind: 'service',
      category: 'AI Runtime',
      description: 'Local GGUF text model server managed by Hapa.',
      icon: 'memory',
      route: '/local-llama',
      control: 'llama',
    },
    {
      id: 'local-vision',
      label: 'Local Vision',
      kind: 'service',
      category: 'AI Runtime',
      description: 'Local image model server managed by Hapa.',
      icon: 'visibility',
      route: '/local-vision',
      control: 'vision',
    },
    {
      id: 'hapa-media-node',
      label: 'Hapa Media Node',
      kind: 'service',
      category: 'Media Node',
      description: 'MLX image generation node used by card media queues.',
      icon: 'image',
      baseUrl: getHapaMediaNodeBaseUrl(),
      uiUrl: getHapaMediaNodeBaseUrl(),
      healthPath: '/health',
      repoPath: mediaStationDir,
      control: 'hapa-media',
      configured: isHapaMediaNodeConfigured(),
    },
    {
      id: 'hapa-ltx-node',
      label: 'Hapa LTX Node',
      kind: 'service',
      category: 'Media Node',
      description: 'Local LTX image-loop and video generation node.',
      icon: 'movie',
      baseUrl: getHapaLtxNodeBaseUrl(),
      uiUrl: getHapaLtxNodeBaseUrl(),
      healthPath: '/health',
      repoPath: path.join(desktopDir, 'hapa-ltx-node'),
      control: 'hapa-ltx',
      configured: isHapaLtxNodeConfigured(),
    },
    {
      id: 'hapa-media-hub',
      label: 'Hapa Media Hub',
      kind: 'service',
      category: 'Media Node',
      description: 'Router for multiple local media generation nodes.',
      icon: 'router',
      baseUrl: 'http://127.0.0.1:8726',
      uiUrl: 'http://127.0.0.1:8726',
      healthPath: '/health',
      repoPath: mediaStationDir,
      launch: {
        command: getPythonForRepo(mediaStationDir),
        args: ['-m', 'hapa_media_node', 'hub', '--host', '127.0.0.1', '--port', '8726'],
        cwd: mediaStationDir,
        env: {
          HAPA_MEDIA_HUB_HOST: '127.0.0.1',
          HAPA_MEDIA_HUB_PORT: '8726',
          HAPA_MEDIA_HUB_NODES: JSON.stringify([
            {
              node_id: 'hapa-media-node',
              base_url: getHapaMediaNodeBaseUrl(),
              token: getHapaMediaNodeToken(),
            },
          ]),
        },
        waitHealthMs: 20_000,
      },
    },
    {
      id: 'hapa-telemetry-node',
      label: 'Telemetry Node',
      kind: 'service',
      category: 'Operations',
      description: 'Ecosystem telemetry, status, and node registry service.',
      icon: 'show-chart',
      baseUrl: 'http://127.0.0.1:8730',
      uiUrl: 'http://127.0.0.1:8730',
      healthPath: '/health',
      repoPath: telemetryDir,
      launch: {
        command: getPythonForRepo(telemetryDir),
        args: ['-m', 'hapa_telemetry_node', 'start', '--host', '127.0.0.1', '--port', '8730'],
        cwd: telemetryDir,
      },
    },
    {
      id: 'hapa-overcard',
      label: 'Overcard Host',
      kind: 'service',
      category: 'Shared State',
      description: 'Loopback shared Hand, Placement, Formation, and responsibility state host.',
      icon: 'layers',
      baseUrl: getConfiguredOvercardHostUrl(),
      uiUrl: getConfiguredOvercardHostUrl(),
      healthPath: '/health',
      repoPath: overcardDir,
    },
    {
      id: 'hapa-keys-node',
      label: 'Keys Node',
      kind: 'service',
      category: 'Security',
      description: 'Local key storage and signing helper.',
      icon: 'vpn-key',
      baseUrl: 'http://127.0.0.1:8733',
      uiUrl: 'http://127.0.0.1:8733',
      healthPath: '/health',
      repoPath: keysDir,
      launch: {
        command: getPythonForRepo(keysDir),
        args: ['-m', 'hapa_keys_node', 'start', '--host', '127.0.0.1', '--port', '8733'],
        cwd: keysDir,
      },
    },
    {
      id: 'hapa-open-tasks-node',
      label: 'Open Tasks Node',
      kind: 'service',
      category: 'Operations',
      description: 'Cross-node task board and Overwatch task source.',
      icon: 'assignment',
      baseUrl: 'http://127.0.0.1:8735',
      uiUrl: 'http://127.0.0.1:8735',
      healthPath: '/health',
      repoPath: openTasksDir,
      launch: {
        command: getNpmCommand(),
        args: ['start'],
        cwd: openTasksDir,
        env: { HAPA_OPEN_TASKS_HOST: '127.0.0.1', HAPA_OPEN_TASKS_PORT: '8735' },
      },
    },
    {
      id: 'hapa-agent-registry-node',
      label: 'Agent Registry Node',
      kind: 'service',
      category: 'Operations',
      description: 'Agent and port lease registry for the local Hapa mesh.',
      icon: 'device-hub',
      baseUrl: 'http://127.0.0.1:8737',
      uiUrl: 'http://127.0.0.1:8737',
      healthPath: '/health',
      repoPath: agentRegistryDir,
      launch: {
        command: getNpmCommand(),
        args: ['start'],
        cwd: agentRegistryDir,
        env: { HAPA_AGENT_REGISTRY_HOST: '127.0.0.1', HAPA_AGENT_REGISTRY_PORT: '8737' },
      },
    },
    {
      id: 'hapa-avatar-node',
      label: 'Avatar Node',
      kind: 'service',
      category: 'Identity',
      description: 'Avatar memory and identity node.',
      icon: 'face',
      baseUrl: 'http://127.0.0.1:8732',
      uiUrl: 'http://127.0.0.1:8732',
      healthPath: '/health',
      repoPath: avatarDir,
      launch: {
        command: getPythonForRepo(avatarDir),
        args: ['-m', 'hapa_avatar_node', 'serve'],
        cwd: avatarDir,
        env: { HAPA_AVATAR_NODE_HOST: '127.0.0.1', HAPA_AVATAR_NODE_PORT: '8732' },
      },
    },
    {
      id: 'hapa-luminastem-station',
      label: 'Luminastem Station',
      kind: 'service',
      category: 'Creation',
      description: 'Luminastem generation and station workflow node.',
      icon: 'blur-on',
      baseUrl: 'http://127.0.0.1:8739',
      uiUrl: 'http://127.0.0.1:8739',
      healthPath: '/health',
      repoPath: luminastemDir,
      launch: {
        command: getPythonForRepo(luminastemDir),
        args: ['-m', 'hapa_luminastem_node'],
        cwd: luminastemDir,
        env: { HAPA_LUMINASTEM_NODE_HOST: '127.0.0.1', HAPA_LUMINASTEM_NODE_PORT: '8739' },
      },
    },
    {
      id: 'hapa-lore-node',
      label: 'Lore Node',
      kind: 'service',
      category: 'Knowledge',
      description: 'Lore archive and worldbuilding service.',
      icon: 'library-books',
      baseUrl: 'http://127.0.0.1:8734',
      uiUrl: 'http://127.0.0.1:8734',
      healthPath: '/health',
      repoPath: loreDir,
      launch: {
        command: getPythonForRepo(loreDir),
        args: ['-m', 'hapa_lore_node'],
        cwd: loreDir,
        env: { HAPA_LORE_NODE_HOST: '127.0.0.1', HAPA_LORE_NODE_PORT: '8734' },
      },
    },
    {
      id: 'hapa-llada-node',
      label: 'LLADA Node',
      kind: 'service',
      category: 'AI Runtime',
      description: 'Local LLADA model UI and API node.',
      icon: 'memory',
      baseUrl: 'http://127.0.0.1:8085',
      uiUrl: 'http://127.0.0.1:8085',
      healthPath: '/health',
      repoPath: lladaDir,
      launch: {
        command: getPythonForRepo(lladaDir),
        args: ['-m', 'src.cli', 'serve', '--host', '127.0.0.1', '--port', '8085'],
        cwd: lladaDir,
        env: { PORT: '8085', HAPA_LLADA_NODE_HOST: '127.0.0.1' },
        waitHealthMs: 20_000,
      },
    },
    {
      id: 'hapa-anvil-node',
      label: 'Anvil Node',
      kind: 'service',
      category: 'Creation',
      description: 'Tooling and build helper node.',
      icon: 'build',
      baseUrl: 'http://127.0.0.1:8738',
      uiUrl: 'http://127.0.0.1:8738',
      healthPath: '/health',
      repoPath: anvilDir,
      launch: {
        command: getPythonForRepo(anvilDir),
        args: ['-m', 'hapa_anvil_node', 'start', '--host', '127.0.0.1', '--port', '8738'],
        cwd: anvilDir,
      },
    },
    {
      id: 'hapa-lance-node',
      label: 'Lance Node',
      kind: 'service',
      category: 'Knowledge',
      description: 'Vector/table storage node with local browser UI.',
      icon: 'table-chart',
      baseUrl: 'http://127.0.0.1:8741',
      uiUrl: 'http://127.0.0.1:8741',
      healthPath: '/health',
      repoPath: lanceDir,
      launch: {
        command: getPythonForRepo(lanceDir),
        args: ['-m', 'hapa_lance_node', 'start'],
        cwd: lanceDir,
        env: { HAPA_LANCE_HOST: '127.0.0.1', HAPA_LANCE_PORT: '8741' },
      },
    },
    {
      id: 'hapa-janus-world-node',
      label: 'Janus World Node',
      kind: 'service',
      category: 'Knowledge',
      description: 'Local world truth kernel with event-sourced SQLite state.',
      icon: 'public',
      baseUrl: 'http://127.0.0.1:8742',
      uiUrl: 'http://127.0.0.1:8742',
      healthPath: '/health',
      repoPath: janusDir,
      launch: {
        command: getPythonForRepo(janusDir),
        args: ['-m', 'hapa_janus_world_node', 'start', '--host', '127.0.0.1', '--port', '8742'],
        cwd: janusDir,
      },
    },
    {
      id: 'hapa-crypto-node',
      label: 'Crypto Node',
      kind: 'service',
      category: 'Security',
      description: 'Local crypto, identity, and signing service.',
      icon: 'enhanced-encryption',
      baseUrl: 'http://127.0.0.1:8736',
      uiUrl: 'http://127.0.0.1:8736',
      healthPath: '/health',
      repoPath: cryptoDir,
      launch: {
        command: path.join(cryptoDir, '.build', 'debug', 'hapa-crypto-node'),
        args: ['serve', '--port', '8736', '--cwd', cryptoDir],
        cwd: cryptoDir,
      },
    },
  ];

  for (const bridgeDefinition of getHapaMasterBridgeNodeDefinitions()) {
    const existingIndex = definitions.findIndex(definition => definition.id === bridgeDefinition.id);
    if (existingIndex >= 0) {
      definitions[existingIndex] = { ...definitions[existingIndex], ...bridgeDefinition };
    } else {
      definitions.push(bridgeDefinition);
    }
  }

  return definitions.map(withHapaMasterNodeIcon);
};

const trimSlash = (value: string) => value.replace(/\/+$/, '');

const parseMaybeJson = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 1000);
  }
};

const probeHapaHttpHealth = async (baseUrl?: string, healthPath = '/health') => {
  if (!baseUrl) return null;
  const url = `${trimSlash(baseUrl)}${healthPath.startsWith('/') ? healthPath : `/${healthPath}`}`;
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 900);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { accept: 'application/json, text/plain;q=0.8, */*;q=0.5' },
    });
    const text = await response.text().catch(() => '');
    const body = text ? parseMaybeJson(text) : null;
    return {
      ok: response.ok,
      alive: response.status < 500,
      statusCode: response.status,
      durationMs: Date.now() - startedAt,
      url,
      body,
    };
  } catch (error: any) {
    return {
      ok: false,
      alive: false,
      durationMs: Date.now() - startedAt,
      url,
      error: error?.name === 'AbortError' ? 'timeout' : error?.message || String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
};

const statRepoExists = (repoPath?: string) => {
  if (!repoPath) return undefined;
  try {
    return fs.existsSync(repoPath);
  } catch {
    return false;
  }
};

const waitForHapaMasterHealth = async (definition: HapaMasterNodeDefinition, timeoutMs: number) => {
  const startedAt = Date.now();
  let lastHealth: any = null;
  while (Date.now() - startedAt < timeoutMs) {
    lastHealth = await probeHapaHttpHealth(definition.baseUrl, definition.healthPath);
    if (lastHealth?.ok || lastHealth?.alive) return lastHealth;
    await sleep(500);
  }
  return lastHealth;
};

const startHapaMasterLaunchDefinition = async (definition: HapaMasterNodeDefinition) => {
  const launch = definition.launch;
  if (!launch) {
    throw new Error(`${definition.label} does not have a launch command configured.`);
  }

  if (!fs.existsSync(launch.cwd)) {
    throw new Error(`Launch directory is missing: ${launch.cwd}`);
  }

  if (path.isAbsolute(launch.command) && !fs.existsSync(launch.command)) {
    throw new Error(`Launch command is missing: ${launch.command}`);
  }

  const existing = hapaMasterManagedProcesses.get(definition.id);
  if (isManagedProcessRunning(existing)) {
    return {
      running: true,
      pid: existing?.process.pid,
      message: `${definition.label} is already managed by the master dashboard.`,
    };
  }

  const healthBefore = await probeHapaHttpHealth(definition.baseUrl, definition.healthPath);
  if (healthBefore?.ok || healthBefore?.alive) {
    return {
      running: true,
      unmanaged: true,
      health: healthBefore,
      message: `${definition.label} is already responding.`,
    };
  }

  const commandLine = [launch.command, ...launch.args].join(' ');
  const child = spawn(launch.command, launch.args, {
    cwd: launch.cwd,
    env: {
      ...process.env,
      ...(launch.env || {}),
      PYTHONUNBUFFERED: '1',
    },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const entry: HapaMasterManagedProcess = {
    process: child,
    startedAt: new Date().toISOString(),
    command: commandLine,
    logs: [],
  };
  hapaMasterManagedProcesses.set(definition.id, entry);

  if (child.stdout) {
    child.stdout.on('data', (chunk) => {
      appendManagedProcessLog(entry, chunk);
      console.log(`[HapaMaster:${definition.id}] ${Buffer.isBuffer(chunk) ? chunk.toString('utf-8').trim() : String(chunk).trim()}`);
    });
  }
  if (child.stderr) {
    child.stderr.on('data', (chunk) => {
      appendManagedProcessLog(entry, chunk);
      console.error(`[HapaMaster:${definition.id}:err] ${Buffer.isBuffer(chunk) ? chunk.toString('utf-8').trim() : String(chunk).trim()}`);
    });
  }

  child.on('exit', (code, signal) => {
    entry.lastError =
      code && code !== 0
        ? `${definition.label} exited with code ${code}${signal ? ` (${signal})` : ''}`
        : entry.lastError;
  });

  child.on('error', (err) => {
    entry.lastError = err.message;
  });

  const health = await waitForHapaMasterHealth(definition, launch.waitHealthMs || 12_000);
  const running = Boolean(health?.ok || health?.alive);
  if (!running && child.exitCode !== null) {
    throw new Error(entry.lastError || `${definition.label} exited before becoming healthy.`);
  }

  return {
    running,
    pid: child.pid,
    command: commandLine,
    health,
    logs: entry.logs.slice(-10),
    message: running
      ? `${definition.label} is responding.`
      : `${definition.label} was launched, but health did not become ready yet.`,
  };
};

const stopHapaMasterLaunchDefinition = async (definition: HapaMasterNodeDefinition) => {
  const entry = hapaMasterManagedProcesses.get(definition.id);
  if (!isManagedProcessRunning(entry)) {
    return {
      running: Boolean((await probeHapaHttpHealth(definition.baseUrl, definition.healthPath))?.alive),
      unmanaged: true,
      message: `${definition.label} is not managed by this dashboard session.`,
    };
  }

  if (!entry) {
    return {
      running: Boolean((await probeHapaHttpHealth(definition.baseUrl, definition.healthPath))?.alive),
      unmanaged: true,
      message: `${definition.label} is not managed by this dashboard session.`,
    };
  }

  signalManagedProcessGroup(entry, 'SIGTERM');
  const exited = await waitForManagedProcessExit(entry, 3000);
  if (!exited) {
    signalManagedProcessGroup(entry, 'SIGKILL');
    await waitForManagedProcessExit(entry, 1200);
  }

  const health = await probeHapaHttpHealth(definition.baseUrl, definition.healthPath);
  const stillRunning = isManagedProcessRunning(entry) || Boolean(health?.alive);
  if (!stillRunning) {
    hapaMasterManagedProcesses.delete(definition.id);
  }

  return {
    running: stillRunning,
    pid: entry?.process.pid,
    message: stillRunning ? `${definition.label} stop signal sent.` : `${definition.label} stopped.`,
  };
};

const getHapaMasterControlledStatus = async (definition: HapaMasterNodeDefinition) => {
  if (definition.control === 'llama') {
    const settings = getLlamaSettingsInternal();
    const status = getLlamaStatusInternal();
    const baseUrl = `http://127.0.0.1:${status.port || settings.port || 8080}`;
    return {
      ...definition,
      baseUrl,
      uiUrl: baseUrl,
      status: status.running ? 'running' : 'offline',
      configured: Boolean(settings.serverPath && settings.defaultModel),
      health: {
        ok: status.running,
        alive: status.running,
        body: status,
        error: status.lastError,
      },
      process: status.pid ? { pid: status.pid } : undefined,
      capabilities: {
        canStart: true,
        canStop: true,
        canRestart: true,
        canSpawn: true,
        canOpen: true,
      },
    };
  }

  if (definition.control === 'vision') {
    const settings = getLocalVisionSettingsInternal();
    const status = getLocalVisionStatusInternal();
    const baseUrl = `http://127.0.0.1:${status.port || settings.port || 11435}`;
    return {
      ...definition,
      baseUrl,
      uiUrl: baseUrl,
      status: status.running ? 'running' : 'offline',
      configured: Boolean(settings.pythonPath),
      health: {
        ok: status.running,
        alive: status.running,
        body: status,
        error: status.lastError,
      },
      process: status.pid ? { pid: status.pid } : undefined,
      capabilities: {
        canStart: true,
        canStop: true,
        canRestart: true,
        canSpawn: true,
        canOpen: true,
      },
    };
  }

  if (definition.control === 'hapa-media') {
    const healthy = await checkHapaMediaNodeHealth();
    const proc = getHapaMediaNodeProcess();
    const managedRunning = !!proc && !proc.killed && proc.exitCode === null;
    const lastErr = getHapaMediaNodeLastError();
    return {
      ...definition,
      status: healthy ? 'running' : lastErr ? 'error' : 'offline',
      configured: isHapaMediaNodeConfigured(),
      health: {
        ok: healthy,
        alive: healthy,
        url: `${trimSlash(definition.baseUrl || '')}/health`,
        error: healthy ? undefined : lastErr,
      },
      process: managedRunning && proc?.pid ? { pid: proc.pid } : undefined,
      capabilities: {
        canStart: true,
        canStop: managedRunning,
        canRestart: true,
        canSpawn: true,
        canOpen: true,
      },
    };
  }

  if (definition.control === 'hapa-ltx') {
    const healthy = await checkHapaLtxNodeHealth();
    const proc = getHapaLtxNodeProcess();
    const managedRunning = !!proc && !proc.killed && proc.exitCode === null;
    const lastErr = getHapaLtxNodeLastError();
    return {
      ...definition,
      status: healthy ? 'running' : lastErr ? 'error' : 'offline',
      configured: isHapaLtxNodeConfigured(),
      health: {
        ok: healthy,
        alive: healthy,
        url: `${trimSlash(definition.baseUrl || '')}/health`,
        error: healthy ? undefined : lastErr,
      },
      process: managedRunning && proc?.pid ? { pid: proc.pid } : undefined,
      capabilities: {
        canStart: true,
        canStop: managedRunning,
        canRestart: true,
        canSpawn: true,
        canOpen: true,
      },
    };
  }

  return null;
};

const buildHapaMasterNodeSnapshot = async (definition: HapaMasterNodeDefinition) => {
  const controlled = await getHapaMasterControlledStatus(definition);
  if (controlled) {
    return {
      ...controlled,
      repoExists: statRepoExists(definition.repoPath),
      embedUrl: definition.route ? getRendererRouteUrl(definition.route) : definition.uiUrl,
      webviewPreloadPath: getHapaWebviewPreloadUrl(),
      updatedAt: new Date().toISOString(),
    };
  }

  if (definition.kind === 'app') {
    return {
      ...definition,
      status: 'running' as HapaMasterNodeStatus,
      configured: true,
      health: {
        ok: true,
        alive: true,
        body: { route: normalizeHapaRoute(definition.route) },
      },
      capabilities: {
        canStart: false,
        canStop: false,
        canRestart: false,
        canSpawn: true,
        canOpen: true,
      },
      repoExists: statRepoExists(definition.repoPath),
      embedUrl: getRendererRouteUrl(definition.route),
      webviewPreloadPath: getHapaWebviewPreloadUrl(),
      updatedAt: new Date().toISOString(),
    };
  }

  if (definition.kind === 'workspace') {
    const repoExists = statRepoExists(definition.repoPath);
    return {
      ...definition,
      status: repoExists ? 'running' as HapaMasterNodeStatus : 'offline' as HapaMasterNodeStatus,
      configured: definition.configured ?? repoExists,
      health: {
        ok: repoExists,
        alive: repoExists,
        body: {
          repoPath: definition.repoPath,
          protocol: definition.protocol,
          board: definition.board,
        },
      },
      capabilities: {
        canStart: false,
        canStop: false,
        canRestart: false,
        canSpawn: Boolean(definition.uiUrl || definition.baseUrl || definition.route),
        canOpen: Boolean(definition.repoPath || definition.uiUrl || definition.baseUrl || definition.route),
      },
      repoExists,
      embedUrl: definition.uiUrl || definition.baseUrl,
      webviewPreloadPath: getHapaWebviewPreloadUrl(),
      updatedAt: new Date().toISOString(),
    };
  }

  const health = await probeHapaHttpHealth(definition.baseUrl, definition.healthPath);
  let managed = hapaMasterManagedProcesses.get(definition.id);
  let managedRunning = isManagedProcessRunning(managed);
  if (managed && !managedRunning && !(health?.ok || health?.alive)) {
    hapaMasterManagedProcesses.delete(definition.id);
    managed = undefined;
    managedRunning = false;
  }
  const status: HapaMasterNodeStatus =
    health?.ok || health?.alive ? 'running' : managedRunning ? 'unknown' : health?.error ? 'offline' : 'unknown';
  return {
    ...definition,
    status,
    configured: definition.configured ?? true,
    health,
    process: managed
      ? {
          pid: managed.process.pid,
          managed: managedRunning,
          startedAt: managed.startedAt,
          command: managed.command,
          lastError: managed.lastError,
          logs: managed.logs.slice(-5),
        }
      : undefined,
    capabilities: {
      canStart: Boolean(definition.launch),
      canStop: managedRunning,
      canRestart: Boolean(definition.launch),
      canSpawn: Boolean(definition.uiUrl || definition.baseUrl),
      canOpen: Boolean(definition.uiUrl || definition.baseUrl || definition.route),
    },
    repoExists: statRepoExists(definition.repoPath),
    embedUrl: definition.uiUrl || definition.baseUrl,
    webviewPreloadPath: getHapaWebviewPreloadUrl(),
    updatedAt: new Date().toISOString(),
  };
};

const buildHapaMasterTelemetryInternal = async () => {
  const persistence = getPersistence();
  const p2pStats = await getP2PStats().catch(() => null);
  const persistenceStats =
    persistence && persistence.isReady()
      ? await persistence.getStats().catch(() => null)
      : null;
  const [cardCount, wikiEntryCount] = await Promise.all([
    getCoreLength(CARD_LIBRARY_CORE_NAME).catch(() => 0),
    getCoreLength(WIKI_CORE_NAME).catch(() => 0),
  ]);

  return {
    storageDir: getStorageDir(),
    cwd: process.cwd(),
    memory: process.memoryUsage(),
    windows: BrowserWindow.getAllWindows().filter((win) => !win.isDestroyed()).length,
    cardCount,
    wikiEntryCount,
    p2p: p2pStats,
    persistence: persistenceStats,
  };
};

const buildHapaMasterSnapshot = async () => {
  const definitions = getHapaMasterNodeDefinitions();
  const nodes = await Promise.all(definitions.map((definition) => buildHapaMasterNodeSnapshot(definition)));
  const telemetry = await buildHapaMasterTelemetryInternal().catch((error: any) => ({
    error: error?.message || String(error),
  }));

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    app: {
      isDev,
      rendererBaseUrl: isDev ? getRendererDevBaseUrl() : pathToFileURL(path.join(__dirname, '../dist-renderer/index.html')).toString(),
      preloadPath: getHapaWebviewPreloadUrl(),
      userDataPath: app.getPath('userData'),
      appPath: app.getAppPath(),
    },
    summary: {
      total: nodes.length,
      running: nodes.filter((node: any) => node.status === 'running').length,
      offline: nodes.filter((node: any) => node.status === 'offline').length,
      errors: nodes.filter((node: any) => node.status === 'error').length,
      apps: nodes.filter((node: any) => node.kind === 'app').length,
      services: nodes.filter((node: any) => node.kind === 'service').length,
    },
    nodes,
    telemetry,
  };
};

const findHapaMasterNodeDefinition = (id: string) => {
  const normalized = String(id || '').trim();
  return getHapaMasterNodeDefinitions().find((definition) => definition.id === normalized);
};

const spawnHapaMasterSubAppWindow = async (definition: HapaMasterNodeDefinition, options: { test?: boolean } = {}) => {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 980,
    minHeight: 680,
    icon: getAppIconPath(),
    title: `Hapa - ${definition.label}`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      webviewTag: true,
    },
    autoHideMenuBar: true,
    show: options.test ? false : true,
    backgroundColor: '#050914',
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  const loadTarget = async () => {
    if (definition.route) {
      await loadHapaRouteInWindow(win, definition.route);
      return { ok: true, route: definition.route };
    }
    const url = definition.uiUrl || definition.baseUrl;
    if (!url) throw new Error(`No route or URL is configured for ${definition.label}.`);
    await win.loadURL(url);
    return { ok: true, url };
  };

  let load: any = null;
  if (options.test) {
    load = await Promise.race([
      loadTarget().catch((error: any) => ({ ok: false, error: error?.message || String(error) })),
      sleep(2500).then(() => ({ ok: false, error: 'load_timeout' })),
    ]);
    try {
      if (!win.isDestroyed()) win.close();
    } catch {
      // ignore
    }
  } else {
    load = await loadTarget();
  }

  return {
    ok: true,
    windowId: win.id,
    test: options.test === true,
    load,
    target: {
      id: definition.id,
      label: definition.label,
      route: definition.route,
      url: definition.uiUrl || definition.baseUrl,
    },
  };
};

const controlHapaMasterNode = async (definition: HapaMasterNodeDefinition, action: HapaMasterControlAction) => {
  if (!definition.control && definition.launch) {
    if (action === 'stop') {
      return stopHapaMasterLaunchDefinition(definition);
    }
    if (action === 'restart') {
      await stopHapaMasterLaunchDefinition(definition);
      await sleep(500);
    }
    return startHapaMasterLaunchDefinition(definition);
  }

  if (!definition.control) {
    throw new Error(`${definition.label} does not expose start/stop controls yet.`);
  }

  if (definition.control === 'llama') {
    if (action === 'start') return startLlamaServerInternal();
    if (action === 'stop') return stopLlamaServerInternal();
    stopLlamaServerInternal();
    return startLlamaServerInternal();
  }

  if (definition.control === 'vision') {
    if (action === 'start') return startVisionServerInternal();
    if (action === 'stop') return stopVisionServerInternal();
    stopVisionServerInternal();
    return startVisionServerInternal();
  }

  if (definition.control === 'hapa-media') {
    if (action === 'stop') {
      const proc = getHapaMediaNodeProcess();
      if (proc && !proc.killed && proc.exitCode === null) {
        proc.kill();
        setHapaMediaNodeProcess(null);
        return { running: false };
      }
      return { running: await checkHapaMediaNodeHealth(), unmanaged: true };
    }

    if (action === 'restart') {
      const proc = getHapaMediaNodeProcess();
      if (proc && !proc.killed && proc.exitCode === null) {
        proc.kill();
        setHapaMediaNodeProcess(null);
        await sleep(500);
      }
    }

    await ensureHapaMediaNodeRunning();
    return { running: await checkHapaMediaNodeHealth() };
  }

  if (definition.control === 'hapa-ltx') {
    if (action === 'stop') {
      const proc = getHapaLtxNodeProcess();
      if (proc && !proc.killed && proc.exitCode === null) {
        proc.kill();
        // Since get/set getters are not direct setter for proc, let's call the imported setter or stop method
        await stopHapaLtxNode();
        return { running: false };
      }
      return { running: await checkHapaLtxNodeHealth(), unmanaged: true };
    }

    if (action === 'restart') {
      const proc = getHapaLtxNodeProcess();
      if (proc && !proc.killed && proc.exitCode === null) {
        proc.kill();
        await stopHapaLtxNode();
        await sleep(500);
      }
    }

    await ensureHapaLtxNodeRunning();
    return { running: await checkHapaLtxNodeHealth() };
  }

  throw new Error(`Unsupported control kind: ${definition.control}`);
};

const HF_MODELS_API_BASE = 'https://huggingface.co/api/models';

interface HfGGUFSearchResult {
  repoId: string;
  description?: string;
  downloads?: number;
  likes?: number;
  tags?: string[];
  ggufFiles: string[];
  recommendedFile?: string;
  architecture?: string;
  contextLength?: number;
  license?: string;
}

const pickRecommendedGGUFFile = (files: string[]): string | undefined => {
  if (!files || files.length === 0) return undefined;
  const preferences = [
    'Q4_K_M',
    'Q4_0',
    'Q5_K_M',
    'Q5_0',
    'Q6_K',
    'Q8_0',
    'Q3_K_M',
    'Q3_K_S',
  ];
  const upperFiles = files.map((f) => f.toUpperCase());
  for (const pref of preferences) {
    const idx = upperFiles.findIndex((name) => name.includes(pref));
    if (idx >= 0) {
      return files[idx];
    }
  }
  return files[0];
};

const searchHfGGUFModelsInternal = async (
  query: string,
): Promise<HfGGUFSearchResult[]> => {
  const trimmed = (query || '').trim();
  if (!trimmed) {
    return [];
  }

  const searchUrl =
    `${HF_MODELS_API_BASE}?search=` + encodeURIComponent(trimmed) + '&limit=20';

  try {
    const response = await fetch(searchUrl);
    const data = await response.json();

    if (!Array.isArray(data)) {
      console.error('Unexpected Hugging Face search response shape:', data);
      return [];
    }

    const limited = data.slice(0, 8);
    const results: HfGGUFSearchResult[] = [];

    for (const item of limited) {
      const repoId =
        (item && typeof item.id === 'string' && (item.id as string)) ||
        (item && typeof item.modelId === 'string' && (item.modelId as string));
      if (!repoId) continue;

      try {
        const detailResponse = await fetch(`${HF_MODELS_API_BASE}/${repoId}`);
        const detail = await detailResponse.json();

        const siblings = Array.isArray((detail as any).siblings)
          ? ((detail as any).siblings as any[])
          : [];
        const ggufFiles = siblings
          .map((s: any) =>
            s && typeof s.rfilename === 'string' ? (s.rfilename as string) : '',
          )
          .filter((name: string) => name.toLowerCase().endsWith('.gguf'));

        if (!ggufFiles.length) {
          continue;
        }

        const recommendedFile = pickRecommendedGGUFFile(ggufFiles);

        const ggufMeta = (detail as any)?.gguf || {};
        const contextLength =
          typeof ggufMeta.context_length === 'number'
            ? (ggufMeta.context_length as number)
            : undefined;
        const architecture =
          typeof ggufMeta.architecture === 'string'
            ? (ggufMeta.architecture as string)
            : undefined;

        const cardData = (detail as any)?.cardData || {};
        let license: string | undefined;
        if (typeof cardData.license_name === 'string') {
          license = cardData.license_name as string;
        } else if (typeof cardData.license === 'string') {
          license = cardData.license as string;
        }

        results.push({
          repoId,
          description:
            (detail as any)?.cardData?.model_name ||
            (detail as any)?.cardData?.base_model ||
            (detail as any)?.pipeline_tag ||
            '',
          downloads:
            typeof (detail as any)?.downloads === 'number'
              ? ((detail as any).downloads as number)
              : typeof (item as any).downloads === 'number'
                ? ((item as any).downloads as number)
                : undefined,
          likes:
            typeof (detail as any)?.likes === 'number'
              ? ((detail as any).likes as number)
              : typeof (item as any).likes === 'number'
                ? ((item as any).likes as number)
                : undefined,
          tags:
            (Array.isArray((detail as any)?.tags) &&
              ((detail as any).tags as string[])) ||
            (Array.isArray((item as any).tags) &&
              ((item as any).tags as string[])) ||
            [],
          ggufFiles,
          recommendedFile,
          architecture,
          contextLength,
          license,
        });
      } catch (error) {
        console.error('Failed to fetch Hugging Face model details for repo', repoId, error);
      }
    }

    return results;
  } catch (error) {
    console.error('Hugging Face GGUF search failed:', error);
    return [];
  }
};

const broadcastChatStream = (
  provider: 'gemini' | 'openai' | 'llama',
  delta: string,
  done?: boolean,
  model?: string,
) => {
  const [win] = BrowserWindow.getAllWindows();
  if (!win) return;
  if (!delta && !done) return;
  win.webContents.send('chat-stream', { provider, delta, done: !!done, model });
};

interface OpenAIAudioSession {
  id: string;
  createdAt: string;
  fullText: string;
}

const openAIAudioSessions = new Map<string, OpenAIAudioSession>();

const broadcastAudioTranscript = (
  sessionId: string,
  delta: string,
  fullText: string,
) => {
  const [win] = BrowserWindow.getAllWindows();
  if (!win) return;
  if (!delta && !fullText) return;
  win.webContents.send('audio-transcript-stream', {
    sessionId,
    delta,
    fullText,
  });
};

const getAdminSettings = (): AdminSettings => {
  const stored = (store.get(ADMIN_SETTINGS_KEY, {}) as Partial<AdminSettings>) || {};
  const audioMode: AudioMode = stored.audioMode === 'realtime' ? 'realtime' : 'transcribe';
  return {
    audioMode,
    imageGenSettings: stored.imageGenSettings,
    pipelineSettings: (store.get('pipelineSettings', stored.pipelineSettings || {}) as PipelineSettings) || stored.pipelineSettings,
  };
};

const saveAdminSettings = (settings: Partial<AdminSettings>) => {
  const existing = getAdminSettings();
  const merged = { ...existing, ...settings };
  store.set(ADMIN_SETTINGS_KEY, merged);
  if (settings.pipelineSettings) {
    const currentPipeline = (store.get('pipelineSettings', {}) as any) || {};
    store.set('pipelineSettings', { ...currentPipeline, ...settings.pipelineSettings });
  }
};

const OPENAI_CHAT_ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const OPENAI_TRANSCRIPT_ENDPOINT = 'https://api.openai.com/v1/audio/transcriptions';
const OPENAI_IMAGES_ENDPOINT = 'https://api.openai.com/v1/images/generations';
const OPENAI_VIDEOS_ENDPOINT = 'https://api.openai.com/v1/videos';

const getOpenAIApiKeyInternal = (): string | undefined => {
  const fromEnv = process.env.OPENAI_API_KEY || process.env.HAPA_OPENAI_API_KEY;
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
  const direct = store.get('openaiKey') as string | undefined;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const settingsObj = (store.get('settings') as any) || {};
  const nested = settingsObj.openaiKey;
  return typeof nested === 'string' && nested.trim() ? nested.trim() : undefined;
};

const getXaiApiKeyInternal = (): string | undefined => {
  const fromEnv = process.env.XAI_API_KEY || process.env.HAPA_XAI_API_KEY || process.env.GROK_API_KEY;
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
  const direct = store.get('xaiKey') as string | undefined;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const settingsObj = (store.get('settings') as any) || {};
  const nested = settingsObj.xaiKey || settingsObj.grokKey;
  return typeof nested === 'string' && nested.trim() ? nested.trim() : undefined;
};

const getOpenRouterApiKeyInternal = (): string | undefined => {
  const fromEnv = process.env.OPENROUTER_API_KEY || process.env.HAPA_OPENROUTER_API_KEY;
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim();
  const direct = store.get('openrouterKey') as string | undefined;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const settingsObj = (store.get('settings') as any) || {};
  const nested = settingsObj.openrouterKey;
  return typeof nested === 'string' && nested.trim() ? nested.trim() : undefined;
};

const REVID_API_BASE = 'https://www.revid.ai/api/public/v2';
const REVID_MEDIA_BASE = 'https://revid.ai/api/public';

type RevidMediaType = 'video' | 'image' | 'audio' | 'unknown';

interface RevidMediaItemInternal {
  id: string;
  mid: string;
  uid?: string;
  prompt?: string;
  mediaUrl: string;
  imagePreview?: string;
  fileType?: string;
  type: RevidMediaType;
  orientation?: string;
  raw?: any;
}

const callRevidApi = async (
  endpoint: string,
  method: 'GET' | 'POST',
  body?: any,
): Promise<any> => {
  const apiKey = store.get('revidKey') as string | undefined;
  if (!apiKey) {
    throw new Error('Revid API Key not found. Please configure it in Settings.');
  }

  const url = `${REVID_API_BASE}${endpoint}`;
  const options: any = {
    method,
    headers: {
      key: apiKey,
    },
  };

  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);
  let data: any = null;
  try {
    data = await response.json();
  } catch {
    // ignore JSON parse errors
  }

  if (!response.ok) {
    console.error('Revid API error for', endpoint, data);
    const message =
      (data && (data.error?.message || data.message)) ||
      `Revid API request failed (${response.status})`;
    throw new Error(message);
  }

  return data;
};

const normalizeRevidMediaType = (
  rawType?: string,
  fileType?: string,
): RevidMediaType => {
  const lowerRaw = (rawType || '').toLowerCase();
  const lowerFile = (fileType || '').toLowerCase();

  if (lowerRaw === 'video') return 'video';
  if (lowerRaw === 'image') return 'image';
  if (lowerRaw === 'audio') return 'audio';

  if (lowerFile.startsWith('video/')) return 'video';
  if (lowerFile.startsWith('image/')) return 'image';
  if (lowerFile.startsWith('audio/')) return 'audio';

  return 'unknown';
};

const normalizeRevidMediaItem = (raw: any): RevidMediaItemInternal | null => {
  if (!raw || typeof raw !== 'object') return null;

  const idValue =
    (typeof raw.id === 'string' && raw.id) ||
    (typeof raw.mid === 'string' && raw.mid) ||
    '';
  const midValue =
    (typeof raw.mid === 'string' && raw.mid) ||
    (typeof raw.id === 'string' && raw.id) ||
    '';
  const mediaUrl = typeof raw.mediaUrl === 'string' ? raw.mediaUrl : '';

  if (!idValue || !midValue || !mediaUrl) {
    return null;
  }

  const fileType = typeof raw.fileType === 'string' ? raw.fileType : undefined;
  const type = normalizeRevidMediaType(raw.type, fileType);

  return {
    id: String(idValue),
    mid: String(midValue),
    uid: typeof raw.uid === 'string' ? raw.uid : undefined,
    prompt: typeof raw.prompt === 'string' ? raw.prompt : undefined,
    mediaUrl,
    imagePreview:
      typeof raw.imagePreview === 'string' ? raw.imagePreview : undefined,
    fileType,
    type,
    orientation:
      typeof raw.orientation === 'string' ? raw.orientation : undefined,
    raw,
  };
};

const callRevidMediaApi = async (pathWithQuery: string): Promise<any> => {
  const apiKey = store.get('revidKey') as string | undefined;
  if (!apiKey) {
    throw new Error('Revid API Key not found. Please configure it in Settings.');
  }

  const url = `${REVID_MEDIA_BASE}${pathWithQuery}`;
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      key: apiKey,
    },
  });

  let data: any = null;
  try {
    data = await response.json();
  } catch {
    // ignore JSON parse errors
  }

  if (!response.ok) {
    console.error('Revid media API error for', pathWithQuery, data);
    const message =
      (data && (data.error?.message || data.message)) ||
      `Revid media request failed (${response.status})`;
    throw new Error(message);
  }

  return data;
};

const downloadRevidMediaInternal = async (params: {
  mediaUrl: string;
  id: string;
  type?: string;
  fileType?: string;
}): Promise<{
  localPath: string;
  fileName: string;
  mimeType: string;
  size: number;
}> => {
  const { mediaUrl, id, type, fileType } = params;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(mediaUrl);
  } catch {
    throw new Error('Invalid Revid media URL.');
  }

  const lowerType = (type || '').toLowerCase();
  const lowerFileType = (fileType || '').toLowerCase();

  let category: 'video' | 'image' | 'audio' | 'other' = 'other';
  if (lowerType === 'video' || lowerFileType.startsWith('video/')) {
    category = 'video';
  } else if (lowerType === 'image' || lowerFileType.startsWith('image/')) {
    category = 'image';
  } else if (lowerType === 'audio' || lowerFileType.startsWith('audio/')) {
    category = 'audio';
  }

  const extFromType = lowerFileType.includes('/')
    ? lowerFileType.split('/')[1]
    : '';
  const extFromPath = path.extname(parsedUrl.pathname).replace(/^\./, '');
  const extension = extFromType || extFromPath || 'bin';

  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `${safeId}.${extension}`;

  const baseDir = path.join(app.getPath('userData'), 'revid-media');
  const destDir =
    category === 'other'
      ? baseDir
      : path.join(baseDir, category === 'video' ? 'video' : category === 'image' ? 'image' : 'audio');

  await fs.promises.mkdir(destDir, { recursive: true });

  const destPath = path.join(destDir, fileName);

  try {
    const existingStat = await fs.promises.stat(destPath);
    return {
      localPath: destPath,
      fileName,
      mimeType: fileType || '',
      size: existingStat.size,
    };
  } catch {
    // file does not exist; proceed to download
  }

  const client = parsedUrl.protocol === 'http:' ? http : https;

  const size = await new Promise<number>((resolve, reject) => {
    const request = client.get(parsedUrl, (response) => {
      if (response.statusCode && response.statusCode >= 400) {
        reject(new Error(`Download failed with status ${response.statusCode}`));
        response.resume();
        return;
      }

      const fileStream = fs.createWriteStream(destPath);
      let bytes = 0;

      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
      });

      response.pipe(fileStream);

      fileStream.on('finish', () => {
        fileStream.close(() => resolve(bytes));
      });

      fileStream.on('error', (err) => {
        fileStream.close(() => reject(err));
      });
    });

    request.on('error', (err) => {
      reject(err);
    });
  });

  return {
    localPath: destPath,
    fileName,
    mimeType: fileType || '',
    size,
  };
};

// Base endpoint for a local llama.cpp server exposing an OpenAI-compatible API.
// You can override this with the LLAMA_CHAT_ENDPOINT environment variable.
const LLAMA_CHAT_ENDPOINT =
  process.env.LLAMA_CHAT_ENDPOINT || 'http://127.0.0.1:8080/v1/chat/completions';

const getLlamaModelsEndpoint = (): string => {
  try {
    const url = new URL(LLAMA_CHAT_ENDPOINT);
    return `${url.protocol}//${url.host}/v1/models`;
  } catch {
    return 'http://127.0.0.1:8080/v1/models';
  }
};

const listDefaultOpenAIModels = () => {
  return [
    { name: 'gpt-5.5', displayName: 'GPT-5.5', description: 'Flagship model for complex reasoning and professional work' },
    { name: 'gpt-5.5-pro', displayName: 'GPT-5.5 Pro', description: 'Higher-compute GPT-5.5 model for the toughest tasks' },
    { name: 'gpt-5.4', displayName: 'GPT-5.4', description: 'Affordable frontier model for coding and professional work' },
    { name: 'gpt-5.4-mini', displayName: 'GPT-5.4 Mini', description: 'Lower-latency GPT-5.4-class model' },
  ];
};

const fetchOpenAIModels = async (apiKey: string) => {
  try {
    const response = await fetch('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('OpenAI models API error:', data);
      return listDefaultOpenAIModels();
    }

    if (!data || !Array.isArray(data.data)) {
      console.error('Unexpected OpenAI models response shape:', data);
      return listDefaultOpenAIModels();
    }

    const ids = (data.data as any[])
      .map((m) => (m && typeof m.id === 'string' ? (m.id as string) : ''))
      .filter((id) => {
        if (!id) return false;
        const lower = id.toLowerCase();

        if (
          lower.includes('embedding') ||
          lower.includes('whisper') ||
          lower.includes('audio') ||
          lower.includes('tts')
        ) {
          return false;
        }

        return lower.startsWith('gpt-') || lower.startsWith('o');
      });

    const uniqueSorted = Array.from(new Set(ids)).sort();

    if (uniqueSorted.length === 0) {
      return listDefaultOpenAIModels();
    }

    return uniqueSorted.map((id) => ({
      name: id,
      displayName: id,
      description: '',
    }));
  } catch (error) {
    console.error('Error fetching OpenAI models from API:', error);
    return listDefaultOpenAIModels();
  }
};

const extractOpenAIStreamText = (json: any): string => {
  try {
    const choice = json?.choices?.[0];
    const delta = choice?.delta;
    if (!delta) return '';

    const content = (delta as any).content;

    // Legacy models: content is a simple string
    if (typeof content === 'string') {
      return content;
    }

    // Newer models: content is an array of parts
    if (Array.isArray(content)) {
      const pieces: string[] = [];
      for (const part of content) {
        if (!part) continue;
        if (typeof part === 'string') {
          pieces.push(part);
          continue;
        }
        if (typeof part.text === 'string') {
          pieces.push(part.text as string);
          continue;
        }
        if (typeof (part as any).output_text === 'string') {
          pieces.push((part as any).output_text as string);
          continue;
        }
      }
      return pieces.join('');
    }

    // Some models may expose text directly on delta
    if (typeof (delta as any).output_text === 'string') {
      return (delta as any).output_text as string;
    }

    return '';
  } catch (error) {
    console.error('Failed to extract text from OpenAI stream delta:', error, json);
    return '';
  }
};

const transcribeAudioWithOpenAI = async (
  base64: string,
  mimeType: string,
  apiKey: string,
): Promise<string> => {
  const buffer = Buffer.from(base64, 'base64');
  const blob = new Blob([buffer], { type: mimeType || 'audio/wav' });
  const formData = new FormData();
  const extension = mimeType.split('/')[1] || 'wav';
  formData.append('file', blob, `audio.${extension}`);
  formData.append('model', 'whisper-1');

  const response = await fetch(OPENAI_TRANSCRIPT_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData as any,
  });

  const data = await response.json();

  if (!response.ok) {
    console.error('OpenAI transcription error:', data);
    throw new Error(data.error?.message || 'Failed to transcribe audio');
  }

  return (data.text as string) || '';
};

const DEFAULT_GEMINI_MODEL = 'gemini-3-pro-preview';

const resolveGeminiModelName = (modelName?: string): string => {
  const trimmed = (modelName || '').toString().trim();
  if (!trimmed || trimmed === 'gemini-pro') {
    return DEFAULT_GEMINI_MODEL;
  }
  return trimmed;
};

const summarizeTextWithGemini = async (
  text: string,
  modelName?: string,
): Promise<{ short: string; medium: string; outline: string[]; model: string; prompt: string }> => {
  const apiKey = store.get('geminiKey') as string | undefined;
  if (!apiKey) {
    throw new Error('Gemini API Key not found. Please configure it in Settings.');
  }

  const resolvedModel = resolveGeminiModelName(modelName);
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: resolvedModel });

  const trimmed = text.length > 16000 ? text.slice(0, 16000) : text;
  const prompt =
    'Summarize the following content in 1-3 short paragraphs. Focus on the main ideas and important details. ' +
    'Return a clear, readable summary in plain text.\n\n' +
    trimmed;

  const result = await model.generateContent([{ text: prompt } as any]);
  const response = await result.response;
  const summaryText = ((response as any).text?.() as string) || '';
  const medium = (summaryText || '').trim();

  if (!medium) {
    return {
      short: '',
      medium: '',
      outline: [],
      model: resolvedModel,
      prompt,
    };
  }

  const sentencePieces = medium.split(/(?<=[\.\!\?])\s+|\n+/).filter((p: string) => p.trim().length > 0);
  const shortRaw = sentencePieces.slice(0, 3).join(' ');
  const short = shortRaw.length > 400 ? shortRaw.slice(0, 397) + '…' : shortRaw;

  const outlineLines = medium
    .split(/\n+/)
    .map((line: string) => line.trim())
    .filter((line: string) => line.length > 0)
    .slice(0, 10);

  const outline = outlineLines.length > 0 ? outlineLines : [medium.slice(0, 200)];

  return {
    short,
    medium,
    outline,
    model: resolvedModel,
    prompt,
  };
};

// Multimodal analysis: Analyze image with Gemini Vision
interface VisualAnalysisResult {
  description: string;
  colors: string[];
  themes: string[];
  mood: string;
  people?: string;
  textContent?: string;
  technicalStyle: string;
  short: string;
  medium: string;
  model: string;
  prompt: string;
}

const analyzeImageWithGemini = async (
  imagePath: string,
  comprehensiveContext?: string,
  modelName?: string,
): Promise<VisualAnalysisResult> => {
  const opId = `img-analyze-${Date.now()}`;
  startOperation(opId, 'analyzeImage');

  const apiKey = store.get('geminiKey') as string | undefined;
  if (!apiKey) {
    endOperation(opId);
    throw new Error('Gemini API Key not found. Please configure it in Settings.');
  }

  // Use a multimodal-capable model, preferring 2.5 flash for speed
  const resolvedModel = resolveGeminiModelName(modelName) || 'gemini-2.5-flash';
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: resolvedModel });

  // Read and encode image - use let so we can null after use
  let imageBuffer: Buffer | null = await fs.promises.readFile(imagePath);
  const fileSizeMB = imageBuffer.length / (1024 * 1024);
  console.log('[VisualAnalysis] Image size:', fileSizeMB.toFixed(2), 'MB');

  let base64Image: string | null = imageBuffer.toString('base64');
  imageBuffer = null; // Release buffer immediately after encoding

  // Detect MIME type from extension
  const ext = path.extname(imagePath).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
  };
  const mimeType = mimeMap[ext] || 'image/png';

  // Build context-aware prompt
  let contextSection = '';
  if (comprehensiveContext && comprehensiveContext.trim()) {
    const trimmedContext = comprehensiveContext.length > 16000 ? comprehensiveContext.slice(0, 16000) : comprehensiveContext;
    contextSection = `\n\nCONTEXT DOCUMENT (attached scroll):\n${trimmedContext}\n\nAlso analyze how this visual relates to the context document above.`;
  }

  const prompt = `Analyze this image and provide a structured analysis in the following JSON format:
{
  "description": "A detailed description of what is shown - scene, subjects, composition, action",
  "colors": ["color1", "color2", "color3"],
  "themes": ["theme1", "theme2"],
  "mood": "The overall mood or atmosphere",
  "people": "Description of any people/characters if present, or null if none",
  "textContent": "Any visible text, titles, or labels, or null if none",
  "technicalStyle": "Art style/technique (photo, illustration, 3D render, pixel art, etc.)",
  "summary": "A 2-3 sentence summary capturing the essence of this image"
}
${contextSection}

Return ONLY valid JSON, no markdown code blocks.`;

  console.log('[VisualAnalysis] Analyzing image:', imagePath);

  const result = await model.generateContent([
    { text: prompt },
    {
      inlineData: {
        mimeType,
        data: base64Image,
      },
    },
  ]);

  // Release base64 after API call
  base64Image = null;
  hintGC();

  const response = await result.response;
  const rawText = ((response as any).text?.() as string) || '';

  // Parse JSON response
  let parsed: any = {};
  try {
    // Clean up potential markdown code blocks
    const cleaned = rawText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    parsed = JSON.parse(cleaned);
  } catch (parseErr) {
    console.error('[VisualAnalysis] Failed to parse JSON response:', parseErr);
    // Fallback: use raw text as description
    parsed = {
      description: rawText.slice(0, 2000),
      colors: [],
      themes: [],
      mood: 'unknown',
      technicalStyle: 'unknown',
      summary: rawText.slice(0, 400),
    };
  }

  const description = parsed.description || '';
  const summary = parsed.summary || description.slice(0, 400);
  const shortSummary = summary.split(/[.!?]/).slice(0, 2).join('. ').trim() || summary.slice(0, 200);

  endOperation(opId);

  return {
    description,
    colors: Array.isArray(parsed.colors) ? parsed.colors : [],
    themes: Array.isArray(parsed.themes) ? parsed.themes : [],
    mood: parsed.mood || 'unknown',
    people: parsed.people || undefined,
    textContent: parsed.textContent || undefined,
    technicalStyle: parsed.technicalStyle || 'unknown',
    short: shortSummary,
    medium: summary,
    model: resolvedModel,
    prompt,
  };
};

// Multimodal analysis: Analyze video with Gemini
const analyzeVideoWithGemini = async (
  videoPath: string,
  comprehensiveContext?: string,
  modelName?: string,
): Promise<VisualAnalysisResult> => {
  const opId = `vid-analyze-${Date.now()}`;
  startOperation(opId, 'analyzeVideo');

  const apiKey = store.get('geminiKey') as string | undefined;
  if (!apiKey) {
    endOperation(opId);
    throw new Error('Gemini API Key not found. Please configure it in Settings.');
  }

  // Check file size - Gemini inline limit is ~20MB for videos
  const stats = await fs.promises.stat(videoPath);
  const fileSizeMB = stats.size / (1024 * 1024);

  if (fileSizeMB > 20) {
    endOperation(opId);
    throw new Error(`Video file is ${fileSizeMB.toFixed(1)}MB. Maximum supported size for inline analysis is 20MB. Please use a shorter/smaller video.`);
  }

  const resolvedModel = resolveGeminiModelName(modelName) || 'gemini-2.5-flash';
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: resolvedModel });

  // Read and encode video - use let so we can null after use
  let videoBuffer: Buffer | null = await fs.promises.readFile(videoPath);
  console.log('[VideoAnalysis] Video size:', fileSizeMB.toFixed(2), 'MB');

  let base64Video: string | null = videoBuffer.toString('base64');
  videoBuffer = null; // Release buffer immediately after encoding

  // Detect MIME type from extension
  const ext = path.extname(videoPath).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.mpeg': 'video/mpeg',
    '.mov': 'video/quicktime',
    '.avi': 'video/x-msvideo',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.wmv': 'video/x-ms-wmv',
  };
  const mimeType = mimeMap[ext] || 'video/mp4';

  // Build context-aware prompt
  let contextSection = '';
  if (comprehensiveContext && comprehensiveContext.trim()) {
    const trimmedContext = comprehensiveContext.length > 16000 ? comprehensiveContext.slice(0, 16000) : comprehensiveContext;
    contextSection = `\n\nCONTEXT DOCUMENT (attached scroll):\n${trimmedContext}\n\nAlso analyze how this video relates to the context document above.`;
  }

  const prompt = `Analyze this video (both visuals and any audio) and provide a structured analysis in the following JSON format:
{
  "description": "A detailed description of what happens in the video - scenes, subjects, action, narrative",
  "colors": ["color1", "color2", "color3"],
  "themes": ["theme1", "theme2"],
  "mood": "The overall mood or atmosphere",
  "people": "Description of any people/characters if present, or null if none",
  "textContent": "Any visible text, speech, or dialogue, or null if none",
  "technicalStyle": "Video style (live action, animation, screen recording, etc.)",
  "summary": "A 2-4 sentence summary capturing the essence of this video"
}
${contextSection}

Return ONLY valid JSON, no markdown code blocks.`;

  console.log('[VideoAnalysis] Analyzing video:', videoPath, `(${fileSizeMB.toFixed(1)}MB)`);

  const result = await model.generateContent([
    { text: prompt },
    {
      inlineData: {
        mimeType,
        data: base64Video,
      },
    },
  ]);

  // Release base64 after API call
  base64Video = null;
  hintGC();

  const response = await result.response;
  const rawText = ((response as any).text?.() as string) || '';

  // Parse JSON response
  let parsed: any = {};
  try {
    const cleaned = rawText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    parsed = JSON.parse(cleaned);
  } catch (parseErr) {
    console.error('[VideoAnalysis] Failed to parse JSON response:', parseErr);
    parsed = {
      description: rawText.slice(0, 2000),
      colors: [],
      themes: [],
      mood: 'unknown',
      technicalStyle: 'unknown',
      summary: rawText.slice(0, 400),
    };
  }

  const description = parsed.description || '';
  const summary = parsed.summary || description.slice(0, 400);
  const shortSummary = summary.split(/[.!?]/).slice(0, 2).join('. ').trim() || summary.slice(0, 200);

  endOperation(opId);

  return {
    description,
    colors: Array.isArray(parsed.colors) ? parsed.colors : [],
    themes: Array.isArray(parsed.themes) ? parsed.themes : [],
    mood: parsed.mood || 'unknown',
    people: parsed.people || undefined,
    textContent: parsed.textContent || undefined,
    technicalStyle: parsed.technicalStyle || 'unknown',
    short: shortSummary,
    medium: summary,
    model: resolvedModel,
    prompt,
  };
};

// Helper: Get scroll text from attached scroll cards
const getScrollContextForCard = async (cardRecord: any): Promise<string> => {
  if (!cardRecord.scrolls || !Array.isArray(cardRecord.scrolls) || cardRecord.scrolls.length === 0) {
    return '';
  }

  const scrollTexts: string[] = [];

  for (const scroll of cardRecord.scrolls) {
    if (!scroll.cardId || !scroll.includeInSummarization) continue;

    try {
      const scrollRecords = await readCore(scroll.cardId);
      if (!Array.isArray(scrollRecords) || scrollRecords.length === 0) continue;

      // Find the card record in the scroll's Hypercore
      let scrollCardRecord: any = null;
      for (let i = scrollRecords.length - 1; i >= 0; i--) {
        const raw = scrollRecords[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.type === 'card' || parsed.mediaKind)) {
            scrollCardRecord = parsed;
            break;
          }
        } catch { /* ignore */ }
      }

      if (!scrollCardRecord) continue;

      // Get text content from scroll card
      const scrollMediaType = scrollCardRecord.mediaType || '';
      const scrollIngest = scrollCardRecord.wormhole?.ingest;
      const scrollOriginalPath = scrollIngest?.originalPath;

      if (scrollOriginalPath && (scrollMediaType === 'text' || scrollMediaType === 'markdown')) {
        try {
          const scrollText = await fs.promises.readFile(scrollOriginalPath, 'utf-8');
          if (scrollText.trim()) {
            const label = scroll.label || scrollCardRecord.title || scroll.cardId;
            scrollTexts.push(`--- ${label} ---\n${scrollText.trim()}`);
          }
        } catch { /* ignore read errors */ }
      }
    } catch (err) {
      console.warn('[Scroll] Failed to read scroll card:', scroll.cardId, err);
    }
  }

  if (scrollTexts.length === 0) return '';

  // Combine and cap at 32KB
  const combined = scrollTexts.join('\n\n');
  return combined.length > 32000 ? combined.slice(0, 32000) + '\n[...truncated]' : combined;
};

// Helper: Build comprehensive context for LLM analysis
// Includes: scroll text, existing summaries, image prompts, video prompts, derivatives info
const buildComprehensiveContext = async (cardRecord: any, cardId: string): Promise<string> => {
  const contextParts: string[] = [];

  // 1. Scroll context
  const scrollText = await getScrollContextForCard(cardRecord);
  if (scrollText) {
    contextParts.push(`=== ATTACHED SCROLLS ===\n${scrollText}`);
  }

  // 2. Existing summaries (from previous runs)
  if (cardRecord.summaries && Array.isArray(cardRecord.summaries)) {
    const latestSummary = cardRecord.summaries.find((s: any) => s.kind === 'medium' || s.kind === 'visual-analysis');
    if (latestSummary && latestSummary.text) {
      contextParts.push(`=== EXISTING SUMMARY ===\n${latestSummary.text}`);
    }
    // Include visual analysis details if present
    const visualAnalysis = cardRecord.summaries.find((s: any) => s.kind === 'visual-analysis');
    if (visualAnalysis) {
      const details: string[] = [];
      if (visualAnalysis.description) details.push(`Description: ${visualAnalysis.description}`);
      if (visualAnalysis.colors?.length) details.push(`Colors: ${visualAnalysis.colors.join(', ')}`);
      if (visualAnalysis.themes?.length) details.push(`Themes: ${visualAnalysis.themes.join(', ')}`);
      if (visualAnalysis.mood) details.push(`Mood: ${visualAnalysis.mood}`);
      if (visualAnalysis.people) details.push(`People: ${visualAnalysis.people}`);
      if (visualAnalysis.textContent) details.push(`Visible Text: ${visualAnalysis.textContent}`);
      if (visualAnalysis.technicalStyle) details.push(`Style: ${visualAnalysis.technicalStyle}`);
      if (details.length > 0) {
        contextParts.push(`=== VISUAL ANALYSIS ===\n${details.join('\n')}`);
      }
    }
  }

  // 3. Image generation prompts (from card or derived images)
  if (cardRecord.imagePrompt) {
    contextParts.push(`=== IMAGE GENERATION PROMPT ===\n${cardRecord.imagePrompt}`);
  }
  if (cardRecord.prompt) {
    contextParts.push(`=== GENERATION PROMPT ===\n${cardRecord.prompt}`);
  }

  // 4. Video generation prompts
  if (cardRecord.videoPrompt) {
    contextParts.push(`=== VIDEO GENERATION PROMPT ===\n${cardRecord.videoPrompt}`);
  }

  // 5. Check for children/derivatives and include their prompts
  if (cardRecord.children && Array.isArray(cardRecord.children)) {
    for (const child of cardRecord.children) {
      if (!child.cardId) continue;
      try {
        const childRecords = await readCore(child.cardId);
        if (!Array.isArray(childRecords) || childRecords.length === 0) continue;

        for (let i = childRecords.length - 1; i >= 0; i--) {
          const raw = childRecords[i];
          if (!raw || typeof raw !== 'string') continue;
          try {
            const childData = JSON.parse(raw);
            if (childData) {
              if (childData.imagePrompt) {
                contextParts.push(`=== DERIVED IMAGE PROMPT (${child.type || 'image'}) ===\n${childData.imagePrompt}`);
              }
              if (childData.videoPrompt || childData.prompt) {
                contextParts.push(`=== DERIVED VIDEO PROMPT (${child.type || 'video'}) ===\n${childData.videoPrompt || childData.prompt}`);
              }
              break; // Only need latest record from child
            }
          } catch { /* ignore */ }
        }
      } catch { /* ignore */ }
    }
  }

  // 6. Title and metadata
  if (cardRecord.title || cardRecord.name) {
    contextParts.push(`=== CARD TITLE ===\n${cardRecord.title || cardRecord.name}`);
  }

  if (contextParts.length === 0) return '';

  const combined = contextParts.join('\n\n');
  // Cap at 48KB to leave room for the main content
  return combined.length > 48000 ? combined.slice(0, 48000) + '\n[...context truncated]' : combined;
};

const extractKeyTermsWithGemini = async (
  text: string,
  modelName?: string,
): Promise<{ terms: { term: string; type?: string; confidence?: number }[]; model: string; prompt: string }> => {
  const apiKey = store.get('geminiKey') as string | undefined;
  if (!apiKey) {
    throw new Error('Gemini API Key not found. Please configure it in Settings.');
  }

  const resolvedModel = resolveGeminiModelName(modelName);
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: resolvedModel });

  const trimmed = text.length > 16000 ? text.slice(0, 16000) : text;
  const prompt =
    'Extract up to 30 key entities, concepts, or topics from the following content. ' +
    'Return them as a plain text list, one item per line. ' +
    'Optionally include a short type in parentheses, e.g. "Hapa AI (project)".\n\n' +
    trimmed;

  const result = await model.generateContent([{ text: prompt } as any]);
  const response = await result.response;
  const raw = (((response as any).text?.() as string) || '').trim();

  if (!raw) {
    return { terms: [], model: resolvedModel, prompt };
  }

  const lines = raw
    .split(/\r?\n+/)
    .map((line: string) => line.replace(/^[-*\d\.\)\s]+/, '').trim())
    .filter((line: string) => line.length > 0);

  const terms = lines.slice(0, 30).map((line: string) => {
    let term = line;
    let type: string | undefined;

    const match = line.match(/^(.*?)[\s]*\(([^)]+)\)[\s]*$/);
    if (match) {
      term = match[1].trim();
      type = match[2].trim();
    }

    return { term, type } as { term: string; type?: string; confidence?: number };
  });

  return { terms, model: resolvedModel, prompt };
};

const getAppIconPath = () => {
  const base = isDev ? '../public' : '../dist-renderer';
  return path.join(__dirname, base, 'Paramation_Logo.png');
};

const toFileUrl = (p: string) => {
  const normalized = String(p || '').replace(/\\/g, '/');
  return `file:///${encodeURI(normalized)}`;
};

const getDefaultImageGenSettingsInternal = (): ImageGenSettings => {
  const adminSettings = getAdminSettings();
  return adminSettings.imageGenSettings || {
    defaultImageModel: 'gemini-2.0-flash-exp',
    defaultPromptLLM: 'gemini-2.5-flash',
  };
};

const buildImageGenerationContextSummaryInternal = (
  cardContext: GenerateImageCardContextInput,
): string => {
  const contentParts: string[] = [];

  if (cardContext.name && cardContext.name !== 'Untitled') {
    contentParts.push(`Title: ${cardContext.name}`);
  }

  if (cardContext.text) {
    const truncatedText =
      cardContext.text.length > 2000
        ? `${cardContext.text.substring(0, 2000)}...`
        : cardContext.text;
    contentParts.push(`Content/Request:\n${truncatedText}`);
  }

  if (cardContext.messageContent) {
    contentParts.push(`Message: ${cardContext.messageContent}`);
  }

  if (cardContext.tags && cardContext.tags.length > 0) {
    contentParts.push(`Key Terms/Tags: ${cardContext.tags.slice(0, 30).join(', ')}`);
  }

  return contentParts.length > 0
    ? contentParts.join('\n\n')
    : `Card Type: ${cardContext.mediaKind || 'document'}\nTitle: ${cardContext.name || 'Untitled'}`;
};

const craftLocalImagePromptInternal = (payload: GenerateImageForCardPayload): string => {
  const { cardContext, seriesContext } = payload;
  const imageNumber = seriesContext?.imageNumber || 1;
  const name = cardContext.name && cardContext.name !== 'Untitled' ? cardContext.name : 'Hapa archive card';
  const tagsStr = Array.isArray(cardContext.tags) && cardContext.tags.length > 0
    ? ` featuring elements of ${cardContext.tags.slice(0, 5).join(', ')}`
    : '';
  const seriesNote = imageNumber > 1
    ? `, continuing the visual sequence from image ${imageNumber - 1}`
    : '';

  // Enforce Flux 2 Klein Linear Hierarchy: Subject -> Environment -> Style -> Technical
  // Avoid vague quality words like "high-quality", "premium", "highly detailed", "4k". Keep under 100 words.
  const subject = `A symbolic representation of "${name}"${tagsStr}${seriesNote}`;
  const environment = `set inside a clean cybernetic archival data grid with faint digital light networks`;
  const style = `styled as modern editorial concept art with vector graphic design elements, soft dark-mode gradient backdrop, and glowing amber accent lines`;
  const technical = `clean flat-style illustration, centered isometric view, high-contrast silhouette, sharp focus`;

  return [subject, environment, style, technical].join(', ').slice(0, 600);
};

const craftImagePromptInternal = async (
  payload: GenerateImageForCardPayload,
  apiKey: string | undefined,
  imageGenSettings: ImageGenSettings,
  generationTemplate?: GenerationTemplate,
): Promise<string> => {
  const renderedTemplate = generationTemplate?.promptTemplate
    ? renderGenerationPromptTemplate(generationTemplate.promptTemplate, {
        cardName: payload.cardContext.name || 'Untitled',
        mediaType: payload.cardContext.mediaKind || 'card',
        tags: payload.cardContext.tags?.join(', ') || '',
        tagsClause: payload.cardContext.tags?.length
          ? ` featuring elements of ${payload.cardContext.tags.slice(0, 5).join(', ')}`
          : '',
        context: buildImageGenerationContextSummaryInternal(payload.cardContext),
        imageNumber: payload.seriesContext?.imageNumber || 1,
        previousPrompt: payload.seriesContext?.previousPrompt || 'none',
        seriesNote: (payload.seriesContext?.imageNumber || 1) > 1
          ? `, continuing the visual sequence from image ${(payload.seriesContext?.imageNumber || 1) - 1}`
          : '',
      })
    : '';

  if (renderedTemplate && generationTemplate?.promptStage !== 'prompt-authoring') return renderedTemplate;

  if (payload.provider === 'hapa-ltx' || payload.provider === 'hapa-media' || payload.provider === 'openai-image') {
    return craftLocalImagePromptInternal(payload);
  }

  const { cardContext, seriesContext } = payload;
  const imageNumber = seriesContext?.imageNumber || 1;
  const isSeriesContinuation = imageNumber > 1 && !!seriesContext?.previousPrompt;
  const contextSummary = buildImageGenerationContextSummaryInternal(cardContext);

  const promptCraftingRequest = renderedTemplate || (isSeriesContinuation && seriesContext?.previousPrompt
    ? `
You are crafting image #${imageNumber} in a visual series representing this content.

PREVIOUS IMAGE (#${imageNumber - 1}) was created with this prompt:
"${seriesContext.previousPrompt}"

Now create a NEW, DIFFERENT prompt for image #${imageNumber} that:
1. Continues the visual narrative/theme established in the series
2. Explores a DIFFERENT aspect, angle, or perspective of the content
3. Maintains stylistic consistency with the previous image(s)
4. Adds new visual elements while honoring the series aesthetic
5. Output ONLY the new image prompt, no explanations

Document/Card Context (for reference):
${contextSummary}
${cardContext.image ? '(REFER TO ATTACHED IMAGE FOR CHARACTER/VISUAL CONTEXT)' : ''}

Create prompt for image #${imageNumber} in the series:`
    : `
You are an expert at crafting image generation prompts for Flux 2 Klein. Given context about a data card/document, create a clear, evocative prompt.

Rules:
1. Output ONLY the image prompt, no explanations or preamble.
2. Structure the prompt linearly: [Subject] -> [Environment] -> [Style] -> [Technical Details].
3. Keep the prompt concise, strictly under 100 words.
4. Avoid vague quality buzzwords (e.g., do NOT use "highly detailed", "photorealistic", "hyperrealistic", "4k", "beautiful").
5. Focus on concrete, specific visual nouns and descriptions.
6. Use natural language emphasis (e.g., "prominently featuring [subject]", "with particular attention to [detail]") instead of weighting syntax.
7. If the content is abstract or technical, represent it metaphorically or symbolically as a premium sci-fi/technological worldbuilding artifact.
8. If the card contains text, place it in double quotes (e.g. text "DATA").
9. If an image is provided, USE IT as the primary visual reference for the character/object.

Document/Card Context:
${contextSummary}
${cardContext.image ? '(REFER TO ATTACHED IMAGE FOR CHARACTER/VISUAL CONTEXT)' : ''}

Create a structured Flux 2 Klein prompt representing this content:`);

  let craftedPrompt = '';

  if (isAimlApiConfigured()) {
    console.log('[ImageGen] Using AIMLAPI.com for prompt crafting');
    try {
      const aimlClient = new AimlApiClient();
      const result = await aimlClient.chatCompletion(
        [{ role: 'user', content: promptCraftingRequest }],
        AIMLAPI_MODEL_MAP['fast-llm'],
        { temperature: 0.7, max_tokens: 500 },
      );
      craftedPrompt = result.content.trim();
    } catch (e: any) {
      console.error('[ImageGen] AIMLAPI Prompt Crafting failed:', e.message);
    }
  }

  if (!craftedPrompt && isVertexAIConfigured()) {
    console.log('[ImageGen] Using Vertex AI for prompt crafting');
    try {
      const vertexClient = getVertexAIClient();
      const result = await vertexClient.generateContent(promptCraftingRequest, 'fast-llm');
      craftedPrompt = result.text.trim();
    } catch (e: any) {
      console.error('[ImageGen] Vertex AI Prompt Crafting failed:', e.message);
    }
  }

  if (!craftedPrompt && apiKey) {
    console.log('[ImageGen] Using Google AI Studio for prompt crafting');
    const genAI = new GoogleGenerativeAI(apiKey);
    const promptModel = genAI.getGenerativeModel({ model: imageGenSettings.defaultPromptLLM });

    try {
      const promptParts: any[] = [promptCraftingRequest];
      if (cardContext.image) {
        promptParts.push({
          inlineData: {
            mimeType: cardContext.mimeType || 'image/png',
            data: cardContext.image,
          },
        });
      }

      const result = await promptModel.generateContent(promptParts);
      const response = await result.response;
      craftedPrompt = response.text().trim();
    } catch (e: any) {
      console.error('[ImageGen] AI Studio Prompt Crafting failed:', e.message);
    }
  }

  if (!craftedPrompt) {
    throw new Error('Failed to craft image prompt - all providers failed');
  }

  return craftedPrompt;
};

const normalizeImageMimeTypeInternal = (mimeType: string | null | undefined): string => {
  const normalized = String(mimeType || '').trim().toLowerCase();
  return normalized.startsWith('image/') ? normalized : 'image/png';
};

const getImageExtensionForMimeTypeInternal = (mimeType: string): string => {
  const normalized = normalizeImageMimeTypeInternal(mimeType);
  if (normalized === 'image/jpeg') return 'jpg';
  if (normalized === 'image/webp') return 'webp';
  if (normalized === 'image/gif') return 'gif';
  return normalized.split('/')[1] || 'png';
};

const generateWithHapaMediaInternal = async (
  craftedPrompt: string,
  model = 'flux2-klein-9b',
): Promise<{ imageBuffer: Buffer; mimeType: string }> => {
  await ensureHapaMediaNodeRunning();
  const baseUrl = getHapaMediaNodeBaseUrl();
  const token = getHapaMediaNodeToken();

  const payload: HapaMediaImageGenerationRequest = {
    mode: 'txt2img',
    prompt: craftedPrompt,
    model,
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
    timeoutMs: 5 * 60_000,
    pollIntervalMs: 750,
  });
  const download = await hapaMediaNodeDownloadAsset(assetId, {
    baseUrl,
    token,
    timeoutMs: 60_000,
  });

  return {
    imageBuffer: download.buffer,
    mimeType: normalizeImageMimeTypeInternal(download.contentType),
  };
};

const getDefaultOpenAIImageModelInternal = (): string => {
  try {
    const pipelineSettings = (store.get('pipelineSettings', {}) as any) || {};
    if (typeof pipelineSettings.openAIImageModel === 'string' && pipelineSettings.openAIImageModel.trim()) {
      return pipelineSettings.openAIImageModel.trim();
    }
  } catch {
    // ignore
  }
  return 'gpt-image-2';
};

const generateWithOpenAIImageInternal = async (
  craftedPrompt: string,
  requestedModel?: string,
): Promise<{ imageBuffer: Buffer; mimeType: string; model: string }> => {
  const apiKey = getOpenAIApiKeyInternal();
  if (!apiKey) {
    throw new Error('OpenAI API Key not found. Please configure it in Settings.');
  }

  const model = requestedModel?.trim() || getDefaultOpenAIImageModelInternal();
  const response = await fetch(OPENAI_IMAGES_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      prompt: craftedPrompt,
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

  return {
    imageBuffer: Buffer.from(base64, 'base64'),
    mimeType: 'image/png',
    model,
  };
};

const getQueueCostTelemetryInternal = (provider: string): Pick<QueueOutputTelemetryInternal, 'costUsd' | 'costCurrency' | 'costNote'> => {
  if (provider === 'hapa-ltx' || provider === 'local-vision' || provider === 'hapa-media') {
    return {
      costUsd: 0,
      costCurrency: 'USD',
      costNote: provider === 'hapa-media' ? 'Local Hapa media node; no external API charge recorded.' : 'Local generation; no external API charge recorded.',
    };
  }

  return {
    costCurrency: 'USD',
    costNote: 'Paid provider request; exact usage cost was not returned by the provider response.',
  };
};

const withQueueTimingInternal = (
  provider: string,
  modelPath: string,
  startedAt: string,
  startedMs: number,
  costOverride?: Partial<Pick<QueueOutputTelemetryInternal, 'costUsd' | 'costCurrency' | 'costNote'>>,
): QueueOutputTelemetryInternal => {
  const telemetry: QueueOutputTelemetryInternal = {
    provider,
    modelPath,
    durationMs: Date.now() - startedMs,
    startedAt,
    completedAt: new Date().toISOString(),
    ...getQueueCostTelemetryInternal(provider),
  };
  if (costOverride) {
    if (typeof costOverride.costUsd === 'number') telemetry.costUsd = costOverride.costUsd;
    if (typeof costOverride.costCurrency === 'string') telemetry.costCurrency = costOverride.costCurrency;
    if (typeof costOverride.costNote === 'string') telemetry.costNote = costOverride.costNote;
  }
  return telemetry;
};

const saveGeneratedCardImageInternal = async (
  imageBuffer: Buffer,
  mimeType: string,
): Promise<string> => {
  const userDataDir = app.getPath('userData');
  const imagesDir = path.join(userDataDir, 'wormhole', 'card-images');
  await fs.promises.mkdir(imagesDir, { recursive: true });

  const fileName = `card-${Date.now()}.${getImageExtensionForMimeTypeInternal(mimeType)}`;
  const filePath = path.join(imagesDir, fileName);
  await fs.promises.writeFile(filePath, imageBuffer);
  console.log('[ImageGen] Saved image to:', filePath);
  return filePath;
};

const saveHapaLtxGeneratedImageInternal = async (
  job: { id: string },
): Promise<string> => {
  const userDataDir = app.getPath('userData');
  const imagesDir = path.join(userDataDir, 'wormhole', 'card-images');
  await fs.promises.mkdir(imagesDir, { recursive: true });

  const filePath = path.join(imagesDir, `card-${Date.now()}.png`);
  await copyHapaLtxJobArtifact(job as any, filePath, 'image');
  console.log('[ImageGen] Saved Hapa LTX image to:', filePath);
  return filePath;
};

const generateImageForCardInternal = async (
  payload: GenerateImageForCardPayload,
): Promise<GenerateImageForCardResult> => {
  const workflow = payload.workflow || 'cms';
  const explicitProviderTemplate = payload.provider && !payload.templateId
    ? getGenerationTemplateSettings().templates.find((item) => item.mediaType === 'image' && item.node === payload.provider)
    : undefined;
  const generationTemplate = explicitProviderTemplate || resolveGenerationTemplate(workflow, 'image', payload.templateId);
  const templateProvider = generationTemplate.node as CardImageProvider;
  const provider = payload.provider || (['hapa-ltx', 'openai-image', 'gemini', 'local-vision', 'hapa-media'].includes(templateProvider)
    ? templateProvider
    : 'hapa-media');
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const opId = `img-gen-${Date.now()}`;
  startOperation(opId, 'generateImage');
  logMemory('ImageGen Start');

  const apiKey = store.get('geminiKey') as string | undefined;
  if (!apiKey && provider === 'gemini') {
    endOperation(opId);
    throw new Error('Gemini API Key not found. Please configure it in Settings.');
  }

  const imageGenSettings = getDefaultImageGenSettingsInternal();
  const imageNumber = payload.seriesContext?.imageNumber || 1;
  const isSeriesContinuation = imageNumber > 1 && !!payload.seriesContext?.previousPrompt;

  console.log('[ImageGen] Starting image generation for card:', payload.cardContext.name);
  console.log('[ImageGen] Provider:', provider);
  console.log('[ImageGen] Image #', imageNumber, isSeriesContinuation ? '(series continuation)' : '(first image)');
  console.log('[ImageGen] Using LLM:', imageGenSettings.defaultPromptLLM);
  if (payload.cardContext.image) console.log('[ImageGen] Including Input Image for Multimodal Context');

  try {
    const promptAuthoringTemplate = isSeriesContinuation
      && generationTemplate.promptStage === 'prompt-authoring'
      && !payload.templateId
      ? resolveGenerationTemplate('cms', 'image', 'cms-image-series-continuation')
      : generationTemplate;
    const craftedPrompt = await craftImagePromptInternal(
      { ...payload, provider },
      apiKey,
      imageGenSettings,
      promptAuthoringTemplate,
    );
    console.log('[ImageGen] Crafted prompt:', craftedPrompt.substring(0, 200) + '...');

    let imageBuffer: Buffer | null = null;
    let mimeType = 'image/png';
    let generatedFilePath: string | null = null;
    let modelPath = generationTemplate.model || imageGenSettings.defaultImageModel;

    if (provider === 'hapa-ltx') {
      console.log('[ImageGen] Routing to Hapa LTX Node (ERNIE Image Turbo)');
      modelPath = HAPA_LTX_ERNIE_TURBO_MODEL;
      const job = await createHapaLtxErnieTurboImageJob(craftedPrompt, {
        width: 1024,
        height: 1024,
        tags: ['card-library', 'image'],
        metadata: {
          workflow: 'create-image',
          cardName: payload.cardContext.name,
          provider: 'hapa-ltx',
          model: HAPA_LTX_ERNIE_TURBO_MODEL,
        },
      });
      generatedFilePath = await saveHapaLtxGeneratedImageInternal(job);
      mimeType = 'image/png';
    } else if (provider === 'openai-image') {
      console.log('[ImageGen] Routing to OpenAI Image');
      const result = await generateWithOpenAIImageInternal(craftedPrompt, generationTemplate.model);
      imageBuffer = result.imageBuffer;
      mimeType = result.mimeType;
      modelPath = result.model;
    } else if (provider === 'hapa-media') {
      console.log('[ImageGen] Routing to Hapa Media Node');
      const result = await generateWithHapaMediaInternal(craftedPrompt, generationTemplate.model || 'flux2-klein-9b');
      imageBuffer = result.imageBuffer;
      mimeType = result.mimeType;
      modelPath = generationTemplate.model || 'flux2-klein-9b';
    } else if (provider === 'local-vision') {
      const status = getLocalVisionStatusInternal();
      if (!status.running || !status.port) {
        throw new Error('Local Vision server is not running.');
      }
      const visionSettings = getLocalVisionSettingsInternal();
      modelPath = visionSettings.activeModel;
      console.log(`[ImageGen] Routing to Local Vision (Model: ${visionSettings.activeModel})`);

      const response = await fetch(`http://127.0.0.1:${status.port}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: craftedPrompt,
          model_id: visionSettings.activeModel,
          cache_dir: visionSettings.modelsDir,
          num_inference_steps: 4,
          guidance_scale: 1.5,
          width: 1024,
          height: 1024,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Local generation failed: ${errText}`);
      }

      const data = await response.json();
      if (!data.images || data.images.length === 0) {
        throw new Error('Local server returned no images.');
      }

        imageBuffer = Buffer.from(String(data.images[0] || ''), 'base64');
      mimeType = 'image/png';
    } else if (isVertexAIConfigured()) {
      console.log('[ImageGen] Using Vertex AI Imagen for image generation');
      try {
        const vertexClient = getVertexAIClient();
        const result = await vertexClient.generateImageImagen(craftedPrompt, 'pro-image', {
          aspectRatio: '1:1',
          sampleCount: 1,
        });
        imageBuffer = Buffer.from(result.base64, 'base64');
        mimeType = normalizeImageMimeTypeInternal(result.mimeType);
        modelPath = getVertexAISettings().defaultProImage || 'pro-image';
      } catch (e: any) {
        console.error('[ImageGen] Vertex AI Imagen Generation failed:', e);
        throw new Error(`Vertex AI image generation failed: ${e.message}`);
      }
    } else {
      if (!apiKey) {
        throw new Error('No AI provider configured for image generation.');
      }

      const geminiImageModel = generationTemplate.model || imageGenSettings.defaultImageModel;
      modelPath = geminiImageModel;
      const imageUrl = `https://generativelanguage.googleapis.com/v1beta/models/${geminiImageModel}:generateContent?key=${apiKey}`;
      const imageResponse = await fetch(imageUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: craftedPrompt }] }],
        }),
      });

      if (!imageResponse.ok) {
        const errText = await imageResponse.text();
        throw new Error(`Image generation failed (${imageResponse.status}): ${errText}`);
      }

      const imageData = await imageResponse.json();
      const parts = imageData.candidates?.[0]?.content?.parts || [];
      const inline = parts.find((part: any) => part?.inlineData?.data)?.inlineData;
      if (inline?.data) {
        imageBuffer = Buffer.from(inline.data, 'base64');
        mimeType = normalizeImageMimeTypeInternal(inline.mimeType);
      } else {
        const textContent = parts.find((part: any) => part?.text)?.text || '';
        const base64Match = textContent.match(/data:image\/[^;]+;base64,([A-Za-z0-9+/=]+)/);
        if (!base64Match) {
          throw new Error('No image data in response. The model may not support image generation.');
        }
        imageBuffer = Buffer.from(base64Match[1], 'base64');
        mimeType = 'image/png';
      }
    }

    if (!generatedFilePath && !imageBuffer) {
      throw new Error('No image data returned from image provider');
    }

    const filePath = generatedFilePath || await saveGeneratedCardImageInternal(imageBuffer!, mimeType);
    hintGC();
    logMemory('ImageGen Complete');
    endOperation(opId);

    const completedAt = new Date().toISOString();
    const telemetry = withQueueTimingInternal(provider, modelPath, startedAt, startedMs);
    const rate = estimateCardRate({
      task: 'card-image-generation',
      provider,
      model: modelPath,
      prompt: craftedPrompt,
      generatedAt: completedAt,
      parameters: {
        width: 1024,
        height: 1024,
        images: 1,
        mimeType,
      },
      telemetry,
    });
    if (typeof rate.costUsd === 'number') {
      telemetry.costUsd = rate.costUsd;
      telemetry.costCurrency = 'USD';
      telemetry.costNote = rate.basis;
    }

    return {
      success: true,
      localPath: filePath,
      mimeType,
      craftedPrompt,
      provider,
      model: modelPath,
      rate,
      telemetry,
    };
  } catch (error: any) {
    console.error('[ImageGen] Error:', error);
    endOperation(opId);
    throw new Error(`Image generation failed: ${error.message}`);
  }
};

const FINAL_GENERATION_PROMPT_PREFIX = 'hapa-final-generation-prompt:';

const buildLocalLoopVideoPromptInternal = (
  originalPrompt: string | undefined,
  cardName: string | undefined,
): string => {
  if (originalPrompt?.startsWith(FINAL_GENERATION_PROMPT_PREFIX)) {
    return originalPrompt.slice(FINAL_GENERATION_PROMPT_PREFIX.length).trim().slice(0, 950);
  }
  const label = cardName && cardName.trim() ? cardName.trim() : 'this Hapa image';
  const source = originalPrompt && originalPrompt.trim()
    ? ` Source image prompt: ${originalPrompt.trim()}`
    : '';
  return `Create a seamless 4-second looping animation for ${label}. The provided image is both the required first frame and last frame, so the motion must return to the exact starting composition. Use subtle cinematic camera drift, breathing interface light, soft particles, and gentle parallax. Keep the main subject stable and readable; avoid cuts, scene changes, fast motion, text distortion, and end-frame drift.${source}`.slice(0, 950);
};

const renderVideoGenerationTemplateInternal = (
  workflow: GenerationWorkflow,
  originalPrompt: string | undefined,
  cardName: string | undefined,
  templateId?: string,
): string => {
  const template = resolveGenerationTemplate(workflow, 'video', templateId);
  const rendered = renderGenerationPromptTemplate(template.promptTemplate, {
    cardName: cardName || 'Untitled',
    mediaType: 'video',
    tags: '',
    context: originalPrompt || '',
    imageNumber: 1,
    previousPrompt: originalPrompt || 'none',
  });
  return `${FINAL_GENERATION_PROMPT_PREFIX}${rendered}`;
};

const createLoopVideoCardIdInternal = (): string => {
  return `loop-video-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
};

const createLoopVideoForImageWithLocalLtxInternal = async (
  {
    parentCardId,
    imageId,
    imagePath,
    originalPrompt,
    cardName,
    imageOrder,
  }: {
    parentCardId: string;
    imageId: string;
    imagePath: string;
    originalPrompt: string;
    cardName: string;
    imageOrder: number;
  },
) => {
  const broadcastLoopProgress = (data: any) => {
    try {
      const [mainWin] = BrowserWindow.getAllWindows();
      if (mainWin && !mainWin.isDestroyed() && mainWin.webContents && !mainWin.webContents.isDestroyed()) {
        mainWin.webContents.send('loop-video-progress', data);
      }
    } catch {
      // Window may be gone during long local generation.
    }
  };

  if (!imagePath || !fs.existsSync(imagePath)) {
    throw new Error(`Source image not found: ${imagePath || '(empty)'}`);
  }

  const loopPrompt = buildLocalLoopVideoPromptInternal(originalPrompt, cardName);
  broadcastLoopProgress({
    imageId,
    status: 'crafted',
    message: 'Prepared local LTX loop prompt',
  });

  const userDataDir = app.getPath('userData');
  const videosDir = path.join(userDataDir, 'wormhole', 'card-videos');
  await fs.promises.mkdir(videosDir, { recursive: true });

  const videoCardId = createLoopVideoCardIdInternal();
  const videoPath = path.join(videosDir, `${videoCardId}.mp4`);

  broadcastLoopProgress({
    imageId,
    status: 'generating',
    message: 'Generating with local LTX 2.3...',
  });

  const job = await createHapaLtxImageLoopJob({
    sourceImage: imagePath,
    firstFrame: imagePath,
    lastFrame: imagePath,
    prompt: loopPrompt,
    width: 704,
    height: 480,
    seconds: 4,
    fps: 24,
    tags: ['card-library', 'loop'],
    metadata: {
      workflow: 'create-loop-video',
      parentCardId,
      imageId,
      cardName,
    },
  });
  await copyHapaLtxJobArtifact(job, videoPath, 'video');

  console.log('[LoopVideo] Saved local LTX video to:', videoPath);
  hintGC();

  const createdAt = new Date().toISOString();
  const videoCardRecord = withCardRate({
    cardId: videoCardId,
    name: `${cardName} - Loop #${imageOrder + 1}`,
    title: `${cardName} - Loop #${imageOrder + 1}`,
    mediaKind: 'video',
    subType: 'loop-video',
    mediaLocalPath: videoPath,
    createdAt,
    parentCardId,
    parentType: 'image',
    sourceImage: {
      cardId: imageId,
      imageId,
      imagePath,
      localPath: imagePath,
      craftedPrompt: originalPrompt,
    },
    generationParams: {
      model: HAPA_LTX_MEDIUM_VIDEO_MODEL,
      provider: 'Hapa LTX Node',
      jobId: job.id,
      loopMode: true,
      loopPrompt,
      durationSeconds: 4,
      fps: 24,
      width: 704,
      height: 480,
    },
  }, {
    cardId: videoCardId,
    task: 'card-loop-video',
    provider: 'hapa-ltx',
    model: HAPA_LTX_MEDIUM_VIDEO_MODEL,
    prompt: loopPrompt,
    generatedAt: createdAt,
    parameters: {
      durationSeconds: 4,
      fps: 24,
      width: 704,
      height: 480,
      loopMode: true,
      sourceImage: true,
    },
  });

  await createCore(videoCardId);
  await appendToCore(videoCardId, JSON.stringify(videoCardRecord));
  await createCore(CARD_LIBRARY_CORE_NAME).catch(() => undefined);

  const libraryEntry = {
    type: 'card-index',
    cardId: videoCardId,
    name: videoCardRecord.name,
    mediaKind: 'video',
    subType: 'loop-video',
    createdAt: videoCardRecord.createdAt,
    parentCardId,
    coreName: videoCardId,
    thumbnail: imagePath,
    mediaLocalPath: videoPath,
    cardRecord: videoCardRecord,
  };
  await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(libraryEntry));

  emitCardEvent('CARD_CREATED', {
    id: videoCardId,
    type: 'standard',
    mediaKind: 'video',
    name: videoCardRecord.name,
    parentId: parentCardId,
    createdAt: videoCardRecord.createdAt,
  });

  const childEntry = {
    type: 'loop-video',
    cardId: videoCardId,
    videoPath,
    label: 'Loop Video',
    createdAt,
  };

  try {
    const libraryRecords = await readCore(CARD_LIBRARY_CORE_NAME);
    let parentIndexEntry: any = null;

    for (let i = libraryRecords.length - 1; i >= 0; i--) {
      const raw = libraryRecords[i];
      if (!raw || typeof raw !== 'string') continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed.type === 'card-index' && parsed.cardId === parentCardId) {
          parentIndexEntry = parsed;
          break;
        }
      } catch {
        // ignore
      }
    }

    if (parentIndexEntry) {
      const updatedEntry = {
        ...parentIndexEntry,
        cardRecord: {
          ...(parentIndexEntry.cardRecord || {}),
          children: [
            ...((parentIndexEntry.cardRecord?.children) || []),
            childEntry,
          ],
        },
        updatedAt: createdAt,
      };
      await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(updatedEntry));
    }

    try {
      const parentRecords = await readCore(parentCardId);
      let parentCardData: any = null;

      for (let i = parentRecords.length - 1; i >= 0; i--) {
        const raw = parentRecords[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.type === 'card-state' && parsed.card) {
            parentCardData = parsed.card;
            break;
          }
          if (parsed.cardId || parsed.type === 'card' || parsed.id) {
            parentCardData = parsed;
            break;
          }
        } catch {
          // ignore
        }
      }

      if (parentCardData) {
        const updatedParentCard = {
          ...parentCardData,
          children: [
            ...((parentCardData.children) || []),
            childEntry,
          ],
          updatedAt: createdAt,
        };
        await appendToCore(parentCardId, JSON.stringify(updatedParentCard));
      }
    } catch (coreErr: any) {
      console.log('[LoopVideo] Parent core update skipped:', coreErr?.message || coreErr);
    }
  } catch (parentErr: any) {
    console.warn('[LoopVideo] Could not update parent card children:', parentErr.message);
  }

  broadcastLoopProgress({
    imageId,
    status: 'complete',
    message: 'Loop video created!',
  });

  return {
    success: true,
    videoCardId,
    videoPath,
    loopPrompt,
    parentCardId,
    imageId,
    provider: 'hapa-ltx',
    jobId: job.id,
  };
};

const prepareSoraReferenceImageInternal = (sourceImagePath: string, outputDir: string, fileStem: string): string => {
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
};

const pollOpenAIVideoInternal = async (
  videoId: string,
  apiKey: string,
  onProgress?: (payload: any) => void,
): Promise<any> => {
  const startedAt = Date.now();
  const timeoutMs = 30 * 60_000;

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
    onProgress?.({
      status: 'generating',
      message: `Sora status: ${status || 'pending'}`,
      progress: typeof data?.progress === 'number' ? data.progress : undefined,
    });
    if (status === 'completed') return data;
    if (status === 'failed') {
      const detail = data?.error?.message || JSON.stringify(data?.error || data).slice(0, 500);
      throw new Error(`OpenAI Sora failed: ${detail}`);
    }

    await new Promise(resolve => setTimeout(resolve, 15_000));
  }

  throw new Error(`OpenAI Sora job timed out after ${Math.round(timeoutMs / 60000)} minutes`);
};

const createLoopVideoForImageWithOpenAISoraInternal = async (
  {
    parentCardId,
    imageId,
    imagePath,
    originalPrompt,
    cardName,
    imageOrder,
    provider,
  }: {
    parentCardId: string;
    imageId: string;
    imagePath: string;
    originalPrompt: string;
    cardName: string;
    imageOrder: number;
    provider: 'sora-2' | 'sora-2-pro';
  },
) => {
  const broadcastLoopProgress = (data: any) => {
    try {
      const [mainWin] = BrowserWindow.getAllWindows();
      if (mainWin && !mainWin.isDestroyed() && mainWin.webContents && !mainWin.webContents.isDestroyed()) {
        mainWin.webContents.send('loop-video-progress', { imageId, ...data });
      }
    } catch {
      // Window may be gone during long generation.
    }
  };

  const apiKey = getOpenAIApiKeyInternal();
  if (!apiKey) throw new Error('OpenAI API Key not found. Please configure it in Settings.');
  if (!imagePath || !fs.existsSync(imagePath)) {
    throw new Error(`Source image not found: ${imagePath || '(empty)'}`);
  }

  const loopPrompt = buildLocalLoopVideoPromptInternal(originalPrompt, cardName);
  broadcastLoopProgress({ status: 'crafted', message: 'Prepared Sora loop prompt' });

  const userDataDir = app.getPath('userData');
  const videosDir = path.join(userDataDir, 'wormhole', 'card-videos');
  await fs.promises.mkdir(videosDir, { recursive: true });

  const videoCardId = createLoopVideoCardIdInternal();
  const fileStem = `${videoCardId}-${provider}`;
  const videoPath = path.join(videosDir, `${fileStem}.mp4`);
  const referencePath = prepareSoraReferenceImageInternal(imagePath, videosDir, fileStem);

  broadcastLoopProgress({ status: 'generating', message: `Generating with ${provider}...` });

  const referenceBuffer = await fs.promises.readFile(referencePath);
  const form = new FormData();
  form.append('model', provider);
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

  await pollOpenAIVideoInternal(videoId, apiKey, broadcastLoopProgress);
  const download = await fetch(`${OPENAI_VIDEOS_ENDPOINT}/${encodeURIComponent(videoId)}/content`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!download.ok) {
    const detail = await download.text().catch(() => download.statusText);
    throw new Error(`OpenAI Sora download failed (${download.status}): ${detail.slice(0, 500)}`);
  }
  await fs.promises.writeFile(videoPath, Buffer.from(await download.arrayBuffer()));

  const createdAt = new Date().toISOString();
  const videoCardRecord = withCardRate({
    cardId: videoCardId,
    name: `${cardName} - Sora Loop #${imageOrder + 1}`,
    title: `${cardName} - Sora Loop #${imageOrder + 1}`,
    mediaKind: 'video',
    subType: 'loop-video',
    mediaLocalPath: videoPath,
    createdAt,
    parentCardId,
    parentType: 'image',
    sourceImage: {
      cardId: imageId,
      imageId,
      imagePath,
      localPath: imagePath,
      craftedPrompt: originalPrompt,
    },
    generationParams: {
      model: provider,
      provider: 'OpenAI',
      jobId: videoId,
      loopMode: true,
      loopPrompt,
      durationSeconds: 4,
      size: '1280x720',
      referenceImagePath: referencePath,
    },
  }, {
    cardId: videoCardId,
    task: 'card-loop-video',
    provider: 'OpenAI',
    model: provider,
    prompt: loopPrompt,
    generatedAt: createdAt,
    parameters: {
      durationSeconds: 4,
      size: '1280x720',
      resolution: '720p',
      loopMode: true,
      sourceImage: true,
    },
  });

  await createCore(videoCardId);
  await appendToCore(videoCardId, JSON.stringify(videoCardRecord));
  await createCore(CARD_LIBRARY_CORE_NAME).catch(() => undefined);
  await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify({
    type: 'card-index',
    cardId: videoCardId,
    name: videoCardRecord.name,
    mediaKind: 'video',
    subType: 'loop-video',
    createdAt,
    parentCardId,
    coreName: videoCardId,
    thumbnail: imagePath,
    mediaLocalPath: videoPath,
    cardRecord: videoCardRecord,
  }));

  emitCardEvent('CARD_CREATED', {
    id: videoCardId,
    type: 'standard',
    mediaKind: 'video',
    name: videoCardRecord.name,
    parentId: parentCardId,
    createdAt,
  });

  const childEntry = {
    type: 'loop-video',
    cardId: videoCardId,
    videoPath,
    label: 'Loop Video',
    createdAt,
  };

  try {
    const libraryRecords = await readCore(CARD_LIBRARY_CORE_NAME);
    let parentIndexEntry: any = null;

    for (let i = libraryRecords.length - 1; i >= 0; i--) {
      const raw = libraryRecords[i];
      if (!raw || typeof raw !== 'string') continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed.type === 'card-index' && parsed.cardId === parentCardId) {
          parentIndexEntry = parsed;
          break;
        }
      } catch {
        // ignore
      }
    }

    if (parentIndexEntry) {
      const updatedEntry = {
        ...parentIndexEntry,
        cardRecord: {
          ...(parentIndexEntry.cardRecord || {}),
          children: [
            ...((parentIndexEntry.cardRecord?.children) || []),
            childEntry,
          ],
        },
        updatedAt: createdAt,
      };
      await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(updatedEntry));
    }

    try {
      const parentRecords = await readCore(parentCardId);
      let parentCardData: any = null;

      for (let i = parentRecords.length - 1; i >= 0; i--) {
        const raw = parentRecords[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.type === 'card-state' && parsed.card) {
            parentCardData = parsed.card;
            break;
          }
          if (parsed.cardId || parsed.type === 'card' || parsed.id) {
            parentCardData = parsed;
            break;
          }
        } catch {
          // ignore
        }
      }

      if (parentCardData) {
        const updatedParentCard = {
          ...parentCardData,
          children: [
            ...((parentCardData.children) || []),
            childEntry,
          ],
          updatedAt: createdAt,
        };
        await appendToCore(parentCardId, JSON.stringify(updatedParentCard));
      }
    } catch (coreErr: any) {
      console.log('[LoopVideo] Parent core update skipped:', coreErr?.message || coreErr);
    }
  } catch (parentErr: any) {
    console.warn('[LoopVideo] Could not update parent card children:', parentErr.message);
  }

  broadcastLoopProgress({ status: 'complete', message: 'Sora loop video created!' });
  return {
    success: true,
    videoCardId,
    videoPath,
    loopPrompt,
    parentCardId,
    imageId,
    provider,
    jobId: videoId,
  };
};

const registerExternalLoopVideoCardInternal = async (
  {
    parentCardId,
    imageId,
    imagePath,
    originalPrompt,
    cardName,
    imageOrder,
    videoCardId,
    videoPath,
    loopPrompt,
    providerId,
    providerLabel,
    model,
    jobId,
    referenceImagePath,
    costUsd,
    costCurrency,
    costNote,
  }: {
    parentCardId: string;
    imageId: string;
    imagePath: string;
    originalPrompt: string;
    cardName: string;
    imageOrder: number;
    videoCardId: string;
    videoPath: string;
    loopPrompt: string;
    providerId: LoopVideoProvider;
    providerLabel: string;
    model: string;
    jobId: string;
    referenceImagePath?: string;
    costUsd?: number;
    costCurrency?: string;
    costNote?: string;
  },
) => {
  const createdAt = new Date().toISOString();
  const costWasReported = typeof costNote === 'string' && costNote.toLowerCase().includes('reported');
  const videoCardRecord = withCardRate({
    cardId: videoCardId,
    name: `${cardName} - ${providerLabel} Loop #${imageOrder + 1}`,
    title: `${cardName} - ${providerLabel} Loop #${imageOrder + 1}`,
    mediaKind: 'video',
    subType: 'loop-video',
    mediaLocalPath: videoPath,
    createdAt,
    parentCardId,
    parentType: 'image',
    sourceImage: {
      cardId: imageId,
      imageId,
      imagePath,
      localPath: imagePath,
      craftedPrompt: originalPrompt,
    },
    generationParams: {
      model,
      provider: providerLabel,
      providerId,
      jobId,
      loopMode: true,
      loopPrompt,
      durationSeconds: 4,
      size: '1280x720',
      referenceImagePath,
      costUsd,
      costCurrency,
      costNote,
    },
  }, {
    cardId: videoCardId,
    task: 'card-loop-video',
    provider: providerId,
    model,
    prompt: loopPrompt,
    generatedAt: createdAt,
    parameters: {
      durationSeconds: 4,
      size: '1280x720',
      resolution: '720p',
      loopMode: true,
      sourceImage: true,
      referenceImagePath,
    },
    reportedCostUsd: costWasReported ? costUsd : undefined,
    telemetry: {
      costUsd,
      costCurrency,
      costNote,
      provider: providerId,
      modelPath: model,
      completedAt: createdAt,
    },
  });

  await createCore(videoCardId);
  await appendToCore(videoCardId, JSON.stringify(videoCardRecord));
  await createCore(CARD_LIBRARY_CORE_NAME).catch(() => undefined);
  await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify({
    type: 'card-index',
    cardId: videoCardId,
    name: videoCardRecord.name,
    mediaKind: 'video',
    subType: 'loop-video',
    createdAt,
    parentCardId,
    coreName: videoCardId,
    thumbnail: imagePath,
    mediaLocalPath: videoPath,
    cardRecord: videoCardRecord,
  }));

  emitCardEvent('CARD_CREATED', {
    id: videoCardId,
    type: 'standard',
    mediaKind: 'video',
    name: videoCardRecord.name,
    parentId: parentCardId,
    createdAt,
  });

  const childEntry = {
    type: 'loop-video',
    cardId: videoCardId,
    videoPath,
    label: 'Loop Video',
    provider: providerId,
    createdAt,
  };

  try {
    const libraryRecords = await readCore(CARD_LIBRARY_CORE_NAME);
    let parentIndexEntry: any = null;

    for (let i = libraryRecords.length - 1; i >= 0; i--) {
      const raw = libraryRecords[i];
      if (!raw || typeof raw !== 'string') continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed.type === 'card-index' && parsed.cardId === parentCardId) {
          parentIndexEntry = parsed;
          break;
        }
      } catch {
        // ignore malformed historical records
      }
    }

    if (parentIndexEntry) {
      const updatedEntry = {
        ...parentIndexEntry,
        cardRecord: {
          ...(parentIndexEntry.cardRecord || {}),
          children: [
            ...((parentIndexEntry.cardRecord?.children) || []),
            childEntry,
          ],
        },
        updatedAt: createdAt,
      };
      await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(updatedEntry));
    }

    try {
      const parentRecords = await readCore(parentCardId);
      let parentCardData: any = null;

      for (let i = parentRecords.length - 1; i >= 0; i--) {
        const raw = parentRecords[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.type === 'card-state' && parsed.card) {
            parentCardData = parsed.card;
            break;
          }
          if (parsed.cardId || parsed.type === 'card' || parsed.id) {
            parentCardData = parsed;
            break;
          }
        } catch {
          // ignore malformed historical records
        }
      }

      if (parentCardData) {
        const updatedParentCard = {
          ...parentCardData,
          children: [
            ...((parentCardData.children) || []),
            childEntry,
          ],
          updatedAt: createdAt,
        };
        await appendToCore(parentCardId, JSON.stringify(updatedParentCard));
      }
    } catch (coreErr: any) {
      console.log('[LoopVideo] Parent core update skipped:', coreErr?.message || coreErr);
    }
  } catch (parentErr: any) {
    console.warn('[LoopVideo] Could not update parent card children:', parentErr?.message || parentErr);
  }

  return {
    success: true,
    videoCardId,
    videoPath,
    loopPrompt,
    parentCardId,
    imageId,
    provider: providerId,
    jobId,
    costUsd,
    costCurrency,
    costNote,
  };
};

const createLoopVideoForImageWithXaiGrokImagineInternal = async (
  {
    parentCardId,
    imageId,
    imagePath,
    originalPrompt,
    cardName,
    imageOrder,
  }: {
    parentCardId: string;
    imageId: string;
    imagePath: string;
    originalPrompt: string;
    cardName: string;
    imageOrder: number;
  },
) => {
  const broadcastLoopProgress = (data: any) => {
    try {
      const [mainWin] = BrowserWindow.getAllWindows();
      if (mainWin && !mainWin.isDestroyed() && mainWin.webContents && !mainWin.webContents.isDestroyed()) {
        mainWin.webContents.send('loop-video-progress', { imageId, ...data });
      }
    } catch {
      // Window may be gone during long generation.
    }
  };

  const apiKey = getXaiApiKeyInternal();
  if (!apiKey) throw new Error('xAI API Key not found. Please configure it in Settings or XAI_API_KEY.');
  if (!imagePath || !fs.existsSync(imagePath)) {
    throw new Error(`Source image not found: ${imagePath || '(empty)'}`);
  }

  const loopPrompt = buildLocalLoopVideoPromptInternal(originalPrompt, cardName);
  broadcastLoopProgress({ status: 'crafted', message: 'Prepared xAI Grok Imagine loop prompt' });

  const userDataDir = app.getPath('userData');
  const videosDir = path.join(userDataDir, 'wormhole', 'card-videos');
  await fs.promises.mkdir(videosDir, { recursive: true });

  const videoCardId = createLoopVideoCardIdInternal();
  const result = await generateXaiGrokImagineLoopVideo({
    sourceImagePath: imagePath,
    outputDir: videosDir,
    fileStem: videoCardId,
    prompt: loopPrompt,
    apiKey,
    durationSeconds: 4,
    onProgress: broadcastLoopProgress,
    log: (message) => console.log(message),
  });

  const registered = await registerExternalLoopVideoCardInternal({
    parentCardId,
    imageId,
    imagePath,
    originalPrompt,
    cardName,
    imageOrder,
    videoCardId,
    videoPath: result.videoPath,
    loopPrompt,
    providerId: 'xai-grok-imagine',
    providerLabel: 'xAI Grok Imagine',
    model: result.model,
    jobId: result.jobId,
    referenceImagePath: result.referenceImagePath,
    costUsd: result.costUsd,
    costCurrency: result.costCurrency,
    costNote: result.costNote,
  });
  broadcastLoopProgress({ status: 'complete', message: 'xAI Grok Imagine loop video created!' });
  return registered;
};

const createLoopVideoForImageWithOpenRouterVeoInternal = async (
  {
    parentCardId,
    imageId,
    imagePath,
    originalPrompt,
    cardName,
    imageOrder,
  }: {
    parentCardId: string;
    imageId: string;
    imagePath: string;
    originalPrompt: string;
    cardName: string;
    imageOrder: number;
  },
) => {
  const broadcastLoopProgress = (data: any) => {
    try {
      const [mainWin] = BrowserWindow.getAllWindows();
      if (mainWin && !mainWin.isDestroyed() && mainWin.webContents && !mainWin.webContents.isDestroyed()) {
        mainWin.webContents.send('loop-video-progress', { imageId, ...data });
      }
    } catch {
      // Window may be gone during long generation.
    }
  };

  const apiKey = getOpenRouterApiKeyInternal();
  if (!apiKey) throw new Error('OpenRouter API Key not found. Please configure it in Settings or OPENROUTER_API_KEY.');
  if (!imagePath || !fs.existsSync(imagePath)) {
    throw new Error(`Source image not found: ${imagePath || '(empty)'}`);
  }

  const loopPrompt = buildLocalLoopVideoPromptInternal(originalPrompt, cardName);
  broadcastLoopProgress({ status: 'crafted', message: 'Prepared OpenRouter Veo 3.1 loop prompt' });

  const userDataDir = app.getPath('userData');
  const videosDir = path.join(userDataDir, 'wormhole', 'card-videos');
  await fs.promises.mkdir(videosDir, { recursive: true });

  const videoCardId = createLoopVideoCardIdInternal();
  const result = await generateOpenRouterVeo31LoopVideo({
    sourceImagePath: imagePath,
    outputDir: videosDir,
    fileStem: videoCardId,
    prompt: loopPrompt,
    apiKey,
    durationSeconds: 4,
    onProgress: broadcastLoopProgress,
    log: (message) => console.log(message),
  });

  const registered = await registerExternalLoopVideoCardInternal({
    parentCardId,
    imageId,
    imagePath,
    originalPrompt,
    cardName,
    imageOrder,
    videoCardId,
    videoPath: result.videoPath,
    loopPrompt,
    providerId: 'openrouter-veo-3.1',
    providerLabel: 'OpenRouter Veo 3.1',
    model: result.model,
    jobId: result.jobId,
    referenceImagePath: result.referenceImagePath,
    costUsd: result.costUsd,
    costCurrency: result.costCurrency,
    costNote: result.costNote,
  });
  broadcastLoopProgress({ status: 'complete', message: 'OpenRouter Veo 3.1 loop video created!' });
  return registered;
};

const createLoopVideoForImageWithProviderInternal = async (
  params: {
    parentCardId: string;
    imageId: string;
    imagePath: string;
    originalPrompt: string;
    cardName: string;
    imageOrder: number;
  },
  provider: LoopVideoProvider,
) => {
  if (provider === 'hapa-ltx') return createLoopVideoForImageWithLocalLtxInternal(params);
  if (provider === 'sora-2' || provider === 'sora-2-pro') {
    return createLoopVideoForImageWithOpenAISoraInternal({ ...params, provider });
  }
  if (provider === 'xai-grok-imagine') return createLoopVideoForImageWithXaiGrokImagineInternal(params);
  if (provider === 'openrouter-veo-3.1') return createLoopVideoForImageWithOpenRouterVeoInternal(params);
  return createLoopVideoForImageWithLocalLtxInternal(params);
};

const getNestedCardDataForImageInternal = (cardRecord: any): any | null => {
  if (!cardRecord || typeof cardRecord !== 'object') return null;
  if (cardRecord.cardData && typeof cardRecord.cardData === 'object') {
    return cardRecord.cardData;
  }
  return null;
};

const normalizeCardImageSourceRecordInternal = (rawRecord: any): any | null => {
  if (!rawRecord || typeof rawRecord !== 'object') return null;
  if (rawRecord.type === 'card-state' && rawRecord.card && typeof rawRecord.card === 'object') {
    return rawRecord.card;
  }
  return rawRecord;
};

const getPromptableTextForImageInternal = (cardRecord: any): string => {
  const cardData = getNestedCardDataForImageInternal(cardRecord);
  const parts = [
    typeof cardRecord?.text === 'string' ? cardRecord.text : '',
    typeof cardRecord?.content === 'string' ? cardRecord.content : '',
    typeof cardRecord?.summary === 'string' ? cardRecord.summary : '',
    typeof cardRecord?.description === 'string' ? cardRecord.description : '',
    typeof cardRecord?.messageContent === 'string' ? cardRecord.messageContent : '',
    typeof cardRecord?.lore === 'string' ? cardRecord.lore : '',
    typeof cardData?.text === 'string' ? cardData.text : '',
    typeof cardData?.content === 'string' ? cardData.content : '',
    typeof cardData?.summary === 'string' ? cardData.summary : '',
    typeof cardData?.description === 'string' ? cardData.description : '',
    typeof cardData?.messageContent === 'string' ? cardData.messageContent : '',
    typeof cardData?.lore === 'string' ? cardData.lore : '',
  ]
    .map((value) => value.trim())
    .filter(Boolean);

  return parts.join('\n\n').slice(0, 4000);
};

const getPromptableTagsForImageInternal = (cardRecord: any): string[] => {
  const cardData = getNestedCardDataForImageInternal(cardRecord);
  const values = [
    ...(Array.isArray(cardRecord?.tags) ? cardRecord.tags : []),
    ...(Array.isArray(cardRecord?.keyTerms) ? cardRecord.keyTerms : []),
    ...(Array.isArray(cardRecord?.keywords) ? cardRecord.keywords : []),
    ...(Array.isArray(cardData?.tags) ? cardData.tags : []),
    ...(Array.isArray(cardData?.keyTerms) ? cardData.keyTerms : []),
    ...(Array.isArray(cardData?.keywords) ? cardData.keywords : []),
  ];

  return Array.from(
    new Set(
      values
        .map((value) => String(value || '').trim())
        .filter(Boolean),
    ),
  ).slice(0, 30);
};

const buildCardContextForImageInternal = (
  task: CardImageQueueTask,
  cardRecord: any,
): GenerateImageCardContextInput => {
  const cardData = getNestedCardDataForImageInternal(cardRecord);
  const name =
    String(cardRecord?.name || cardRecord?.title || cardData?.name || cardData?.title || task.cardName || task.cardId || task.coreName || '').trim() ||
    'Untitled';

  return {
    name,
    mediaKind: String(cardRecord?.mediaKind || cardRecord?.mediaType || cardData?.mediaKind || '').trim() || undefined,
    text: getPromptableTextForImageInternal(cardRecord) || undefined,
    tags: getPromptableTagsForImageInternal(cardRecord),
    messageContent:
      typeof cardRecord?.messageContent === 'string' && cardRecord.messageContent.trim().length > 0
        ? cardRecord.messageContent.trim()
        : typeof cardData?.messageContent === 'string' && cardData.messageContent.trim().length > 0
          ? cardData.messageContent.trim()
          : undefined,
  };
};

const getImageChildrenInternal = (cardRecord: any): any[] => {
  const cardData = getNestedCardDataForImageInternal(cardRecord);
  return Array.isArray(cardRecord?.children)
    ? cardRecord.children.filter((child: any) => child && child.type === 'image')
    : Array.isArray(cardData?.children)
      ? cardData.children.filter((child: any) => child && child.type === 'image')
      : [];
};

const getLatestCardLibraryEntryInternal = async (cardId: string): Promise<any | null> => {
  const records = await readCore(CARD_LIBRARY_CORE_NAME);
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const raw = records[i];
    if (!raw || typeof raw !== 'string') continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.type === 'card-index' && parsed.cardId === cardId) {
        return parsed;
      }
    } catch {
      // ignore
    }
  }
  return null;
};

const getExistingImageSeriesStateInternal = async (cardRecord: any): Promise<{
  currentImageCount: number;
  previousPrompt?: string;
  previousImagePath?: string;
  lastImageId?: string;
}> => {
  const cardData = getNestedCardDataForImageInternal(cardRecord);
  const imageChildren = getImageChildrenInternal(cardRecord);
  if (imageChildren.length > 0) {
    const lastChild = imageChildren[imageChildren.length - 1];
    const lastImageId = String(lastChild?.cardId || '').trim() || undefined;
    const childRecord = lastImageId ? await getLatestCoreRecord(lastImageId) : null;
    return {
      currentImageCount: imageChildren.length,
      previousPrompt:
        typeof childRecord?.generationPrompt === 'string' ? childRecord.generationPrompt : undefined,
      previousImagePath:
        typeof childRecord?.wormhole?.ingest?.originalPath === 'string'
          ? childRecord.wormhole.ingest.originalPath
          : typeof childRecord?.image?.localPath === 'string'
            ? childRecord.image.localPath
            : typeof childRecord?.mediaLocalPath === 'string'
              ? childRecord.mediaLocalPath
              : undefined,
      lastImageId,
    };
  }

  const legacyImages = Array.isArray(cardRecord?.imageSet?.images) ? cardRecord.imageSet.images : [];
  if (legacyImages.length > 0) {
    const lastLegacy = legacyImages[legacyImages.length - 1];
    return {
      currentImageCount: legacyImages.length,
      previousPrompt:
        typeof lastLegacy?.craftedPrompt === 'string' ? lastLegacy.craftedPrompt : undefined,
      previousImagePath:
        typeof lastLegacy?.localPath === 'string' ? lastLegacy.localPath : undefined,
    };
  }

  if (typeof cardRecord?.image?.localPath === 'string' && cardRecord.image.localPath.trim().length > 0) {
    return {
      currentImageCount: 1,
      previousImagePath: cardRecord.image.localPath,
    };
  }

  if (typeof cardData?.image?.localPath === 'string' && cardData.image.localPath.trim().length > 0) {
    return {
      currentImageCount: 1,
      previousImagePath: cardData.image.localPath,
    };
  }

  if (
    typeof cardRecord?.mediaPrompts?.generated_image_local === 'string' &&
    cardRecord.mediaPrompts.generated_image_local.trim().length > 0
  ) {
    return {
      currentImageCount: 1,
      previousPrompt:
        typeof cardRecord?.mediaPrompts?.generated_image_prompt === 'string'
          ? cardRecord.mediaPrompts.generated_image_prompt
          : undefined,
      previousImagePath: cardRecord.mediaPrompts.generated_image_local,
    };
  }

  return { currentImageCount: 0 };
};

const attachGeneratedImageToCardInternal = async (params: {
  task: CardImageQueueTask;
  parentRecord: any;
  result: GenerateImageForCardResult;
  imageNumber: number;
  continuationOf?: string;
}): Promise<{
  parentRecord: any;
  completion: {
    cardId: string;
    parentCardId: string;
    cardName?: string;
    imageCardId: string;
    imageLocalPath: string;
    outputPreviewPath?: string;
    outputPreviewKind?: 'image' | 'video' | 'audio' | 'card';
    outputPreviewText?: string;
    completedAt: string;
    imageNumber: number;
    provider: CardImageProvider;
    telemetry?: QueueOutputTelemetryInternal;
  };
}> => {
  const { task, parentRecord, result, imageNumber, continuationOf } = params;
  const parentCardId = String(parentRecord?.cardId || task.cardId || task.coreName || '').trim();
  const parentCoreName = String(task.coreName || parentCardId).trim();
  const parentName =
    String(parentRecord?.name || parentRecord?.title || task.cardName || parentCardId).trim() || 'Untitled';
  const now = new Date().toISOString();
  const imageCardId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  const imageUrl = toFileUrl(result.localPath);
  const parentTags = Array.isArray(parentRecord?.tags) ? parentRecord.tags.slice(0, 5) : [];
  const runAttachStep = async <T>(step: string, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (error: any) {
      const message = error?.message || String(error);
      throw new Error(`[${step}] ${message}`);
    }
  };

  const imageCardRecord = withCardRate({
    id: imageCardId,
    cardId: imageCardId,
    type: 'card',
    mediaType: 'image',
    mediaKind: 'image',
    subType: 'generated',
    parentId: parentCardId,
    parentCardId,
    children: [],
    name: `${parentName} - Image #${imageNumber}`,
    title: `${parentName} - Image #${imageNumber}`,
    mediaLocalPath: result.localPath,
    image: {
      localPath: result.localPath,
      url: imageUrl,
      imageUrl,
      mimeType: result.mimeType,
    },
    imageUrl,
    url: imageUrl,
    wormhole: {
      ingest: {
        originalPath: result.localPath,
        mimeType: result.mimeType,
      },
    },
    generationPrompt: result.craftedPrompt,
    generationModel: result.provider,
    generationIndex: imageNumber,
    seriesContext: continuationOf
      ? {
          previousPrompt: result.craftedPrompt,
          continuationOf,
        }
      : undefined,
    tags: ['generated', 'ai-image', ...parentTags],
    createdAt: now,
    updatedAt: now,
  }, {
    cardId: imageCardId,
    task: 'card-image-generation',
    provider: result.provider,
    model: result.model || result.telemetry?.modelPath || result.provider,
    prompt: result.craftedPrompt,
    generatedAt: now,
    parameters: {
      width: 1024,
      height: 1024,
      images: 1,
      mimeType: result.mimeType,
    },
    telemetry: result.telemetry,
  });

  await runAttachStep('attach:create-image-core', () => createCore(imageCardId));
  await runAttachStep('attach:append-image-core', () => appendToCore(imageCardId, JSON.stringify(imageCardRecord)));

  await runAttachStep('attach:ensure-card-library-core', () => createCore(CARD_LIBRARY_CORE_NAME));
  await runAttachStep('attach:append-image-library-entry', () =>
    appendToCore(
      CARD_LIBRARY_CORE_NAME,
      JSON.stringify({
        type: 'card-index',
        cardId: imageCardId,
        name: imageCardRecord.name,
        mediaKind: 'image',
        subType: 'generated',
        createdAt: now,
        updatedAt: now,
        parentCardId,
        coreName: imageCardId,
        thumbnail: imageUrl,
        mediaLocalPath: result.localPath,
        cardRecord: imageCardRecord,
      }),
    ),
  );

  await runAttachStep('attach:emit-image-created', () =>
    emitCardEvent('CARD_CREATED', {
      id: imageCardId,
      type: 'standard',
      mediaKind: 'image',
      name: imageCardRecord.name,
      parentId: parentCardId,
      createdAt: now,
      metadata: {
        coreName: imageCardId,
        thumbnail: imageUrl,
        mediaLocalPath: result.localPath,
        parentCardId,
        mediaKind: 'image',
        name: imageCardRecord.name,
        createdAt: now,
        updatedAt: now,
      },
    }),
  );

  const updatedParentRecord = {
    ...parentRecord,
    updatedAt: now,
    thumbnail: parentRecord?.thumbnail || imageUrl,
    children: [
      ...(Array.isArray(parentRecord?.children) ? parentRecord.children : []),
      {
        cardId: imageCardId,
        type: 'image',
        label: `Image #${imageNumber}`,
        imageUrl,
        createdAt: now,
      },
    ],
  };

  await runAttachStep('attach:append-parent-core', () => appendToCore(parentCoreName, JSON.stringify(updatedParentRecord)));
  await runAttachStep('attach:emit-parent-updated', () =>
    emitCardEvent('CARD_UPDATED', {
      id: parentCardId,
      type: 'standard',
      mediaKind: updatedParentRecord.mediaKind,
      name: updatedParentRecord.name || updatedParentRecord.title,
      parentId: updatedParentRecord.parentCardId,
      createdAt: updatedParentRecord.createdAt || now,
      metadata: {
        coreName: parentCoreName,
        thumbnail: updatedParentRecord.thumbnail || imageUrl,
        mediaLocalPath: typeof updatedParentRecord.mediaLocalPath === 'string' ? updatedParentRecord.mediaLocalPath : undefined,
        parentCardId: typeof updatedParentRecord.parentCardId === 'string' ? updatedParentRecord.parentCardId : undefined,
        mediaKind: typeof updatedParentRecord.mediaKind === 'string' ? updatedParentRecord.mediaKind : undefined,
        name: updatedParentRecord.name || updatedParentRecord.title,
        createdAt: updatedParentRecord.createdAt || now,
        updatedAt: now,
      },
    }),
  );

  const parentLibraryEntry = await runAttachStep('attach:read-parent-library-entry', () => getLatestCardLibraryEntryInternal(parentCardId));
  if (parentLibraryEntry) {
    await runAttachStep('attach:append-parent-library-entry', () =>
      appendToCore(
        CARD_LIBRARY_CORE_NAME,
        JSON.stringify({
          ...parentLibraryEntry,
          updatedAt: now,
          thumbnail: parentLibraryEntry.thumbnail || imageUrl,
          cardRecord: updatedParentRecord,
        }),
      ),
    );
  }

  return {
    parentRecord: updatedParentRecord,
    completion: {
      cardId: parentCardId,
      parentCardId,
      cardName: parentName,
      imageCardId,
      imageLocalPath: result.localPath,
      outputPreviewPath: result.localPath,
      outputPreviewKind: 'image',
      outputPreviewText: result.craftedPrompt,
      completedAt: now,
      imageNumber,
      provider: result.provider,
      telemetry: result.telemetry,
    },
  };
};

const getCardImageProviderOrderInternal = (
  primary: CardImageProvider,
  allowFallback: boolean,
  paidBlast = false,
): CardImageProvider[] => {
  if (!allowFallback) return [primary];
  const candidates: CardImageProvider[] = paidBlast
    ? [primary, 'openai-image', 'gemini', 'hapa-media', 'hapa-ltx', 'local-vision']
    : [primary, 'hapa-ltx', 'hapa-media', 'openai-image', 'gemini', 'local-vision'];
  return Array.from(new Set(candidates));
};

const processCardImageQueueTaskInternal = async (
  task: CardImageQueueTask,
  reporter: (progress: CardImageQueueProgress) => void,
) => {
  const parentCoreName = String(task.coreName || task.cardId || '').trim();
  const parentRecord = normalizeCardImageSourceRecordInternal(
    parentCoreName ? await getLatestCoreRecord(parentCoreName) : null,
  );
  if (!parentRecord) {
    return {
      status: 'skipped' as const,
      generatedCount: 0,
      message: 'Card record not found',
    };
  }

  const cardContext = buildCardContextForImageInternal(task, parentRecord);
  const seriesState = await getExistingImageSeriesStateInternal(parentRecord);
  reporter({
    stage: 'ready',
    cardName: cardContext.name,
    currentImageCount: seriesState.currentImageCount,
    targetImagesPerCard: task.targetImagesPerCard,
    generatedThisTask: 0,
  });

  if (seriesState.currentImageCount >= task.targetImagesPerCard) {
    return {
      status: 'skipped' as const,
      generatedCount: 0,
      message: 'Target image count already satisfied',
    };
  }

  let workingParentRecord = parentRecord;
  let currentImageCount = seriesState.currentImageCount;
  let previousPrompt = seriesState.previousPrompt;
  let previousImagePath = seriesState.previousImagePath;
  let continuationOf = seriesState.lastImageId;
  let generatedCount = 0;
  const completions: Array<{
    cardId: string;
    parentCardId: string;
    cardName?: string;
    imageCardId: string;
    imageLocalPath: string;
    outputPreviewPath?: string;
    outputPreviewKind?: 'image' | 'video' | 'audio' | 'card';
    outputPreviewText?: string;
    completedAt: string;
    imageNumber: number;
    provider: CardImageProvider;
    telemetry?: QueueOutputTelemetryInternal;
  }> = [];

  while (currentImageCount < task.targetImagesPerCard) {
    const nextImageNumber = currentImageCount + 1;
    const providers = getCardImageProviderOrderInternal(task.provider, task.allowFallback, task.paidBlast === true && task.maxQueue === true);
    let lastError: Error | null = null;
    let generationResult: GenerateImageForCardResult | null = null;
    const outputStartedAt = new Date().toISOString();
    const outputStartedMs = Date.now();

    for (const provider of providers) {
      try {
        reporter({
          stage: 'generating',
          message: `Generating image #${nextImageNumber} with ${provider}`,
          cardName: cardContext.name,
          currentImageCount,
          targetImagesPerCard: task.targetImagesPerCard,
          currentImageNumber: nextImageNumber,
          generatedThisTask: generatedCount,
        });
        generationResult = await generateImageForCardInternal({
          cardContext,
          provider,
          workflow: 'healing',
          seriesContext: {
            imageNumber: nextImageNumber,
            previousPrompt,
            previousImagePath,
          },
        });
        break;
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    if (!generationResult) {
      throw lastError || new Error('Image generation failed for all providers');
    }

    reporter({
      stage: 'attaching',
      message: `Attaching image #${nextImageNumber}`,
      cardName: cardContext.name,
      currentImageCount,
      targetImagesPerCard: task.targetImagesPerCard,
      currentImageNumber: nextImageNumber,
      generatedThisTask: generatedCount,
    });

    const attached = await attachGeneratedImageToCardInternal({
      task,
      parentRecord: workingParentRecord,
      result: generationResult,
      imageNumber: nextImageNumber,
      continuationOf,
    });

    workingParentRecord = attached.parentRecord;
    currentImageCount += 1;
    generatedCount += 1;
    previousPrompt = generationResult.craftedPrompt;
    previousImagePath = generationResult.localPath;
    continuationOf = attached.completion.imageCardId;
    completions.push({
      ...attached.completion,
      telemetry: {
        ...(generationResult.telemetry || {}),
        durationMs: Date.now() - outputStartedMs,
        startedAt: generationResult.telemetry?.startedAt || outputStartedAt,
        completedAt: attached.completion.completedAt,
      },
    });

    reporter({
      stage: 'completed-image',
      message: `Completed image #${nextImageNumber}`,
      cardName: cardContext.name,
      currentImageCount,
      targetImagesPerCard: task.targetImagesPerCard,
      currentImageNumber: nextImageNumber,
      generatedThisTask: generatedCount,
    });
  }

  return {
    status: 'processed' as const,
    generatedCount,
    completions,
  };
};

const emitCardImageQueueStatusToRendererInternal = (status: CardImageQueueStatus) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('card-image-queue:status', status);
  }
};

let cardImageQueueBridgePromise: Promise<void> | null = null;

const setupCardImageQueueBridgeInternal = async (): Promise<void> => {
  if (cardImageQueueBridgePromise) {
    await cardImageQueueBridgePromise;
    return;
  }

  cardImageQueueBridgePromise = (async () => {
    const queue = await initCardImageQueue();
    queue.setProcessor(processCardImageQueueTaskInternal);
    queue.setStatusListener((status) => {
      emitCardImageQueueStatusToRendererInternal(status);
    });
    emitCardImageQueueStatusToRendererInternal(await queue.getStatus());
  })().catch((error) => {
    cardImageQueueBridgePromise = null;
    throw error;
  });

  await cardImageQueueBridgePromise;
};

const getLoopVideoPathFromRecordInternal = (record: any): string | undefined => {
  const cardData = record?.cardData && typeof record.cardData === 'object' ? record.cardData : null;
  const mediaPrompts = record?.mediaPrompts || record?.media_prompts || cardData?.mediaPrompts || cardData?.media_prompts || {};
  const candidates = [
    record?.loopVideoLocalPath,
    record?.loopVideo?.localPath,
    record?.video?.localPath,
    mediaPrompts?.generated_video_local,
    mediaPrompts?.generated_video_path,
  ];

  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }

  const children = [
    ...(Array.isArray(record?.children) ? record.children : []),
    ...(Array.isArray(cardData?.children) ? cardData.children : []),
  ];
  const loopChild = children.find((child: any) => {
    if (!child || typeof child !== 'object') return false;
    return child.type === 'loop-video' || child.subType === 'loop-video';
  });
  const childPath = loopChild?.videoPath || loopChild?.localPath || loopChild?.mediaLocalPath || loopChild?.path;
  return typeof childPath === 'string' && childPath.trim() ? childPath.trim() : undefined;
};

const cardLoopTaskAlreadyHasVideoInternal = async (task: CardLoopQueueTask): Promise<string | undefined> => {
  const ids = Array.from(new Set([task.parentCardId, task.cardId, task.imageId].filter(Boolean)));
  for (const id of ids) {
    const entry = await getLatestCardLibraryEntryInternal(id).catch(() => null);
    const entryVideo = getLoopVideoPathFromRecordInternal(entry);
    if (entryVideo) return entryVideo;
    const entryRecordVideo = getLoopVideoPathFromRecordInternal(entry?.cardRecord);
    if (entryRecordVideo) return entryRecordVideo;
    const coreRecord = await getLatestCoreRecord(id).catch(() => null);
    const coreVideo = getLoopVideoPathFromRecordInternal(coreRecord);
    if (coreVideo) return coreVideo;
  }
  return undefined;
};

const getCardLoopProviderOrderInternal = (
  primary: CardLoopQueueProvider,
  allowFallback: boolean,
  paidBlast = false,
): CardLoopQueueProvider[] => {
  if (!allowFallback) return [primary];
  const paidProviders: CardLoopQueueProvider[] = ['sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1'];
  const candidates: CardLoopQueueProvider[] = paidBlast
    ? [primary, ...paidProviders, 'hapa-ltx']
    : [primary, 'hapa-ltx', ...paidProviders];
  return Array.from(new Set<CardLoopQueueProvider>(candidates));
};

const getLoopVideoModelPathInternal = (provider: CardLoopQueueProvider): string => {
  if (provider === 'hapa-ltx') return HAPA_LTX_MEDIUM_VIDEO_MODEL;
  if (provider === 'xai-grok-imagine') return XAI_GROK_IMAGINE_VIDEO_MODEL;
  if (provider === 'openrouter-veo-3.1') return OPENROUTER_VEO_31_MODEL;
  return provider;
};

const getLoopVideoCostOverrideInternal = (
  result: any,
): Partial<Pick<QueueOutputTelemetryInternal, 'costUsd' | 'costCurrency' | 'costNote'>> | undefined => {
  if (!result || typeof result !== 'object') return undefined;
  const override: Partial<Pick<QueueOutputTelemetryInternal, 'costUsd' | 'costCurrency' | 'costNote'>> = {};
  if (typeof result.costUsd === 'number') override.costUsd = result.costUsd;
  if (typeof result.costCurrency === 'string') override.costCurrency = result.costCurrency;
  if (typeof result.costNote === 'string') override.costNote = result.costNote;
  return Object.keys(override).length > 0 ? override : undefined;
};

const processCardLoopQueueTaskInternal = async (
  task: CardLoopQueueTask,
  reporter: (progress: CardLoopQueueProgress) => void,
) => {
  const imagePath = String(task.imagePath || '').trim();
  if (!imagePath || !fs.existsSync(imagePath)) {
    throw new Error(`Source image not found: ${imagePath || '(empty)'}`);
  }

  const existingVideo = await cardLoopTaskAlreadyHasVideoInternal(task);
  if (existingVideo) {
    return {
      status: 'skipped' as const,
      provider: task.provider,
      videoPath: existingVideo,
      message: 'Loop video already exists for this card/image',
    };
  }

  const providers = getCardLoopProviderOrderInternal(task.provider, task.allowFallback, task.paidBlast === true);
  let lastError: Error | null = null;

  for (const provider of providers) {
    const startedAt = new Date().toISOString();
    const startedMs = Date.now();
    try {
      reporter({
        stage: 'generating',
        message: `Generating 4-second loop with ${provider}`,
        cardName: task.cardName,
      });
      const params = {
        parentCardId: task.parentCardId || task.cardId,
        imageId: task.imageId || task.cardId,
        imagePath,
        originalPrompt: renderVideoGenerationTemplateInternal('healing', task.originalPrompt, task.cardName || task.cardId),
        cardName: task.cardName || task.cardId,
        imageOrder: typeof task.imageOrder === 'number' ? task.imageOrder : 0,
      };
      const result = await createLoopVideoForImageWithProviderInternal(params, provider);
      const modelPath = getLoopVideoModelPathInternal(provider);
      reporter({
        stage: 'complete',
        message: `Loop video created with ${provider}`,
        cardName: task.cardName,
      });
      return {
        status: 'processed' as const,
        provider,
        videoCardId: result.videoCardId,
        videoPath: result.videoPath,
        loopPrompt: result.loopPrompt,
        telemetry: withQueueTimingInternal(provider, modelPath, startedAt, startedMs, getLoopVideoCostOverrideInternal(result)),
      };
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
      reporter({
        stage: 'provider-failed',
        message: `${provider}: ${lastError.message}`,
        cardName: task.cardName,
      });
    }
  }

  throw lastError || new Error('Loop generation failed for all providers');
};

const emitCardLoopQueueStatusToRendererInternal = (status: CardLoopQueueStatus) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('card-loop-queue:status', status);
  }
};

let cardLoopQueueBridgePromise: Promise<void> | null = null;

const setupCardLoopQueueBridgeInternal = async (): Promise<void> => {
  if (cardLoopQueueBridgePromise) {
    await cardLoopQueueBridgePromise;
    return;
  }

  cardLoopQueueBridgePromise = (async () => {
    const queue = await initCardLoopQueue();
    queue.setProcessor(processCardLoopQueueTaskInternal);
    queue.setStatusListener((status) => {
      emitCardLoopQueueStatusToRendererInternal(status);
    });
    emitCardLoopQueueStatusToRendererInternal(await queue.getStatus());
  })().catch((error) => {
    cardLoopQueueBridgePromise = null;
    throw error;
  });

  await cardLoopQueueBridgePromise;
};

const fetchNodeHealthInternal = async (
  baseUrl: string,
  token?: string,
): Promise<{ ok: boolean; status?: number; message?: string; data?: any }> => {
  const cleanBase = String(baseUrl || '').replace(/\/+$/g, '');
  if (!cleanBase) return { ok: false, message: 'No base URL configured' };
  const paths = ['/health', '/v1/health'];
  for (const pathName of paths) {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(`${cleanBase}${pathName}`, {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}`, Accept: 'application/json' } : { Accept: 'application/json' },
        signal: controller.signal,
      });
      const text = await response.text().catch(() => '');
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      clearTimeout(t);
      if (response.ok || pathName === paths[paths.length - 1]) {
        return {
          ok: response.ok,
          status: response.status,
          message: response.ok ? 'healthy' : response.statusText || 'unhealthy',
          data,
        };
      }
    } catch (err: any) {
      clearTimeout(t);
      if (pathName === paths[paths.length - 1]) {
        return { ok: false, message: err?.name === 'AbortError' ? 'Timed out' : err?.message || String(err) };
      }
    }
  }
  return { ok: false, message: 'Health check failed' };
};

const getCardLoopQueueTelemetryInternal = async () => {
  const providers: any[] = [];

  let ltxToken: string | undefined;
  let ltxConfigured = false;
  try {
    ltxToken = getHapaLtxNodeToken();
    ltxConfigured = true;
  } catch {
    ltxConfigured = false;
  }
  const ltxBaseUrl = getHapaLtxNodeBaseUrl();
  const ltxHealth = ltxConfigured
    ? await fetchNodeHealthInternal(ltxBaseUrl, ltxToken)
    : { ok: false, message: 'Token not configured' };
  providers.push({
    id: 'hapa-ltx',
    label: 'Local Hapa LTX Node',
    kind: 'local-video',
    configured: ltxConfigured && isHapaLtxNodeConfigured(),
    ok: ltxConfigured && ltxHealth.ok,
    baseUrl: ltxBaseUrl,
    model: HAPA_LTX_MEDIUM_VIDEO_MODEL,
    message: ltxHealth.message,
    detail: ltxHealth.data,
  });

  const openAIConfigured = !!getOpenAIApiKeyInternal();
  providers.push({
    id: 'sora-2',
    label: 'OpenAI Sora 2',
    kind: 'paid-video',
    configured: openAIConfigured,
    ok: openAIConfigured,
    model: 'sora-2',
    message: openAIConfigured ? 'API key configured' : 'OpenAI key missing',
  });
  providers.push({
    id: 'sora-2-pro',
    label: 'OpenAI Sora 2 Pro',
    kind: 'paid-video',
    configured: openAIConfigured,
    ok: openAIConfigured,
    model: 'sora-2-pro',
    message: openAIConfigured ? 'API key configured' : 'OpenAI key missing',
  });
  const xaiConfigured = !!getXaiApiKeyInternal();
  providers.push({
    id: 'xai-grok-imagine',
    label: 'xAI Grok Imagine',
    kind: 'paid-video',
    configured: xaiConfigured,
    ok: xaiConfigured,
    model: XAI_GROK_IMAGINE_VIDEO_MODEL,
    message: xaiConfigured ? 'API key configured' : 'xAI key missing',
  });
  const openRouterConfigured = !!getOpenRouterApiKeyInternal();
  providers.push({
    id: 'openrouter-veo-3.1',
    label: 'OpenRouter Veo 3.1',
    kind: 'paid-video',
    configured: openRouterConfigured,
    ok: openRouterConfigured,
    model: OPENROUTER_VEO_31_MODEL,
    message: openRouterConfigured ? 'API key configured' : 'OpenRouter key missing',
  });

  let mediaToken: string | undefined;
  let mediaConfigured = false;
  try {
    mediaToken = getHapaMediaNodeToken();
    mediaConfigured = true;
  } catch {
    mediaConfigured = false;
  }
  const mediaBaseUrl = getHapaMediaNodeBaseUrl();
  const mediaHealth = mediaConfigured
    ? await fetchNodeHealthInternal(mediaBaseUrl, mediaToken)
    : { ok: false, message: 'Token not configured' };
  providers.push({
    id: 'hapa-media',
    label: 'Hapa Media Node',
    kind: 'local-image',
    configured: mediaConfigured && isHapaMediaNodeConfigured(),
    ok: mediaConfigured && mediaHealth.ok,
    baseUrl: mediaBaseUrl,
    message: mediaHealth.ok ? 'healthy; image supplier only for this queue' : mediaHealth.message,
    detail: mediaHealth.data,
  });

  return {
    updatedAt: new Date().toISOString(),
    defaultProvider: 'hapa-ltx',
    providers,
  };
};

const BOOT_VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.m4v']);

const getVibesDirCandidates = () => {
  return [
    path.join(app.getAppPath(), '.vibes'),
    path.join(process.cwd(), '.vibes'),
    path.join(__dirname, '..', '.vibes'),
    path.join(__dirname, '..', '..', '.vibes'),
    path.join(app.getPath('userData'), '.vibes'),
  ];
};

const isBootVideoPath = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  return BOOT_VIDEO_EXTENSIONS.has(path.extname(value.trim()).toLowerCase());
};

const normalizeLocalFilePathInternal = (value: unknown): string => {
  const raw = String(value || '').trim();
  if (!raw) return '';

  const restoreLikelyMacAbsolutePath = (candidate: string) => {
    const normalized = candidate.replace(/\\/g, '/');
    if (/^\/[A-Za-z]:\//.test(normalized)) return normalized.slice(1);
    if (path.isAbsolute(normalized) || /^[A-Za-z]:\//.test(normalized)) return normalized;
    if (/^(Users|Volumes|Applications|Library|System|private|tmp|var)\//.test(normalized)) {
      return `/${normalized}`;
    }
    return normalized;
  };

  if (raw.startsWith('file://')) {
    try {
      return restoreLikelyMacAbsolutePath(fileURLToPath(raw));
    } catch {
      return restoreLikelyMacAbsolutePath(decodeURIComponent(raw.replace(/^file:(\/\/)?/i, '')));
    }
  }

  return restoreLikelyMacAbsolutePath(raw);
};

const inferMimeTypeFromPathInternal = (filePath: string): string => {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.bmp') return 'image/bmp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  return 'application/octet-stream';
};

const missingReadFileAsBase64Paths = new Set<string>();

const getVibesDir = () => {
  const candidates = getVibesDirCandidates();
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory()) return c;
    } catch {
      // ignore
    }
  }
  return null;
};

const ensureVibesDir = () => {
  const existing = getVibesDir();
  if (existing) return existing;
  const candidates = getVibesDirCandidates();
  for (const candidate of candidates) {
    try {
      fs.mkdirSync(candidate, { recursive: true });
      return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error('Could not create a boot video .vibes folder');
};

const getVibesVideoItems = () => {
  const dir = getVibesDir();
  if (!dir) return { dir: null, items: [] as any[] };
  try {
    const items = fs
      .readdirSync(dir)
      .filter((n) => BOOT_VIDEO_EXTENSIONS.has(path.extname(n).toLowerCase()))
      .slice(0, 500)
      .map((n) => {
        const full = path.join(dir, n);
        try {
          const st = fs.statSync(full);
          return {
            name: n,
            path: full,
            fileUrl: pathToFileURL(full).toString(),
            size: st.size,
            mtimeMs: st.mtimeMs,
            mtime: st.mtime.toISOString(),
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.mtimeMs - a.mtimeMs);

    return { dir, items };
  } catch {
    return { dir, items: [] as any[] };
  }
};

const getVibesVideoUrls = () => {
  return getVibesVideoItems()
    .items
    .sort((a: any, b: any) => a.size - b.size)
    .slice(0, 20)
    .map((item: any) => item.fileUrl);
};

const safeBootVideoFileName = (fileName: string, fallbackStem = 'boot-video') => {
  const ext = BOOT_VIDEO_EXTENSIONS.has(path.extname(fileName).toLowerCase())
    ? path.extname(fileName).toLowerCase()
    : '.mp4';
  const stem = path
    .basename(fileName || fallbackStem, path.extname(fileName || fallbackStem))
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || fallbackStem;
  return `${stem}${ext}`;
};

const uniqueVibesDestination = (dir: string, fileName: string) => {
  const safeName = safeBootVideoFileName(fileName);
  const ext = path.extname(safeName);
  const stem = path.basename(safeName, ext);
  let candidate = path.join(dir, safeName);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem}-${counter}${ext}`);
    counter += 1;
  }
  return candidate;
};

const pickBootVideoPathFromRecord = (record: any): string | undefined => {
  if (!record || typeof record !== 'object') return undefined;
  const cardData = record.cardData && typeof record.cardData === 'object' ? record.cardData : null;
  const mediaKind = String(record.mediaKind || record.mediaType || cardData?.mediaKind || cardData?.mediaType || '').toLowerCase();
  const candidates = [
    mediaKind === 'video' ? record.mediaLocalPath : undefined,
    mediaKind === 'video' ? cardData?.mediaLocalPath : undefined,
    record.mediaLocalPath,
    cardData?.mediaLocalPath,
    record.videoPath,
    record.outputPreviewPath,
    record.video?.localPath,
    record.wormhole?.ingest?.originalPath,
    getLoopVideoPathFromRecordInternal(record),
    cardData ? getLoopVideoPathFromRecordInternal(cardData) : undefined,
  ];
  for (const candidate of candidates) {
    const normalized = normalizeLocalFilePathInternal(candidate);
    if (isBootVideoPath(normalized) && fs.existsSync(normalized)) return normalized;
  }
  return undefined;
};

const resolveBootVideoSourceFromPayload = async (payload: any): Promise<{ sourcePath?: string; fileName?: string }> => {
  const directPath = normalizeLocalFilePathInternal(payload?.sourcePath || payload?.path || payload?.mediaLocalPath);
  if (isBootVideoPath(directPath) && fs.existsSync(directPath)) {
    return { sourcePath: directPath, fileName: payload?.fileName || path.basename(directPath) };
  }

  const card = payload?.card && typeof payload.card === 'object' ? payload.card : null;
  if (card) {
    const cardPath = pickBootVideoPathFromRecord(card);
    if (cardPath) return { sourcePath: cardPath, fileName: payload?.fileName || card.name || path.basename(cardPath) };

    const coreCandidates = Array.from(new Set([card.coreName, card.cardId, card.id].filter(Boolean).map(String)));
    for (const coreName of coreCandidates) {
      const records = await readCore(coreName, { reverse: true, limit: 24 }).catch(() => []);
      for (const raw of records) {
        try {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          const resolved = pickBootVideoPathFromRecord(parsed);
          if (resolved) return { sourcePath: resolved, fileName: payload?.fileName || card.name || path.basename(resolved) };
        } catch {
          // Ignore malformed card records.
        }
      }
    }
  }

  return {};
};

const addBootVideoToVibes = async (payload: any) => {
  const dir = ensureVibesDir();
  const { sourcePath, fileName } = await resolveBootVideoSourceFromPayload(payload);
  const bytesBase64 = typeof payload?.bytesBase64 === 'string' ? payload.bytesBase64 : '';
  const requestedName = fileName || payload?.fileName || (sourcePath ? path.basename(sourcePath) : `boot-video-${Date.now()}.mp4`);
  const destination = uniqueVibesDestination(dir, requestedName);

  if (sourcePath) {
    const resolvedSource = path.resolve(sourcePath);
    const resolvedDestination = path.resolve(destination);
    if (resolvedSource === resolvedDestination) {
      return { ok: true, item: getVibesVideoItems().items.find((item: any) => item.path === destination), dir };
    }
    await fs.promises.copyFile(resolvedSource, resolvedDestination);
  } else if (bytesBase64) {
    await fs.promises.writeFile(destination, Buffer.from(bytesBase64, 'base64'));
  } else {
    throw new Error('Drop a local video file or a video-backed card with a readable local path.');
  }

  const items = getVibesVideoItems().items;
  return { ok: true, item: items.find((item: any) => item.path === destination) || null, dir };
};

const buildSplashHtml = (videoUrls: string[]) => {
  const urls = Array.isArray(videoUrls) ? videoUrls.filter(Boolean) : [];
  const urlsJson = JSON.stringify(urls);
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Hapa Boot</title>
    <style>
      html, body { margin: 0; padding: 0; height: 100%; width: 100%; background: #000; overflow: hidden; }
      #wrap { position: fixed; inset: 0; display: grid; place-items: center; background: radial-gradient(circle at 50% 50%, rgba(0,255,255,0.08), rgba(0,0,0,1) 60%); }
      video { width: 100vw; height: 100vh; object-fit: cover; background: #000; }
      #hud { position: fixed; left: 24px; bottom: 18px; font: 12px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace; letter-spacing: 0.18em; text-transform: uppercase; color: rgba(180,255,255,0.8); }
      #hud2 { position: fixed; left: 24px; bottom: 2px; font: 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace; color: rgba(255,255,255,0.35); }
    </style>
  </head>
  <body>
    <div id="wrap">
      <video id="v" autoplay muted playsinline></video>
      <div id="hud">LOADING…</div>
      <div id="hud2">HAPA</div>
    </div>
    <script>
      const urls = ${urlsJson};
      const v = document.getElementById('v');
      let idx = 0;
      const pick = () => {
        if (!urls.length) return null;
        idx = (idx + 1) % urls.length;
        return urls[idx];
      };
      const play = (u) => {
        if (!u) return;
        try {
          v.src = u;
          v.load();
          const p = v.play();
          if (p && p.catch) p.catch(() => {});
        } catch {}
      };
      v.addEventListener('ended', () => play(pick()));
      if (urls.length) {
        idx = Math.floor(Math.random() * urls.length);
        play(urls[idx]);
      } else {
        document.getElementById('hud2').textContent = 'NO .VIBES VIDEOS FOUND';
      }
      setInterval(() => {
        if (!urls.length) return;
        if (!v.paused) return;
        play(pick());
      }, 1200);
    </script>
  </body>
</html>`;
};

const maybeShowMain = () => {
  if (!mainWindow) return;
  if (!rendererBootReady) return;
  if (!mainReadyToShow) return;

  try {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
    }
  } catch {
    // ignore
  }
  splashWindow = null;

  try {
    if (!mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  } catch {
    // ignore
  }
};

function createSplashWindow() {
  if (HAPA_STRESS_HEADLESS) {
    throw new Error('Headless stress mode');
  }
  const videos = getVibesVideoUrls();
  const html = buildSplashHtml(videos);
  const splash = new BrowserWindow({
    width: 980,
    height: 620,
    frame: false,
    transparent: false,
    backgroundColor: '#000000',
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    show: true,
    icon: getAppIconPath(),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
    },
  });

  const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  splash.loadURL(dataUrl);
  return splash;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    icon: getAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      webviewTag: true, // Enable <webview> for portal cards
    },
    autoHideMenuBar: true,
    show: false,
    backgroundColor: '#000000',
  });

  mainWindow = win;
  mainReadyToShow = false;
  win.once('ready-to-show', () => {
    mainReadyToShow = true;
    maybeShowMain();
  });

  // Add F12 keyboard shortcut to toggle dev tools
  win.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Renderer] render-process-gone:', details);
  });

  win.webContents.on('unresponsive', () => {
    console.error('[Renderer] unresponsive');
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error('[Renderer] did-fail-load:', { errorCode, errorDescription, validatedURL });
  });

  win.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const prefix = `[RendererConsole:${level}]`;
    if (sourceId && line) {
      console.error(prefix, message, `(${sourceId}:${line})`);
      return;
    }
    console.error(prefix, message);
  });

  win.webContents.on('did-finish-load', () => {
    console.log('[Renderer] did-finish-load:', win.webContents.getURL());

    if (HAPA_STRESS_MEMORY) {
      runMemoryStressTest(win).catch((err) => {
        console.error('[StressTest] Failed:', err);
      });
    }
  });

  // Strip X-Frame-Options and CSP frame-ancestors headers to allow embedding external sites
  // This enables portal cards to embed any website regardless of their framing policies
  win.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const headers = details.responseHeaders || {};

    // Remove headers that block iframe embedding (case-insensitive)
    const headersToRemove = ['x-frame-options', 'content-security-policy', 'content-security-policy-report-only'];
    for (const key of Object.keys(headers)) {
      if (headersToRemove.includes(key.toLowerCase())) {
        delete headers[key];
      }
    }

    callback({ responseHeaders: headers });
  });

  // Handle webview permissions for portal cards
  win.webContents.session.setPermissionRequestHandler((webContents, permission, callback) => {
    // Allow common permissions for embedded sites
    const allowedPermissions = ['media', 'geolocation', 'notifications', 'midi', 'pointerLock', 'fullscreen', 'clipboard-read'];
    if (allowedPermissions.includes(permission)) {
      callback(true);
    } else {
      callback(false);
    }
  });

  if (HAPA_STRESS_HEADLESS) {
    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Hapa Stress Headless</title>
  </head>
  <body style="background:#000;color:#0ff;font-family:monospace;">
    <div>Hapa Stress Headless Mode</div>
    <script>
      window.__HAPA_STRESS_HEADLESS__ = true;
    </script>
  </body>
</html>`;
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
    win.loadURL(dataUrl);
  } else if (isDev) {
    const devUrl =
      process.env.VITE_DEV_SERVER_URL ||
      process.env.ELECTRON_RENDERER_URL ||
      'http://localhost:5173';
    win.loadURL(devUrl);
    // win.webContents.openDevTools(); // Use F12 to toggle
  } else {
    win.loadFile(path.join(__dirname, '../dist-renderer/index.html'));
  }

  // Initialize Pipeline Manager
  initPipeline(win);
  initFormationStore();
  initSkillCardForge(win);
  ipcMain.handle('hapa-boot-videos:list', async () => {
    const result = getVibesVideoItems();
    return {
      ok: true,
      dir: result.dir || ensureVibesDir(),
      items: result.items,
      count: result.items.length,
      supportedExtensions: Array.from(BOOT_VIDEO_EXTENSIONS),
    };
  });

  ipcMain.handle('hapa-boot-videos:open-folder', async () => {
    const dir = ensureVibesDir();
    await shell.openPath(dir);
    const result = getVibesVideoItems();
    return { ok: true, dir, items: result.items, count: result.items.length };
  });

  ipcMain.handle('hapa-boot-videos:add', async (_event, payload: any) => {
    const added = await addBootVideoToVibes(payload || {});
    const result = getVibesVideoItems();
    return { ...added, items: result.items, count: result.items.length };
  });

  ipcMain.handle('hapa-boot-videos:remove', async (_event, payload: { path?: string; name?: string }) => {
    const dir = ensureVibesDir();
    const requestedPath = normalizeLocalFilePathInternal(payload?.path);
    const target = requestedPath || (payload?.name ? path.join(dir, path.basename(payload.name)) : '');
    if (!target) throw new Error('A boot video path or name is required.');
    const resolvedDir = path.resolve(dir);
    const resolvedTarget = path.resolve(target);
    if (!resolvedTarget.startsWith(`${resolvedDir}${path.sep}`)) {
      throw new Error('Refusing to remove a file outside the boot video folder.');
    }
    if (fs.existsSync(resolvedTarget)) {
      await fs.promises.unlink(resolvedTarget);
    }
    const result = getVibesVideoItems();
    return { ok: true, dir, items: result.items, count: result.items.length };
  });

  ipcMain.handle('generation-templates:get', async () => {
    return getGenerationTemplateSettings();
  });

  ipcMain.handle('generation-templates:save', async (_event, payload: any) => {
    return saveGenerationTemplateSettings(payload || {});
  });

  ipcMain.handle('card-loop-queue:telemetry', async () => {
    return getCardLoopQueueTelemetryInternal();
  });

  ipcMain.handle('overwatch:list-flows', async () => {
    return listOverwatchFlows(getOverwatchRoot());
  });

  ipcMain.handle('overwatch:get-flow', async (_event, payload: { id?: string }) => {
    return getOverwatchFlow(getOverwatchRoot(), payload?.id || '');
  });

  ipcMain.handle('overwatch:board-status', async (_event, payload: { projectId?: string } = {}) => {
    return getOverwatchBoardWritebackStatus(
      resolveOverwatchKanbanRoot(),
      payload?.projectId || DEFAULT_OVERWATCH_PROJECT_ID,
    );
  });

  ipcMain.handle('overwatch:append-board-event', async (_event, payload: any = {}) => {
    return appendOverwatchBoardEvent(payload || {}, {
      rootAbs: resolveOverwatchKanbanRoot(),
      projectId: payload?.projectId || DEFAULT_OVERWATCH_PROJECT_ID,
      dryRun: payload?.dryRun === true,
    });
  });

  ipcMain.handle('phone-bridge:start', async (_event, payload: { session?: string } = {}) => {
    return ensurePhoneBridgeInternal(payload?.session);
  });

  ipcMain.handle('phone-bridge:info', async (_event, payload: { session?: string } = {}) => {
    if (!phoneBridgeHandle) return ensurePhoneBridgeInternal(payload?.session);
    return phoneBridgeHandle.getInfo(payload?.session);
  });

  ipcMain.handle('phone-bridge:stop', async () => {
    return closePhoneBridgeInternal();
  });

  ipcMain.handle('hapa-master:snapshot', async () => {
    return buildHapaMasterSnapshot();
  });

  ipcMain.handle('hapa-master:node-status', async (_event, payload: { id?: string }) => {
    const definition = findHapaMasterNodeDefinition(payload?.id || '');
    if (!definition) throw new Error(`Unknown Hapa node: ${payload?.id || '(empty)'}`);
    return buildHapaMasterNodeSnapshot(definition);
  });

  ipcMain.handle('hapa-master:spawn-sub-app', async (_event, payload: { id?: string; test?: boolean }) => {
    const definition = findHapaMasterNodeDefinition(payload?.id || '');
    if (!definition) {
      throw new Error(`Unknown Hapa node: ${payload?.id || '(empty)'}`);
    }
    return spawnHapaMasterSubAppWindow(definition, { test: payload?.test === true });
  });

  ipcMain.handle('hapa-master:open-url', async (_event, payload: { id?: string; url?: string }) => {
    const definition = payload?.id ? findHapaMasterNodeDefinition(payload.id) : null;
    const targetUrl = payload?.url || definition?.uiUrl || definition?.baseUrl || (definition?.route ? getRendererRouteUrl(definition.route) : '');
    if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
      await shell.openExternal(targetUrl);
      return { ok: true, url: targetUrl };
    }
    if (definition?.repoPath) {
      const error = await shell.openPath(definition.repoPath);
      if (error) throw new Error(error);
      return { ok: true, path: definition.repoPath };
    }
    throw new Error('A local http(s) URL or repo path is required to open externally.');
  });

  ipcMain.handle('hapa-master:control-node', async (_event, payload: { id?: string; action?: HapaMasterControlAction }) => {
    const definition = findHapaMasterNodeDefinition(payload?.id || '');
    if (!definition) {
      throw new Error(`Unknown Hapa node: ${payload?.id || '(empty)'}`);
    }
    const action = payload?.action || 'start';
    const result = await controlHapaMasterNode(definition, action);
    const node = await buildHapaMasterNodeSnapshot(definition);
    return { ok: true, action, result, node };
  });

  const requireAtlas = async () => {
    const store = getAtlasStore() || await initAtlasStore();
    if (!store || !store.isReady()) {
      throw new Error('Atlas store is not ready.');
    }
    return store;
  };

  ipcMain.handle('atlas:get-stats', async () => {
    const atlasStore = await requireAtlas();
    return atlasStore.getStats();
  });

  ipcMain.handle('atlas:search', async (_event, payload: any) => {
    const atlasStore = await requireAtlas();
    return { ...atlasStore.search(payload || {}), projection: getAtlasOverwindStatus(atlasStore) };
  });

  ipcMain.handle('atlas:overwind-status', async () => getAtlasOverwindStatus(await requireAtlas()));
  ipcMain.handle('atlas:overwind-rebuild', async () => rebuildAtlasFromOverwind(await requireAtlas()));
  ipcMain.handle('atlas:overwind-sync', async () => syncAtlasFromOverwind(await requireAtlas()));

  ipcMain.handle('card-library:overwind-get', async (_event, payload: any) => getOverwindCard(String(payload?.cardId || '')));
  ipcMain.handle('card-library:overwind-history', async (_event, payload: any) => getOverwindCardHistory(String(payload?.cardId || '')));
  ipcMain.handle('card-library:overwind-comments', async (_event, payload: any) => getOverwindCardComments(String(payload?.cardId || '')));
  ipcMain.handle('card-library:overwind-lineage', async (_event, payload: any) => getOverwindCardLineage(String(payload?.cardId || '')));

  ipcMain.handle('atlas:get-orphans', async (_event, payload: { limit?: number }) => {
    const atlasStore = await requireAtlas();
    return { ok: true, items: atlasStore.getOrphanAssets(payload?.limit || 100) };
  });

  ipcMain.handle('atlas:query', async (_event, payload: { sql?: string; limit?: number }) => {
    const atlasStore = await requireAtlas();
    return { ok: true, ...atlasStore.runReadOnlySql(payload?.sql || '', payload?.limit || 200) };
  });

  ipcMain.handle('atlas:append-context-attribute', async (_event, payload: any) => {
    const atlasStore = await requireAtlas();
    return { ok: true, attribute: atlasStore.appendContextAttribute(payload || {}) };
  });

  ipcMain.handle('atlas:get-context-attributes', async (_event, payload: { entityId?: string; contextId?: string; activeOnly?: boolean }) => {
    const atlasStore = await requireAtlas();
    if (!payload?.entityId) throw new Error('entityId is required.');
    return {
      ok: true,
      attributes: atlasStore.getContextAttributes({
        entityId: payload.entityId,
        contextId: payload.contextId,
        activeOnly: payload.activeOnly,
      }),
    };
  });

  ipcMain.handle('atlas:upsert-asset-analysis', async (_event, payload: any) => {
    const atlasStore = await requireAtlas();
    return { ok: true, analysis: atlasStore.upsertAssetAnalysis(payload || {}) };
  });

  ipcMain.handle('atlas:get-asset-analysis', async (_event, payload: { entityId?: string; limit?: number }) => {
    const atlasStore = await requireAtlas();
    return {
      ok: true,
      analyses: atlasStore.getAssetAnalyses({
        entityId: payload?.entityId,
        limit: payload?.limit || 50,
      }),
    };
  });

  ipcMain.handle('atlas:get-analysis-queue', async (_event, payload: { status?: string; entityId?: string; limit?: number }) => {
    const atlasStore = await requireAtlas();
    return {
      ok: true,
      stats: atlasStore.getAnalysisQueueStats(),
      jobs: atlasStore.getAnalysisJobs(payload || {}),
    };
  });

  ipcMain.handle('atlas:analyze-assets', async (_event, payload: {
    limit?: number;
    force?: boolean;
    entityIds?: string[];
    model?: string;
    provider?: 'local' | 'gemini';
    context?: string;
    maxBytes?: number;
  }) => {
    const atlasStore = await requireAtlas();
    return runAtlasAssetAnalysis(atlasStore, {
      ...(payload || {}),
      geminiApiKey: payload?.provider === 'gemini' ? (store.get('geminiKey') as string | undefined) : undefined,
    });
  });

  ipcMain.handle('atlas:heal', async (_event, payload: { roots?: string[]; maxFiles?: number; cardLimit?: number }) => {
    const atlasStore = await requireAtlas();
    const roots = Array.isArray(payload?.roots) && payload.roots.length > 0
      ? payload.roots.map(String)
      : getAtlasDefaultRoots();
    const [scan, cards] = await Promise.all([
      atlasStore.scanFiles({ roots, maxFiles: payload?.maxFiles || 5000 }),
      reconcileAtlasCardLibraryInternal({ limit: payload?.cardLimit, full: true }),
    ]);
    const analysisQueue = atlasStore.queueAssetAnalysisJobs({
      limit: Math.min(payload?.maxFiles || 1000, 1000),
      source: 'atlas-heal',
    });
    const contextCompaction = atlasStore.compactCanonicalContextAttributes();
    return {
      ok: true,
      scan,
      cards,
      analysisQueue,
      analysisQueueStats: atlasStore.getAnalysisQueueStats(),
      contextCompaction,
      stats: atlasStore.getStats(),
      orphanAssets: atlasStore.getOrphanAssets(25),
    };
  });

  // Initialize Thor's Hamma Manager
  thorsHammaManager.setWindow(win);
  ipcMain.handle('thor:process-url', async (event, { url, handCards }) => {
    return thorsHammaManager.processUrl(url, handCards);
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  // Settings IPC handlers
  ipcMain.handle('get-settings', () => {
    const wormhole = (store.get(WORMHOLE_SETTINGS_KEY, {}) as any) || {};
    const settingsObj = (store.get('settings') as any) || {};
    return {
      geminiKey: store.get('geminiKey', ''),
      openaiKey: store.get('openaiKey', ''),
      xaiKey: store.get('xaiKey', '') || settingsObj.xaiKey || '',
      openrouterKey: store.get('openrouterKey', '') || settingsObj.openrouterKey || '',
      aimlapiKey: settingsObj.aimlapiKey || '',
      firebaseConfig: store.get('firebaseConfig', ''),
      revidKey: store.get('revidKey', ''),
      wormhole,
    };
  });

  ipcMain.handle(
    'save-settings',
    (
      _event,
      settings: {
        geminiKey: string;
        openaiKey: string;
        xaiKey?: string;
        openrouterKey?: string;
        aimlapiKey: string;
        firebaseConfig: string;
        revidKey: string;
        wormhole?: any;
      },
    ) => {
      store.set('geminiKey', settings.geminiKey);
      store.set('openaiKey', settings.openaiKey);
      store.set('xaiKey', settings.xaiKey || '');
      store.set('openrouterKey', settings.openrouterKey || '');
      store.set('firebaseConfig', settings.firebaseConfig);
      store.set('revidKey', settings.revidKey);
      store.set(WORMHOLE_SETTINGS_KEY, settings.wormhole || {});

      // Save AIMLAPI key under 'settings' object (where AimlApiClient reads it from)
      const existingSettings = store.get('settings') as any || {};
      existingSettings.aimlapiKey = settings.aimlapiKey;
      existingSettings.xaiKey = settings.xaiKey || '';
      existingSettings.openrouterKey = settings.openrouterKey || '';
      store.set('settings', existingSettings);

      return true;
    },
  );

  // Llama runtime settings & status
  ipcMain.handle('get-llama-settings', () => {
    return getLlamaSettingsInternal();
  });

  ipcMain.handle(
    'save-llama-settings',
    (_event, settings: LlamaSettingsInternal) => {
      const next: LlamaSettingsInternal = {
        serverPath: settings.serverPath || '',
        modelsDir: settings.modelsDir || path.join(app.getPath('userData'), 'llama-models'),
        defaultModel: settings.defaultModel || '',
        port: typeof settings.port === 'number' && settings.port > 0 ? settings.port : 8080,
        autoStart: settings.autoStart === true,
        favorites: Array.isArray(settings.favorites) ? settings.favorites : [],
      };
      saveLlamaSettingsInternal(next);
      return true;
    },
  );

  ipcMain.handle('get-llama-status', () => {
    return getLlamaStatusInternal();
  });

  ipcMain.handle('start-llama-server', async () => {
    return startLlamaServerInternal();
  });

  ipcMain.handle('stop-llama-server', () => {
    return stopLlamaServerInternal();
  });

  ipcMain.handle('list-llama-local-models', async () => {
    return listLlamaLocalModelsInternal();
  });

  ipcMain.handle(
    'delete-llama-model',
    async (
      _event,
      payload: {
        path: string;
      },
    ) => {
      if (!payload || !payload.path) {
        throw new Error('Model path is required.');
      }
      await deleteLlamaModelInternal(payload.path);
      return true;
    },
  );

  ipcMain.handle(
    'download-llama-model',
    async (
      _event,
      payload: {
        url: string;
        fileName?: string;
      },
    ) => {
      const { url, fileName } = payload || ({} as any);
      if (!url || typeof url !== 'string') {
        throw new Error('Model URL is required.');
      }

      const settings = getLlamaSettingsInternal();
      const destDir = settings.modelsDir;
      await fs.promises.mkdir(destDir, { recursive: true });

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url);
      } catch {
        throw new Error('Invalid model URL.');
      }

      const finalName =
        typeof fileName === 'string' && fileName.trim().length > 0
          ? fileName.trim()
          : path.basename(parsedUrl.pathname) || 'model.gguf';

      const destPath = path.join(destDir, finalName);

      await new Promise<void>((resolve, reject) => {
        const client = parsedUrl.protocol === 'http:' ? http : https;
        const request = client.get(parsedUrl, (response) => {
          if (response.statusCode && response.statusCode >= 400) {
            reject(new Error(`Download failed with status ${response.statusCode}`));
            response.resume();
            return;
          }

          const fileStream = fs.createWriteStream(destPath);
          response.pipe(fileStream);

          fileStream.on('finish', () => {
            fileStream.close(() => resolve());
          });

          fileStream.on('error', (err) => {
            fileStream.close(() => reject(err));
          });
        });

        request.on('error', (err) => {
          reject(err);
        });
      });

      return { path: destPath };
    },
  );

  ipcMain.handle(
    'hf-search-gguf-models',
    async (
      _event,
      payload: {
        query: string;
      },
    ) => {
      const { query } = payload || ({} as any);
      if (!query || typeof query !== 'string') {
        return [];
      }
      return searchHfGGUFModelsInternal(query);
    },
  );

  // --- Local Vision IPC Handlers ---

  ipcMain.handle('get-local-vision-settings', () => {
    return getLocalVisionSettingsInternal();
  });

  ipcMain.handle(
    'save-local-vision-settings',
    (_event, settings: LocalVisionSettingsInternal) => {
      saveLocalVisionSettingsInternal(settings);
      return true;
    }
  );

  ipcMain.handle('get-local-vision-status', () => {
    return getLocalVisionStatusInternal();
  });

  ipcMain.handle('start-local-vision', async () => {
    return startVisionServerInternal();
  });

  ipcMain.handle('stop-local-vision', () => {
    return stopVisionServerInternal();
  });

  ipcMain.handle('list-vision-models', async () => {
    const status = getLocalVisionStatusInternal();
    if (!status.running || !status.port) {
      throw new Error('Vision server is not running.');
    }
    const settings = getLocalVisionSettingsInternal();
    const params = new URLSearchParams();
    if (settings.modelsDir) {
      params.set('cache_dir', settings.modelsDir);
    }

    try {
      const response = await fetch(`http://127.0.0.1:${status.port}/models?${params.toString()}`);
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      return await response.json();
    } catch (e: any) {
      throw new Error(`Failed to list models: ${e.message}`);
    }
  });

  ipcMain.handle('download-vision-model', async (_event, payload: { repo_id: string; variant?: string }) => {
    const status = getLocalVisionStatusInternal();
    if (!status.running || !status.port) {
      throw new Error('Vision server is not running.');
    }
    if (!payload.repo_id) throw new Error('repo_id is required');

    const settings = getLocalVisionSettingsInternal();

    try {
      const response = await fetch(`http://127.0.0.1:${status.port}/models/download`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo_id: payload.repo_id,
          cache_dir: settings.modelsDir,
          variant: payload.variant
        })
      });
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      return await response.json();
    } catch (e: any) {
      throw new Error(`Failed to trigger download: ${e.message}`);
    }
  });

  ipcMain.handle('generate-local-image', async (_event, payload: any) => {
    const status = getLocalVisionStatusInternal();
    if (!status.running || !status.port) {
      throw new Error('Vision server is not running.');
    }
    try {
      const response = await fetch(`http://127.0.0.1:${status.port}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Generation failed: ${errText}`);
      }
      return await response.json();
    } catch (e: any) {
      throw new Error(`Failed to generate image: ${e.message}`);
    }
  });

  ipcMain.handle(
    'revid-estimate-credits',
    async (
      _event,
      payload: {
        creationParams: any;
      },
    ) => {
      const { creationParams } = payload || ({} as any);
      if (!creationParams) {
        throw new Error('creationParams are required for Revid credits estimation.');
      }
      return callRevidApi('/calculate-credits', 'POST', { creationParams });
    },
  );

  ipcMain.handle(
    'revid-render',
    async (
      _event,
      payload: {
        webhook?: string;
        resolution?: string;
        compression?: number;
        frameRate?: number;
        creationParams: any;
      },
    ) => {
      if (!payload || !payload.creationParams) {
        throw new Error('creationParams are required to render a Revid video.');
      }
      return callRevidApi('/render', 'POST', payload);
    },
  );

  ipcMain.handle(
    'revid-get-status',
    async (
      _event,
      payload: {
        pid: string;
      },
    ) => {
      const { pid } = payload || ({} as any);
      if (!pid || typeof pid !== 'string') {
        throw new Error('pid is required to get Revid project status.');
      }
      return callRevidApi(`/status?pid=${encodeURIComponent(pid)}`, 'GET');
    },
  );

  ipcMain.handle(
    'revid-list-projects',
    async (
      _event,
      payload: {
        limit?: number;
      },
    ) => {
      const { limit } = payload || ({} as any);
      const safeLimit =
        typeof limit === 'number' && limit > 0 && limit <= 50 ? limit : 10;
      return callRevidApi(`/projects?limit=${safeLimit}`, 'GET');
    },
  );

  ipcMain.handle(
    'revid-search-media',
    async (
      _event,
      payload: {
        search?: string;
        mediaType?: string;
        topK?: number;
      },
    ) => {
      const { search, mediaType, topK } = payload || ({} as any);

      const params = new URLSearchParams();
      if (typeof search === 'string' && search.trim()) {
        params.set('search', search.trim());
      }
      if (typeof mediaType === 'string' && mediaType && mediaType !== 'all') {
        params.set('mediaType', mediaType);
      }
      const safeTopK =
        typeof topK === 'number' && topK > 0
          ? Math.min(Math.max(topK, 1), 100)
          : 50;
      params.set('topK', String(safeTopK));

      const query = params.toString();
      const pathWithQuery = query ? `/media-search?${query}` : '/media-search';
      const data = await callRevidMediaApi(pathWithQuery);

      const rawResults = Array.isArray(data?.results) ? data.results : [];
      const normalized: RevidMediaItemInternal[] = [];
      for (const raw of rawResults) {
        const item = normalizeRevidMediaItem(raw);
        if (item) normalized.push(item);
      }

      return {
        results: normalized,
        count: typeof data?.count === 'number' ? data.count : normalized.length,
      };
    },
  );

  ipcMain.handle(
    'revid-download-media',
    async (
      _event,
      payload: { mediaUrl: string; id: string; type?: string; fileType?: string },
    ) => {
      const { mediaUrl, id, type, fileType } = payload || ({} as any);
      if (!mediaUrl || typeof mediaUrl !== 'string') {
        throw new Error('mediaUrl is required to download Revid media.');
      }
      if (!id || typeof id !== 'string') {
        throw new Error('id is required to download Revid media.');
      }
      return downloadRevidMediaInternal({ mediaUrl, id, type, fileType });
    },
  );

  // OpenAI realtime audio sessions (prototype)
  ipcMain.handle('openai-audio-start-session', () => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const session: OpenAIAudioSession = {
      id,
      createdAt: new Date().toISOString(),
      fullText: '',
    };
    openAIAudioSessions.set(id, session);
    return { sessionId: id };
  });

  ipcMain.handle(
    'openai-audio-append-chunk',
    async (
      _event,
      payload: {
        sessionId: string;
        base64: string;
        mimeType: string;
      },
    ) => {
      const { sessionId, base64, mimeType } = payload || ({} as any);
      if (!sessionId || typeof sessionId !== 'string') {
        throw new Error('Audio sessionId is required.');
      }
      const session = openAIAudioSessions.get(sessionId);
      if (!session) {
        throw new Error('Audio session not found.');
      }

      const apiKey = store.get('openaiKey') as string | undefined;
      if (!apiKey) {
        throw createProviderIpcError({
          provider: 'openai',
          model: 'whisper-1',
          error: 'OpenAI API Key not found. Please configure it in Settings.',
          code: 'missing_api_key',
        });
      }

      try {
        const text = (await transcribeAudioWithOpenAI(base64, mimeType, apiKey)).trim();
        if (!text) {
          return { sessionId, delta: '', fullText: session.fullText };
        }

        const separator = session.fullText ? ' ' : '';
        const fullText = `${session.fullText}${separator}${text}`;
        session.fullText = fullText;
        openAIAudioSessions.set(sessionId, session);

        broadcastAudioTranscript(sessionId, text, fullText);

        return { sessionId, delta: text, fullText };
      } catch (error: any) {
        console.error('OpenAI audio chunk transcription failed:', error);
        throw new Error(error?.message || 'Failed to transcribe audio chunk');
      }
    },
  );

  ipcMain.handle(
    'openai-audio-stop-session',
    (_event, payload: { sessionId: string }) => {
      const { sessionId } = payload || ({} as any);
      if (!sessionId || typeof sessionId !== 'string') {
        throw new Error('Audio sessionId is required.');
      }
      const session = openAIAudioSessions.get(sessionId);
      if (!session) {
        return { sessionId, fullText: '' };
      }
      openAIAudioSessions.delete(sessionId);
      return { sessionId, fullText: session.fullText };
    },
  );

  ipcMain.handle('get-admin-settings', () => {
    return getAdminSettings();
  });

  ipcMain.handle(
    'save-admin-settings',
    (_event, settings: Partial<AdminSettings>) => {
      saveAdminSettings(settings);
      return true;
    },
  );

  // Media download handler
  ipcMain.handle('save-media', async (_event, { mediaPath, suggestedFilename, mediaType }: { mediaPath: string; suggestedFilename?: string; mediaType?: 'image' | 'video' }) => {
    try {
      const { dialog } = require('electron');

      // Determine file extension from media type or filename
      const ext = mediaType === 'video' ? '.mp4' : '.png';
      const defaultFilename = suggestedFilename || `hapa_${Date.now()}${ext}`;

      // Show save dialog
      const { filePath, canceled } = await dialog.showSaveDialog({
        title: 'Save Media',
        defaultPath: defaultFilename,
        filters: mediaType === 'video'
          ? [{ name: 'Video Files', extensions: ['mp4', 'mov', 'webm'] }]
          : [{ name: 'Image Files', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      });

      if (canceled || !filePath) {
        return { success: false, canceled: true };
      }

      // Read the media file
      let sourceFile = mediaPath;
      // If it's a file:// URL, strip the protocol
      if (sourceFile.startsWith('file://')) {
        sourceFile = sourceFile.substring(7);
      }

      // Copy the file to the chosen location
      await fs.promises.copyFile(sourceFile, filePath);

      console.log('[Media Download] Saved to:', filePath);
      return { success: true, path: filePath };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[Media Download] Error:', error);
      return { success: false, error: errorMessage };
    }
  });

  // Media export handler - saves directly to configured directory
  ipcMain.handle('export-media', async (_event, { mediaPath, fileName, mediaType }: { mediaPath: string; fileName: string; mediaType?: 'image' | 'video' }) => {
    try {
      // Get export directory from admin settings
      const adminSettings = (store.get('adminSettings') || {}) as any;
      const exportDir = adminSettings.exportDirectory || path.join(app.getPath('downloads'), 'HapaExports');

      // Ensure export directory exists
      await fs.promises.mkdir(exportDir, { recursive: true });

      // Prepare source file
      let sourceFile = mediaPath;
      if (sourceFile.startsWith('file://')) {
        sourceFile = sourceFile.substring(7);
      }

      // Create destination path
      const destPath = path.join(exportDir, fileName);

      // Copy file to export directory
      await fs.promises.copyFile(sourceFile, destPath);

      console.log('[Media Export] Exported to:', destPath);
      return { success: true, path: destPath };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[Media Export] Error:', error);
      return { success: false, error: errorMessage };
    }
  });


  // Bulk export all media handler - processes all cards in background
  ipcMain.handle('export-all-media', async (_event) => {
    try {
      console.log('[Bulk Export] Starting bulk media export...');

      // Get admin settings for export directory
      const adminSettings = (store.get('adminSettings') || {}) as any;
      const exportDir = adminSettings.exportDirectory || path.join(app.getPath('downloads'), 'HapaExports');

      // Ensure export directory exists
      await fs.promises.mkdir(exportDir, { recursive: true });

      // Get all cards directly from Hypercore source of truth
      const rawItems = await readCore(CARD_LIBRARY_CORE_NAME);
      const cardMap = new Map();

      // Deduplicate cards (last write wins)
      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'string') continue;
        try {
          const data = JSON.parse(raw);
          if (data && (data.cardId || data.id)) {
            const id = data.cardId || data.id;
            cardMap.set(id, data);
          }
        } catch { }
      }

      console.log(`[Bulk Export] Found ${cardMap.size} unique cards in index`);

      const cardsWithMedia: Array<{ cardId: string; name: string; metadata: any }> = [];

      for (const data of cardMap.values()) {
        const cardId = data.cardId || data.id;
        const name = data.name || 'Untitled';

        const cardData = data.cardData || {};
        const mediaPrompts = data.mediaPrompts || cardData.mediaPrompts || {};

        const possiblePaths = [
          data.mediaLocalPath,
          data.thumbnail,
          cardData.mediaLocalPath,
          cardData.image?.localPath,
          cardData.video?.localPath,
          mediaPrompts.generated_image_local,
          mediaPrompts.generated_video_local
        ].filter(p => p && typeof p === 'string' && !p.startsWith('http'));

        if (possiblePaths.length > 0) {
          const mainPath = possiblePaths[0];
          cardsWithMedia.push({
            cardId,
            name,
            metadata: {
              mediaLocalPath: mainPath,
              mediaKind: data.mediaKind || (mainPath.endsWith('.mp4') ? 'video' : 'image'),
              coreDiscoveryKey: data.coreDiscoveryKey
            }
          });
        }
      }

      console.log(`[Bulk Export] Found ${cardsWithMedia.length} cards with media`);

      // Process exports in background (async, non-blocking)
      setImmediate(async () => {
        let exported = 0;
        let failed = 0;

        for (const card of cardsWithMedia) {
          try {
            const metadata = card.metadata || {};
            const imgPath = metadata.generated_image_local || metadata.mediaLocalPath || metadata.thumbnail;

            if (!imgPath) continue;

            // Generate detailed filename
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
            const cardId = card.cardId || 'unknown';
            const hypercoreDID = metadata.coreDiscoveryKey || 'no-did';
            // Truncate name to avoid Windows MAX_PATH issues
            const cardName = (card.name || 'untitled').replace(/[^a-z0-9]/gi, '_').toLowerCase().slice(0, 50);

            // Determine file extension
            const isVideo = metadata.mediaKind === 'video';
            const ext = isVideo ? '.mp4' : '.png';

            const fileName = `${cardName}_${timestamp}_${cardId}_${hypercoreDID}${ext}`;

            // Prepare source file
            let sourceFile = imgPath;
            if (sourceFile.startsWith('file://')) {
              sourceFile = sourceFile.substring(7);
            }

            // Create destination path
            const destPath = path.join(exportDir, fileName);

            // Copy file
            await fs.promises.copyFile(sourceFile, destPath);
            exported++;

            // Log progress every 10 files
            if (exported % 10 === 0) {
              console.log(`[Bulk Export] Progress: ${exported}/${cardsWithMedia.length}`);
            }
          } catch (error) {
            console.error(`[Bulk Export] Failed to export card ${card.cardId}:`, error);
            failed++;
          }
        }

        console.log(`[Bulk Export] Complete! Exported: ${exported}, Failed: ${failed}`);
      });

      // Return immediately with queue info
      return { success: true, totalCards: cardsWithMedia.length, exportDir };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('[Bulk Export] Error:', error);
      return { success: false, error: errorMessage };
    }
  });

  // Save Prototype Handler
  ipcMain.handle('save-prototype', async (_event, { title, content }: { title: string; content: string }) => {
    try {
      console.log(`[Save Prototype] Saving: ${title}`);

      // 1. Save HTML file locally
      const prototypesDir = path.join(app.getPath('userData'), 'prototypes');
      await fs.promises.mkdir(prototypesDir, { recursive: true });
      const filename = `${title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${Date.now()}.html`;
      const filePath = path.join(prototypesDir, filename);
      await fs.promises.writeFile(filePath, content, 'utf8');
      console.log(`[Save Prototype] File written: ${filePath}`);

      // 2. Create Card Core
      const crypto = require('crypto');
      const cardId = crypto.randomUUID();
      const cardCoreName = `card-${cardId}`;

      // Create the core (ensure p2p module functions are available)
      await createCore(cardCoreName);

      // Construct Card Record
      const cardRecord = {
        id: cardId,
        type: 'prototype',
        title: title,
        description: 'AI Generated Prototype',
        createdAt: Date.now(),
        mediaLocalPath: filePath, // Normalized path
        mediaKind: 'html',
        tags: ['prototype', 'html', 'ui', 'generated'],
        cardData: {
          htmlPath: filePath,
          htmlContent: content,
          source: 'hapa-forge'
        }
      };

      // Write to Card Core
      await appendToCore(cardCoreName, JSON.stringify(cardRecord));

      // 3. Add to Card Library Index
      // Get the key (we might need to read core props, but appendToCore usually handles it if we don't need key immediately)
      // Actually we want the key for the index.
      // We can just put coreName in index, the p2p logic handles resolving.

      const indexEntry = {
        cardId: cardId,
        coreName: cardCoreName,
        // coreDiscoveryKey: ... (optional if using name resolution)
        name: title,
        mediaLocalPath: filePath,
        mediaKind: 'html',
        timestamp: Date.now(),
        cardData: cardRecord
      };

      await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(indexEntry));
      console.log(`[Save Prototype] Card created: ${cardId}`);

      return { success: true, cardId, filePath };
    } catch (error) {
      console.error('[Save Prototype] Error:', error);
      return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
    }
  });


  // Vertex AI Settings handlers
  ipcMain.handle('get-vertex-ai-settings', () => {
    const { getVertexAISettings } = require('./vertexai');
    return getVertexAISettings();
  });

  ipcMain.handle('save-vertex-ai-settings', (_event, settings: any) => {
    const { saveVertexAISettings, resetVertexAIClient } = require('./vertexai');
    saveVertexAISettings(settings);
    resetVertexAIClient(); // Reset client to pick up new settings
    return true;
  });

  ipcMain.handle('test-vertex-ai-connection', async () => {
    const { getVertexAIClient, isVertexAIConfigured } = require('./vertexai');
    if (!isVertexAIConfigured()) {
      return { success: false, message: 'Vertex AI is not configured. Please enter Project ID and API Key.' };
    }
    const client = getVertexAIClient();
    return await client.testConnection();
  });

  ipcMain.handle('get-vertex-ai-models', () => {
    const { MODEL_SHORTHAND_MAP, MODEL_DISPLAY_NAMES, VERTEX_REGIONS } = require('./vertexai');
    return {
      models: Object.entries(MODEL_SHORTHAND_MAP).map(([shorthand, modelId]) => ({
        shorthand,
        modelId,
        displayName: MODEL_DISPLAY_NAMES[shorthand] || shorthand,
      })),
      regions: VERTEX_REGIONS,
    };
  });

  // Generate image for a card using LLM to craft prompt, then image model
  ipcMain.handle(
    'generate-image-for-card',
    async (_event, payload: GenerateImageForCardPayload) => {
      return generateImageForCardInternal(payload);
    },
  );

  // Create looping video from an image (one-click loop generation)
  ipcMain.handle(
    'create-loop-video-for-image',
    async (
      _event,
      {
        parentCardId,
        imageId,
        imagePath,
        originalPrompt,
        cardName,
        imageOrder,
        provider,
        workflow,
        templateId,
      }: {
        parentCardId: string;
        imageId: string;
        imagePath: string;
        originalPrompt: string;
        cardName: string;
        imageOrder: number;
        provider?: LoopVideoProvider;
        workflow?: GenerationWorkflow;
        templateId?: string;
      },
    ) => {
      const opId = `loop-vid-${Date.now()}`;
      startOperation(opId, 'createLoopVideo');
      logMemory('LoopVideo Start');

      try {
        const videoTemplate = resolveGenerationTemplate(workflow || 'cms', 'video', templateId);
        const requestedProvider = provider || videoTemplate.node;
        const selectedProvider: LoopVideoProvider =
          requestedProvider === 'sora-2'
          || requestedProvider === 'sora-2-pro'
          || requestedProvider === 'xai-grok-imagine'
          || requestedProvider === 'openrouter-veo-3.1'
            ? requestedProvider
            : 'hapa-ltx';
        const params = {
          parentCardId,
          imageId,
          imagePath,
          originalPrompt: renderVideoGenerationTemplateInternal(workflow || 'cms', originalPrompt, cardName, templateId),
          cardName,
          imageOrder,
        };
        const result = await createLoopVideoForImageWithProviderInternal(params, selectedProvider);
        logMemory('LoopVideo Complete');
        endOperation(opId);
        hintGC();
        return result;
      } catch (error: any) {
        console.error('[LoopVideo] Error:', error);
        endOperation(opId);
        const [errWin] = BrowserWindow.getAllWindows();
        if (errWin) {
          errWin.webContents.send('loop-video-progress', {
            imageId,
            status: 'error',
            message: error.message,
          });
        }
        throw new Error(`Loop video creation failed: ${error.message}`);
      }

      // Check for any AI provider
      const geminiApiKey = store.get('geminiKey') as string | undefined;
      const aimlConfigured = isAimlApiConfigured();

      if (!aimlConfigured && !geminiApiKey && !isVertexAIConfigured()) {
        endOperation(opId);
        throw new Error('No AI provider configured. Please set up AIMLAPI.com, Vertex AI, or Google AI Studio in Settings.');
      }

      console.log('[LoopVideo] Starting loop video creation for image:', imageId);
      console.log('[LoopVideo] Original prompt:', originalPrompt?.substring(0, 100));
      console.log(`[LoopVideo] Provider check: AIMLAPI=${aimlConfigured}, Vertex=${isVertexAIConfigured()}, Gemini=${!!geminiApiKey}`);

      try {
        // Step 1: Read the source image and convert to base64
        // Use let so we can null after API call to free memory during polling
        let imageBuffer: Buffer | null = await fs.promises.readFile(imagePath);
        const imageSizeMB = imageBuffer!.length / (1024 * 1024);
        console.log('[LoopVideo] Image size:', imageSizeMB.toFixed(2), 'MB');

        let imageBase64: string | null = imageBuffer!.toString('base64');
        imageBuffer = null; // Release buffer immediately
        const imageMimeType = imagePath.endsWith('.png') ? 'image/png' : 'image/jpeg';

        // Step 2: Craft a loop-optimized prompt using LLM
        // Priority: AIMLAPI -> Vertex AI -> Google AI Studio

        const loopPromptRequest = `You are crafting a prompt for a SEAMLESS LOOPING VIDEO that will be generated from a still image.

The still image was created with this prompt:
"${originalPrompt || 'A visually striking image'}"

Create a video prompt that describes SUBTLE, CONTINUOUS motion for a seamless loop:

1. Focus on gentle, ambient movements that loop naturally
2. Good loop elements to include:
   - Floating particles, dust motes, or light specks
   - Gentle pulsing or breathing of light sources
   - Slow atmospheric effects (fog, mist, aurora glow)
   - Subtle environmental motion (swaying, ripples, flickering)
   - Soft camera drift or parallax effect
3. Keep the main subject relatively STATIC while the environment feels ALIVE
4. Avoid: sudden movements, drastic changes, scene transitions, fast motion
5. The motion should feel hypnotic and calming

Output ONLY the video motion prompt, under 80 words. Focus purely on describing the motion/animation, not the static scene.`;

        let loopPrompt: string | undefined;

        // PRIORITY 1: AIMLAPI.com for prompt crafting
        if (aimlConfigured) {
          console.log('[LoopVideo] Using AIMLAPI.com for prompt crafting (Fast LLM)');
          try {
            const aimlClient = new AimlApiClient();
            const result = await aimlClient.chatCompletion(
              [{ role: 'user', content: loopPromptRequest }],
              AIMLAPI_MODEL_MAP['fast-llm'],
              { temperature: 0.7, max_tokens: 500 }
            );
            loopPrompt = result.content.trim();
          } catch (e: any) {
            console.error('[LoopVideo] AIMLAPI Prompt Crafting failed:', e.message);
            // Fall through to other providers
          }
        }

        // PRIORITY 2: Vertex AI for prompt crafting
        if (!loopPrompt && isVertexAIConfigured()) {
          console.log('[LoopVideo] Using Vertex AI for prompt crafting (Fast LLM)');
          try {
            const vertexClient = getVertexAIClient();
            const result = await vertexClient.generateContent(loopPromptRequest, 'fast-llm');
            loopPrompt = result.text.trim();
          } catch (e: any) {
            console.error('[LoopVideo] Vertex AI Prompt Crafting failed:', e.message);
          }
        }

        // PRIORITY 3: Google AI Studio for prompt crafting
        if (!loopPrompt && geminiApiKey) {
          const promptLLM = 'gemini-2.5-flash';
          const llmUrl = `https://generativelanguage.googleapis.com/v1beta/models/${promptLLM}:generateContent?key=${geminiApiKey}`;

          console.log(`[LoopVideo] Crafting prompt with AI Studio model: ${promptLLM}`);

          const llmResponse = await fetch(llmUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: loopPromptRequest }] }],
            }),
          });

          if (llmResponse.ok) {
            const llmData = await llmResponse.json();
            loopPrompt = llmData.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          } else {
            const errText = await llmResponse.text();
            console.error(`[LoopVideo] AI Studio prompt crafting failed: ${errText}`);
          }
        }

        if (!loopPrompt) {
          throw new Error('Failed to craft loop video prompt - all providers failed');
        }

        console.log('[LoopVideo] Crafted loop prompt:', loopPrompt!.substring(0, 150));

        // Broadcast progress to renderer (safely handles disposed windows)
        const broadcastLoopProgress = (data: any) => {
          try {
            const [mainWin] = BrowserWindow.getAllWindows();
            if (mainWin && !mainWin.isDestroyed() && mainWin.webContents && !mainWin.webContents.isDestroyed()) {
              mainWin.webContents.send('loop-video-progress', data);
            }
          } catch (e) {
            // Silently ignore - window may have been closed during video generation
          }
        };

        broadcastLoopProgress({
          imageId,
          status: 'crafted',
          message: 'Crafted loop motion prompt',
        });

        // Step 3: Generate the video using Veo with loop mode
        // Use Veo 3.1 for best loop quality (supports last_frame for seamless looping)

        // Pre-calculate path to stream directly to disk
        const userDataDir = app.getPath('userData');
        const videosDir = path.join(userDataDir, 'wormhole', 'card-videos');
        await fs.promises.mkdir(videosDir, { recursive: true });

        const videoCardId = `loop-video-${Date.now()}`;
        const videoFileName = `${videoCardId}.mp4`;
        const videoPath = path.join(videosDir, videoFileName);

        let success = false;
        let videoModel = 'veo-3.1-generate-preview';

        broadcastLoopProgress({
          imageId,
          status: 'generating',
          message: 'Generating loop video...',
        });

        // =================================================================================
        // PRIORITY 1: Vertex AI for video generation (AIMLAPI queue is backed up)
        // =================================================================================
        if (!success && isVertexAIConfigured()) {
          console.log('[LoopVideo] Using Vertex AI for video generation');
          try {
            const vertexClient = getVertexAIClient();

            // Ensure we still have image data
            if (!imageBase64) {
              throw new Error('Image data was released - cannot use Vertex fallback');
            }

            const result = await vertexClient.generateVideo(loopPrompt!, {
              startFrameBase64: imageBase64!,
              startFrameMimeType: imageMimeType,
              endFrameBase64: imageBase64!, // Same image for seamless loop
              endFrameMimeType: imageMimeType,
              aspectRatio: '16:9',
              loopMode: true,
            });

            console.log('[LoopVideo] Vertex AI video generation started, operation:', result.operationName);
            videoModel = 'veo-3.1-generate-preview';

            // Poll
            console.log('[LoopVideo] Polling Vertex AI for completion...');
            const pollResult = await vertexClient.pollVideoOperation(
              result.operationName,
              60, // maxAttempts
              5000, // intervalMs
              (attempt, max) => {
                broadcastLoopProgress({
                  imageId,
                  status: 'generating',
                  message: `Generating video... ${Math.round((attempt / max) * 100)}%`,
                  progress: Math.round((attempt / max) * 100),
                });
              }
            );

            // Save
            await fs.promises.writeFile(videoPath, Buffer.from(pollResult.videoBase64, 'base64'));
            console.log('[LoopVideo] Vertex AI video generation complete!');
            success = true;

            // MEMORY FIX: Only release after success
            imageBase64 = null;
            global.gc?.();

          } catch (vertexErr: any) {
            console.error('[LoopVideo] Vertex AI failed:', vertexErr.message);
            // Fall through to AI Studio (imageBase64 still available)
          }
        }

        // =================================================================================
        // PRIORITY 2: Google AI Studio (Fallback)
        // =================================================================================
        if (!success && geminiApiKey) {
          console.log('[LoopVideo] Starting AI Studio Fallback...');

          // Ensure we still have image data
          if (!imageBase64) {
            throw new Error('Image data was released - cannot use AI Studio fallback');
          }

          // Use stable Veo model
          videoModel = 'veo-3.0-generate-001';
          const videoUrl = `https://generativelanguage.googleapis.com/v1beta/models/${videoModel}:predictLongRunning?key=${geminiApiKey}`;

          // Build instance
          const instance: any = {
            prompt: loopPrompt,
            image: {
              bytesBase64Encoded: imageBase64,
              mimeType: imageMimeType,
            },
          };

          const parameters: any = {
            aspectRatio: '16:9',
          };

          const videoRequestBody = {
            instances: [instance],
            parameters,
          };

          console.log('[LoopVideo] Calling AI Studio Veo API...');

          const videoResponse = await fetch(videoUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(videoRequestBody),
          });

          if (!videoResponse.ok) {
            const errText = await videoResponse.text();
            throw new Error(`AI Studio Video generation request failed: ${errText}`);
          }

          const videoOpData = await videoResponse.json();
          const operationName = videoOpData.name;

          if (!operationName) {
            throw new Error('No operation name returned from AI Studio');
          }

          console.log('[LoopVideo] AI Studio video generation started, operation:', operationName);

          // Poll AI Studio
          const pollUrl = `https://generativelanguage.googleapis.com/v1beta/${operationName}?key=${geminiApiKey}`;
          const maxAttempts = 60;

          // Release memory now that request is sent
          imageBase64 = null;

          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 5000));

            broadcastLoopProgress({
              imageId,
              status: 'generating',
              message: `Generating video... ${Math.round((attempt / maxAttempts) * 100)}%`,
              progress: Math.round((attempt / maxAttempts) * 100),
            });

            const pollResponse = await fetch(pollUrl);
            if (!pollResponse.ok) continue;

            const pollData = await pollResponse.json();

            if (pollData.done) {
              console.log('[LoopVideo] AI Studio video generation complete!');

              // Extract video from response
              const generatedSamples = pollData.response?.generateVideoResponse?.generatedSamples ||
                pollData.response?.generatedVideos ||
                pollData.response?.videos ||
                pollData.result?.videos ||
                [];

              if (generatedSamples.length === 0) {
                console.error('[LoopVideo] No videos in response. Full response:', JSON.stringify(pollData).slice(0, 500));
                throw new Error('No video generated from AI Studio');
              }

              const sample = generatedSamples[0];
              const videoUri = sample.video?.uri || sample.uri;

              if (!videoUri) {
                throw new Error('No video URI in response');
              }

              // Stream the video directly to disk
              console.log('[LoopVideo] Streaming video to disk:', videoPath);
              const downloadResponse = await fetch(videoUri, {
                headers: { 'x-goog-api-key': geminiApiKey! },
                redirect: 'follow',
              });

              if (!downloadResponse.ok) {
                throw new Error(`Failed to download video: ${downloadResponse.statusText}`);
              }

              const fileStream = fs.createWriteStream(videoPath);
              // @ts-ignore
              await finished(Readable.fromWeb(downloadResponse.body).pipe(fileStream));

              success = true;
              break;
            }
          }

          if (!success) {
            throw new Error('AI Studio video generation timed out');
          }
        }

        // If all providers failed
        if (!success) {
          throw new Error('Video generation failed - all providers exhausted');
        }

        console.log('[LoopVideo] Saved video to:', videoPath);
        hintGC(); // Hint garbage collection after streaming

        // Step 5: Create child video card with full lineage
        const videoCreatedAt = new Date().toISOString();
        const videoCardRecord = withCardRate({
          cardId: videoCardId,
          name: `${cardName} - Loop #${imageOrder + 1}`,
          title: `${cardName} - Loop #${imageOrder + 1}`,
          mediaKind: 'video',
          subType: 'loop-video',
          mediaLocalPath: videoPath,
          createdAt: videoCreatedAt,
          parentCardId: parentCardId, // The IMAGE card that generated this
          parentType: 'image',
          sourceImage: {
            cardId: imageId, // Reference to parent Image Card
            imageId,
            imagePath,
            localPath: imagePath,
            craftedPrompt: originalPrompt,
          },
          generationParams: {
            model: videoModel,
            loopMode: true,
            loopPrompt,
            durationSeconds: 5,
          },
        }, {
          cardId: videoCardId,
          task: 'card-loop-video',
          provider: videoModel.includes('veo') ? 'Google Gemini API / Vertex' : undefined,
          model: videoModel,
          prompt: loopPrompt,
          generatedAt: videoCreatedAt,
          parameters: {
            durationSeconds: 5,
            resolution: '720p',
            loopMode: true,
            sourceImage: true,
            generateAudio: false,
          },
        });

        // Save video card to Hypercore
        await createCore(videoCardId);
        await appendToCore(videoCardId, JSON.stringify(videoCardRecord));

        // Add to card library index
        const libraryEntry = {
          type: 'card-index', // REQUIRED: Frontend filters for this
          cardId: videoCardId,
          name: videoCardRecord.name,
          mediaKind: 'video',
          subType: 'loop-video',
          createdAt: videoCardRecord.createdAt,
          parentCardId: parentCardId,
          coreName: videoCardId,
          thumbnail: imagePath, // Use source image as thumbnail
          mediaLocalPath: videoPath,
          cardRecord: videoCardRecord,
        };
        await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(libraryEntry));
        console.log('[LoopVideo] Added video card to library index:', videoCardId);

        // Emit to persistence layer
        emitCardEvent('CARD_CREATED', {
          id: videoCardId,
          type: 'standard',
          mediaKind: 'video',
          name: videoCardRecord.name,
          parentId: parentCardId,
          createdAt: videoCardRecord.createdAt,
        });

        // Update parent card to include this video in its children array
        // For Hell Week cards, update the card-library index entry
        // For regular cards, also update the card's hypercore
        const childEntry = {
          type: 'loop-video',
          cardId: videoCardId,
          videoPath: videoPath,
          createdAt: new Date().toISOString(),
        };

        try {
          // CRITICAL: Update card-library index to add children array
          // This works for ALL card types (Hell Week, regular, etc.)
          const libraryRecords = await readCore(CARD_LIBRARY_CORE_NAME);
          let parentIndexEntry: any = null;

          // Find the parent card's index entry
          for (let i = libraryRecords.length - 1; i >= 0; i--) {
            const raw = libraryRecords[i];
            if (!raw || typeof raw !== 'string') continue;
            try {
              const parsed = JSON.parse(raw);
              if (parsed.type === 'card-index' && parsed.cardId === parentCardId) {
                parentIndexEntry = parsed;
                break;
              }
            } catch { /* ignore */ }
          }

          if (parentIndexEntry) {
            // Update the index entry with children
            const updatedEntry = {
              ...parentIndexEntry,
              cardRecord: {
                ...(parentIndexEntry.cardRecord || {}),
                children: [
                  ...((parentIndexEntry.cardRecord?.children) || []),
                  childEntry,
                ],
              },
              updatedAt: new Date().toISOString(),
            };

            // Append updated entry to card-library
            await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(updatedEntry));
            console.log('[LoopVideo] Updated card-library index with children:', parentCardId);
          }

          // Also try to update the card's own hypercore (for non-Hell Week cards)
          try {
            const parentRecords = await readCore(parentCardId);
            let parentCardData: any = null;

            for (let i = parentRecords.length - 1; i >= 0; i--) {
              const raw = parentRecords[i];
              if (!raw || typeof raw !== 'string') continue;
              try {
                const parsed = JSON.parse(raw);
                if (parsed.type === 'card-state' && parsed.card) {
                  parentCardData = parsed.card;
                  break;
                }
                if (parsed.cardId || parsed.type === 'card') {
                  parentCardData = parsed;
                  break;
                }
              } catch { /* ignore */ }
            }

            if (parentCardData) {
              if (!parentCardData.children) {
                parentCardData.children = [];
              }
              parentCardData.children.push(childEntry);
              await appendToCore(parentCardId, JSON.stringify({
                type: 'card-state',
                card: parentCardData,
                updatedAt: new Date().toISOString(),
              }));
              console.log('[LoopVideo] Updated parent hypercore children:', parentCardId);
            }
          } catch (coreErr: any) {
            // This is fine - Hell Week cards may not have individual hypercores
            console.log('[LoopVideo] No individual hypercore for card (likely Hell Week):', parentCardId);
          }
        } catch (parentErr: any) {
          console.warn('[LoopVideo] Could not update parent card children:', parentErr.message);
        }

        // Broadcast completion
        broadcastLoopProgress({
          imageId,
          status: 'complete',
          message: 'Loop video created!',
        });

        logMemory('LoopVideo Complete');
        endOperation(opId);
        hintGC();

        return {
          success: true,
          videoCardId,
          videoPath,
          loopPrompt,
          parentCardId,
          imageId,
        };
      } catch (error: any) {
        console.error('[LoopVideo] Error:', error);
        endOperation(opId);
        // Broadcast error - need to create helper here since it might not be defined yet
        const [errWin] = BrowserWindow.getAllWindows();
        if (errWin) {
          errWin.webContents.send('loop-video-progress', {
            imageId,
            status: 'error',
            message: error.message,
          });
        }
        throw new Error(`Loop video creation failed: ${error.message}`);
      }
    },
  );

  // Veo video generation models (image-to-video capable)
  const VEO_VIDEO_MODELS = [
    {
      name: 'veo-3.1-generate-preview',
      displayName: 'Veo 3.1 (Video)',
      description: '8s 720p/1080p video with audio. Supports text & image-to-video.',
      isVideoModel: true,
    },
    {
      name: 'veo-3.1-fast-generate-preview',
      displayName: 'Veo 3.1 Fast (Video)',
      description: 'Fast 8s video generation with audio. Text & image input.',
      isVideoModel: true,
    },
    {
      name: 'veo-3.0-generate-001',
      displayName: 'Veo 3 (Video)',
      description: 'High-quality video with audio. Supports image-to-video.',
      isVideoModel: true,
    },
    {
      name: 'veo-3.0-fast-generate-001',
      displayName: 'Veo 3 Fast (Video)',
      description: 'Fast video generation with audio.',
      isVideoModel: true,
    },
    {
      name: 'veo-2.0-generate-001',
      displayName: 'Veo 2 (Video)',
      description: 'Video generation (no audio). Image-to-video supported.',
      isVideoModel: true,
    },
  ];

  // List available Gemini models
  ipcMain.handle('list-gemini-models', async () => {
    const apiKey = store.get('geminiKey') as string | undefined;

    if (!apiKey) {
      // Fallback list when no API key is configured (include Veo models)
      return [
        { name: 'gemini-3-pro-preview', displayName: 'Gemini 3 Pro Preview', description: 'Latest pro model' },
        { name: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', description: 'Fast flash model' },
        { name: 'gemini-2.0-flash-exp', displayName: 'Gemini 2.0 Flash Exp', description: 'Experimental model' },
        ...VEO_VIDEO_MODELS,
      ];
    }

    try {
      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?key=' + apiKey,
      );
      const data = await response.json();

      if (data.models && Array.isArray(data.models)) {
        const mapped = data.models
          .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
          .map((m: any) => ({
            name: (m.name as string).replace('models/', ''),
            displayName: m.displayName || (m.name as string).replace('models/', ''),
            description: m.description || '',
            isVideoModel: false,
          }));

        // Add Veo video models to the list
        const allModels = [...mapped, ...VEO_VIDEO_MODELS];
        console.log('Available Gemini Models (including Veo):', allModels.length);
        return allModels;
      }
    } catch (error) {
      console.error('Error fetching models from API:', error);
    }

    // Fallback to common model names on error (include Veo models)
    return [
      { name: 'gemini-3-pro-preview', displayName: 'Gemini 3 Pro Preview', description: 'Latest pro model' },
      { name: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', description: 'Fast flash model' },
      { name: 'gemini-2.0-flash-exp', displayName: 'Gemini 2.0 Flash Exp', description: 'Experimental model' },
      ...VEO_VIDEO_MODELS,
    ];
  });

  ipcMain.handle('list-openai-models', async () => {
    const apiKey = store.get('openaiKey') as string | undefined;
    if (!apiKey) {
      return listDefaultOpenAIModels();
    }
    return fetchOpenAIModels(apiKey);
  });

  // List models from a local llama.cpp server (OpenAI-compatible /v1/models)
  ipcMain.handle('list-llama-models', async () => {
    const endpoint = getLlamaModelsEndpoint();
    try {
      const response = await fetch(endpoint, { method: 'GET' });
      const data = await response.json();

      if (!response.ok) {
        console.error('Llama models API error:', data);
        return [];
      }

      if (!data || !Array.isArray((data as any).data)) {
        console.error('Unexpected Llama models response shape:', data);
        return [];
      }

      return (data as any).data.map((m: any) => ({
        name: typeof m.id === 'string' ? (m.id as string) : 'unknown',
        displayName:
          typeof m.id === 'string'
            ? ((m.id as string) || 'Local model')
            : 'Local model',
        description: typeof m.object === 'string' ? (m.object as string) : '',
      }));
    } catch (error: any) {
      // Suppress ECONNREFUSED as it just means server is not running
      if (error?.cause?.code !== 'ECONNREFUSED' && !error?.message?.includes('ECONNREFUSED')) {
        console.error('Error fetching Llama models from local server:', error);
      }
      return [];
    }
  });

  // List AIMLAPI models
  ipcMain.handle('list-aimlapi-models', async () => {
    try {
      const { aimlApiClient } = await import('./aimlapi');
      const models = await aimlApiClient.listModels();
      // Transform to standardized ModelInfo format
      return models.map((m: any) => ({
        name: m.id,
        displayName: m.name || m.id,
        description: m.description || 'AIMLAPI Model',
        provider: 'aimlapi'
      }));
    } catch (error) {
      console.error('Error listing AIMLAPI models:', error);
      return [];
    }
  });

  ipcMain.handle('hermes:list-profiles', async () => listHermesHarnessProfiles());
  ipcMain.handle('hermes:status', async () => getHermesHarnessStatus());
  ipcMain.handle('hermes:boot-context', async () => getHermesHarnessBootContext());
  ipcMain.handle('hermes:chat', async (_event, payload: any = {}) => chatWithHermesHarness(payload || {}));

  // Chat with AIMLAPI (OpenAI Compatible)
  ipcMain.handle(
    'chat-with-aimlapi',
    async (
      _event,
      {
        message,
        history,
        model,
        attachments,
      }: {
        message: string;
        history: { role: string; content: string }[];
        model: string;
        attachments?: { mimeType: string; data: string }[];
      },
    ) => {
      try {
        const { aimlApiClient } = await import('./aimlapi');

        // Construct messages array
        const messages: Array<{ role: string; content: any }> = history.map((h) => ({
          role: h.role,
          content: h.content,
        }));

        const resolveDataUrl = (att: { mimeType: string; data: string }) => {
          const mt = att?.mimeType ? String(att.mimeType) : '';
          const raw = att?.data ? String(att.data) : '';
          if (!raw) return null;
          if (raw.startsWith('data:')) return raw;
          if (mt) return `data:${mt};base64,${raw}`;
          return `data:application/octet-stream;base64,${raw}`;
        };

        const imageAttachments = Array.isArray(attachments)
          ? attachments
              .filter((a) => {
                const mt = a?.mimeType ? String(a.mimeType) : '';
                return mt.startsWith('image/');
              })
              .slice(0, 4)
          : [];

        if (imageAttachments.length > 0) {
          const contentParts: any[] = [{ type: 'text', text: message }];
          for (const att of imageAttachments) {
            const url = resolveDataUrl(att);
            if (!url) continue;
            contentParts.push({ type: 'image_url', image_url: { url } });
          }

          messages.push({ role: 'user', content: contentParts });

          try {
            const response = await aimlApiClient.chatCompletion(messages as any, model || 'gpt-4o');
            return response.content;
          } catch (err: any) {
            console.warn('[AIMLAPI] Vision-style message failed; retrying as text-only:', err?.message || err);
            // fall through to text-only
          }
        }

        messages.push({ role: 'user', content: message });
        const response = await aimlApiClient.chatCompletion(messages as any, model || 'gpt-4o');
        return response.content;
      } catch (error: any) {
        console.error('AIMLAPI Chat Error:', error);
        throw createProviderIpcError({
          provider: 'aimlapi',
          model: model || 'gpt-4o',
          error,
        });
      }
    },
  );

  // Chat with Gemini
  ipcMain.handle(
    'chat-with-gemini',
    async (
      _event,
      {
        message,
        history,
        model: modelName,
        attachments,
      }: {
        message: string;
        history: { role: string; content: string }[];
        model?: string;
        attachments?: { mimeType: string; data: string }[];
      },
    ) => {
      console.log('Chat with Gemini requested. Model:', modelName);
      const apiKey = store.get('geminiKey') as string | undefined;
      if (!apiKey) {
        throw createProviderIpcError({
          provider: 'gemini',
          model: modelName,
          error: 'Gemini API Key not found. Please configure it in Settings.',
          code: 'missing_api_key',
        });
      }

      try {
        const genAI = new GoogleGenerativeAI(apiKey);
        const resolvedModel = (modelName || 'gemini-pro').toString();
        const model = genAI.getGenerativeModel({ model: resolvedModel });

        const toContentHistory = (
          items: { role: string; content: string }[],
        ): any[] =>
          items
            .filter((item) => item.content && item.content.trim().length > 0)
            .map((item) => {
              // Strip base64 images from history to avoid token limits
              const sanitized = item.content.replace(/!\[.*?\]\(data:image\/.*?;base64,.*?\)/g, '[Generated Image]');
              return {
                role: item.role === 'model' ? 'model' : 'user',
                parts: [{ text: sanitized }],
              };
            });

        const sendMessageWithRetry = async (
          currentHistory: { role: string; content: string }[],
        ): Promise<{ content: string; model: string; provider: string }> => {
          try {
            const lowerModel = resolvedModel.toLowerCase();
            const isImageModel =
              lowerModel.includes('image') || lowerModel.includes('nano-banana');

            // For image-generation models (for example Nano Banana / gemini-*-image),
            // use the generateContent image endpoint instead of chat streaming so we
            // can reliably access inlineData image bytes.
            if (isImageModel) {
              const textContext = currentHistory
                .map((item) => {
                  // Strip base64 images from history to avoid token limits
                  const sanitized = item.content.replace(/!\[.*?\]\(data:image\/.*?;base64,.*?\)/g, '[Generated Image]');
                  return `${item.role === 'model' ? 'Assistant' : 'User'}: ${sanitized}`;
                })
                .join('\n');

              const prompt =
                textContext && textContext.trim().length > 0
                  ? `${textContext}\n\nUser: ${message}`
                  : message;

              // Build parts array with text prompt AND any image attachments
              const parts: any[] = [{ text: prompt }];

              // Add image attachments as inline data for the model to use
              if (attachments && attachments.length > 0) {
                console.log(`Including ${attachments.length} attachment(s) in image generation request`);
                for (const att of attachments) {
                  if (att.mimeType && att.data) {
                    // Ensure we have clean base64 data (strip data URL prefix if present)
                    let base64Data = att.data;
                    if (base64Data.includes(',')) {
                      base64Data = base64Data.split(',')[1];
                    }
                    parts.push({
                      inlineData: {
                        mimeType: att.mimeType,
                        data: base64Data,
                      },
                    });
                    console.log(`Added attachment: ${att.mimeType}, ${base64Data.length} chars`);
                  }
                }
              }

              const contents = [
                {
                  role: 'user',
                  parts,
                },
              ];

              const requestId =
                Date.now().toString() +
                '-' +
                Math.random().toString(36).slice(2, 8);

              appendGeminiRequestLog({
                id: requestId,
                createdAt: new Date().toISOString(),
                model: resolvedModel,
                payload: {
                  history: contents,
                  parts: contents[0].parts,
                },
              });

              const url =
                `https://generativelanguage.googleapis.com/v1beta/models/${resolvedModel}:generateContent` +
                `?key=${apiKey}`;

              const httpResponse = await fetch(url, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({ contents }),
              });

              const data = await httpResponse.json();

              if (!httpResponse.ok) {
                console.error('Gemini image generation error:', data);
                throw createProviderIpcError({
                  provider: 'gemini',
                  model: resolvedModel,
                  status: httpResponse.status,
                  responseText: data?.error?.message || data,
                });
              }

              const candidates = (data as any).candidates ?? [];
              const first = candidates[0];
              const responseParts = (first?.content?.parts ?? []) as any[];

              const textChunks: string[] = [];
              const imageChunks: string[] = [];

              responseParts.forEach((part: any, index: number) => {
                if (typeof part.text === 'string' && part.text.trim().length > 0) {
                  textChunks.push(part.text);
                }
                const inline = (part as any).inlineData;
                if (inline?.mimeType && inline?.data) {
                  const markdown = `![image ${index + 1}](data:${inline.mimeType};base64,${inline.data})`;
                  imageChunks.push(markdown);
                }
              });

              const combined = [...textChunks, ...imageChunks]
                .filter((chunk) => typeof chunk === 'string' && chunk.trim().length > 0)
                .join('\n\n');

              console.log(
                'Received response from Gemini image model:',
                combined.substring(0, 80) + '...',
              );

              return {
                content: combined || '',
                model: resolvedModel,
                provider: 'gemini',
              };
            }

            const geminiHistory = toContentHistory(currentHistory);
            const chat = model.startChat({
              history: geminiHistory,
            });

            let parts: any[] = [];
            if (attachments && attachments.length > 0) {
              parts = attachments.map((att) => ({
                inlineData: {
                  mimeType: att.mimeType,
                  data: att.data,
                },
              }));
            }

            parts.push({ text: message });

            const requestId =
              Date.now().toString() +
              '-' +
              Math.random().toString(36).slice(2, 8);
            appendGeminiRequestLog({
              id: requestId,
              createdAt: new Date().toISOString(),
              model: resolvedModel,
              payload: {
                history: geminiHistory,
                parts,
              },
            });

            console.log('Sending message to Gemini (stream):', {
              model: resolvedModel,
              partsCount: parts.length,
              historyLength: currentHistory.length,
            });

            const streamResult = await chat.sendMessageStream(parts);
            let accumulatedText = '';

            for await (const chunk of streamResult.stream as any) {
              try {
                const chunkText = (chunk as any).text?.() ?? '';
                if (typeof chunkText === 'string' && chunkText.trim().length > 0) {
                  accumulatedText += chunkText;
                  broadcastChatStream('gemini', chunkText, false, resolvedModel);
                }
              } catch (error) {
                console.error('Failed to process Gemini stream chunk:', error);
              }
            }

            const response = await streamResult.response;

            const candidates = (response as any).candidates ?? [];
            const first = candidates[0];

            if (!first || !first.content || !Array.isArray(first.content.parts)) {
              console.log(
                'Received response from Gemini (stream, text-only):',
                accumulatedText.substring(0, 50) + '...',
              );
              broadcastChatStream('gemini', '', true, resolvedModel);
              return {
                content: accumulatedText || (response as any).text?.() || '',
                model: resolvedModel,
                provider: 'gemini',
              };
            }

            const responseParts = first.content.parts as any[];
            const imageChunks: string[] = [];

            responseParts.forEach((part, index) => {
              const inline = part.inlineData;
              if (inline?.mimeType && inline?.data) {
                try {
                  const userDataDir = app.getPath('userData');
                  const imagesDir = path.join(userDataDir, 'wormhole', 'chat-images');
                  if (!fs.existsSync(imagesDir)) {
                    fs.mkdirSync(imagesDir, { recursive: true });
                  }

                  const extFromMime = (mime: string) => {
                    const map: Record<string, string> = {
                      'image/png': 'png',
                      'image/jpeg': 'jpg',
                      'image/jpg': 'jpg',
                      'image/webp': 'webp',
                      'image/gif': 'gif',
                    };
                    return map[mime] || 'png';
                  };

                  const ext = extFromMime(inline.mimeType);
                  const fileName = `chat-img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${index + 1}.${ext}`;
                  const filePath = path.join(imagesDir, fileName);
                  fs.writeFileSync(filePath, Buffer.from(inline.data, 'base64'));

                  const normalized = filePath.replace(/\\/g, '/');
                  const fileUrl = `file:///${normalized}`;
                  const markdown = `![image ${index + 1}](${fileUrl})`;
                  imageChunks.push(markdown);
                } catch (e) {
                  console.error('[Gemini] Failed to persist inline image, omitting image from markdown');
                  imageChunks.push(`[image ${index + 1} omitted: failed to persist inline image]`);
                }
              }
            });

            const combined = [accumulatedText, ...imageChunks]
              .filter((chunk) => typeof chunk === 'string' && chunk.trim().length > 0)
              .join('\n\n');

            console.log(
              'Received response from Gemini (stream):',
              combined.substring(0, 50) + '...',
            );

            broadcastChatStream('gemini', '', true, resolvedModel);
            return {
              content: combined || (response as any).text?.() || '',
              model: resolvedModel,
              provider: 'gemini',
            };
          } catch (error: any) {
            console.error('Gemini attempt failed:', error);
            if (error?.message?.includes('thought_signature') && currentHistory.length > 0) {
              console.log(
                'Retrying with empty history due to thought_signature error...',
              );
              return sendMessageWithRetry([]);
            }
            throw error;
          }
        };

        return await sendMessageWithRetry(history);
      } catch (error: any) {
        console.error('Gemini Error:', error);
        throw createProviderIpcError({
          provider: 'gemini',
          model: modelName,
          error,
        });
      }
    },
  );

  // Generate video with Veo models (async operation with polling)
  // Supports: text-to-video, image-to-video (start frame), interpolation (start+end frame)
  ipcMain.handle(
    'generate-video-with-gemini',
    async (
      _event,
      {
        prompt,
        model: modelName,
        // Start frame image
        imageBase64,
        imageMimeType,
        // End frame for interpolation (Veo 3.1 only)
        lastFrameBase64,
        lastFrameMimeType,
        // Video parameters
        aspectRatio,
        resolution,
        durationSeconds,
        negativePrompt,
        personGeneration,
        // Loop mode - use same image for start and end
        loopMode,
      }: {
        prompt: string;
        model?: string;
        imageBase64?: string;
        imageMimeType?: string;
        lastFrameBase64?: string;
        lastFrameMimeType?: string;
        aspectRatio?: '16:9' | '9:16';
        resolution?: '720p' | '1080p';
        durationSeconds?: '4' | '5' | '6' | '8';
        negativePrompt?: string;
        personGeneration?: 'allow_all' | 'allow_adult' | 'dont_allow';
        loopMode?: boolean;
      },
    ) => {
      const apiKey = store.get('geminiKey') as string | undefined;
      if (!apiKey) {
        throw new Error('Gemini API Key not found. Please configure it in Settings.');
      }

      const resolvedModel = modelName || 'veo-3.0-generate-001';
      console.log('Starting video generation with model:', resolvedModel, {
        hasStartFrame: !!imageBase64,
        hasEndFrame: !!lastFrameBase64,
        loopMode,
        aspectRatio,
        resolution,
        durationSeconds,
      });

      try {
        // Build request body - config holds most optional params
        const config: any = {};
        const requestBody: any = { prompt };

        // Add start frame image for image-to-video
        if (imageBase64 && imageMimeType) {
          requestBody.image = {
            bytesBase64Encoded: imageBase64,
            mimeType: imageMimeType,
          };

          // Loop mode: use same image as last_frame to create seamless loop
          if (loopMode) {
            config.last_frame = {
              bytesBase64Encoded: imageBase64,
              mimeType: imageMimeType,
            };
          }
        }

        // Add end frame for interpolation (start + end frame mode)
        if (lastFrameBase64 && lastFrameMimeType && !loopMode) {
          config.last_frame = {
            bytesBase64Encoded: lastFrameBase64,
            mimeType: lastFrameMimeType,
          };
        }

        // Add optional video parameters
        if (aspectRatio) config.aspectRatio = aspectRatio;
        if (resolution) config.resolution = resolution;
        if (durationSeconds) config.durationSeconds = parseInt(durationSeconds, 10);
        if (negativePrompt) config.negativePrompt = negativePrompt;
        if (personGeneration) config.personGeneration = personGeneration;

        // Only add config if it has properties
        if (Object.keys(config).length > 0) {
          requestBody.config = config;
        }

        // Veo 3.0 and 2.0 don't support last_frame - only Veo 3.1 does
        const isVeo31 = resolvedModel.includes('3.1');
        if (!isVeo31 && config.last_frame) {
          console.warn('last_frame not supported on', resolvedModel, '- removing from config');
          delete config.last_frame;
        }

        // Build the instances array for the REST API
        // The REST API uses predictLongRunning with instances array format
        const instance: any = { prompt };

        // Add image for image-to-video
        if (imageBase64 && imageMimeType) {
          instance.image = {
            bytesBase64Encoded: imageBase64,
            mimeType: imageMimeType,
          };
        }

        // Add lastFrame to instance (not parameters) for loop/interpolation
        // Try both camelCase and snake_case since API docs are inconsistent
        if (config.last_frame && isVeo31) {
          instance.lastFrame = config.last_frame;
          delete config.last_frame; // Remove from parameters
        }

        const restRequestBody: any = {
          instances: [instance],
        };

        // Add parameters if any are set (excluding last_frame which goes in instance)
        if (Object.keys(config).length > 0) {
          restRequestBody.parameters = config;
        }

        console.log('Final REST request body (truncated):', JSON.stringify(restRequestBody, null, 2).substring(0, 500) + '...');

        // Start the video generation operation using predictLongRunning
        const startUrl = `https://generativelanguage.googleapis.com/v1beta/models/${resolvedModel}:predictLongRunning`;

        const startResponse = await fetch(startUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(restRequestBody),
        });

        // Handle response - check for empty body first
        const responseText = await startResponse.text();
        console.log('Video generation response status:', startResponse.status);
        console.log('Video generation response text (first 500 chars):', responseText.substring(0, 500));

        let startData: any;
        try {
          startData = responseText ? JSON.parse(responseText) : {};
        } catch (parseError) {
          console.error('Failed to parse API response:', responseText);
          throw new Error(`Invalid API response: ${responseText.substring(0, 200)}`);
        }

        if (!startResponse.ok) {
          console.error('Video generation start error:', startData);
          throw new Error(startData?.error?.message || `API error ${startResponse.status}: ${responseText.substring(0, 200)}`);
        }

        // Get operation name for polling
        const operationName = startData.name;
        if (!operationName) {
          throw new Error('No operation name returned from video generation');
        }

        console.log('Video generation started, operation:', operationName);

        // Poll for completion (max 5 minutes)
        const maxPolls = 60; // 60 * 5s = 5 minutes
        const pollInterval = 5000; // 5 seconds

        for (let i = 0; i < maxPolls; i++) {
          await new Promise((resolve) => setTimeout(resolve, pollInterval));

          const pollUrl = `https://generativelanguage.googleapis.com/v1beta/${operationName}`;
          const pollResponse = await fetch(pollUrl, {
            headers: { 'x-goog-api-key': apiKey },
          });
          const pollText = await pollResponse.text();

          let pollData: any;
          try {
            pollData = pollText ? JSON.parse(pollText) : {};
          } catch (parseError) {
            console.error('Failed to parse poll response:', pollText);
            throw new Error(`Invalid poll response: ${pollText.substring(0, 200)}`);
          }

          if (!pollResponse.ok) {
            console.error('Video generation poll error:', pollData);
            throw new Error(pollData?.error?.message || `Poll error ${pollResponse.status}`);
          }

          // Broadcast progress
          const [win] = BrowserWindow.getAllWindows();
          if (win) {
            win.webContents.send('video-generation-progress', {
              model: resolvedModel,
              progress: Math.min((i + 1) / maxPolls * 100, 95),
              status: 'processing',
            });
          }

          if (pollData.done) {
            console.log('Video generation complete!');
            console.log('Poll response:', JSON.stringify(pollData, null, 2).substring(0, 1000));

            // REST API uses generateVideoResponse.generatedSamples format
            const generatedSamples = pollData.response?.generateVideoResponse?.generatedSamples ||
              pollData.response?.generatedVideos || [];
            if (generatedSamples.length === 0) {
              throw new Error('No videos were generated. Response: ' + JSON.stringify(pollData).substring(0, 500));
            }

            const sample = generatedSamples[0];
            const videoUri = sample.video?.uri || sample.uri;

            // Download the video
            if (videoUri) {
              // Use x-goog-api-key header for download (per REST API docs)
              console.log('Downloading video from:', videoUri.substring(0, 100) + '...');
              const downloadResponse = await fetch(videoUri, {
                headers: { 'x-goog-api-key': apiKey },
                redirect: 'follow',
              });

              if (!downloadResponse.ok) {
                throw new Error(`Failed to download generated video: ${downloadResponse.status}`);
              }

              // Save to wormhole directory (stream directly to disk to avoid large base64 in memory)
              const userDataDir = app.getPath('userData');
              const wormholeDir = path.join(userDataDir, 'wormhole');
              await fs.promises.mkdir(wormholeDir, { recursive: true });

              const videoFileName = `veo-${Date.now()}.mp4`;
              const videoPath = path.join(wormholeDir, videoFileName);

              if (!downloadResponse.body) {
                throw new Error('Download response had no body stream');
              }

              const fileStream = fs.createWriteStream(videoPath);
              // @ts-ignore - Node fetch returns a WebStream, convert via Readable.fromWeb
              await finished(Readable.fromWeb(downloadResponse.body).pipe(fileStream));

              // Broadcast completion
              if (win) {
                win.webContents.send('video-generation-progress', {
                  model: resolvedModel,
                  progress: 100,
                  status: 'complete',
                });
              }

              return {
                success: true,
                model: resolvedModel,
                videoPath,
                videoFileName,
                mimeType: 'video/mp4',
                durationSeconds: durationSeconds || '8',
              };
            } else {
              throw new Error('Video file URI not found in response');
            }
          }
        }

        throw new Error('Video generation timed out after 5 minutes');
      } catch (error: any) {
        console.error('Video generation error:', error);
        throw new Error(`Video generation failed: ${error.message}`);
      }
    },
  );

  // Extract a frame (first or last) from a video file
  ipcMain.handle('extract-video-frame', async (_event, { videoPath, frameType }: { videoPath: string; frameType: 'first' | 'last' }) => {
    try {
      const { execSync, spawn } = require('child_process');
      // Use bundled ffmpeg/ffprobe
      const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;
      const ffprobePath = require('@ffprobe-installer/ffprobe').path;

      const userDataDir = app.getPath('userData');
      const extractDir = path.join(userDataDir, 'wormhole');
      await fs.promises.mkdir(extractDir, { recursive: true });

      const outputFileName = `frame-${frameType}-${Date.now()}.png`;
      const outputPath = path.join(extractDir, outputFileName);

      // Use ffmpeg to extract frame
      // For first frame: -ss 0 -vframes 1
      // For last frame: we need duration first, then seek to near end
      let ffmpegArgs: string[];

      if (frameType === 'first') {
        ffmpegArgs = ['-i', videoPath, '-ss', '0', '-vframes', '1', '-y', outputPath];
      } else {
        // Get video duration first using bundled ffprobe
        let duration = 8; // Default
        try {
          const durationStr = execSync(`"${ffprobePath}" -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${videoPath}"`, { encoding: 'utf8' }).trim();
          duration = parseFloat(durationStr) || 8;
        } catch (e) {
          console.warn('Could not get video duration, using default');
        }
        // Seek to 0.1s before end
        const seekTime = Math.max(0, duration - 0.1);
        ffmpegArgs = ['-ss', seekTime.toString(), '-i', videoPath, '-vframes', '1', '-y', outputPath];
      }

      // Run bundled ffmpeg
      await new Promise<void>((resolve, reject) => {
        const ffmpeg = spawn(ffmpegPath, ffmpegArgs);
        ffmpeg.on('close', (code: number) => {
          if (code === 0) resolve();
          else reject(new Error(`ffmpeg exited with code ${code}`));
        });
        ffmpeg.on('error', reject);
      });

      // Read the extracted frame as base64
      const frameBuffer = await fs.promises.readFile(outputPath);
      const base64 = frameBuffer.toString('base64');

      return {
        success: true,
        imagePath: outputPath,
        imageBase64: base64,
        mimeType: 'image/png',
        fileName: outputFileName,
        frameType,
      };
    } catch (error: any) {
      console.error('Frame extraction error:', error);
      throw new Error(`Failed to extract ${frameType} frame: ${error.message}`);
    }
  });

  // Extract audio from a video file
  ipcMain.handle('extract-video-audio', async (_event, { videoPath }: { videoPath: string }) => {
    try {
      const { spawn } = require('child_process');
      // Use bundled ffmpeg
      const ffmpegPath = require('@ffmpeg-installer/ffmpeg').path;

      const userDataDir = app.getPath('userData');
      const extractDir = path.join(userDataDir, 'wormhole');
      await fs.promises.mkdir(extractDir, { recursive: true });

      const outputFileName = `audio-${Date.now()}.mp3`;
      const outputPath = path.join(extractDir, outputFileName);

      // Use bundled ffmpeg to extract audio as mp3
      const ffmpegArgs = ['-i', videoPath, '-vn', '-acodec', 'libmp3lame', '-q:a', '2', '-y', outputPath];

      await new Promise<void>((resolve, reject) => {
        const ffmpeg = spawn(ffmpegPath, ffmpegArgs);
        ffmpeg.on('close', (code: number) => {
          if (code === 0) resolve();
          else reject(new Error(`ffmpeg exited with code ${code}`));
        });
        ffmpeg.on('error', reject);
      });

      // Read the extracted audio as base64
      const audioBuffer = await fs.promises.readFile(outputPath);
      const base64 = audioBuffer.toString('base64');

      return {
        success: true,
        audioPath: outputPath,
        audioBase64: base64,
        mimeType: 'audio/mpeg',
        fileName: outputFileName,
      };
    } catch (error: any) {
      console.error('Audio extraction error:', error);
      throw new Error(`Failed to extract audio: ${error.message}`);
    }
  });

  ipcMain.handle('gemini-list-requests', () => {
    const entries = (store.get(GEMINI_REQUEST_LOG_KEY, []) as GeminiRequestLogEntry[]) || [];
    return entries;
  });

  ipcMain.handle(
    'gemini-save-request',
    (_event, updatedEntry: GeminiRequestLogEntry) => {
      const current =
        (store.get(GEMINI_REQUEST_LOG_KEY, []) as GeminiRequestLogEntry[]) || [];
      const index = current.findIndex((entry) => entry.id === updatedEntry.id);
      const now = new Date().toISOString();
      const entryWithMeta: GeminiRequestLogEntry = {
        ...updatedEntry,
        updatedAt: now,
      };
      if (index >= 0) {
        current[index] = entryWithMeta;
      } else {
        current.push(entryWithMeta);
      }
      store.set(GEMINI_REQUEST_LOG_KEY, current);
      return entryWithMeta;
    },
  );

  ipcMain.handle(
    'chat-with-openai',
    async (
      _event,
      {
        message,
        history,
        model: modelName,
        attachments,
      }: {
        message: string;
        history: { role: string; content: string }[];
        model?: string;
        attachments?: { mimeType: string; data: string }[];
      },
    ) => {
      const apiKey = store.get('openaiKey') as string | undefined;
      if (!apiKey) {
        throw createProviderIpcError({
          provider: 'openai',
          model: modelName,
          error: 'OpenAI API Key not found. Please configure it in Settings.',
          code: 'missing_api_key',
        });
      }

      const adminSettings = getAdminSettings();
      const resolvedModel = modelName || 'gpt-5.5';

      const mappedHistory = history.map((item) => ({
        role: item.role === 'model' ? 'assistant' : 'user',
        content: item.content,
      }));

      const imageAttachments =
        attachments?.filter((att) => att.mimeType.startsWith('image/')) ?? [];
      const audioAttachments =
        attachments?.filter((att) => att.mimeType.startsWith('audio/')) ?? [];
      const videoAttachments =
        attachments?.filter((att) => att.mimeType.startsWith('video/')) ?? [];

      let content: string | any[] = message;

      if (
        imageAttachments.length > 0 ||
        audioAttachments.length > 0 ||
        videoAttachments.length > 0
      ) {
        const parts: any[] = [];

        imageAttachments.forEach((att) => {
          parts.push({
            type: 'image_url',
            image_url: {
              url: `data:${att.mimeType};base64,${att.data}`,
            },
          });
        });

        const transcriptChunks: string[] = [];

        if (audioAttachments.length > 0) {
          if (adminSettings.audioMode === 'realtime') {
            console.warn(
              'Realtime audio mode not implemented for OpenAI. Falling back to transcription.',
            );
          }
          for (const att of audioAttachments) {
            try {
              const text = await transcribeAudioWithOpenAI(
                att.data,
                att.mimeType,
                apiKey,
              );
              if (text && text.trim().length > 0) {
                transcriptChunks.push(text.trim());
              }
            } catch (error) {
              console.error('Audio transcription failed:', error);
            }
          }
        }

        let textContent = message;

        if (transcriptChunks.length > 0) {
          const transcripts = transcriptChunks.join('\n\n');
          textContent = `${message}\n\n[Audio transcript]\n${transcripts}`;
        }

        if (videoAttachments.length > 0) {
          textContent = `${textContent}\n\n[Note] ${videoAttachments.length
            } video attachment(s) were provided. OpenAI chat does not directly consume raw video files in this app; please describe the relevant frames in text.`;
        }

        parts.push({
          type: 'text',
          text: textContent,
        });

        content = parts;
      }

      const openaiPayload = {
        model: resolvedModel,
        messages: [
          ...mappedHistory,
          {
            role: 'user',
            content,
          },
        ],
        temperature: 0.7,
        stream: true,
      };

      try {
        const response = await fetch(OPENAI_CHAT_ENDPOINT, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(openaiPayload),
        });

        if (!response.ok || !response.body) {
          let errorText: string | undefined;
          try {
            errorText = await response.text();
          } catch {
            // ignore
          }
          console.error('OpenAI Error (non-stream):', errorText);
          throw createProviderIpcError({
            provider: 'openai',
            model: resolvedModel,
            status: response.status,
            responseText: errorText,
          });
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let fullText = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let boundary: number;
          while ((boundary = buffer.indexOf('\n\n')) !== -1) {
            const event = buffer.slice(0, boundary).trim();
            buffer = buffer.slice(boundary + 2);

            const lines = event.split('\n');
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const dataStr = trimmed.slice('data:'.length).trim();
              if (dataStr === '[DONE]') {
                broadcastChatStream('openai', '', true, resolvedModel);
                continue;
              }
              try {
                const json = JSON.parse(dataStr);
                const rawText = extractOpenAIStreamText(json);
                if (typeof rawText !== 'string' || rawText.length === 0) {
                  continue;
                }

                let deltaText = rawText;

                if (fullText && rawText.startsWith(fullText)) {
                  // Some models stream the entire message so far on each event.
                  // Only append the new suffix.
                  deltaText = rawText.slice(fullText.length);
                  fullText = rawText;
                } else {
                  // Classic behavior: each event is just the new chunk.
                  fullText += rawText;
                }

                if (deltaText.length === 0) {
                  continue;
                }

                broadcastChatStream('openai', deltaText, false, resolvedModel);
              } catch (error) {
                console.error('Failed to parse OpenAI stream chunk:', error, dataStr);
              }
            }
          }
        }

        return {
          content: fullText,
          model: resolvedModel,
          provider: 'openai',
        };
      } catch (error: any) {
        console.error('OpenAI Chat Error:', error);
        throw createProviderIpcError({
          provider: 'openai',
          model: resolvedModel,
          error,
        });
      }
    },
  );

  // Chat with a local llama.cpp server exposing an OpenAI-compatible /v1/chat/completions API
  ipcMain.handle(
    'chat-with-llama',
    async (
      _event,
      {
        message,
        history,
        model: modelName,
      }: {
        message: string;
        history: { role: string; content: string }[];
        model?: string;
      },
    ) => {
      const mappedHistory = history.map((item) => ({
        role: item.role === 'model' ? 'assistant' : 'user',
        content: item.content,
      }));

      const resolvedModel = modelName || 'local-model';

      const llamaPayload = {
        model: modelName || undefined,
        messages: [
          ...mappedHistory,
          {
            role: 'user',
            content: message,
          },
        ],
        temperature: 0.7,
        stream: true,
      } as any;

      try {
        const response = await fetch(LLAMA_CHAT_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(llamaPayload),
        });

        if (!response.ok || !response.body) {
          let errorText: string | undefined;
          try {
            errorText = await response.text();
          } catch {
            // ignore
          }
          console.error('Llama Error (non-stream):', errorText);
          throw createProviderIpcError({
            provider: 'llama',
            model: resolvedModel,
            status: response.status,
            responseText: errorText,
          });
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let fullText = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let boundary: number;
          while ((boundary = buffer.indexOf('\n\n')) !== -1) {
            const event = buffer.slice(0, boundary).trim();
            buffer = buffer.slice(boundary + 2);

            const lines = event.split('\n');
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const dataStr = trimmed.slice('data:'.length).trim();
              if (dataStr === '[DONE]') {
                broadcastChatStream('llama', '', true, resolvedModel);
                continue;
              }
              try {
                const json = JSON.parse(dataStr);
                const rawText = extractOpenAIStreamText(json);
                if (typeof rawText !== 'string' || rawText.length === 0) {
                  continue;
                }

                let deltaText = rawText;

                if (fullText && rawText.startsWith(fullText)) {
                  // Some servers stream the entire message so far on each event.
                  deltaText = rawText.slice(fullText.length);
                  fullText = rawText;
                } else {
                  // Classic behavior: each event is just the new chunk.
                  fullText += rawText;
                }

                if (deltaText.length === 0) {
                  continue;
                }

                broadcastChatStream('llama', deltaText, false, resolvedModel);
              } catch (error) {
                console.error('Failed to parse Llama stream chunk:', error, dataStr);
              }
            }
          }
        }

        return {
          content: fullText,
          model: resolvedModel,
          provider: 'llama',
        };
      } catch (error: any) {
        console.error('Llama Chat Error:', error);
        throw createProviderIpcError({
          provider: 'llama',
          model: resolvedModel,
          error,
        });
      }
    },
  );

  // Wormhole IPC handlers
  ipcMain.handle(
    'wormhole-ingest-content',
    async (_event, payload: any) => {
      const {
        path: rawPath,
        bytesBase64,
        mediaType: providedMediaType,
        ownerDid,
        tags,
        sourceLabel,
        fileName: payloadFileName,
        originalUrl,
      } = payload || ({} as any);

      let filePath: string | undefined =
        typeof rawPath === 'string' && rawPath.trim().length > 0 ? rawPath.trim() : undefined;

      const hasBytes = typeof bytesBase64 === 'string' && bytesBase64.length > 0;
      const hasUrl = typeof originalUrl === 'string' && originalUrl.trim().length > 0;

      if (!filePath && !hasBytes && !hasUrl) {
        throw new Error('Wormhole ingestContent requires a file path, bytesBase64 content, or originalUrl.');
      }

      const contentId = `whc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const cardCoreName = `card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const createdAt = new Date().toISOString();

      const ingestSet = await ensureWormholeIngestSetExists();
      const memberOfSets = [
        {
          setCardId: ingestSet.setId,
          setName: ingestSet.setName,
          joinedAt: createdAt,
          addedBy: 'consume',
        },
      ];

      if (!filePath && hasBytes) {
        const userDataDir = app.getPath('userData');
        const wormholeDir = path.join(userDataDir, 'wormhole');
        await fs.promises.mkdir(wormholeDir, { recursive: true });

        const baseNameRaw =
          typeof payloadFileName === 'string' && payloadFileName.trim().length > 0
            ? payloadFileName.trim()
            : `${contentId}.bin`;
        const safeBaseName = baseNameRaw.replace(/[\\/:*?"<>|]+/g, '_');
        const targetPath = path.join(wormholeDir, safeBaseName);

        const buffer = Buffer.from(bytesBase64, 'base64');
        await fs.promises.writeFile(targetPath, buffer);
        filePath = targetPath;
      } else if (!filePath && hasUrl) {
        const url = (originalUrl as string).trim();
        if (!url.startsWith('http://') && !url.startsWith('https://')) {
          throw new Error('Wormhole originalUrl must start with http:// or https://');
        }

        const userDataDir = app.getPath('userData');
        const wormholeDir = path.join(userDataDir, 'wormhole');
        await fs.promises.mkdir(wormholeDir, { recursive: true });

        let inferredName: string | undefined;
        try {
          const urlObj = new URL(url);
          const base = path.basename(urlObj.pathname || '');
          inferredName = base && base.length > 0 ? base : undefined;
        } catch {
          inferredName = undefined;
        }

        const baseNameRaw =
          typeof payloadFileName === 'string' && payloadFileName.trim().length > 0
            ? payloadFileName.trim()
            : inferredName || `${contentId}.bin`;
        const safeBaseName = baseNameRaw.replace(/[\\/:*?"<>|]+/g, '_');
        const targetPath = path.join(wormholeDir, safeBaseName);

        let buffer: Buffer;
        try {
          const response = await fetch(url);
          if (!response.ok) {
            const statusText = response.statusText || 'Request failed';
            throw new Error(`Failed to download Wormhole URL (${response.status} ${statusText})`);
          }
          const arrayBuffer = await response.arrayBuffer();
          buffer = Buffer.from(arrayBuffer);
        } catch (error: any) {
          console.error('Failed to download file for Wormhole ingest from URL:', url, error);
          throw new Error(error?.message || 'Failed to download file from URL for Wormhole ingest.');
        }

        await fs.promises.writeFile(targetPath, buffer);
        filePath = targetPath;
      }

      if (!filePath) {
        throw new Error('Failed to resolve a local file path for Wormhole ingest.');
      }

      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) {
        throw new Error('Wormhole ingestContent expects a file path to an existing file.');
      }

      const ext = path.extname(filePath || '').toLowerCase();
      let inferredMediaType: 'text' | 'markdown' | 'pdf' | 'audio' | 'video' | 'image' = 'text';
      if (ext === '.md' || ext === '.markdown') {
        inferredMediaType = 'markdown';
      } else if (ext === '.pdf') {
        inferredMediaType = 'pdf';
      } else {
        const audioExts = ['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg'];
        const videoExts = ['.mp4', '.mkv', '.webm', '.mov', '.avi'];
        const imageExts = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'];
        if (audioExts.includes(ext)) {
          inferredMediaType = 'audio';
        } else if (videoExts.includes(ext)) {
          inferredMediaType = 'video';
        } else if (imageExts.includes(ext)) {
          inferredMediaType = 'image';
        }
      }

      const mediaType = (providedMediaType as any) || inferredMediaType;

      const coreInfo = await createCore(cardCoreName);

      let kind: 'document' | 'audio' | 'video' | 'image' = 'document';
      if (mediaType === 'audio') {
        kind = 'audio';
      } else if (mediaType === 'video') {
        kind = 'video';
      } else if (mediaType === 'image') {
        kind = 'image';
      }

      const fileName = path.basename(filePath);

      const ingestInfo = {
        contentId,
        ownerDid: typeof ownerDid === 'string' ? ownerDid : undefined,
        sourceLabel: typeof sourceLabel === 'string' ? sourceLabel : undefined,
        toolId: 'wormhole:v1',
        mediaType,
        originalPath: filePath,
        originalFileName:
          typeof payloadFileName === 'string' && payloadFileName.trim().length > 0
            ? payloadFileName.trim()
            : fileName,
        originalUrl: typeof originalUrl === 'string' ? originalUrl : undefined,
        tags: Array.isArray(tags) ? tags : undefined,
        startedAt: createdAt,
        completedAt: createdAt,
      };

      const makePendingStep = () => ({
        status: 'pending',
        provider: undefined,
        model: undefined,
        startedAt: undefined,
        completedAt: undefined,
        error: undefined,
      });

      const processing: any = {
        ingest: {
          status: 'complete',
          provider: 'none',
          model: undefined,
          startedAt: createdAt,
          completedAt: createdAt,
          error: undefined,
        },
        summarization: makePendingStep(),
        keyTerms: makePendingStep(),
        wikiUpdate: makePendingStep(),
      };

      if (mediaType === 'audio' || mediaType === 'video') {
        processing.transcription = makePendingStep();
      }

      const cardRecord: any = {
        type: 'card',
        kind,
        id: cardCoreName,
        cardId: cardCoreName,
        createdAt,
        updatedAt: createdAt,
        title: fileName,
        mediaType,
        source: 'wormhole',
        provider: 'wormhole',
        parentCardId: ingestSet.setId,
        memberOfSets,
        setId: ingestSet.setId,
        wormhole: {
          ingest: ingestInfo,
          processing,
        },
        core: {
          name: cardCoreName,
          key: coreInfo?.key,
          discoveryKey: coreInfo?.discoveryKey,
          length: coreInfo?.length,
        },
      };

      if (mediaType === 'audio') {
        cardRecord.audio = {
          localPath: filePath,
          remoteUrl: undefined,
          mimeType: '',
        };
      } else if (mediaType === 'video') {
        cardRecord.video = {
          localPath: filePath,
          remoteUrl: undefined,
          mimeType: '',
        };
      } else if (mediaType === 'image') {
        // Generate file:// URL for renderer
        const imageUrl = `file://${filePath.replace(/\\/g, '/')}`;
        cardRecord.image = {
          localPath: filePath,
          url: imageUrl,
          imageUrl: imageUrl,
          remoteUrl: undefined,
          mimeType: ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.gif' ? 'image/gif' : 'image/png',
        };
        // Also set at root for compatibility
        cardRecord.imageUrl = imageUrl;
        cardRecord.url = imageUrl;
      }

      await appendToCore(cardCoreName, JSON.stringify(cardRecord));

      await createCore(CARD_LIBRARY_CORE_NAME);
      const libraryEntry = {
        type: 'card-index',
        cardId: cardCoreName,
        createdAt,
        provider: 'wormhole',
        model: undefined,
        coreName: cardCoreName,
        coreKey: coreInfo?.key,
        coreDiscoveryKey: coreInfo?.discoveryKey,
        parentCardId: ingestSet.setId,
        setId: ingestSet.setId,
        memberOfSets,
        mediaKind: mediaType,
        thumbnail: mediaType === 'image' ? cardRecord.image?.localPath || cardRecord.image?.imageUrl : undefined,
        mediaLocalPath: mediaType === 'audio' || mediaType === 'video' || mediaType === 'image' ? filePath : undefined,
      } as any;

      await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(libraryEntry));

      try {
        await addCardToWormholeIngestSet({
          cardId: cardCoreName,
          cardName: fileName,
          addedAt: createdAt,
        });
      } catch (err) {
        console.warn('[Wormhole] Failed to add card to wormhole ingest set:', err);
      }

      // Emit to persistence layer
      emitCardEvent('CARD_CREATED', {
        id: cardCoreName,
        type: 'standard',
        mediaKind: mediaType,
        createdAt,
      });

      return {
        contentId,
        cardId: cardCoreName,
        hypercoreKey: coreInfo?.key,
        mediaType,
        status: 'complete',
      };
    },
  );

  ipcMain.handle(
    'wormhole-run-transcription',
    async (
      _event,
      payload: { cardId: string; overrideProvider?: string; overrideModel?: string },
    ) => {
      const opId = `transcription-${Date.now()}`;
      startOperation(opId, 'transcription');

      const { cardId, overrideProvider, overrideModel } = payload || ({} as any);
      if (!cardId || typeof cardId !== 'string') {
        endOperation(opId);
        throw new Error('cardId is required for Wormhole transcription.');
      }

      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty; cannot run transcription.');
      }

      let cardRecord: any = null;
      for (let i = records.length - 1; i >= 0; i -= 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.type === 'card') {
            cardRecord = parsed;
            break;
          }
        } catch {
          // ignore parse errors
        }
      }

      if (!cardRecord) {
        throw new Error('Card record not found in Hypercore for Wormhole transcription.');
      }

      const mediaType = (cardRecord.mediaType || '').toString();
      if (mediaType !== 'audio') {
        throw new Error('Wormhole transcription currently supports audio cards only.');
      }

      const audioInfo = cardRecord.audio;
      const localPath = audioInfo && typeof audioInfo.localPath === 'string' ? audioInfo.localPath : '';
      if (!localPath) {
        throw new Error('Audio card does not have a localPath for transcription.');
      }

      const globalWormhole = (store.get(WORMHOLE_SETTINGS_KEY, {}) as any) || {};
      let provider: 'gemini' | 'openai' | 'llama-local' | 'none' = 'openai';
      if (overrideProvider && typeof overrideProvider === 'string') {
        provider = overrideProvider as any;
      } else if (
        globalWormhole.transcription &&
        typeof globalWormhole.transcription.provider === 'string' &&
        globalWormhole.transcription.provider.trim().length > 0
      ) {
        provider = globalWormhole.transcription.provider as any;
      }

      const model: string | undefined =
        (overrideModel && typeof overrideModel === 'string' && overrideModel) ||
        (globalWormhole.transcription && typeof globalWormhole.transcription.model === 'string'
          ? (globalWormhole.transcription.model as string)
          : undefined);

      if (provider !== 'openai') {
        throw new Error('Wormhole transcription is currently implemented only for OpenAI provider.');
      }

      const apiKey = store.get('openaiKey') as string | undefined;
      if (!apiKey) {
        throw new Error('OpenAI API Key not found. Please configure it in Settings.');
      }

      // Read audio - use let so we can null after use
      let audioBuffer: Buffer | null = await fs.promises.readFile(localPath);
      const audioSizeMB = audioBuffer.length / (1024 * 1024);
      console.log('[Transcription] Audio size:', audioSizeMB.toFixed(2), 'MB');

      let base64: string | null = audioBuffer.toString('base64');
      audioBuffer = null; // Release buffer after encoding

      const ext = path.extname(localPath || '').toLowerCase();
      let mimeType = 'audio/mpeg';
      if (ext === '.wav') mimeType = 'audio/wav';
      else if (ext === '.mp3') mimeType = 'audio/mpeg';
      else if (ext === '.ogg') mimeType = 'audio/ogg';
      else if (ext === '.flac') mimeType = 'audio/flac';
      else if (ext === '.m4a') mimeType = 'audio/mp4';

      const transcriptText = (await transcribeAudioWithOpenAI(base64, mimeType, apiKey)).trim();
      base64 = null; // Release base64 after API call
      hintGC();
      if (!transcriptText) {
        throw new Error('Transcription produced empty text.');
      }

      const now = new Date().toISOString();

      const transcriptionPrompt = 'Transcribe this card audio to text for Hapa Wormhole derived content.';
      const transcriptRecord = withCardRate({
        type: 'wormhole-transcript',
        cardId,
        createdAt: now,
        provider: 'openai',
        model: model || 'whisper-1',
        mimeType,
        text: transcriptText,
      } as any, {
        cardId,
        task: 'wormhole-transcription',
        provider: 'openai',
        model: model || 'whisper-1',
        prompt: transcriptionPrompt,
        generatedAt: now,
        parameters: {
          mimeType,
          audioSizeMB: Number(audioSizeMB.toFixed(3)),
        },
      });

      await appendToCore(cardId, JSON.stringify(transcriptRecord));

      const existingProcessing =
        (cardRecord.wormhole && typeof cardRecord.wormhole === 'object' && cardRecord.wormhole.processing) || {};
      const existingTranscription = (existingProcessing as any).transcription || {};

      const nextProcessing = {
        ...existingProcessing,
        transcription: {
          status: 'complete',
          provider: 'openai',
          model: model || 'whisper-1',
          startedAt: existingTranscription.startedAt || now,
          completedAt: now,
          error: undefined,
        },
      } as any;

      const nextCardRecord = withCardRate({
        ...cardRecord,
        updatedAt: now,
        transcriptAvailable: true,
        wormhole: {
          ...(cardRecord.wormhole || {}),
          processing: nextProcessing,
        },
      } as any, {
        cardId,
        task: 'wormhole-transcription',
        provider: 'openai',
        model: model || 'whisper-1',
        prompt: transcriptionPrompt,
        generatedAt: now,
        parameters: {
          mimeType,
          audioSizeMB: Number(audioSizeMB.toFixed(3)),
        },
      });

      await appendToCore(cardId, JSON.stringify(nextCardRecord));

      endOperation(opId);
      return {
        cardId,
        step: 'transcription',
        status: nextProcessing.transcription,
      };
    },
  );

  ipcMain.handle(
    'wormhole-run-summarization',
    async (
      _event,
      payload: { cardId: string; overrideProvider?: string; overrideModel?: string },
    ) => {
      const opId = `summarization-${Date.now()}`;
      startOperation(opId, 'summarization');

      const { cardId, overrideProvider, overrideModel } = payload || ({} as any);
      if (!cardId || typeof cardId !== 'string') {
        endOperation(opId);
        throw new Error('cardId is required for Wormhole summarization.');
      }

      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty; cannot run summarization.');
      }

      let cardRecord: any = null;
      const transcripts: any[] = [];

      for (let i = 0; i < records.length; i += 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.type === 'card' || parsed.mediaKind)) {
            cardRecord = parsed;
          } else if (parsed && parsed.type === 'wormhole-transcript') {
            transcripts.push(parsed);
          }
        } catch {
          // ignore parse errors
        }
      }

      if (!cardRecord) {
        throw new Error('Card record not found in Hypercore for Wormhole summarization.');
      }

      // Determine media type - support both old mediaType and new mediaKind
      const mediaType = (cardRecord.mediaType || cardRecord.mediaKind || '').toString();
      console.log('[Summarization] Card mediaType:', mediaType, 'cardId:', cardId);

      // Get model configuration
      const globalWormhole = (store.get(WORMHOLE_SETTINGS_KEY, {}) as any) || {};
      let provider: 'gemini' | 'openai' | 'llama-local' | 'none' = 'gemini';
      if (overrideProvider && typeof overrideProvider === 'string') {
        provider = overrideProvider as any;
      } else if (
        globalWormhole.summarization &&
        typeof globalWormhole.summarization.provider === 'string' &&
        globalWormhole.summarization.provider.trim().length > 0
      ) {
        provider = globalWormhole.summarization.provider as any;
      } else if (
        globalWormhole.defaultModel &&
        typeof globalWormhole.defaultModel.provider === 'string'
      ) {
        // Fall back to default model if set
        provider = globalWormhole.defaultModel.provider as any;
      }

      const configuredModel: string | undefined =
        globalWormhole.summarization?.model ||
        globalWormhole.defaultModel?.model ||
        undefined;

      const modelName =
        (overrideModel && typeof overrideModel === 'string' && overrideModel) ||
        configuredModel ||
        'gemini-2.5-flash'; // Updated default to multimodal-capable model

      if (provider !== 'gemini') {
        throw new Error('Wormhole summarization is currently implemented only for Gemini provider.');
      }

      // Get comprehensive context for all card types (scrolls, prompts, derivatives)
      const comprehensiveContext = await buildComprehensiveContext(cardRecord, cardId);

      const now = new Date().toISOString();
      const baseId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      let newSummaries: any[] = [];
      let usedModel = modelName;
      let promptUsed = '';

      // Route based on media type
      if (mediaType === 'image') {
        // IMAGE CARD: Use visual analysis
        const ingest = cardRecord.wormhole?.ingest;
        const imagePath = ingest?.originalPath || cardRecord.mediaLocalPath;

        if (!imagePath) {
          throw new Error('Image card does not have a file path for analysis.');
        }

        console.log('[Summarization] Running image analysis on:', imagePath);
        const analysis = await analyzeImageWithGemini(imagePath, comprehensiveContext, modelName);
        usedModel = analysis.model;
        promptUsed = analysis.prompt;

        newSummaries = [
          {
            id: `${baseId}-visual`,
            kind: 'visual-analysis',
            description: analysis.description,
            colors: analysis.colors,
            themes: analysis.themes,
            mood: analysis.mood,
            people: analysis.people,
            textContent: analysis.textContent,
            technicalStyle: analysis.technicalStyle,
            text: analysis.medium,
            provider: 'gemini',
            model: analysis.model,
            promptUsed: analysis.prompt,
            createdAt: now,
            version: 'v1',
          },
          {
            id: `${baseId}-short`,
            kind: 'short',
            text: analysis.short,
            provider: 'gemini',
            model: analysis.model,
            promptUsed: analysis.prompt,
            createdAt: now,
            version: 'v1',
          },
          {
            id: `${baseId}-medium`,
            kind: 'medium',
            text: analysis.medium,
            provider: 'gemini',
            model: analysis.model,
            promptUsed: analysis.prompt,
            createdAt: now,
            version: 'v1',
          },
        ];
      } else if (mediaType === 'video') {
        // VIDEO CARD: Use video analysis
        const ingest = cardRecord.wormhole?.ingest;
        const videoPath = ingest?.originalPath || cardRecord.mediaLocalPath;

        if (!videoPath) {
          throw new Error('Video card does not have a file path for analysis.');
        }

        console.log('[Summarization] Running video analysis on:', videoPath);
        const analysis = await analyzeVideoWithGemini(videoPath, comprehensiveContext, modelName);
        usedModel = analysis.model;
        promptUsed = analysis.prompt;

        newSummaries = [
          {
            id: `${baseId}-visual`,
            kind: 'visual-analysis',
            description: analysis.description,
            colors: analysis.colors,
            themes: analysis.themes,
            mood: analysis.mood,
            people: analysis.people,
            textContent: analysis.textContent,
            technicalStyle: analysis.technicalStyle,
            text: analysis.medium,
            provider: 'gemini',
            model: analysis.model,
            promptUsed: analysis.prompt,
            createdAt: now,
            version: 'v1',
          },
          {
            id: `${baseId}-short`,
            kind: 'short',
            text: analysis.short,
            provider: 'gemini',
            model: analysis.model,
            promptUsed: analysis.prompt,
            createdAt: now,
            version: 'v1',
          },
          {
            id: `${baseId}-medium`,
            kind: 'medium',
            text: analysis.medium,
            provider: 'gemini',
            model: analysis.model,
            promptUsed: analysis.prompt,
            createdAt: now,
            version: 'v1',
          },
        ];
      } else {
        // TEXT/AUDIO/OTHER: Use text summarization (existing logic)
        let textSource = '';

        // Check for transcripts first (audio cards)
        if (transcripts.length > 0) {
          const latest = transcripts[transcripts.length - 1];
          if (latest && typeof latest.text === 'string') {
            textSource = latest.text as string;
          }
        }

        // Try to read from original file (text/markdown)
        if (!textSource) {
          const ingest = cardRecord.wormhole && cardRecord.wormhole.ingest;
          const originalPath = ingest && typeof ingest.originalPath === 'string' ? ingest.originalPath : '';
          if (originalPath && (mediaType === 'text' || mediaType === 'markdown')) {
            try {
              const buf = await fs.promises.readFile(originalPath, 'utf-8');
              textSource = buf.toString();
            } catch (error) {
              console.error('Failed to read original text file for Wormhole summarization:', error);
            }
          }
        }

        // Include scroll context in text summarization
        if (comprehensiveContext) {
          textSource = `${textSource}\n\n--- ATTACHED SCROLLS ---\n${comprehensiveContext}`;
        }

        const cleanedText = (textSource || '').trim();
        if (!cleanedText) {
          throw new Error('No text source available for Wormhole summarization. For text/audio cards, run transcription or ingest text first. For image/video cards, ensure the file path is valid.');
        }

        const { short, medium, outline, model, prompt } = await summarizeTextWithGemini(cleanedText, modelName);
        usedModel = model;
        promptUsed = prompt;

        if (!medium) {
          throw new Error('Summarization produced empty text.');
        }

        const outlineText = outline.join('\n');
        newSummaries = [
          {
            id: `${baseId}-short`,
            kind: 'short',
            text: short || medium,
            provider: 'gemini',
            model,
            promptUsed: prompt,
            createdAt: now,
            version: 'v1',
          },
          {
            id: `${baseId}-medium`,
            kind: 'medium',
            text: medium,
            provider: 'gemini',
            model,
            promptUsed: prompt,
            createdAt: now,
            version: 'v1',
          },
          {
            id: `${baseId}-outline`,
            kind: 'outline',
            text: outlineText,
            provider: 'gemini',
            model,
            promptUsed: prompt,
            createdAt: now,
            version: 'v1',
          },
        ];
      }

      const existingSummaries =
        (Array.isArray(cardRecord.summaries) ? (cardRecord.summaries as any[]) : []) || [];
      const updatedSummaries = [...existingSummaries, ...newSummaries];

      const existingProcessing =
        (cardRecord.wormhole && typeof cardRecord.wormhole === 'object' && cardRecord.wormhole.processing) || {};
      const existingSummarization = (existingProcessing as any).summarization || {};

      const nextProcessing = {
        ...existingProcessing,
        summarization: {
          status: 'complete',
          provider: 'gemini',
          model: usedModel,
          startedAt: existingSummarization.startedAt || now,
          completedAt: now,
          error: undefined,
        },
      } as any;

      const nextCardRecord = withCardRate({
        ...cardRecord,
        updatedAt: now,
        summaries: updatedSummaries,
        wormhole: {
            ...(cardRecord.wormhole || {}),
          processing: nextProcessing,
        },
      } as any, {
        cardId,
        task: 'wormhole-summarization',
        provider: 'gemini',
        model: usedModel,
        prompt: promptUsed,
        generatedAt: now,
        parameters: {
          mediaType,
          summaryCount: newSummaries.length,
        },
      });

      await appendToCore(cardId, JSON.stringify(nextCardRecord));

      endOperation(opId);
      return {
        cardId,
        step: 'summarization',
        status: nextProcessing.summarization,
      };
    },
  );

  ipcMain.handle(
    'wormhole-run-keyterms',
    async (
      _event,
      payload: { cardId: string; overrideProvider?: string; overrideModel?: string },
    ) => {
      const opId = `keyterms-${Date.now()}`;
      startOperation(opId, 'keyTerms');

      const { cardId, overrideProvider, overrideModel } = payload || ({} as any);
      if (!cardId || typeof cardId !== 'string') {
        endOperation(opId);
        throw new Error('cardId is required for Wormhole key-term extraction.');
      }

      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty; cannot run key-term extraction.');
      }

      let cardRecord: any = null;
      const transcripts: any[] = [];

      for (let i = 0; i < records.length; i += 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.type === 'card' || parsed.mediaKind || parsed.mediaType)) {
            cardRecord = parsed;
          } else if (parsed && parsed.type === 'wormhole-transcript') {
            transcripts.push(parsed);
          }
        } catch {
          // ignore parse errors
        }
      }

      if (!cardRecord) {
        throw new Error('Card record not found in Hypercore for Wormhole key-term extraction.');
      }

      // Determine media type - support both old and new formats
      const mediaType = (cardRecord.mediaType || cardRecord.mediaKind || '').toString();
      console.log('[KeyTerms] Card mediaType:', mediaType, 'cardId:', cardId);

      // Build comprehensive context from ALL sources
      const comprehensiveContext = await buildComprehensiveContext(cardRecord, cardId);

      // Build text source from multiple places
      const textParts: string[] = [];

      // 1. Transcripts (for audio/video cards)
      if (transcripts.length > 0) {
        const latest = transcripts[transcripts.length - 1];
        if (latest && typeof latest.text === 'string') {
          textParts.push(`=== TRANSCRIPT ===\n${latest.text}`);
        }
      }

      // 2. Original text file content (for text/markdown cards)
      const ingest = cardRecord.wormhole && cardRecord.wormhole.ingest;
      const originalPath = ingest && typeof ingest.originalPath === 'string' ? ingest.originalPath : '';
      if (originalPath && (mediaType === 'text' || mediaType === 'markdown')) {
        try {
          const buf = await fs.promises.readFile(originalPath, 'utf-8');
          if (buf.toString().trim()) {
            textParts.push(`=== ORIGINAL CONTENT ===\n${buf.toString()}`);
          }
        } catch (error) {
          console.error('Failed to read original text file for Wormhole key-term extraction:', error);
        }
      }

      // 3. Add comprehensive context (scrolls, summaries, prompts, derivatives)
      if (comprehensiveContext) {
        textParts.push(comprehensiveContext);
      }

      // 4. For image/video cards without text, use visual analysis from summaries
      if ((mediaType === 'image' || mediaType === 'video') && textParts.length === 0) {
        // Check if we have a visual analysis summary
        const visualSummary = cardRecord.summaries?.find((s: any) => s.kind === 'visual-analysis' || s.kind === 'medium');
        if (visualSummary && visualSummary.text) {
          textParts.push(`=== VISUAL CONTENT ANALYSIS ===\n${visualSummary.text}`);
        }
        // Also add visual analysis details if present
        const visualAnalysis = cardRecord.summaries?.find((s: any) => s.kind === 'visual-analysis');
        if (visualAnalysis) {
          const details: string[] = [];
          if (visualAnalysis.description) details.push(`Description: ${visualAnalysis.description}`);
          if (visualAnalysis.colors?.length) details.push(`Colors: ${visualAnalysis.colors.join(', ')}`);
          if (visualAnalysis.themes?.length) details.push(`Themes: ${visualAnalysis.themes.join(', ')}`);
          if (visualAnalysis.mood) details.push(`Mood: ${visualAnalysis.mood}`);
          if (visualAnalysis.people) details.push(`People: ${visualAnalysis.people}`);
          if (visualAnalysis.textContent) details.push(`Visible Text: ${visualAnalysis.textContent}`);
          if (details.length > 0) {
            textParts.push(`=== VISUAL DETAILS ===\n${details.join('\n')}`);
          }
        }
      }

      // Combine all text parts
      const cleanedText = textParts.join('\n\n').trim();
      if (!cleanedText) {
        throw new Error('No text source available for Wormhole key-term extraction. For image/video cards, run Summarization first to generate visual analysis.');
      }

      console.log('[KeyTerms] Text source length:', cleanedText.length, 'chars');

      const globalWormhole = (store.get(WORMHOLE_SETTINGS_KEY, {}) as any) || {};
      let provider: 'gemini' | 'openai' | 'llama-local' | 'none' = 'gemini';
      if (overrideProvider && typeof overrideProvider === 'string') {
        provider = overrideProvider as any;
      } else if (
        globalWormhole.keyTerms &&
        typeof globalWormhole.keyTerms.provider === 'string' &&
        globalWormhole.keyTerms.provider.trim().length > 0
      ) {
        provider = globalWormhole.keyTerms.provider as any;
      } else if (
        globalWormhole.defaultModel &&
        typeof globalWormhole.defaultModel.provider === 'string'
      ) {
        provider = globalWormhole.defaultModel.provider as any;
      }

      const configuredModel: string | undefined =
        globalWormhole.keyTerms?.model ||
        globalWormhole.defaultModel?.model ||
        undefined;

      const modelName =
        (overrideModel && typeof overrideModel === 'string' && overrideModel) || configuredModel || 'gemini-2.5-flash';

      if (provider !== 'gemini') {
        throw new Error('Wormhole key-term extraction is currently implemented only for Gemini provider.');
      }

      const { terms, model, prompt } = await extractKeyTermsWithGemini(cleanedText, modelName);
      if (!terms || terms.length === 0) {
        throw new Error('Key-term extraction produced no terms.');
      }

      const now = new Date().toISOString();
      const existingKeyTerms =
        (Array.isArray(cardRecord.keyTerms) ? (cardRecord.keyTerms as any[]) : []) || [];

      const mergedKeyTerms = [...existingKeyTerms, ...terms];

      const existingProcessing =
        (cardRecord.wormhole && typeof cardRecord.wormhole === 'object' && cardRecord.wormhole.processing) || {};
      const existingKeyTermsStep = (existingProcessing as any).keyTerms || {};

      const nextProcessing = {
        ...existingProcessing,
        keyTerms: {
          status: 'complete',
          provider: 'gemini',
          model,
          startedAt: existingKeyTermsStep.startedAt || now,
          completedAt: now,
          error: undefined,
        },
      } as any;

      const nextCardRecord = withCardRate({
        ...cardRecord,
        updatedAt: now,
        keyTerms: mergedKeyTerms,
        wormhole: {
          ...(cardRecord.wormhole || {}),
          processing: nextProcessing,
        },
      } as any, {
        cardId,
        task: 'wormhole-keyterms',
        provider: 'gemini',
        model,
        prompt,
        generatedAt: now,
        parameters: {
          mediaType,
          termCount: terms.length,
        },
      });

      await appendToCore(cardId, JSON.stringify(nextCardRecord));

      endOperation(opId);
      return {
        cardId,
        step: 'keyTerms',
        status: nextProcessing.keyTerms,
      };
    },
  );

  ipcMain.handle(
    'wormhole-run-wiki-update',
    async (
      _event,
      payload: { cardId: string; overrideProvider?: string; overrideModel?: string },
    ) => {
      const { cardId, overrideProvider, overrideModel } = payload || ({} as any);
      if (!cardId || typeof cardId !== 'string') {
        throw new Error('cardId is required for Wormhole wiki update.');
      }

      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty; cannot run wiki update.');
      }

      let cardRecord: any = null;
      for (let i = records.length - 1; i >= 0; i -= 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.type === 'card') {
            cardRecord = parsed;
            break;
          }
        } catch {
          // ignore
        }
      }

      if (!cardRecord) {
        throw new Error('Card record not found in Hypercore for Wormhole wiki update.');
      }

      const keyTerms = Array.isArray(cardRecord.keyTerms) ? (cardRecord.keyTerms as any[]) : [];
      if (!keyTerms || keyTerms.length === 0) {
        throw new Error('No key terms found on this card; run key-term extraction before wiki update.');
      }

      const globalWormhole = (store.get(WORMHOLE_SETTINGS_KEY, {}) as any) || {};

      let provider: 'gemini' | 'openai' | 'llama-local' | 'none' = 'none';
      if (overrideProvider && typeof overrideProvider === 'string') {
        provider = overrideProvider as any;
      } else if (
        globalWormhole.wikiUpdate &&
        typeof globalWormhole.wikiUpdate.provider === 'string' &&
        globalWormhole.wikiUpdate.provider.trim().length > 0
      ) {
        provider = globalWormhole.wikiUpdate.provider as any;
      }

      const configuredModel: string | undefined =
        globalWormhole.wikiUpdate && typeof globalWormhole.wikiUpdate.model === 'string'
          ? (globalWormhole.wikiUpdate.model as string)
          : undefined;

      const modelName =
        (overrideModel && typeof overrideModel === 'string' && overrideModel) || configuredModel;

      await createCore(WIKI_CORE_NAME);

      const now = new Date().toISOString();
      const wikiEntries: { term: string; wikiId: string; url?: string }[] = [];

      for (const termObj of keyTerms) {
        const rawTerm = termObj && typeof termObj.term === 'string' ? (termObj.term as string) : '';
        const term = rawTerm.trim();
        if (!term) continue;

        const baseSlug = term
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60);

        const wikiId = `wiki-${baseSlug || 'term'}-${cardId.slice(0, 6)}`;

        const record = {
          type: 'wiki-entry',
          wikiId,
          term,
          kind: termObj && typeof termObj.type === 'string' ? (termObj.type as string) : undefined,
          createdAt: now,
          sourceCardId: cardId,
          source: 'wormhole',
        } as any;

        await appendToCore(WIKI_CORE_NAME, JSON.stringify(record));
        wikiEntries.push({ term, wikiId });
      }

      if (wikiEntries.length === 0) {
        throw new Error('Wiki update did not create any entries from key terms.');
      }

      const existingProcessing =
        (cardRecord.wormhole && typeof cardRecord.wormhole === 'object' && cardRecord.wormhole.processing) || {};
      const existingWikiStep = (existingProcessing as any).wikiUpdate || {};

      const nextProcessing = {
        ...existingProcessing,
        wikiUpdate: {
          status: 'complete',
          provider,
          model: modelName,
          startedAt: existingWikiStep.startedAt || now,
          completedAt: now,
          error: undefined,
        },
      } as any;

      const wikiUpdatePrompt = `Create local Hapa wiki entries from extracted key terms: ${keyTerms
        .map((termObj: any) => termObj?.term)
        .filter((term: any) => typeof term === 'string' && term.trim())
        .slice(0, 30)
        .join(', ')}`;

      const nextCardRecord = withCardRate({
        ...cardRecord,
        updatedAt: now,
        wormhole: {
          ...(cardRecord.wormhole || {}),
          processing: nextProcessing,
          wikiEntries,
        },
      } as any, {
        cardId,
        task: 'wormhole-wiki-update',
        provider,
        model: modelName,
        prompt: wikiUpdatePrompt,
        generatedAt: now,
        parameters: {
          wikiEntryCount: wikiEntries.length,
        },
      });

      await appendToCore(cardId, JSON.stringify(nextCardRecord));

      return {
        cardId,
        step: 'wikiUpdate',
        status: nextProcessing.wikiUpdate,
      };
    },
  );

  ipcMain.handle(
    'wormhole-get-status',
    async (
      _event,
      payload: { cardId?: string; contentId?: string },
    ) => {
      const { cardId, contentId } = payload || ({} as any);

      if (!cardId || typeof cardId !== 'string') {
        throw new Error('cardId is required for Wormhole status at this time.');
      }

      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty; cannot read Wormhole status.');
      }

      let cardRecord: any = null;
      for (let i = records.length - 1; i >= 0; i -= 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.type === 'card') {
            cardRecord = parsed;
            break;
          }
        } catch {
          // ignore parse errors
        }
      }

      if (!cardRecord || !cardRecord.wormhole) {
        throw new Error('Wormhole metadata not found on this card.');
      }

      const ingest = cardRecord.wormhole.ingest || {};
      const processing = (cardRecord.wormhole.processing || {}) as any;

      const makeStep = (existing: any, fallbackStatus: string) => ({
        status: (existing && existing.status) || fallbackStatus,
        provider: existing && existing.provider,
        model: existing && existing.model,
        startedAt: existing && existing.startedAt,
        completedAt: existing && existing.completedAt,
        error: existing && existing.error,
      });

      const status = {
        cardId,
        contentId: ingest.contentId || contentId || '',
        processing: {
          ingest: makeStep(processing.ingest, 'complete'),
          transcription: processing.transcription
            ? makeStep(processing.transcription, 'pending')
            : undefined,
          summarization: processing.summarization
            ? makeStep(processing.summarization, 'pending')
            : undefined,
          keyTerms: processing.keyTerms ? makeStep(processing.keyTerms, 'pending') : undefined,
          wikiUpdate: processing.wikiUpdate
            ? makeStep(processing.wikiUpdate, 'pending')
            : undefined,
        },
      } as any;

      return status;
    },
  );

  ipcMain.handle(
    'wormhole-get-derived-artifacts',
    async (
      _event,
      payload: { cardId: string },
    ) => {
      const { cardId } = payload || ({} as any);
      if (!cardId || typeof cardId !== 'string') {
        throw new Error('cardId is required for Wormhole derived artifacts.');
      }

      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty; no artifacts available.');
      }

      let cardRecord: any = null;
      const transcripts: any[] = [];

      for (let i = 0; i < records.length; i += 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.type === 'card') {
            cardRecord = parsed;
          } else if (parsed && parsed.type === 'wormhole-transcript') {
            transcripts.push({
              id: parsed.id || String(i),
              text: parsed.text || '',
              createdAt: parsed.createdAt || '',
              provider: parsed.provider || '',
              model: parsed.model,
            });
          }
        } catch {
          // ignore
        }
      }

      if (!cardRecord || !cardRecord.wormhole) {
        throw new Error('Wormhole metadata not found on this card.');
      }

      const ingest = cardRecord.wormhole.ingest || {};
      const summaries = Array.isArray(cardRecord.summaries) ? (cardRecord.summaries as any[]) : [];
      const keyTerms = Array.isArray(cardRecord.keyTerms) ? (cardRecord.keyTerms as any[]) : [];
      const wikiEntries =
        Array.isArray(cardRecord.wormhole.wikiEntries) && cardRecord.wormhole.wikiEntries.length > 0
          ? (cardRecord.wormhole.wikiEntries as any[])
          : [];

      const result = {
        cardId,
        contentId: ingest.contentId || '',
        transcripts,
        summaries,
        keyTerms,
        wikiEntries,
      } as any;

      return result;
    },
  );

  ipcMain.handle(
    'wormhole-get-card-text',
    async (
      _event,
      payload: { cardId: string },
    ) => {
      const { cardId } = payload || ({} as any);
      if (!cardId || typeof cardId !== 'string') {
        throw new Error('cardId is required to get card text.');
      }

      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty.');
      }

      let cardRecord: any = null;
      for (let i = records.length - 1; i >= 0; i -= 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.type === 'card') {
            cardRecord = parsed;
            break;
          }
        } catch {
          // ignore
        }
      }

      if (!cardRecord) {
        throw new Error('Card record not found.');
      }

      // Check for direct text content first
      if (typeof cardRecord.text === 'string' && cardRecord.text.length > 0) {
        return cardRecord.text;
      }
      if (typeof cardRecord.content === 'string' && cardRecord.content.length > 0) {
        return cardRecord.content;
      }
      if (cardRecord.data && typeof cardRecord.data.text === 'string' && cardRecord.data.text.length > 0) {
        return cardRecord.data.text;
      }

      // Fallback to reading from originalPath if available
      const ingest = cardRecord.wormhole && cardRecord.wormhole.ingest;
      const originalPath = ingest && typeof ingest.originalPath === 'string' ? ingest.originalPath : '';

      if (originalPath) {
        try {
          const buf = await fs.promises.readFile(originalPath, 'utf-8');
          return buf.toString();
        } catch (error) {
          console.error('Failed to read original text file:', error);
          return '';
        }
      }

      return '';
    },
  );

  // ============================================
  // SCROLL ATTACHMENT HANDLERS
  // ============================================

  // Attach a scroll (text/markdown card) to another card
  ipcMain.handle(
    'attach-card-scroll',
    async (
      _event,
      payload: {
        cardId: string;
        scrollCardId: string;
        label?: string;
        includeInSummarization?: boolean;
        includeInKeyTerms?: boolean;
        includeInWikiUpdate?: boolean;
      },
    ) => {
      const { cardId, scrollCardId, label, includeInSummarization = true, includeInKeyTerms = true, includeInWikiUpdate = true } = payload || ({} as any);

      if (!cardId || typeof cardId !== 'string') {
        throw new Error('cardId is required to attach scroll.');
      }
      if (!scrollCardId || typeof scrollCardId !== 'string') {
        throw new Error('scrollCardId is required to attach scroll.');
      }
      if (cardId === scrollCardId) {
        throw new Error('Cannot attach a card as a scroll to itself.');
      }

      // Read the target card
      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty.');
      }

      let cardRecord: any = null;
      for (let i = records.length - 1; i >= 0; i -= 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.type === 'card' || parsed.mediaKind || parsed.cardId)) {
            cardRecord = parsed;
            break;
          }
        } catch { /* ignore */ }
      }

      if (!cardRecord) {
        throw new Error('Card record not found.');
      }

      // Verify scroll card exists and is text/markdown
      const scrollRecords = await readCore(scrollCardId);
      if (!Array.isArray(scrollRecords) || scrollRecords.length === 0) {
        throw new Error('Scroll card not found.');
      }

      let scrollCardRecord: any = null;
      for (let i = scrollRecords.length - 1; i >= 0; i -= 1) {
        const raw = scrollRecords[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.type === 'card' || parsed.mediaKind || parsed.cardId)) {
            scrollCardRecord = parsed;
            break;
          }
        } catch { /* ignore */ }
      }

      if (!scrollCardRecord) {
        throw new Error('Scroll card record not found.');
      }

      const scrollMediaType = scrollCardRecord.mediaType || scrollCardRecord.mediaKind || '';
      if (scrollMediaType !== 'text' && scrollMediaType !== 'markdown') {
        throw new Error(`Scroll must be a text or markdown card. Got: ${scrollMediaType}`);
      }

      // Add scroll to card's scrolls array
      const existingScrolls = Array.isArray(cardRecord.scrolls) ? cardRecord.scrolls : [];

      // Check if already attached
      if (existingScrolls.some((s: any) => s.cardId === scrollCardId)) {
        throw new Error('This scroll is already attached to the card.');
      }

      const newScroll = {
        cardId: scrollCardId,
        label: label || scrollCardRecord.title || scrollCardRecord.name || scrollCardId,
        attachedAt: new Date().toISOString(),
        includeInSummarization,
        includeInKeyTerms,
        includeInWikiUpdate,
      };

      const updatedCardRecord = {
        ...cardRecord,
        updatedAt: new Date().toISOString(),
        scrolls: [...existingScrolls, newScroll],
      };

      await appendToCore(cardId, JSON.stringify(updatedCardRecord));
      console.log('[Scroll] Attached scroll', scrollCardId, 'to card', cardId);

      return { success: true, scroll: newScroll };
    },
  );

  // Detach a scroll from a card
  ipcMain.handle(
    'detach-card-scroll',
    async (
      _event,
      payload: { cardId: string; scrollCardId: string },
    ) => {
      const { cardId, scrollCardId } = payload || ({} as any);

      if (!cardId || typeof cardId !== 'string') {
        throw new Error('cardId is required to detach scroll.');
      }
      if (!scrollCardId || typeof scrollCardId !== 'string') {
        throw new Error('scrollCardId is required to detach scroll.');
      }

      const records = await readCore(cardId);
      if (!Array.isArray(records) || records.length === 0) {
        throw new Error('Card Hypercore is empty.');
      }

      let cardRecord: any = null;
      for (let i = records.length - 1; i >= 0; i -= 1) {
        const raw = records[i];
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.type === 'card' || parsed.mediaKind || parsed.cardId)) {
            cardRecord = parsed;
            break;
          }
        } catch { /* ignore */ }
      }

      if (!cardRecord) {
        throw new Error('Card record not found.');
      }

      const existingScrolls = Array.isArray(cardRecord.scrolls) ? cardRecord.scrolls : [];
      const filteredScrolls = existingScrolls.filter((s: any) => s.cardId !== scrollCardId);

      if (filteredScrolls.length === existingScrolls.length) {
        throw new Error('Scroll not found on this card.');
      }

      const updatedCardRecord = {
        ...cardRecord,
        updatedAt: new Date().toISOString(),
        scrolls: filteredScrolls,
      };

      await appendToCore(cardId, JSON.stringify(updatedCardRecord));
      console.log('[Scroll] Detached scroll', scrollCardId, 'from card', cardId);

      return { success: true };
    },
  );

  // Get list of text/markdown cards for scroll picker
  ipcMain.handle('get-text-cards-for-scroll', async () => {
    try {
      const records = await readCore(CARD_LIBRARY_CORE_NAME);
      const textCards: any[] = [];
      const seenCardIds = new Set<string>();

      for (const raw of records) {
        if (!raw || typeof raw !== 'string') continue;
        try {
          const data = JSON.parse(raw);
          if (!data || data.type !== 'card-index') continue;

          const cardId = data.cardId || data.coreName;
          if (!cardId || seenCardIds.has(cardId)) continue;
          seenCardIds.add(cardId);

          // Check index entry first for mediaType
          let mediaType = data.mediaType || data.mediaKind || '';
          let name = data.name || data.title || cardId;

          // If no mediaType in index, read the actual card core
          if (!mediaType) {
            try {
              const cardRecords = await readCore(cardId);
              if (Array.isArray(cardRecords) && cardRecords.length > 0) {
                // Find the card record (usually last one with type='card')
                for (let i = cardRecords.length - 1; i >= 0; i--) {
                  const cardRaw = cardRecords[i];
                  if (!cardRaw || typeof cardRaw !== 'string') continue;
                  try {
                    const cardData = JSON.parse(cardRaw);
                    if (cardData && (cardData.type === 'card' || cardData.mediaType || cardData.mediaKind)) {
                      mediaType = cardData.mediaType || cardData.mediaKind || '';
                      name = cardData.name || cardData.title || name;
                      break;
                    }
                  } catch { /* ignore */ }
                }
              }
            } catch { /* card core might not exist */ }
          }

          // Check if it's a text or markdown card
          if (mediaType === 'text' || mediaType === 'markdown') {
            textCards.push({
              cardId,
              name,
              mediaType,
              createdAt: data.createdAt,
            });
          }
        } catch { /* ignore */ }
      }

      // Sort by createdAt descending
      textCards.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      console.log('[Scroll] Found', textCards.length, 'text/markdown cards');
      return textCards;
    } catch (error) {
      console.error('[Scroll] Failed to get text cards:', error);
      return [];
    }
  });

  ipcMain.handle('wormhole-get-wiki-index', async () => {
    try {
      const records = await readCore(WIKI_CORE_NAME);
      const entryList: any[] = [];
      const metaMap: Record<string, any> = {};

      for (const raw of records) {
        if (!raw || typeof raw !== 'string') continue;
        try {
          const data = JSON.parse(raw);
          if (!data || typeof data.type !== 'string') continue;

          if (data.type === 'wiki-entry') {
            entryList.push({
              wikiId: String(data.wikiId || ''),
              term: String(data.term || ''),
              kind: typeof data.kind === 'string' ? data.kind : undefined,
              createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
              sourceCardId: typeof data.sourceCardId === 'string' ? data.sourceCardId : undefined,
              raw: data,
            });
          } else if (data.type === 'wiki-term-meta') {
            const term = (String(data.term || '').trim() || '(untitled term)');
            const key = term.toLowerCase();
            const updatedAt =
              typeof data.updatedAt === 'string'
                ? data.updatedAt
                : typeof data.createdAt === 'string'
                  ? data.createdAt
                  : '';

            const relatedTerms = Array.isArray(data.relatedTerms)
              ? (data.relatedTerms as any[])
                .filter((t) => typeof t === 'string' && t.trim().length > 0)
                .map((t: string) => t.trim())
              : undefined;

            metaMap[key] = {
              term,
              slug: typeof data.slug === 'string' ? data.slug : undefined,
              definition: typeof data.definition === 'string' ? data.definition : undefined,
              relatedTerms,
              updatedAt,
              raw: data,
            };
          }
        } catch {
          // ignore parse errors
        }
      }

      return { entryList, metaMap };
    } catch (error: any) {
      console.error('Failed to get wiki index:', error);
      // Return empty if core doesn't exist yet or other error
      return { entryList: [], metaMap: {} };
    }
  });

  // ============================================================================
  // NEXUS (Phase 2) IPC HANDLERS
  // ============================================================================

  ipcMain.handle('nexus:get-settings', async () => {
    return getNexusSettingsInternal();
  });

  ipcMain.handle('nexus:save-settings', async (_event, settings: Partial<NexusSettings>) => {
    return saveNexusSettingsInternal(settings || {});
  });

  ipcMain.handle('card-library:backend-status', async () => {
    const adapter: any = getPersistence();
    return getCardLibraryBackendStatus({
      localSqliteReady: !!(adapter && typeof adapter.isReady === 'function' && adapter.isReady()),
      hypercoreAvailable: true,
    });
  });

  ipcMain.handle('card-library:master-ledger-import', async (_event, payload: any) => {
    const adapter: any = getPersistence();
    const report = await runCardLibraryMasterImport(payload || {}, {
      persistence: adapter && typeof adapter.isReady === 'function' ? adapter : null,
    });
    if (report && typeof report === 'object' && (report as any).artifactDigest) {
      setPersistenceMetaValue('card_library_master_import_artifact_path', String((report as any).artifactPath || ''));
      setPersistenceMetaValue('card_library_master_import_artifact_digest', String((report as any).artifactDigest || ''));
      setPersistenceMetaValue('card_library_master_import_generated_at', String((report as any).generatedAt || ''));
      setPersistenceMetaValue('card_library_master_import_action', String((payload && payload.action) || 'dry-run'));
      setPersistenceMetaValue('card_library_master_import_items', String((report as any).summary?.importedItems ?? (report as any).summary?.requestedItems ?? ''));
    }
    return report;
  });

  ipcMain.handle('card-library:open-source-path', async (_event, payload: any) => {
    const raw = String(payload?.path || payload?.uri || '').trim();
    if (!raw) throw new Error('card-library:open-source-path requires a path or uri.');
    if (/^https?:\/\//i.test(raw)) {
      await shell.openExternal(raw);
      return { ok: true, mode: 'url', target: raw };
    }
    const target = normalizeLocalFilePathInternal(raw);
    if (!target) throw new Error('card-library:open-source-path could not normalize source path.');
    const error = await shell.openPath(target);
    if (error) throw new Error(error);
    return { ok: true, mode: 'path', target };
  });

  ipcMain.handle('card-library:local-overlay-plan', async (_event, payload: any) => {
    return buildCardLibraryBatchOverlayPlan(payload || {});
  });

  ipcMain.handle('card-library:local-overlay-save', async (_event, payload: any) => {
    const record = buildCardLibraryOverlayRecord(payload || {}, { actor: 'hapa-dev-proto' });
    await createCore(CARD_LIBRARY_CORE_NAME).catch(() => undefined);
    await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(record));
    return { ok: true, record };
  });

  ipcMain.handle('card-library:promote-master-card', async (_event, payload: any) => {
    const record = buildCardLibraryPromotionIndexRecord(payload || {}, { actor: 'hapa-dev-proto' });
    await createCore(CARD_LIBRARY_CORE_NAME).catch(() => undefined);
    await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(record));
    return { ok: true, record };
  });

  ipcMain.handle('card-library:ops-snapshot', async () => {
    const diagnostics = await getDiagnosticsSnapshot().catch(() => null);
    const adapter: any = getPersistence();
    const persistenceStats =
      adapter && typeof adapter.isReady === 'function' && adapter.isReady() && typeof adapter.getStats === 'function'
        ? await adapter.getStats().catch(() => null)
        : null;
    const backendStatus = await getCardLibraryBackendStatus({
      localSqliteReady: !!(adapter && typeof adapter.isReady === 'function' && adapter.isReady()),
      hypercoreAvailable: true,
    }).catch(() => null);
    const performanceReportPath = path.join(process.cwd(), 'artifacts', 'card-library-performance-report.json');
    let performanceReport: any = null;
    try {
      performanceReport = JSON.parse(await fs.promises.readFile(performanceReportPath, 'utf8'));
    } catch {
      performanceReport = null;
    }
    return buildCardLibraryOpsSnapshot({
      diagnostics,
      backendStatus,
      persistenceStats,
      performanceReport,
      performanceReportPath,
      importMeta: {
        artifactPath: getPersistenceMetaValue('card_library_master_import_artifact_path') || DEFAULT_MASTER_LEDGER_ARTIFACT_PATH,
        artifactDigest: getPersistenceMetaValue('card_library_master_import_artifact_digest'),
        generatedAt: getPersistenceMetaValue('card_library_master_import_generated_at'),
        action: getPersistenceMetaValue('card_library_master_import_action'),
        importedItems: getPersistenceMetaValue('card_library_master_import_items'),
      },
    });
  });

  ipcMain.handle('card-library:search', async (_event, payload: any) => {
    const adapter: any = getPersistence();
    return runCardLibrarySearch(payload || {}, {
      backendStatus: async () =>
        getCardLibraryBackendStatus({
          localSqliteReady: !!(adapter && typeof adapter.isReady === 'function' && adapter.isReady()),
          hypercoreAvailable: true,
        }),
      overwindSearch: (request) => searchCardLibraryOverwind({
        query: request.query,
        cursor: typeof request.cursor === 'number' ? request.cursor : Number(request.cursor) || 0,
        limit: request.limit,
        sortBy: request.sortBy,
        filters: {
          types: request.filters.types,
          sources: request.filters.sources,
          tags: request.filters.tags,
          validationStates: request.filters.validationStates.length ? request.filters.validationStates : ['active'],
        },
      }),
      localSearch: (params) => {
        if (!adapter || typeof adapter.isReady !== 'function' || !adapter.isReady() || typeof adapter.listIndexPage !== 'function') {
          throw new Error('bounded local fallback is unavailable because the SQLite projection is not ready');
        }
        const page = adapter.listIndexPage({
          offset: params.offset,
          limit: params.limit,
          search: params.search,
          sortBy: params.sortBy,
          filterTypes: params.filterTypes,
          contentProfile: params.contentProfile,
          typeIds: params.typeIds,
          mediaKinds: params.mediaKinds,
          sourceGroups: params.sourceGroups,
          tags: params.tags,
          qualityGrades: params.qualityGrades,
          schemaVersions: params.schemaVersions,
          validationStates: params.validationStates,
        });
        return {
          items: Array.isArray(page?.items) ? page.items : [],
          total: typeof page?.total === 'number' ? page.total : 0,
        };
      },
    });
  });

  type NexusIndexEntry = {
    cardId: string;
    coreName?: string;
    name?: string;
    mediaKind?: string;
    thumbnail?: string;
	    mediaLocalPath?: string;
	    representativeThumbnail?: string;
	    representativeMediaLocalPath?: string;
	    representativeMediaKind?: string;
	    lore?: string;
	    skills?: any[];
	    imageCount?: number;
	    hasImages?: boolean;
	    parentCardId?: string;
    createdAt?: string;
    deleted?: boolean;
    deletedAt?: string;
  };

	  const normalizeIndexEntry = (parsed: any): NexusIndexEntry | null => {
	    if (!parsed || parsed.type !== 'card-index') return null;
    const id = parsed.cardId || parsed.id || parsed.coreName;
    if (!id) return null;
    const meta: any = buildCardIndexProjectionMetadata(parsed, String(id));
    return {
      cardId: String(id),
      coreName: parsed.coreName ? String(parsed.coreName) : meta?.coreName ? String(meta.coreName) : String(id),
      name: parsed.name || meta?.name,
      mediaKind: parsed.mediaKind || meta?.mediaKind,
      thumbnail: parsed.thumbnail || meta?.thumbnail,
      mediaLocalPath: parsed.mediaLocalPath || meta?.mediaLocalPath,
	      representativeThumbnail: meta?.representativeThumbnail,
	      representativeMediaLocalPath: meta?.representativeMediaLocalPath,
	      representativeMediaKind: meta?.representativeMediaKind,
	      lore: typeof parsed?.lore === 'string' ? parsed.lore : meta?.lore,
	      skills: Array.isArray(parsed?.skills) ? parsed.skills : Array.isArray(meta?.skills) ? meta.skills : undefined,
	      imageCount: typeof meta?.imageCount === 'number' ? meta.imageCount : undefined,
	      hasImages: meta?.hasImages === true,
	      parentCardId: parsed.parentCardId || meta?.parentCardId,
      createdAt: parsed.createdAt || meta?.createdAt,
      deleted: parsed.deleted === true || parsed.isDeleted === true || parsed.status === 'deleted',
	      deletedAt: parsed.deletedAt,
	    };
	  };

	  const hasCompleteCardContent = (entry: NexusIndexEntry): boolean => {
	    const hasLore = typeof entry.lore === 'string' && entry.lore.trim().length > 0;
	    const hasSkills = Array.isArray(entry.skills) && entry.skills.length > 0;
	    const hasImages =
	      entry.hasImages === true ||
	      (typeof entry.imageCount === 'number' && entry.imageCount > 0) ||
	      entry.mediaKind === 'image' ||
	      entry.representativeMediaKind === 'image' ||
	      /\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i.test(String(entry.mediaLocalPath || entry.thumbnail || ''));
	    return hasLore && hasSkills && hasImages;
	  };

	  const matchesIndexPayloadFilters = (entry: NexusIndexEntry, payload: { search?: string; filterTypes?: string[]; contentProfile?: 'all' | 'complete' } | undefined): boolean => {
	    if (payload?.contentProfile === 'complete' && !hasCompleteCardContent(entry)) return false;

	    const query = typeof payload?.search === 'string' ? payload.search.trim().toLowerCase() : '';
	    if (query) {
	      const name = String(entry.name || '').toLowerCase();
	      const id = String(entry.cardId || '').toLowerCase();
	      if (!name.includes(query) && !id.includes(query)) return false;
	    }

	    const filterTypes = Array.isArray(payload?.filterTypes)
	      ? payload.filterTypes.filter((value) => typeof value === 'string' && value.trim().length > 0)
	      : [];
	    if (filterTypes.length === 0) return true;
	    const mediaKind = String(entry.mediaKind || '');
	    const typeMatches =
	      filterTypes.includes(mediaKind) ||
	      (filterTypes.includes('text') && !['image', 'video', 'audio', 'pet'].includes(mediaKind)) ||
	      (filterTypes.includes('set') && false);
	    return typeMatches;
	  };

	  ipcMain.handle(
	    'nexus:index-page',
	    async (
	      _event,
	      payload: {
	        coreName?: string;
	        cursor?: number;
	        limit?: number;
	        direction?: 'reverse' | 'forward';
	        search?: string;
	        sortBy?: string;
	        filterTypes?: string[];
	        contentProfile?: 'all' | 'complete';
	      },
	    ) => {
      const queryStartedAt = Date.now();
      const localFallbackReason = getCardLibraryLocalFallbackReason(getCardLibraryOverwindConfig());
      const backendFields = (
        searchBackend: 'sqlite' | 'hypercore',
        fallbackReason: string | undefined = localFallbackReason,
      ) =>
        makeCardLibraryQueryBackendFields({
          searchBackend,
          cacheState: 'local',
          fallbackReason,
          startedAt: queryStartedAt,
        });
      const coreName = payload?.coreName || CARD_LIBRARY_CORE_NAME;
      const direction = payload?.direction || 'reverse';
      const limit = typeof payload?.limit === 'number' && payload.limit > 0 ? payload.limit : getNexusSettingsInternal().globalPageSize;

		// Prefer local persistence for card-library paging (fast, persistent)
		try {
			if (coreName === CARD_LIBRARY_CORE_NAME) {
				const adapter: any = getPersistence();
				if (adapter && adapter.isReady && adapter.isReady() && typeof adapter.listIndexPage === 'function') {
					const checkpointKey = 'card_library_index_last_seq';
					const checkpointStr = getPersistenceMetaValue(checkpointKey);
					const checkpoint = checkpointStr ? Number.parseInt(checkpointStr, 10) : 0;
					let end = 0;
					let indexIncomplete = false;
					try {
						const hyperLen = await getCoreLength(coreName);
						end = typeof hyperLen === 'number' ? hyperLen : 0;
						indexIncomplete = end > 0 && (!Number.isFinite(checkpoint) || checkpoint < end);
					} catch (err) {
						indexIncomplete = true;
						console.warn('[nexus:index-page] Could not check card-library checkpoint:', (err as any)?.message || err);
					}

					const offset = typeof payload?.cursor === 'number' && payload.cursor >= 0 ? payload.cursor : 0;
					const page = adapter.listIndexPage({
						offset,
						limit,
							search: typeof payload?.search === 'string' ? payload.search : undefined,
							sortBy: typeof payload?.sortBy === 'string' ? payload.sortBy : undefined,
							filterTypes: Array.isArray(payload?.filterTypes) ? payload.filterTypes : undefined,
							contentProfile: payload?.contentProfile === 'complete' ? 'complete' : 'all',
						});
					const items = Array.isArray(page?.items) ? page.items : [];
					const total = typeof page?.total === 'number' ? page.total : items.length;
					const nextCursor = offset + items.length;
					if (indexIncomplete) {
						console.warn('[nexus:index-page] Using SQLite while card-library projection catches up', {
							checkpoint: Number.isFinite(checkpoint) ? checkpoint : 0,
							hypercoreLength: end,
							total,
						});
					}
					return {
						items,
						nextCursor,
						hasMore: items.length >= limit ? true : nextCursor < total,
						totalLength: total,
						indexIncomplete,
						checkpoint: Number.isFinite(checkpoint) ? checkpoint : 0,
						hypercoreLength: end,
						...backendFields('sqlite', indexIncomplete ? 'sqlite_projection_catching_up' : localFallbackReason),
					};
				}
			}
      } catch (err) {
        console.warn('[nexus:index-page] Falling back to Hypercore paging:', (err as any)?.message || err);
      }

      const length = await getCoreLength(coreName);
      const windowSize = Math.max(limit * 4, 400);

      if (direction !== 'reverse') {
        // Forward pagination is not currently used by the Nexus UI.
        const start = typeof payload?.cursor === 'number' && payload.cursor >= 0 ? payload.cursor : 0;
        const blocks = await readCore(coreName, { start, limit: windowSize });
        const byId = new Map<string, NexusIndexEntry>();
        const deletedIds = new Set<string>();

        let consumed = 0;

        for (const raw of blocks || []) {
          consumed += 1;
          try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            const entry = normalizeIndexEntry(parsed);
            if (!entry) continue;
	            if (byId.has(entry.cardId) || deletedIds.has(entry.cardId)) continue;
	            if (entry.deleted) {
	              deletedIds.add(entry.cardId);
	              continue;
	            }
	            if (!matchesIndexPayloadFilters(entry, payload)) continue;
	            byId.set(entry.cardId, entry);
            if (byId.size >= limit) break;
          } catch {
            // ignore parse errors
          }
        }

        // IMPORTANT: advance cursor by how many blocks we actually consumed.
        // If we stop early after reaching `limit`, we must not skip the remaining
        // blocks in this window, otherwise the caller gets stuck at 1 page.
        const nextCursor = Math.min(length, start + Math.max(0, consumed));
        return {
          items: Array.from(byId.values()),
          nextCursor,
          hasMore: nextCursor < length,
          totalLength: length,
          ...backendFields('hypercore', 'sqlite_projection_unavailable_hypercore_fallback'),
        };
      }

      let cursor = typeof payload?.cursor === 'number' && payload.cursor >= 0 ? payload.cursor : length;
      const items: NexusIndexEntry[] = [];
      const seen = new Set<string>();

      while (cursor > 0 && items.length < limit) {
        const startCursor = cursor;
        const blocks = await readCore(coreName, { reverse: true, start: startCursor, limit: windowSize });

        let consumed = 0;

        for (const raw of blocks || []) {
          consumed += 1;
          try {
            const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
            const entry = normalizeIndexEntry(parsed);
            if (!entry) continue;
            if (seen.has(entry.cardId)) continue;
	            seen.add(entry.cardId);
	            if (entry.deleted) continue;
	            if (!matchesIndexPayloadFilters(entry, payload)) continue;
	            items.push(entry);
            if (items.length >= limit) break;
          } catch {
            // ignore parse errors
          }
        }

        // Move cursor by the number of blocks we actually consumed.
        // This prevents a false `hasMore: false` when windowSize is larger than
        // the remaining core length (common when length < 400).
        if (consumed > 0) {
          cursor = Math.max(0, startCursor - consumed);
        } else {
          cursor = Math.max(0, startCursor - windowSize);
        }
      }

      return {
        items,
        nextCursor: cursor,
        hasMore: cursor > 0,
        totalLength: length,
        ...backendFields('hypercore', 'sqlite_projection_unavailable_hypercore_fallback'),
      };
    },
  );

  ipcMain.handle(
    'nexus:card-latest-batch',
    async (
      _event,
      payload: {
        entries: Array<{ cardId: string; coreName?: string }>;
      },
    ) => {
      const entries = Array.isArray(payload?.entries) ? payload.entries : [];
      const recordsById: Record<string, any> = {};

      const concurrency = 6;
      for (let i = 0; i < entries.length; i += concurrency) {
        const slice = entries.slice(i, i + concurrency);
        const batch = await Promise.all(
          slice.map(async (e) => {
            const cardId = String(e?.cardId || '');
            const coreName = String(e?.coreName || e?.cardId || '');
            if (!cardId || !coreName) return null;
            if (cardId.startsWith('hapa-card:v1:')) {
              try {
                const authoritative: any = await getOverwindCard(cardId);
                return {
                  cardId,
                  record: {
                    ...(authoritative.envelope || authoritative.card || {}),
                    cardId,
                    _overwind: {
                      truthState: 'overwind-acknowledged',
                      revision: authoritative.revision,
                      originWatermark: authoritative.origin_watermark,
                      projectionWatermarks: authoritative.projection_watermarks,
                      consistencyState: authoritative.consistency_state,
                      servingBackend: authoritative.serving_backend,
                    },
                  },
                };
              } catch (error) {
                // The local record below is a bounded offline snapshot and is
                // labeled as such before it is returned to the renderer.
              }
            }
            try {
              const blocks = await readCore(coreName, { reverse: true, limit: 1 });
              const raw = Array.isArray(blocks) ? blocks[0] : undefined;
              if (!raw) return { cardId, record: null };
              const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
              return { cardId, record: { ...parsed, _overwind: { truthState: 'local-stale', consistencyState: 'bounded_stale_local_fallback', staleAsOf: new Date().toISOString(), fallbackPolicy: { bounded: true, maxStaleSeconds: 86400, reversible: true } } } };
            } catch {
              return { cardId, record: null };
            }
          }),
        );

        for (const item of batch) {
          if (!item) continue;
          if (!item.record) continue;
          recordsById[item.cardId] = item.record;
        }
      }

      return { recordsById };
    },
  );

  const nexusSearchJobs = new Map<
    string,
    {
      cancelled: boolean;
    }
  >();

  ipcMain.handle(
    'nexus:search-start',
    async (
      _event,
      payload: {
        query: string;
        coreName?: string;
        limit?: number;
      },
    ) => {
      const jobId = `nexus-search-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const query = String(payload?.query || '').trim().toLowerCase();
      const coreName = payload?.coreName || CARD_LIBRARY_CORE_NAME;
      const limit = typeof payload?.limit === 'number' && payload.limit > 0 ? payload.limit : getNexusSettingsInternal().globalRenderCap;

      const job = { cancelled: false };
      nexusSearchJobs.set(jobId, job);

      const wc = win.webContents;
      const safeSend = (data: any) => {
        try {
          if (!wc || wc.isDestroyed()) return;
          wc.send('nexus:search-update', data);
        } catch {
          // ignore
        }
      };

      (async () => {
        const length = await getCoreLength(coreName);
        let cursor = length;
        const windowSize = 700;
        const seen = new Set<string>();
        const results: NexusIndexEntry[] = [];
        let scanned = 0;

        safeSend({ jobId, status: 'started', query, scanned, cursor, results: [], done: false });

        while (!job.cancelled && cursor > 0 && results.length < limit) {
          const blocks = await readCore(coreName, { reverse: true, start: cursor, limit: windowSize });
          cursor = Math.max(0, cursor - windowSize);
          scanned += Array.isArray(blocks) ? blocks.length : 0;

          const batch: NexusIndexEntry[] = [];
          for (const raw of blocks || []) {
            if (job.cancelled) break;
            try {
              const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
              const entry = normalizeIndexEntry(parsed);
              if (!entry) continue;
              if (seen.has(entry.cardId)) continue;
              seen.add(entry.cardId);
              if (entry.deleted) continue;
              if (!matchesIndexPayloadFilters(entry, { search: query })) continue;

              const name = String(entry.name || '').toLowerCase();
              const id = String(entry.cardId || '').toLowerCase();
              if (query && !name.includes(query) && !id.includes(query)) continue;

              batch.push(entry);
              results.push(entry);
              if (results.length >= limit) break;
            } catch {
              // ignore
            }
          }

          if (batch.length > 0) {
            safeSend({ jobId, status: 'update', query, scanned, cursor, results: batch, done: false });
          }

          // Yield to keep main process responsive.
          await new Promise((r) => setTimeout(r, 0));
        }

        safeSend({ jobId, status: 'done', query, scanned, cursor, results: [], done: true });
        nexusSearchJobs.delete(jobId);
      })();

      return { jobId };
    },
  );

  ipcMain.handle('nexus:search-cancel', async (_event, payload: { jobId: string }) => {
    const jobId = String(payload?.jobId || '');
    const job = nexusSearchJobs.get(jobId);
    if (job) job.cancelled = true;
    return { ok: true };
  });

  ipcMain.handle(
    'card:delete',
    async (
      _event,
      payload: {
        cardId: string;
        deleteAssets?: boolean;
      },
    ) => {
      const cardId = String(payload?.cardId || '').trim();
      if (!cardId) {
        throw new Error('card:delete requires cardId');
      }

      const deleteAssets = payload?.deleteAssets === true;
      const deletedAt = new Date().toISOString();

      await createCore(cardId);
      await appendToCore(
        cardId,
        JSON.stringify({ type: 'card-deleted', cardId, deletedAt }),
      );

      await createCore(CARD_LIBRARY_CORE_NAME);
      await appendToCore(
        CARD_LIBRARY_CORE_NAME,
        JSON.stringify({
          type: 'card-index',
          cardId,
          coreName: cardId,
          deleted: true,
          deletedAt,
          createdAt: deletedAt,
          provider: 'system',
          model: 'delete',
        }),
      );

      try {
        await emitCardDeleted({ id: cardId, deletedAt });
      } catch (err) {
        console.error('[Persistence] Failed to emit CARD_DELETED:', err);
      }

      let deletedAssets: string[] = [];
      if (deleteAssets) {
        try {
          const userDataDir = app.getPath('userData');
          const userDataLower = userDataDir.replace(/\\/g, '/').toLowerCase();

          const blocks = await readCore(cardId, { reverse: true, limit: 30 });
          const candidates = new Set<string>();

          for (const raw of blocks || []) {
            if (!raw || typeof raw !== 'string') continue;
            try {
              const rec = JSON.parse(raw);
              const maybeAdd = (p: any) => {
                if (!p || typeof p !== 'string') return;
                const normalized = p.startsWith('file://') ? p.replace(/^file:\/\//, '') : p;
                candidates.add(normalized);
              };

              maybeAdd(rec?.mediaLocalPath);
              maybeAdd(rec?.image?.localPath);
              maybeAdd(rec?.video?.localPath);
              maybeAdd(rec?.audio?.localPath);
              maybeAdd(rec?.wormhole?.ingest?.originalPath);
              maybeAdd(rec?.cardData?.htmlPath);
              maybeAdd(rec?.cardData?.htmlFilePath);
            } catch {
              // ignore
            }
          }

          for (const p of candidates) {
            try {
              const resolved = path.resolve(p).replace(/\\/g, '/');
              const resolvedLower = resolved.toLowerCase();
              if (!resolvedLower.startsWith(userDataLower)) continue;
              const stat = await fs.promises.stat(resolved).catch(() => null);
              if (!stat || !stat.isFile()) continue;
              await fs.promises.unlink(resolved);
              deletedAssets.push(resolved);
            } catch {
              // ignore
            }
          }
        } catch (err) {
          console.error('[CardDelete] Asset cleanup failed:', err);
        }
      }

      return {
        ok: true,
        cardId,
        deletedAt,
        deletedAssets,
      };
    },
  );

  ipcMain.handle('card-rates:ledger', async (_event, payload?: { limit?: number; cardIds?: string[]; includeRecords?: boolean }) => {
    return getCardRateLedgerInternal(payload || {});
  });

  ipcMain.handle('card-rates:summary', async (_event, payload?: { limit?: number; cardIds?: string[] }) => {
    const ledger = await getCardRateLedgerInternal({
      ...(payload || {}),
      includeRecords: false,
    });
    return {
      ok: true,
      generatedAt: ledger.generatedAt,
      scannedCards: ledger.scannedCards,
      rateCount: ledger.rateCount,
      summary: ledger.summary,
    };
  });

  ipcMain.handle('card-rates:attach-missing', async (_event, payload?: { limit?: number; dryRun?: boolean }) => {
    return attachMissingCardRatesInternal(payload || {});
  });

  // P2P IPC handlers
  ipcMain.handle('p2p-create-core', async (_event, name: string) => {
    return createCore(name);
  });

  ipcMain.handle(
    'p2p-append',
    async (
      _event,
      { name, data }: { name: string; data: string },
    ) => {
      return appendToCore(name, data);
    },
  );

  ipcMain.handle('p2p-read', async (_event, name: string, options: any) => {
    return readCore(name, options);
  });

  ipcMain.handle('p2p-get-length', async (_event, name: string) => {
    return getCoreLength(name);
  });

  ipcMain.handle('p2p-open-core-by-key', async (_event, payload: any) => {
    const name = typeof payload?.name === 'string' ? payload.name : '';
    const keyHex = typeof payload?.keyHex === 'string'
      ? payload.keyHex
      : typeof payload?.key === 'string'
        ? payload.key
        : '';
    return openCoreByKey(name, keyHex, {
      joinDiscovery: payload?.joinDiscovery !== false,
      origin: 'remote',
    });
  });

  ipcMain.handle('p2p-open-core-by-discovery-key', async (_event, payload: any) => {
    const discoveryKeyHex = typeof payload?.discoveryKeyHex === 'string'
      ? payload.discoveryKeyHex
      : typeof payload?.discoveryKey === 'string'
        ? payload.discoveryKey
        : '';
    const label = typeof payload?.label === 'string' ? payload.label : undefined;
    return openCoreByDiscoveryKey(discoveryKeyHex, label);
  });

  ipcMain.handle('p2p-sync-core-by-key', async (_event, payload: any) => {
    const name = typeof payload?.name === 'string' ? payload.name : '';
    const keyHex = typeof payload?.keyHex === 'string'
      ? payload.keyHex
      : typeof payload?.key === 'string'
        ? payload.key
        : '';
    return startSyncCoreByKey(name, keyHex);
  });

  ipcMain.handle('p2p-start-sync-core-by-key', async (_event, payload: any) => {
    const name = typeof payload?.name === 'string' ? payload.name : '';
    const keyHex = typeof payload?.keyHex === 'string'
      ? payload.keyHex
      : typeof payload?.key === 'string'
        ? payload.key
        : '';
    return startSyncCoreByKey(name, keyHex);
  });

  ipcMain.handle('p2p-stop-sync-core', async (_event, payload: any) => {
    const name = typeof payload === 'string'
      ? payload
      : typeof payload?.name === 'string'
        ? payload.name
        : '';
    return stopSyncCore(name);
  });

  ipcMain.handle('p2p-core-status', async (_event, payload: any) => {
    const name = typeof payload === 'string'
      ? payload
      : typeof payload?.name === 'string'
        ? payload.name
        : '';
    return getCoreStatus(name);
  });

  ipcMain.handle('p2p-get-core-status', async (_event, name: string) => {
    return getCoreStatus(name);
  });

  ipcMain.handle('p2p-sync-card-cores-from-index', async (_event, payload: any) => {
    return syncCardCoresFromIndex(payload || {});
  });

  ipcMain.handle('p2p-list-cores', async () => {
    return listCores();
  });

  ipcMain.handle('p2p-get-stats', async () => {
    return getP2PStats();
  });

  ipcMain.handle('p2p-get-observability', async (_event, payload: any) => {
    const sinceSequence = typeof payload?.sinceSequence === 'number' ? payload.sinceSequence : 0;
    return getP2PObservabilitySnapshot(sinceSequence);
  });

  ipcMain.handle('p2p-get-config', async () => {
    return getP2PConfig();
  });

  ipcMain.handle('p2p-get-node-directory', async () => {
    return getP2PNodeDirectorySnapshot();
  });

  ipcMain.handle('p2p-set-node-trust', async (_event, payload: any) => {
    const nodeId = typeof payload?.nodeId === 'string' ? payload.nodeId : '';
    const trust = payload?.trust;
    if (!['trusted', 'unknown', 'blocked'].includes(trust)) throw new Error('Invalid P2P node trust state');
    return setP2PNodeTrust(nodeId, trust);
  });

  ipcMain.handle('p2p-export-selection', async (_event, payload: any) => {
    return exportP2PSelection(payload || {});
  });

  ipcMain.handle('p2p-import-selection', async (_event, payload: any, options: any) => {
    return importP2PSelection(payload, options || {});
  });

  ipcMain.handle('p2p-send-selection-to-node', async (_event, payload: any) => {
    const recipientNodeId = typeof payload?.recipientNodeId === 'string' ? payload.recipientNodeId.trim() : '';
    if (!recipientNodeId) throw new Error('P2P destination node is required');
    const selection = payload?.selection && typeof payload.selection === 'object' ? payload.selection : {};
    const exported = await exportP2PSelection(selection);
    return sendP2PTransferPayloadToNode(recipientNodeId, exported, {
      includeSetMembers: selection.includeSetMembers !== false,
      appendIndexEntries: payload?.appendIndexEntries !== false,
    });
  });

  ipcMain.handle('p2p-list-transfer-jobs', async (_event, payload: any) => {
    const direction = payload?.direction === 'outbound' || payload?.direction === 'inbound' ? payload.direction : undefined;
    return listP2PTransferJobs(direction);
  });

  ipcMain.handle('p2p-get-transfer-job', async (_event, payload: any) => {
    const direction = payload?.direction === 'inbound' ? 'inbound' : 'outbound';
    const manifestId = typeof payload?.manifestId === 'string' ? payload.manifestId.trim() : '';
    if (!manifestId) throw new Error('P2P transfer manifest id is required');
    return getP2PTransferJob(direction, manifestId);
  });

  ipcMain.handle('p2p-cancel-transfer-job', async (_event, payload: any) => {
    const direction = payload?.direction === 'inbound' ? 'inbound' : 'outbound';
    const manifestId = typeof payload?.manifestId === 'string' ? payload.manifestId.trim() : '';
    if (!manifestId) throw new Error('P2P transfer manifest id is required');
    return cancelP2PTransferJob(direction, manifestId);
  });

  ipcMain.handle('p2p-retry-transfer-job', async (_event, payload: any) => {
    const manifestId = typeof payload?.manifestId === 'string' ? payload.manifestId.trim() : '';
    if (!manifestId) throw new Error('P2P transfer manifest id is required');
    return retryP2PTransferJob(manifestId);
  });

  ipcMain.handle('read-file-as-base64', async (_event, filePath: string) => {
    const originalPath = typeof filePath === 'string' ? filePath : '';
    const p = normalizeLocalFilePathInternal(originalPath);
    if (!p) {
      throw new Error('read-file-as-base64 requires filePath');
    }

    const mimeType = inferMimeTypeFromPathInternal(p);

    try {
      const buf = await fs.promises.readFile(p);
      return { base64: buf.toString('base64'), mimeType, path: p };
    } catch (error: any) {
      if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR' || error?.code === 'EISDIR') {
        const logKey = `${error.code}:${p}`;
        if (!missingReadFileAsBase64Paths.has(logKey)) {
          missingReadFileAsBase64Paths.add(logKey);
          console.warn('[Files] read-file-as-base64 skipped unavailable path', {
            code: error.code,
            path: p,
            originalPath,
          });
        }
        return { base64: '', mimeType, path: p, missing: true, errorCode: error.code };
      }
      throw error;
    }
  });

  // ============================================================================
  // CARD SETS IPC HANDLERS
  // ============================================================================

  // Get all card sets
  ipcMain.handle('card-sets:list', async () => {
    try {
      await createCore(CARD_SETS_CORE_NAME);
      const records = await readCore(CARD_SETS_CORE_NAME);
      const sets: any[] = [];

      for (const raw of records) {
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.type === 'card-set' || parsed.type === 'merged-set') {
            sets.push(parsed);
          }
        } catch { /* ignore parse errors */ }
      }

      // Sort by createdAt descending (newest first)
      sets.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return sets;
    } catch (err: any) {
      console.error('[CardSets] Error listing sets:', err.message);
      return [];
    }
  });

  // Get a specific card set by ID
  ipcMain.handle('card-sets:get', async (_event, setId: string) => {
    try {
      const records = await readCore(CARD_SETS_CORE_NAME);

      for (const raw of records) {
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.setId === setId || parsed.mergedSetId === setId) {
            return parsed;
          }
        } catch { /* ignore */ }
      }
      return null;
    } catch (err: any) {
      console.error('[CardSets] Error getting set:', err.message);
      return null;
    }
  });

  // Create a new card set (called by pipeline)
  ipcMain.handle('card-sets:create', async (_event, cardSet: any) => {
    try {
      await createCore(CARD_SETS_CORE_NAME);
      await appendToCore(CARD_SETS_CORE_NAME, JSON.stringify(cardSet));
      console.log('[CardSets] Created card set:', cardSet.setId, cardSet.name);
      return { success: true, setId: cardSet.setId };
    } catch (err: any) {
      console.error('[CardSets] Error creating set:', err.message);
      throw err;
    }
  });

  // Create a merged set (references other sets)
  ipcMain.handle('card-sets:create-merged', async (_event, mergedSet: any) => {
    try {
      await createCore(CARD_SETS_CORE_NAME);
      const record = {
        ...mergedSet,
        type: 'merged-set',
        mergedSetId: mergedSet.mergedSetId || `merged-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await appendToCore(CARD_SETS_CORE_NAME, JSON.stringify(record));
      console.log('[CardSets] Created merged set:', record.mergedSetId, record.name);
      return { success: true, mergedSetId: record.mergedSetId };
    } catch (err: any) {
      console.error('[CardSets] Error creating merged set:', err.message);
      throw err;
    }
  });

  // Get cards for a set (resolves merged sets recursively)
  ipcMain.handle('card-sets:get-card-ids', async (_event, setId: string) => {
    try {
      const records = await readCore(CARD_SETS_CORE_NAME);
      const cardIds: Set<string> = new Set();

      // Helper to resolve a set
      const resolveSet = (id: string, visited: Set<string>) => {
        if (visited.has(id)) return; // Prevent cycles
        visited.add(id);

        for (const raw of records) {
          if (!raw || typeof raw !== 'string') continue;
          try {
            const parsed = JSON.parse(raw);

            // Direct card set
            if (parsed.type === 'card-set' && parsed.setId === id) {
              parsed.cardIds?.forEach((cid: string) => cardIds.add(cid));
            }

            // Merged set - resolve references
            if (parsed.type === 'merged-set' && parsed.mergedSetId === id) {
              parsed.sourceSetIds?.forEach((sid: string) => resolveSet(sid, visited));
              parsed.sourceMergedSetIds?.forEach((mid: string) => resolveSet(mid, visited));
            }
          } catch { /* ignore */ }
        }
      };

      resolveSet(setId, new Set());
      return Array.from(cardIds);
    } catch (err: any) {
      console.error('[CardSets] Error resolving set card IDs:', err.message);
      return [];
    }
  });

  // ============================================================================
  // PERSISTENCE LAYER IPC HANDLERS
  // ============================================================================

  // Search cards with full-text and filters
  ipcMain.handle('persistence:search-cards', async (_event, query: any) => {
    const adapter = getPersistence();
    if (!adapter || !adapter.isReady()) {
      console.warn('[Persistence] Not ready for search');
      return [];
    }
    try {
      return await adapter.searchCards(query);
    } catch (err: any) {
      console.error('[Persistence] Search error:', err.message);
      return [];
    }
  });

  // Get RAG context for agents
  ipcMain.handle('persistence:get-rag-context', async (_event, query: any) => {
    const adapter = getPersistence();
    if (!adapter || !adapter.isReady()) {
      return [];
    }
    try {
      return await adapter.getRagContext(query);
    } catch (err: any) {
      console.error('[Persistence] RAG error:', err.message);
      return [];
    }
  });

  // Get graph neighbors
  ipcMain.handle('persistence:get-neighbors', async (_event, query: any) => {
    const adapter = getPersistence();
    if (!adapter || !adapter.isReady()) {
      return [];
    }
    try {
      return await adapter.getGraphNeighbors(query);
    } catch (err: any) {
      console.error('[Persistence] Graph error:', err.message);
      return [];
    }
  });

  // Get persistence stats
  ipcMain.handle('persistence:get-stats', async () => {
    const adapter = getPersistence();
    if (!adapter || !adapter.isReady()) {
      return {
        cardCount: 0,
        wikiNodeCount: 0,
        wikiEdgeCount: 0,
        embeddingCount: 0,
        dbSizeBytes: 0,
        projectionVersion: 0,
        lastUpdated: new Date().toISOString(),
      };
    }
    try {
      return await adapter.getStats();
    } catch (err: any) {
      console.error('[Persistence] Stats error:', err.message);
      return null;
    }
  });

  // Profile & System Stats IPC
  ipcMain.handle('get-profile', async () => {
    const profile = store.get('userProfile', { displayName: 'Anon Node', bio: '' });
    console.log('[Profile IPC] get-profile returning:', JSON.stringify(profile));
    return profile;
  });

  ipcMain.handle('save-profile', async (_event, profile: any) => {
    console.log('[Profile IPC] save-profile called with:', JSON.stringify(profile));
    store.set('userProfile', profile);
    const saved = store.get('userProfile');
    console.log('[Profile IPC] After save, stored value:', JSON.stringify(saved));
    return true;
  });

  ipcMain.handle('save-profile-image', async (_event, payload: { bytesBase64: string; mimeType: string }) => {
    const { bytesBase64, mimeType } = payload;
    if (!bytesBase64) throw new Error('No image data provided');

    // 1. Get current profile to check for existing card
    const currentProfile = store.get('userProfile', {}) as any;
    let cardId = currentProfile.profileCardId;
    let isNewCard = false;

    if (!cardId) {
      cardId = `card-profile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      isNewCard = true;
    }

    // 2. Save image to disk
    const userDataDir = app.getPath('userData');
    const wormholeDir = path.join(userDataDir, 'wormhole');
    await fs.promises.mkdir(wormholeDir, { recursive: true });

    const ext = mimeType.split('/')[1] || 'png';
    const fileName = `profile-${Date.now()}.${ext}`;
    const targetPath = path.join(wormholeDir, fileName);
    const buffer = Buffer.from(bytesBase64, 'base64');
    await fs.promises.writeFile(targetPath, buffer);

    // 3. Create Card Record
    const now = new Date().toISOString();
    const coreInfo = await createCore(cardId); // Create or load existing core

    const cardRecord = {
      type: 'card',
      cardType: 'operator-profile', // Special type
      kind: 'image',
      id: cardId,
      createdAt: now,
      updatedAt: now,
      title: 'Operator Profile Picture',
      mediaType: 'image',
      source: 'user-upload',
      provider: 'local',
      tags: ['operator-profile'],
      image: {
        localPath: targetPath,
        mimeType,
      },
      core: {
        name: cardId,
        key: coreInfo.key,
        discoveryKey: coreInfo.discoveryKey,
        length: coreInfo.length,
      },
    };

    // 4. Append to Card Core
    await appendToCore(cardId, JSON.stringify(cardRecord));

    // 5. If new, append to Card Library
    if (isNewCard) {
      await createCore(CARD_LIBRARY_CORE_NAME);
      const libraryEntry = {
        type: 'card-index',
        cardId: cardId,
        createdAt: now,
        provider: 'local',
        coreName: cardId,
        coreKey: coreInfo.key,
        coreDiscoveryKey: coreInfo.discoveryKey,
        tags: ['operator-profile'],
      };
      await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(libraryEntry));

      // Emit to persistence layer
      emitCardEvent('CARD_CREATED', {
        id: cardId,
        type: 'operator-profile',
        mediaKind: 'image',
        name: 'Operator Profile Picture',
        createdAt: now,
      });
    }

    // 6. Update Profile
    const imageUrl = `file://${targetPath.replace(/\\/g, '/')}`;
    const newProfile = {
      ...currentProfile,
      profileCardId: cardId,
      avatarUrl: imageUrl,
    };
    store.set('userProfile', newProfile);

    return { cardId, imageUrl };
  });

  ipcMain.handle('get-system-stats', async () => {
    // 1. Storage usage
    let storageUsageBytes = 0;
    let storageFreeBytes = 0;
    let storageTotalBytes = 0;
    try {
      // Simple recursive size
      const getDirSize = async (dir: string): Promise<number> => {
        const files = await fs.promises.readdir(dir, { withFileTypes: true });
        let size = 0;
        for (const file of files) {
          const filePath = path.join(dir, file.name);
          if (file.isDirectory()) {
            size += await getDirSize(filePath);
          } else {
            const stat = await fs.promises.stat(filePath);
            size += stat.size;
          }
        }
        return size;
      };
      storageUsageBytes = await getDirSize(getStorageDir()).catch(() => 0);

      try {
        // statfs provides accurate free/total for the filesystem containing storageDir.
        const stat: any = await (fs.promises as any).statfs(getStorageDir());
        const bsize = Number(stat?.bsize || stat?.frsize || 0);
        const bavail = Number(stat?.bavail || 0);
        const blocks = Number(stat?.blocks || 0);
        if (bsize > 0) {
          storageFreeBytes = bavail * bsize;
          storageTotalBytes = blocks * bsize;
        }
      } catch {
        // ignore
      }
    } catch {
      // ignore
    }

    // 2. Counts
    let cardCount = 0;
    let wikiEntryCount = 0;
    let wormholeRunCount = 0; // Not easily tracked without scanning all cards, skip for now or approx

    try {
      cardCount = await getCoreLength(CARD_LIBRARY_CORE_NAME).catch(() => 0);
      wikiEntryCount = await getCoreLength(WIKI_CORE_NAME).catch(() => 0);
    } catch {
      // ignore
    }

    // 3. P2P Stats
    const p2pStats = await getP2PStats();

    return {
      storageUsageBytes,
      storageFreeBytes,
      storageTotalBytes,
      storageDir: getStorageDir(),
      cwd: process.cwd(),
      cardCount,
      wikiEntryCount,
      wormholeRunCount,
      p2pPeers: p2pStats.peers,
      p2pPublicKey: p2pStats.publicKey,
    };
  });

  ipcMain.handle('diagnostics:get-snapshot', async () => {
    return await getDiagnosticsSnapshot();
  });

  // Repair/Migration: Fix Hell Week cards to have Set Card as parent
  ipcMain.handle('repair-hell-week-parents', async () => {
    console.log('[Repair] Starting Hell Week parent repair...');
    const repaired: string[] = [];
    const errors: string[] = [];

    try {
      // Read all cards from card-library
      const libraryRecords = await readCore(CARD_LIBRARY_CORE_NAME);

      // Build a map of setId -> setCardId from cards that have both
      const setIdToSetCardId: Map<string, string> = new Map();
      const setIdToSetName: Map<string, string> = new Map();

      // First pass: find Set Cards and build mapping
      for (const raw of libraryRecords) {
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.type !== 'card-index') continue;

          // If this is a Set Card, map its ID
          if (parsed.cardType === 'set') {
            // Set Cards use their own cardId as the setId
            setIdToSetCardId.set(parsed.cardId, parsed.cardId);
            if (parsed.name) {
              setIdToSetName.set(parsed.cardId, String(parsed.name));
            }
          }
        } catch { /* ignore */ }
      }

      for (const raw of libraryRecords) {
        if (!raw || typeof raw !== 'string') continue;
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || parsed.type !== 'card-index') continue;
          if (parsed.deleted) continue;
          if (parsed.cardType === 'set') continue;

          const setId = typeof parsed.setId === 'string' ? parsed.setId : '';
          if (!setId) continue;
          const setCardId = setIdToSetCardId.get(setId) || setId;
          const setName = setIdToSetName.get(setId);

          const needsParent = !parsed.parentCardId;
          const needsMemberOfSets = !Array.isArray(parsed.memberOfSets) || parsed.memberOfSets.length === 0;
          if (!needsParent && !needsMemberOfSets) continue;

          const memberOfSets = Array.isArray(parsed.memberOfSets) ? parsed.memberOfSets : [];
          const nextMemberOfSets = needsMemberOfSets
            ? [
              {
                setCardId,
                setName,
                joinedAt: parsed.createdAt || new Date().toISOString(),
                addedBy: 'pipeline',
              },
            ]
            : memberOfSets;

          const repairedEntry = {
            ...parsed,
            parentCardId: parsed.parentCardId || setCardId,
            memberOfSets: nextMemberOfSets,
            updatedAt: new Date().toISOString(),
          };

          await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(repairedEntry));
          repaired.push(String(parsed.cardId));
        } catch (err: any) {
          errors.push(err?.message || String(err));
        }
      }

      try {
        const ingestSet = await ensureWormholeIngestSetExists();
        for (const raw of libraryRecords) {
          if (!raw || typeof raw !== 'string') continue;
          try {
            const parsed = JSON.parse(raw);
            if (!parsed || parsed.type !== 'card-index') continue;
            if (parsed.deleted) continue;
            if (parsed.provider !== 'wormhole') continue;
            if (parsed.cardId === ingestSet.setId) continue;

            const needsParent = !parsed.parentCardId;
            const needsSetId = !parsed.setId;
            if (!needsParent && !needsSetId) continue;

            const nextMemberOfSets = Array.isArray(parsed.memberOfSets) && parsed.memberOfSets.length > 0
              ? parsed.memberOfSets
              : [{
                setCardId: ingestSet.setId,
                setName: ingestSet.setName,
                joinedAt: parsed.createdAt || new Date().toISOString(),
                addedBy: 'consume',
              }];

            const updated = {
              ...parsed,
              parentCardId: ingestSet.setId,
              setId: ingestSet.setId,
              memberOfSets: nextMemberOfSets,
              updatedAt: new Date().toISOString(),
            };

            await appendToCore(CARD_LIBRARY_CORE_NAME, JSON.stringify(updated));
            repaired.push(String(parsed.cardId));

            try {
              await addCardToWormholeIngestSet({
                cardId: String(parsed.cardId),
                cardName: parsed.name,
                addedAt: parsed.createdAt || new Date().toISOString(),
              });
            } catch {
              // ignore
            }
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }

      console.log('[Repair] Completed. Repaired:', repaired.length, 'Errors:', errors.length);
      return { repaired: repaired.length, errors, repairedIds: repaired };

    } catch (err: any) {
      console.error('[Repair] Failed:', err);
      return { repaired: 0, errors: [err.message], repairedIds: [] };
    }
  });
}

app.on('ready', async () => {
  // Initialize P2P and optionally auto-start local llama.cpp server, then open the window
  rendererBootReady = false;

  try {
    const overrideDir = typeof process.env.HAPA_STORAGE_DIR === 'string' && process.env.HAPA_STORAGE_DIR.trim().length > 0
      ? process.env.HAPA_STORAGE_DIR.trim()
      : '';
    const defaultDir = path.join(app.getPath('userData'), 'storage');
    setStorageDir(overrideDir || defaultDir, overrideDir ? { force: true } : undefined);
    console.log('[Storage] Configured Hypercore storage', {
      storageDir: getStorageDir(),
      cwd: process.cwd(),
      overrideDir: overrideDir || undefined,
      defaultDir,
    });
  } catch (err) {
    console.error('[Storage] Failed to configure Hypercore storage:', err);
  }

  let overcardStartupPhase: 'migration' | 'host' = 'migration';
  try {
    const overcardDataMigration = await migrateDevProtoOvercardData({
      userDataPath: app.getPath('userData'),
    });
    console.log(`[Overcard] legacy data migration: ${overcardDataMigration.status}`);
    if (overcardDataMigration.status === 'target-in-use') {
      const blockedError = new Error(
        'Legacy Dev Proto Overcard data and the canonical shared data root both contain state. '
        + 'Host startup is paused so neither ledger is silently discarded or overwritten. '
        + 'Close the other Hapa app that owns the Overcard host, then relaunch Dev Proto to retry the copy.',
      );
      setOvercardRendererStartupStatus({
        schema: 'hapa.dev-proto-overcard-startup.v1',
        allowed: false,
        state: 'migration-target-in-use',
        reason: blockedError.message,
        baseUrl: null,
        migrationStatus: overcardDataMigration.status,
      });
      throw blockedError;
    }
    overcardStartupPhase = 'host';
    overcardHostHandle = await ensureLocalOvercardHost({
      rendererOrigin: isDev ? getRendererDevBaseUrl() : 'null',
    });
    process.env.HAPA_OVERCARD_HOST_URL = overcardHostHandle.baseUrl;
    setOvercardRendererStartupStatus({
      schema: 'hapa.dev-proto-overcard-startup.v1',
      allowed: true,
      state: 'ready',
      reason: null,
      baseUrl: overcardHostHandle.baseUrl,
      migrationStatus: overcardDataMigration.status,
    });
    console.log(`[Overcard] ${overcardHostHandle.mode} host ready at ${overcardHostHandle.baseUrl}`);
  } catch (err) {
    if (overcardRendererStartupStatus.state === 'starting') {
      const reason = err instanceof Error ? err.message : String(err);
      setOvercardRendererStartupStatus({
        schema: 'hapa.dev-proto-overcard-startup.v1',
        allowed: false,
        state: overcardStartupPhase === 'migration' ? 'migration-failed' : 'host-start-failed',
        reason: `Shared Hand startup is blocked: ${reason}`,
        baseUrl: null,
      });
    }
    appendProcessDiagnostic('overcard-host-start', err);
  }

  ipcMain.handle('toggle-dev-tools', async () => {
    try {
      const win = BrowserWindow.getFocusedWindow() || mainWindow;
      if (win && !win.isDestroyed()) {
        win.webContents.toggleDevTools();
      }
    } catch (err) {
      console.error('[DevTools] toggle-dev-tools failed:', err);
    }
  });

  if (!HAPA_STRESS_HEADLESS) {
    try {
      splashWindow = createSplashWindow();
    } catch {
      splashWindow = null;
    }
  } else {
    splashWindow = null;
  }

  ipcMain.removeAllListeners('boot:renderer-ready');
  ipcMain.on('boot:renderer-ready', () => {
    rendererBootReady = true;
    maybeShowMain();
  });

  // Create windows first so the splash can paint immediately, then defer heavier init work.
  createWindow();
  subscribeP2PObservability((event) => {
    const target = mainWindow;
    if (target && !target.isDestroyed()) target.webContents.send('p2p:event', event);
  });
  if (splashWindow) {
    try {
      splashWindow.show();
    } catch {
      // ignore
    }
  }

  if (HAPA_DEBUG_API) {
    try {
      const port = parsePositiveInt(process.env.HAPA_DEBUG_API_PORT, 0);
      const token =
        typeof process.env.HAPA_DEBUG_API_TOKEN === 'string' && process.env.HAPA_DEBUG_API_TOKEN.trim().length > 0
          ? process.env.HAPA_DEBUG_API_TOKEN.trim()
          : undefined;

      debugApiHandle = await startHapaDebugApi({ getMainWindow: () => mainWindow, getUserDataPath: () => app.getPath('userData'), port, token });
      console.log('[DebugAPI] Listening', {
        baseUrl: debugApiHandle.baseUrl,
        token: debugApiHandle.token,
      });
    } catch (err) {
      console.error('[DebugAPI] Failed to start:', err);
    }
  }

  setTimeout(() => {
    try {
      const llamaSettings = getLlamaSettingsInternal();
      if (llamaSettings.autoStart) {
        startLlamaServerInternal().catch((error) => {
          console.error('Failed to auto-start llama server:', error);
        });
      }
    } catch (error) {
      console.error('Failed to read llama settings during auto-start:', error);
    }

    try {
      initP2P();
    } catch (err) {
      console.error('[P2P] Init error:', err);
    }

    setupCardImageQueueBridgeInternal().catch((err) => {
      console.error('[CardImageQueue] Bridge init error:', err);
    });
    setupCardLoopQueueBridgeInternal().catch((err) => {
      console.error('[CardLoopQueue] Bridge init error:', err);
    });

    initAtlasStore()
      .then(async (atlasStore) => {
        const overwindMode = getCardLibraryOverwindConfig().mode;
        const startupOverwindSync = process.env.HAPA_STARTUP_ATLAS_OVERWIND_SYNC === '1';
        if (atlasStore && !startupOverwindSync) {
          const recovery = atlasStore.recoverInterruptedOverwindCardProjectionRebuild();
          if (recovery.recovered) console.warn('[Atlas] Recovered an interrupted startup Overwind rebuild as local-stale.', recovery);
          console.log('[Atlas] Startup Overwind sync deferred; use Atlas Sync or set HAPA_STARTUP_ATLAS_OVERWIND_SYNC=1.');
        }
        if (atlasStore && startupOverwindSync && overwindMode !== 'local' && overwindMode !== 'off') {
          await new Promise<void>((resolve) => setTimeout(resolve, 5000));
          const syncResult = await syncAtlasFromOverwind(atlasStore).catch((err) => ({ ok: false, error: err?.message || String(err) }));
          if ((syncResult as any)?.ok) console.log('[Atlas] Overwind subscriber sync complete', syncResult);
          else console.warn('[Atlas] Overwind subscriber sync deferred/degraded', syncResult);
        }
        if (process.env.HAPA_STARTUP_ATLAS_RECONCILE !== '1') {
          console.log('[Atlas] Startup card-library reconcile deferred; use Atlas Sync when needed.');
          return;
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 5000));
        const result = await reconcileAtlasCardLibraryInternal().catch((err) => ({
          ok: false,
          error: err?.message || String(err),
        }));
        if ((result as any)?.ok) {
          console.log('[Atlas] Reconciled card-library index', result);
        } else {
          console.warn('[Atlas] Card-library reconcile skipped/failed', result);
        }
      })
      .catch((err) => {
        console.error('[Atlas] Init error:', err);
      });

    // Initialize persistence without forcing a full card-library/FTS projection pass
    // on Electron's main thread. Large libraries can take minutes and prevent the
    // renderer-ready IPC event from being processed, leaving the splash visible.
    // The projection remains available through the explicit rebuild IPC command.
    initPersistence()
      .then(async () => {
        if (process.env.HAPA_STARTUP_CARD_LIBRARY_RECONCILE !== '1') {
          console.log('[Persistence] Startup card-library reconcile deferred; use the rebuild action when needed.');
          return;
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 5000));
        try {
          const result = await reconcileCardLibraryIndexProjection({
            getPersistence,
            getCoreLength,
            readCore,
            getPersistenceMetaValue,
            setPersistenceMetaValue,
            buildCardIndexProjectionMetadata,
            coreName: CARD_LIBRARY_CORE_NAME,
          });
          if (!result.ok && result.error !== 'persistence_not_ready') {
            console.warn('[Persistence] card-library reconcile skipped:', result.error);
          }
        } catch (err) {
          console.warn('[Persistence] card-library reconcile failed:', err);
        }
      })
      .catch((err) => {
        console.error('[Persistence] Init error:', err);
      });
  }, 0);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (debugApiHandle) {
    try {
      void debugApiHandle.close();
    } catch {
      // ignore
    }
    debugApiHandle = null;
  }
  if (phoneBridgeHandle) {
    try {
      void phoneBridgeHandle.close();
    } catch {
      // ignore
    }
    phoneBridgeHandle = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

let gracefulQuitStarted = false;
app.on('before-quit', (event) => {
  if (gracefulQuitStarted) return;
  event.preventDefault();
  gracefulQuitStarted = true;
  void Promise.allSettled([
    shutdownP2P(),
    stopHapaMediaNode(),
    stopHapaLtxNode(),
    overcardHostHandle?.close() || Promise.resolve(),
  ]).finally(() => app.quit());
});
