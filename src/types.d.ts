export interface Settings {
    geminiKey: string;
    openaiKey: string;
    xaiKey?: string;
    openrouterKey?: string;
    aimlapiKey: string;
    firebaseConfig: string;
    revidKey: string;
    wormhole?: WormholeSettings;
    cardLibraryPaging?: 'pagination' | 'legacy';
}

export type AudioMode = 'transcribe' | 'realtime';

export interface ImageGenSettings {
    defaultImageModel: string;
    defaultPromptLLM: string;
}

export type HellWeekImageProvider = 'hapa-ltx' | 'openai-image' | 'hapa-media';
export type HellWeekVideoLoopProvider = 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1' | 'hapa-ltx-and-sora-2';
export type HellWeekLlmProvider = 'cloud-auto' | 'local-mtplx-qwen36';

export interface PipelineSettings {
    llmProvider?: HellWeekLlmProvider;
    thorModel?: 'fast-llm' | 'smart-llm';
    thorThrottleMs: number;
    mediaThrottleMs: number;
    imageProvider?: HellWeekImageProvider;
    videoLoopProvider?: HellWeekVideoLoopProvider;
    openAIImageModel?: string;
    localLlmModel?: string;
    localLlmEndpoint?: string;
}

export interface AdminSettings {
    audioMode: AudioMode;
    imageGenSettings?: ImageGenSettings;
    pipelineSettings?: PipelineSettings;
}

export interface HapaBootVideoItem {
    name: string;
    path: string;
    fileUrl: string;
    size: number;
    mtimeMs: number;
    mtime: string;
}

export interface HapaBootVideoList {
    ok: boolean;
    dir: string;
    items: HapaBootVideoItem[];
    count: number;
    supportedExtensions?: string[];
}

export interface LlamaSettings {
    serverPath: string;
    modelsDir: string;
    defaultModel: string;
    port: number;
    autoStart: boolean;
    favorites?: string[];
}

export interface LlamaStatus {
    running: boolean;
    pid?: number;
    model?: string;
    port?: number;
    lastError?: string;
}

export interface LocalVisionSettings {
    pythonPath: string;
    modelsDir: string;
    activeModel: string;
    port: number;
    autoStart: boolean;
}

export interface LocalVisionStatus {
    running: boolean;
    pid?: number;
    port?: number;
    model?: string;
    lastError?: string;
}

export interface VisionModel {
    repo_id: string;
    size: string;
    cached: boolean;
}

export interface LocalLlamaModel {
    name: string;
    path: string;
    sizeBytes?: number;
    mtime?: string;
}

export interface HfGGUFSearchResult {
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

export interface RevidMediaItem {
    id: string;
    mid: string;
    uid?: string;
    prompt?: string;
    mediaUrl: string;
    imagePreview?: string;
    fileType?: string;
    type: 'video' | 'image' | 'audio' | 'unknown';
    orientation?: string;
    raw?: any;
}

export type CardImageProvider = 'hapa-ltx' | 'openai-image' | 'gemini' | 'local-vision' | 'hapa-media';
export type LoopVideoProvider = 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';
export type CardLoopQueueProvider = LoopVideoProvider;
export type CardLoopProviderNumberMap = Partial<Record<CardLoopQueueProvider, number>>;
export type CardLoopQueueTaskStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'skipped' | 'deleted';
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

export interface GenerateImageCardContextInput {
    name: string;
    mediaKind?: string;
    text?: string;
    tags?: string[];
    messageContent?: string;
    image?: string;
    mimeType?: string;
}

export interface GenerateImageSeriesContextInput {
    imageNumber: number;
    previousPrompt?: string;
    previousImagePath?: string;
}

export interface GenerateImageForCardPayload {
    cardContext: GenerateImageCardContextInput;
    seriesContext?: GenerateImageSeriesContextInput;
    provider?: CardImageProvider;
}

export interface GenerateImageForCardResult {
    success: true;
    localPath: string;
    mimeType: string;
    craftedPrompt: string;
    provider: CardImageProvider;
    telemetry?: QueueOutputTelemetry;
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
    provider: CardImageProvider;
    telemetry?: QueueOutputTelemetry;
}

export interface CardImageQueueActiveTask {
    taskId: string;
    cardId: string;
    coreName: string;
    cardName?: string;
    provider: CardImageProvider;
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

export interface CardImageQueueTaskView {
    type: 'generate-card-images';
    taskId: string;
    createdAt: string;
    cardId: string;
    coreName: string;
    provider: CardImageProvider;
    targetImagesPerCard: number;
    allowFallback: boolean;
    paidBlast?: boolean;
    maxQueue?: boolean;
    reason?: string;
    cardName?: string;
    previewPath?: string;
    previewKind?: QueuePreviewKind;
    previewText?: string;
    status: 'queued' | 'running';
    queueIndex: number;
}

export interface CardImageQueueEnqueueMissingPayload {
    targetImagesPerCard?: number;
    provider?: CardImageProvider;
    allowFallback?: boolean;
    paidBlast?: boolean;
    maxQueue?: boolean;
    maxConcurrency?: number;
    reason?: string;
    cardIds?: string[];
}

export interface CardImageQueueEnqueueMissingDebugSample {
    cardId: string;
    coreName?: string;
    reason: 'no-record' | 'unsupported-type' | 'no-promptable-context' | 'existing-images';
    detail?: string;
}

export interface CardImageQueueEnqueueMissingBreakdown {
    noRecord: number;
    unsupportedType: number;
    noPromptableContext: number;
    existingImages: number;
    samples: CardImageQueueEnqueueMissingDebugSample[];
}

export interface CardImageQueueEnqueueMissingResult {
    ok: boolean;
    scanned: number;
    eligible: number;
    enqueued: number;
    skippedExisting: number;
    skippedUnsupported: number;
    errors: string[];
    breakdown: CardImageQueueEnqueueMissingBreakdown;
}

export interface CardLoopQueueTaskView {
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

export interface CardLoopQueueProviderPlan {
    provider: CardLoopQueueProvider;
    enabled: boolean;
    cap: number;
    concurrency: number;
    assigned: number;
    remaining: number;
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

export interface CardLoopQueueEnqueueMissingPayload {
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

export interface CardLoopQueueEnqueueMissingResult {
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
    breakdown: {
        noRecord: number;
        notImage: number;
        noLocalImage: number;
        existingVideo: number;
        alreadyQueued: number;
        samples: Array<{ cardId: string; coreName?: string; reason: string; detail?: string }>;
    };
}

export interface CardLoopQueueTelemetry {
    updatedAt: string;
    defaultProvider: CardLoopQueueProvider;
    providers: Array<{
        id: string;
        label: string;
        kind: string;
        configured: boolean;
        ok: boolean;
        baseUrl?: string;
        model?: string;
        message?: string;
        detail?: any;
    }>;
}

export type WormholeProviderId = 'gemini' | 'openai' | 'llama-local' | 'none';

export interface WormholeStepConfig {
    provider: WormholeProviderId;
    model?: string;
}

export type WormholeStepStatusCode = 'pending' | 'in_progress' | 'complete' | 'failed' | 'partial';

export interface WormholeStepStatus {
    status: WormholeStepStatusCode;
    provider?: WormholeProviderId;
    model?: string;
    startedAt?: string;
    completedAt?: string;
    error?: string;
}

export type WormholeMediaType = 'text' | 'markdown' | 'pdf' | 'audio' | 'video';

export interface WormholeSettings {
    transcription?: WormholeStepConfig;
    summarization?: WormholeStepConfig;
    keyTerms?: WormholeStepConfig;
    wikiUpdate?: WormholeStepConfig;
}

export interface WormholeIngestParams {
    path?: string;
    bytesBase64?: string;
    mediaType?: WormholeMediaType;
    ownerDid?: string;
    tags?: string[];
    sourceLabel?: string;
    fileName?: string;
    originalUrl?: string;
}

export interface WormholeIngestResult {
    contentId: string;
    cardId: string;
    hypercoreKey?: string;
    mediaType: WormholeMediaType;
    status: WormholeStepStatusCode;
}

export interface WormholeRunStepParams {
    cardId: string;
    overrideProvider?: WormholeProviderId;
    overrideModel?: string;
}

export interface WormholeRunStepResult {
    cardId: string;
    step: 'ingest' | 'transcription' | 'summarization' | 'keyTerms' | 'wikiUpdate';
    status: WormholeStepStatus;
}

export interface WormholeStatusQuery {
    cardId?: string;
    contentId?: string;
}

export interface WormholeStatus {
    cardId: string;
    contentId: string;
    processing: {
        ingest: WormholeStepStatus;
        transcription?: WormholeStepStatus;
        summarization?: WormholeStepStatus;
        keyTerms?: WormholeStepStatus;
        wikiUpdate?: WormholeStepStatus;
    };
}

export interface WormholeSummary {
    id: string;
    kind: 'short' | 'medium' | 'outline';
    text: string;
    provider: string;
    model?: string;
    createdAt: string;
    version?: string;
}

export interface WormholeKeyTerm {
    term: string;
    type?: string;
    confidence?: number;
}

export interface WormholeDerivedArtifacts {
    cardId: string;
    contentId: string;
    transcripts?: Array<{
        id: string;
        text: string;
        createdAt: string;
        provider: string;
        model?: string;
    }>;
    summaries?: WormholeSummary[];
    keyTerms?: WormholeKeyTerm[];
    wikiEntries?: Array<{
        term: string;
        wikiId: string;
        url?: string;
    }>;
}

export type OverwatchFlowGroup = 'ecosystem' | 'node';

export interface OverwatchFlowSummary {
    id: string;
    title: string;
    group: OverwatchFlowGroup;
    sourcePath: string;
    hasMermaid: boolean;
    updatedAtMs: number;
}

export type OverwatchListFlowsResult =
    | { ok: true; root: string; flows: OverwatchFlowSummary[] }
    | { ok: false; root: string; error: string };

export type OverwatchGetFlowResult =
    | {
          ok: true;
          root: string;
          flow: {
              id: string;
              title: string;
              group: OverwatchFlowGroup;
              sourcePath: string;
              markdown: string;
              mermaid: string;
              generated: boolean;
              hasMermaid: boolean;
              updatedAtMs: number;
          };
      }
    | { ok: false; root: string; error: string };

export type HapaMasterNodeKind = 'app' | 'service' | 'workspace';
export type HapaMasterNodeStatus = 'running' | 'offline' | 'unknown' | 'error';
export type HapaMasterControlAction = 'start' | 'stop' | 'restart';

export interface HapaMasterNodeIconSet {
    slug: string;
    label?: string;
    type?: string;
    sourcePath?: string;
    wikiCard?: string | null;
    glyph: string;
    badge: string;
    card: string;
}

export interface HapaMasterNodeEntry {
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
    embedUrl?: string;
    healthPath?: string;
    repoPath?: string;
    repoExists?: boolean;
    configured?: boolean;
    status: HapaMasterNodeStatus;
    health?: {
        ok?: boolean;
        alive?: boolean;
        statusCode?: number;
        durationMs?: number;
        url?: string;
        body?: any;
        error?: string;
    } | null;
    process?: {
        pid?: number;
        managed?: boolean;
        startedAt?: string;
        command?: string;
        lastError?: string;
        logs?: string[];
    };
    capabilities?: {
        canStart?: boolean;
        canStop?: boolean;
        canRestart?: boolean;
        canSpawn?: boolean;
        canOpen?: boolean;
    };
    webviewPreloadPath?: string;
    updatedAt?: string;
}

export interface HapaMasterSnapshot {
    ok: boolean;
    generatedAt: string;
    app: {
        isDev: boolean;
        rendererBaseUrl?: string;
        preloadPath?: string;
        userDataPath?: string;
        appPath?: string;
    };
    summary: {
        total: number;
        running: number;
        offline: number;
        errors: number;
        apps: number;
        services: number;
    };
    nodes: HapaMasterNodeEntry[];
    telemetry?: any;
}

export type AtlasEntityKind = 'card' | 'asset' | 'document' | 'wiki' | 'app' | 'node' | 'artifact' | 'file' | 'unknown';

export interface AtlasEntity {
    id: string;
    kind: AtlasEntityKind;
    subtype?: string;
    name?: string;
    uri?: string;
    source?: string;
    path?: string;
    mimeType?: string;
    sizeBytes?: number;
    sha256?: string;
    contentText?: string;
    status: string;
    metadata?: any;
    document?: any;
    createdAt: string;
    updatedAt: string;
    lastSeenAt: string;
}

export interface AtlasStats {
    ok: boolean;
    dbPath: string;
    dbSizeBytes: number;
    schemaVersion: number;
    entityCount: number;
    deletedEntityCount: number;
    relationshipCount: number;
    contextAttributeCount: number;
    activeContextAttributeCount: number;
    assetAnalysisCount: number;
    analysisJobCount?: number;
    pendingAnalysisAssetCount?: number;
    orphanAssetCount: number;
    byKind: Array<{ kind: AtlasEntityKind; count: number }>;
    updatedAt: string;
}

export interface AtlasSearchResult {
    items: AtlasEntity[];
    total: number;
    limit: number;
    offset: number;
}

export interface AtlasContextAttribute {
    id: string;
    entityId: string;
    contextId: string;
    namespace: string;
    key: string;
    valueType: string;
    value: any;
    source?: string;
    confidence?: number;
    note?: string;
    supersedesId?: string;
    supersededBy?: string;
    supersededAt?: string;
    createdAt: string;
}

export interface AtlasAssetAnalysis {
    id: string;
    entityId: string;
    modality: string;
    model: string;
    status: string;
    description?: string;
    labels: any[];
    metadata?: any;
    source?: string;
    createdAt: string;
    updatedAt: string;
}

export interface AtlasAnalysisJob {
    id: string;
    entityId: string;
    modality: string;
    model: string;
    status: string;
    priority: number;
    attempts: number;
    error?: string;
    source?: string;
    metadata?: any;
    createdAt: string;
    updatedAt: string;
    startedAt?: string;
    completedAt?: string;
}

export interface HapaCardRateRecord {
    type: 'hapa-card-rate';
    schemaVersion: 1;
    rateId: string;
    cardId?: string;
    task: string;
    provider?: string;
    model?: string;
    prompt?: string;
    promptHash?: string;
    generatedAt: string;
    costUsd?: number;
    costCurrency: 'USD';
    estimated: boolean;
    status: 'reported' | 'estimated' | 'free-local' | 'missing-usage' | 'unknown-rate';
    basis: string;
    rateSource: string;
    rateSourceUpdated: string;
    usage?: any;
    parameters?: any;
    telemetry?: any;
    note?: string;
}

export interface HapaCardRateSummary {
    costUsd: number;
    knownCostUsd: number;
    unknownCount: number;
    rateCount: number;
    currency: 'USD';
    byProvider: Record<string, number>;
    byTask: Record<string, number>;
    lastGeneratedAt?: string;
}

export interface HapaCardRateLedger {
    ok: boolean;
    generatedAt: string;
    scannedCards: number;
    rateCount: number;
    summary: HapaCardRateSummary;
    rates?: HapaCardRateRecord[];
    recordsByCardId?: Record<string, any>;
}

export interface ElectronAPI {
    getSettings: () => Promise<Settings>;
    saveSettings: (settings: Settings) => Promise<boolean>;
    listGeminiModels: () => Promise<any[]>;
    listOpenAIModels: () => Promise<any[]>;
    listAimlApiModels: () => Promise<any[]>;
    listLlamaModels: () => Promise<any[]>;
    listLlamaLocalModels: () => Promise<LocalLlamaModel[]>;
    chatWithAimlApi: (data: {
        message: string;
        history: any[];
        model?: string;
        attachments?: { mimeType: string; data: string }[];
    }) => Promise<string>;
    chatWithGemini: (data: {
        message: string;
        history: any[];
        model?: string;
        attachments?: { mimeType: string; data: string }[];
    }) => Promise<{ content: string; model: string; provider: string }>;
    chatWithOpenAI: (data: {
        message: string;
        history: any[];
        model?: string;
        attachments?: { mimeType: string; data: string }[];
    }) => Promise<{ content: string; model: string; provider: string }>;
    chatWithLlama: (data: {
        message: string;
        history: any[];
        model?: string;
        attachments?: { mimeType: string; data: string }[];
    }) => Promise<{ content: string; model: string; provider: string }>;
    getLlamaSettings: () => Promise<LlamaSettings>;
    saveLlamaSettings: (settings: LlamaSettings) => Promise<boolean>;
    getLlamaStatus: () => Promise<LlamaStatus>;
    startLlamaServer: () => Promise<LlamaStatus>;
    stopLlamaServer: () => Promise<LlamaStatus>;
    downloadLlamaModel: (params: { url: string; fileName?: string }) => Promise<{ path: string }>;
    deleteLlamaModel: (params: { path: string }) => Promise<boolean>;
    hfSearchGGUFModels: (params: { query: string }) => Promise<HfGGUFSearchResult[]>;
    geminiListRequests: () => Promise<any[]>;
    geminiSaveRequest: (entry: any) => Promise<any>;
    getAdminSettings: () => Promise<AdminSettings>;
    saveAdminSettings: (settings: AdminSettings) => Promise<boolean>;

    getProfile?: () => Promise<UserProfile>;
    saveProfile?: (profile: UserProfile) => Promise<boolean>;
    saveProfileImage?: (params: { bytesBase64: string; mimeType: string }) => Promise<{ cardId: string; imageUrl: string }>;
    getSystemStats?: () => Promise<SystemStats>;
    getDiagnosticsSnapshot?: () => Promise<{
        time: string;
        storageDir: string;
        cwd: string;
        p2p: { peers: number; publicKey?: string };
        cardLibrary: {
            coreName: string;
            hypercoreLength: number;
            sqlite: {
                ready: boolean;
                checkpointKey: string;
                checkpoint: number | null;
                caughtUp: boolean;
                stats: any | null;
            };
            paging: { mode: 'sqlite' | 'hypercore'; reason: string };
        };
        wiki: { coreName: string; hypercoreLength: number };
    }>;
    hapaMasterSnapshot?: () => Promise<HapaMasterSnapshot>;
    hapaMasterSpawnSubApp?: (payload: { id: string; test?: boolean }) => Promise<any>;
    hapaMasterOpenUrl?: (payload: { id?: string; url?: string }) => Promise<any>;
    hapaMasterControlNode?: (payload: { id: string; action: HapaMasterControlAction }) => Promise<{
        ok: boolean;
        action: HapaMasterControlAction;
        result: any;
        node: HapaMasterNodeEntry;
    }>;
    atlasGetStats?: () => Promise<AtlasStats>;
    atlasSearch?: (payload: {
        text?: string;
        kind?: AtlasEntityKind | string;
        subtype?: string;
        source?: string;
        status?: string;
        pathPrefix?: string;
        limit?: number;
        offset?: number;
        sort?: 'updated_desc' | 'created_desc' | 'name_asc' | 'size_desc';
    }) => Promise<AtlasSearchResult>;
    atlasHeal?: (payload?: { roots?: string[]; maxFiles?: number; cardLimit?: number }) => Promise<any>;
    atlasGetOrphans?: (payload?: { limit?: number }) => Promise<{ ok: boolean; items: AtlasEntity[] }>;
    atlasQuery?: (payload: { sql: string; limit?: number }) => Promise<{ ok: boolean; rows: any[]; limit: number }>;
    atlasAppendContextAttribute?: (payload: {
        entityId: string;
        contextId: string;
        namespace?: string;
        key: string;
        value: any;
        source?: string;
        confidence?: number;
        note?: string;
        supersedesId?: string;
    }) => Promise<{ ok: boolean; attribute: AtlasContextAttribute }>;
    atlasGetContextAttributes?: (payload: { entityId: string; contextId?: string; activeOnly?: boolean }) => Promise<{ ok: boolean; attributes: AtlasContextAttribute[] }>;
    atlasUpsertAssetAnalysis?: (payload: any) => Promise<any>;
    atlasGetAssetAnalysis?: (payload?: { entityId?: string; limit?: number }) => Promise<{ ok: boolean; analyses: AtlasAssetAnalysis[] }>;
    atlasGetAnalysisQueue?: (payload?: { status?: string; entityId?: string; limit?: number }) => Promise<{
        ok: boolean;
        stats: { byStatus: Array<{ status: string; count: number }>; pendingAssets: number; updatedAt: string };
        jobs: AtlasAnalysisJob[];
    }>;
    atlasAnalyzeAssets?: (payload?: {
        limit?: number;
        force?: boolean;
        entityIds?: string[];
        model?: string;
        provider?: 'local' | 'gemini';
        context?: string;
        maxBytes?: number;
    }) => Promise<any>;
    getPersistenceStats?: () => Promise<{
        cardCount: number;
        wikiNodeCount: number;
        wikiEdgeCount: number;
        embeddingCount: number;
        dbSizeBytes: number;
        projectionVersion: number;
        lastUpdated: string;
    } | null>;
    p2pCreateCore: (name: string) => Promise<any>;
    p2pAppend: (data: { name: string; data: string }) => Promise<any>;
    p2pRead: (name: string, options?: any) => Promise<string[]>;
    p2pGetLength: (name: string) => Promise<number>;
    p2pSyncCoreByKey: (payload: { name: string; keyHex: string }) => Promise<any>;
    p2pStopSyncCore: (payload: { name: string }) => Promise<any>;
    p2pCoreStatus: (payload: { name: string }) => Promise<any>;
    p2pSyncCardCoresFromIndex: (payload: { indexCoreName?: string; maxCores?: number }) => Promise<any>;

    persistenceRebuildCardLibraryIndex?: () => Promise<{ ok: boolean; indexed: number; totalBlocks: number; error?: string }>;
    nexusGetSettings?: () => Promise<{ globalRenderCap: number; globalPageSize: number }>;
    nexusSaveSettings?: (settings: { globalRenderCap?: number; globalPageSize?: number }) => Promise<{ globalRenderCap: number; globalPageSize: number }>;
    nexusIndexPage?: (payload: { coreName?: string; cursor?: number; limit?: number; direction?: 'reverse' | 'forward' }) => Promise<{ items: any[]; nextCursor: number; hasMore: boolean; totalLength: number }>;
    nexusCardLatestBatch?: (payload: { entries: Array<{ cardId: string; coreName?: string }> }) => Promise<{ recordsById: Record<string, any> }>;
    nexusSearchStart?: (payload: { query: string; coreName?: string; limit?: number }) => Promise<{ jobId: string }>;
    nexusSearchCancel?: (payload: { jobId: string }) => Promise<{ ok: true }>;
    onNexusSearchUpdate?: (callback: (data: any) => void) => () => void;
    readFileAsBase64?: (filePath: string) => Promise<{ base64: string; mimeType?: string } | string>;
    overwatchListFlows?: () => Promise<OverwatchListFlowsResult>;
    overwatchGetFlow?: (params: { id: string }) => Promise<OverwatchGetFlowResult>;
    onChatStream?: (
        listener: (payload: { provider: 'gemini' | 'openai' | 'llama'; delta: string; done?: boolean }) => void,
    ) => void;
    bootRendererReady?: () => void;
    hapaBootVideosList?: () => Promise<HapaBootVideoList>;
    hapaBootVideosOpenFolder?: () => Promise<HapaBootVideoList>;
    hapaBootVideosAdd?: (payload: {
        sourcePath?: string;
        fileName?: string;
        bytesBase64?: string;
        card?: any;
    }) => Promise<HapaBootVideoList & { item?: HapaBootVideoItem | null }>;
    hapaBootVideosRemove?: (payload: { path?: string; name?: string }) => Promise<HapaBootVideoList>;
    openaiStartAudioSession?: () => Promise<{ sessionId: string }>;
    openaiAppendAudioChunk?: (params: {
        sessionId: string;
        base64: string;
        mimeType: string;
    }) => Promise<{ sessionId: string; delta: string; fullText: string }>;
    openaiStopAudioSession?: (params: { sessionId: string }) => Promise<{ sessionId: string; fullText: string }>;
    onAudioTranscriptStream?: (
        listener: (payload: { sessionId: string; delta: string; fullText: string }) => void,
    ) => void;
    generateImageForCard?: (payload: GenerateImageForCardPayload) => Promise<GenerateImageForCardResult>;
    createLoopVideoForImage?: (data: {
        parentCardId: string;
        imageId: string;
        imagePath: string;
        originalPrompt: string;
        cardName: string;
        imageOrder: number;
        provider?: LoopVideoProvider;
    }) => Promise<any>;
    revidEstimateCredits?: (params: { creationParams: any }) => Promise<any>;
    revidRender?: (params: any) => Promise<any>;
    revidGetStatus?: (params: { pid: string }) => Promise<any>;
    revidListProjects?: (params: { limit?: number }) => Promise<any>;
    revidSearchMedia?: (params: {
        search?: string;
        mediaType?: string;
        topK?: number;
    }) => Promise<{ results: RevidMediaItem[]; count: number }>;
    revidDownloadMedia?: (params: {
        mediaUrl: string;
        id: string;
        type?: string;
        fileType?: string;
    }) => Promise<{
        localPath: string;
        fileName: string;
        mimeType: string;
        size: number;
    }>;
    wormholeIngestContent?: (params: WormholeIngestParams) => Promise<WormholeIngestResult>;
    wormholeRunTranscription?: (params: WormholeRunStepParams) => Promise<WormholeRunStepResult>;
    wormholeRunSummarization?: (params: WormholeRunStepParams) => Promise<WormholeRunStepResult>;
    wormholeRunKeyTerms?: (params: WormholeRunStepParams) => Promise<WormholeRunStepResult>;
    wormholeRunWikiUpdate?: (params: WormholeRunStepParams) => Promise<WormholeRunStepResult>;
    wormholeGetStatus?: (params: WormholeStatusQuery) => Promise<WormholeStatus>;
    wormholeGetDerivedArtifacts?: (params: { cardId: string }) => Promise<WormholeDerivedArtifacts>;
    wormholeGetWikiIndex?: () => Promise<{ entryList: any[]; metaMap: any }>;

    // Pipeline (Hell Week)
    pipelineStart?: (filePath: string) => Promise<any>;
    pipelineStartWithContent?: (fileName: string, content: string) => Promise<any>;
    pipelineAdvance?: () => Promise<any>;
    onPipelineUpdate?: (listener: (state: any) => void) => void;
    getPipelineSettings?: () => Promise<PipelineSettings>;
    savePipelineSettings?: (settings: Partial<PipelineSettings>) => Promise<PipelineSettings>;
    setThorModel?: (model: 'fast-llm' | 'smart-llm') => Promise<any>;
    pipelineSkipMedia?: () => Promise<any>;
    pipelineSkipFailed?: () => Promise<any>;
    pipelineRetryFailed?: () => Promise<any>;
    pipelineGetFailedCount?: () => Promise<any>;
    pipelineRecoverCards?: () => Promise<any>;
    cardIngestQueueStatus?: () => Promise<any>;
    cardIngestQueuePreviewRecovery?: (payload?: { reason?: string; prefix?: string }) => Promise<any>;
    cardIngestQueueStart?: () => Promise<any>;
    cardIngestQueueStop?: () => Promise<any>;
    cardIngestQueueDrain?: () => Promise<any>;
    cardImageQueueStatus?: () => Promise<CardImageQueueStatus>;
    cardImageQueueStart?: (payload?: {
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
        provider?: CardImageProvider;
        allowFallback?: boolean;
    }) => Promise<CardImageQueueStatus>;
    cardImageQueueStop?: () => Promise<CardImageQueueStatus>;
    cardImageQueueDrain?: (payload?: {
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
        provider?: CardImageProvider;
        allowFallback?: boolean;
    }) => Promise<any>;
    cardImageQueueEnqueueMissing?: (payload: CardImageQueueEnqueueMissingPayload) => Promise<CardImageQueueEnqueueMissingResult>;
    onCardImageQueueStatus?: (listener: (status: CardImageQueueStatus) => void) => () => void;
    cardLoopQueueStatus?: () => Promise<CardLoopQueueStatus>;
	    cardLoopQueueStart?: (payload?: {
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
    }) => Promise<CardLoopQueueStatus>;
    cardLoopQueueStop?: () => Promise<CardLoopQueueStatus>;
	    cardLoopQueueDrain?: (payload?: {
	        provider?: CardLoopQueueProvider;
	        paidBlastProviders?: CardLoopQueueProvider[];
	        providerCaps?: CardLoopProviderNumberMap;
	        providerConcurrency?: CardLoopProviderNumberMap;
	        allowFallback?: boolean;
	        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
    }) => Promise<any>;
    cardLoopQueueEnqueueMissing?: (payload: CardLoopQueueEnqueueMissingPayload) => Promise<CardLoopQueueEnqueueMissingResult>;
    cardLoopQueueAdd?: (payload: {
        cardId: string;
        coreName?: string;
        parentCardId?: string;
        imageId?: string;
	        imagePath: string;
	        provider?: CardLoopQueueProvider;
	        paidBlastProviders?: CardLoopQueueProvider[];
	        providerCaps?: CardLoopProviderNumberMap;
	        providerConcurrency?: CardLoopProviderNumberMap;
	        allowFallback?: boolean;
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
        maxAttempts?: number;
        reason?: string;
        cardName?: string;
        originalPrompt?: string;
    }) => Promise<any>;
    cardLoopQueueUpdate?: (payload: { taskId: string; patch: Partial<CardLoopQueueTaskView> }) => Promise<any>;
    cardLoopQueueDelete?: (payload: { taskId: string; reason?: string }) => Promise<any>;
    cardLoopQueueTelemetry?: () => Promise<CardLoopQueueTelemetry>;
    onCardLoopQueueStatus?: (listener: (status: CardLoopQueueStatus) => void) => () => void;
    repairHellWeekParents?: () => Promise<any>;

    // Thor's Hamma
    processThorUrl?: (url: string, handCards: any[]) => Promise<any>;
    onThorUpdate?: (callback: (data: { type: string; payload: any }) => void) => () => void;

    // Media download/export
    saveMedia?: (params: { mediaPath: string; suggestedFilename?: string; mediaType?: 'image' | 'video' }) => Promise<any>;
    exportMedia?: (params: { mediaPath: string; fileName: string; mediaType?: 'image' | 'video' }) => Promise<any>;
    exportAllMedia?: () => Promise<any>;
    cardRatesLedger?: (params?: { limit?: number; cardIds?: string[]; includeRecords?: boolean }) => Promise<HapaCardRateLedger>;
    cardRatesSummary?: (params?: { limit?: number; cardIds?: string[] }) => Promise<{
        ok: boolean;
        generatedAt: string;
        scannedCards: number;
        rateCount: number;
        summary: HapaCardRateSummary;
    }>;
    cardRatesAttachMissing?: (params?: { limit?: number; dryRun?: boolean }) => Promise<any>;

    // Prototypes
    savePrototype?: (data: { title: string; content: string }) => Promise<any>;
}

export interface UserProfile {
    displayName: string;
    avatarUrl?: string;
    bio?: string;
    profileCardId?: string;
}

export interface SystemStats {
    storageUsageBytes: number;
    storageFreeBytes?: number;
    storageTotalBytes?: number;
    storageDir?: string;
    cwd?: string;
    cardCount: number;
    wikiEntryCount: number;
    wormholeRunCount: number;
    p2pPeers: number;
    p2pPublicKey?: string;
}

declare global {
    interface Window {
        electronAPI: ElectronAPI;
    }

    namespace JSX {
        interface IntrinsicElements {
            'rux-button': any;
            'rux-input': any;
            'rux-textarea': any;
            'rux-select': any;
            'rux-option': any;
            'rux-status': any;
            'rux-notification': any;
            'rux-tabs': any;
            'rux-tab': any;
            'rux-icon': any;
            'rux-global-status-bar': any;
            'rux-card': any;
            'rux-modal': any;
            'rux-checkbox': any;
            'rux-switch': any;
            'rux-slider': any;
            'rux-progress': any;
            webview: any;
        }
    }
}
