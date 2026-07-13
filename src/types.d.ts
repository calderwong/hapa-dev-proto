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

export type GenerationMediaType = 'image' | 'video';
export type GenerationWorkflow = 'cms' | 'healing' | 'hell-week' | 'wormhole' | 'forge';

export interface GenerationTemplate {
    id: string;
    name: string;
    mediaType: GenerationMediaType;
    capability: string;
    node: string;
    model: string;
    promptTemplate: string;
    origin?: 'built-in' | 'custom';
    workflow?: GenerationWorkflow | 'shared';
    promptStage?: 'prompt-authoring' | 'media-generation' | 'motion-generation';
    source?: string;
    description?: string;
}

export interface GenerationTemplateSettings {
    catalogVersion?: number;
    templates: GenerationTemplate[];
    defaults: Record<GenerationWorkflow, Partial<Record<GenerationMediaType, string>>>;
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
    workflow?: GenerationWorkflow;
    templateId?: string;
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

export type OverwatchBoardEventType =
    | 'task_created'
    | 'task_status_changed'
    | 'task_moved'
    | 'task_comment'
    | 'checkpoint'
    | 'protocol_note';

export interface OverwatchBoardLink {
    label: string;
    href: string;
}

export interface OverwatchBoardEventInput {
    id?: string;
    projectId?: string;
    ts?: string;
    actor?: string;
    type?: OverwatchBoardEventType;
    taskId?: string | null;
    parentEventId?: string | null;
    visibility?: 'project' | 'private';
    protocol?: {
        truthStatus?: string;
        recordOwner?: string;
        source?: string;
        [key: string]: unknown;
    };
    links?: OverwatchBoardLink[];
    payload?: Record<string, unknown>;
    dryRun?: boolean;
}

export interface HermesProfileSummary {
    id: string;
    label: string;
    home: string;
    isDefault: boolean;
    active: boolean;
    model: string;
    provider: string;
    hasSoul: boolean;
    hasHapaDevProtoSkill: boolean;
    soulPreview?: string;
}

export interface HermesHarnessAttachmentInput {
    fileName?: string;
    mimeType?: string;
    data?: string;
    base64?: string;
}

export interface HermesHarnessSavedAttachment {
    fileName: string;
    mimeType: string;
    path: string;
    kind: 'image' | 'audio' | 'video' | 'file';
    bytes: number;
}

export interface HermesHarnessBootContext {
    source: string;
    appRoot: string;
    hermesRoot: string;
    hermesRuntime: string;
    avatarBuilderRoot: string;
    avatarLibrarySkill: string;
    workSurfaceSkill: string;
    overwatchProjectId: string;
    overwatchEventsPath: string;
    launchCwd: string;
    notes: string[];
}

export interface HermesHarnessChatResult {
    content: string;
    stderr: string;
    model: string;
    provider: 'hermes';
    profileId: string;
    profileHome: string;
    durationMs: number;
    attachments: HermesHarnessSavedAttachment[];
}

export interface HermesHarnessStatus {
    ok: boolean;
    version: string;
    stderr: string;
    hermesCli: string;
    hermesRoot: string;
    runtimeRoot: string;
    profiles: HermesProfileSummary[];
    bootContext: HermesHarnessBootContext;
}

export type OverwatchBoardWritebackResult =
    | {
          ok: true;
          root: string;
          eventsPath: string;
          projectId: string;
          dryRun: boolean;
          event: {
              id: string;
              project_id: string;
              ts: string;
              actor: string;
              type: OverwatchBoardEventType;
              task_id: string | null;
              parent_event_id: string | null;
              visibility: 'project' | 'private';
              protocol: {
                  truthStatus: string;
                  recordOwner: string;
                  source: string;
                  [key: string]: unknown;
              };
              links?: OverwatchBoardLink[];
              payload: Record<string, unknown>;
          };
          bytes: number;
      }
    | { ok: false; root: string; projectId?: string; eventsPath?: string; error: string; message?: string };

export type OverwatchBoardStatus =
    | {
          ok: true;
          root: string;
          projectId: string;
          eventsPath: string;
          dataDirExists: boolean;
          projectDirExists: boolean;
          eventLogExists: boolean;
          writable: boolean;
          error?: string;
      }
    | {
          ok: false;
          root: string;
          projectId: string;
          eventsPath?: string;
          dataDirExists: boolean;
          projectDirExists: boolean;
          eventLogExists: boolean;
          writable: false;
          error: string;
          message?: string;
      };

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

export interface HapaMasterBridgeLink {
    label: string;
    href: string;
    kind?: string;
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
    protocol?: Record<string, any>;
    board?: Record<string, any>;
    ecosystem?: Record<string, any>;
    sourceFiles?: string[];
    links?: HapaMasterBridgeLink[];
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

export type P2PCoreOrigin = 'local' | 'remote' | 'discovery-only';

export interface P2PMetricSample {
    bytesRead: number;
    bytesWritten: number;
    readBytesPerSecond: number | null;
    writeBytesPerSecond: number | null;
    sampledAt: string;
}

export interface P2PObservabilityEvent {
    version: 1;
    sequence: number;
    at: string;
    type: string;
    nodeId?: string;
    peerId?: string;
    coreName?: string;
    transferId?: string;
    payload: Record<string, unknown>;
}

export interface P2PObservabilitySnapshot {
    version: 1;
    generatedAt: string;
    checkpoint: number;
    droppedBeforeSequence: number;
    historyLimit: number;
    events: P2PObservabilityEvent[];
}

export interface P2PCoreSnapshot {
    ok: true;
    name: string;
    key?: string;
    discoveryKey?: string;
    origin: P2PCoreOrigin;
    storagePath?: string;
    writable?: boolean;
    length?: number;
    contiguousLength?: number;
    byteLength?: number;
    remoteContiguousLength?: number;
    joinedDiscovery: boolean;
    syncing: boolean;
    openedAt: string;
    lastAccessedAt: string;
    peerCount: number;
    peers: Array<{
        publicKey?: string;
        remoteLength?: number;
        length?: number;
        byteLength?: number;
    }>;
    errors: Array<{ at: string; peerId?: string; message: string }>;
    telemetry: P2PMetricSample & {
        localLength: number | null;
        remoteLength: number | null;
        lag: number | null;
        syncState: 'unknown' | 'idle' | 'syncing' | 'lagging' | 'synced' | 'error';
        lastProgressAt: string | null;
    };
}

export interface P2PStatsSnapshot {
    peers: number;
    publicKey?: string;
    config: {
        profile: 'lan-only' | 'dht' | 'custom-bootstrap' | 'explicit-peer';
        lanOnly: boolean;
        bootstrap?: string[];
        explicitPeers: string[];
        peerAllowlist: string[];
        maxPeers: number;
        reconnect: { baseDelayMs: number; maxDelayMs: number; maxAttempts: number; jitterRatio: number };
        configFilePresent: boolean;
    };
    peerList: Array<{
        id: string;
        nodeId?: string;
        displayName?: string;
        trust?: 'self' | 'trusted' | 'unknown' | 'blocked';
        availability?: 'online' | 'stale' | 'offline' | 'incompatible' | 'blocked';
        publicKey?: string;
        topics: string[];
        connectedAt: string;
        disconnectedAt?: string;
        bytesRead: number;
        bytesWritten: number;
        errors: string[];
        telemetry: P2PMetricSample;
    }>;
    topics: Array<{
        discoveryKey: string;
        coreName?: string;
        joinedAt: string;
        origin: P2PCoreOrigin;
    }>;
    cores: P2PCoreSnapshot[];
    io: {
        bytesRead: number;
        bytesWritten: number;
    };
    nodeDirectory: P2PNodeDirectorySnapshot;
    connectivity: {
        state: 'idle' | 'starting' | 'discovering' | 'online' | 'degraded' | 'offline' | 'misconfigured' | 'stopping' | 'stopped';
        profile: 'lan-only' | 'dht' | 'custom-bootstrap' | 'explicit-peer';
        ready: boolean;
        reason: string;
        startedAt?: string;
        onlineAt?: string;
        lastConnectionAt?: string;
        lastDisconnectAt?: string;
        lastReconnectAt?: string;
        lastError?: string;
        reconnectAttempt: number;
        nextReconnectAt?: string;
        activeConnections: number;
        connecting: number;
        joinedTopics: number;
        explicitPeerCount: number;
        openCores: number;
        activeDownloads: number;
        presenceChannels: number;
    };
    observability: P2PObservabilitySnapshot;
}

export interface P2PNodeDirectoryRecord {
    nodeId: string;
    displayName: string;
    signingPublicKey: string;
    trust: 'self' | 'trusted' | 'unknown' | 'blocked';
    availability: 'online' | 'stale' | 'offline' | 'incompatible' | 'blocked';
    compatible: boolean;
    protocolVersion: string;
    capabilities: string[];
    sharedCapabilities: string[];
    missingRequiredCapabilities: string[];
    supportedTransferSchemas: string[];
    advertisedLibraries: Array<{ id: string; name: string; coreName: string; coreKey?: string; discoveryKey?: string; writable?: boolean }>;
    transportProfiles: Array<'lan-only' | 'dht' | 'custom-bootstrap' | 'explicit-peer'>;
    transportPublicKeys: string[];
    firstSeenAt: string;
    lastSeenAt: string;
    presenceIssuedAt: string;
    presenceExpiresAt: string;
    lastError?: string;
}

export interface P2PNodeDirectorySnapshot {
    localNode: {
        schema: 'hapa.p2p.node-identity.v2';
        nodeId: string;
        displayName: string;
        signingPublicKey: string;
        createdAt: string;
    };
    identityReady: true;
    directoryRecordCount: number;
    nodes: P2PNodeDirectoryRecord[];
}

export interface P2PTransferPayload {
    schema: 'hapa.p2p.transfer.v1';
    createdAt: string;
    source: {
        storageDir: string;
        cardLibraryKey?: string;
        cardLibraryDiscoveryKey?: string;
        peerCount?: number;
    };
    items: Array<{
        type: 'card' | 'set' | 'library';
        id: string;
        coreName: string;
        coreKey: string;
        coreDiscoveryKey?: string;
        contentLength?: number;
        contentByteLength?: number;
        indexEntry?: any;
    }>;
    setRecords: any[];
    summary: {
        cards: number;
        sets: number;
        libraries: number;
        missingKeys: Array<{ id: string; coreName: string; reason: string }>;
    };
}

export interface P2PImportSelectionResult {
    ok: boolean;
    imported: any[];
    importedSetRecords: string[];
    errors: Array<{ id: string; coreName?: string; error: string }>;
    skippedDuplicates?: Array<{ id: string; coreName: string; duplicateOf: string }>;
    cleanup?: {
        stoppedSyncCores: string[];
        errors: Array<{ coreName: string; error: string }>;
    };
    cancelled?: boolean;
    summary: {
        requestedItems: number;
        importedItems: number;
        importedSetRecords: number;
        errors: number;
        skippedDuplicates?: number;
        stoppedSyncCores?: number;
        cancelled?: boolean;
    };
}

export interface P2PTransferJobRecord {
    schema: 'hapa.p2p.transfer-job.v2';
    direction: 'outbound' | 'inbound';
    status: 'created' | 'staged' | 'transferring' | 'acknowledged' | 'partial' | 'complete' | 'cancelled' | 'failed';
    manifest: {
        schema: 'hapa.p2p.transfer.v2';
        protocolVersion: 'hapa.p2p.v2';
        manifestId: string;
        senderNodeId: string;
        recipientNodeId: string;
        createdAt: string;
        expiresAt: string;
        items: Array<{ type: 'card' | 'set' | 'library'; id: string; coreName: string; coreKey: string; coreDiscoveryKey?: string; contentLength?: number; contentByteLength?: number; metadata?: Record<string, unknown> }>;
        digest: string;
        signature: string;
    };
    receipts: Array<{ itemId: string; coreName: string; status: 'staged' | 'accepted' | 'duplicate' | 'quarantined' | 'rejected'; reason?: string; at: string }>;
    acknowledgement?: { status: 'accepted' | 'partial' | 'complete' | 'cancelled' | 'failed'; counts: { requested: number; accepted: number; duplicates: number; quarantined: number; rejected: number }; at: string };
    createdAt: string;
    updatedAt: string;
    lastError?: string;
}

export type CardLibrarySearchBackend = 'overwind' | 'sqlite' | 'hypercore';
export type CardLibraryCacheState = 'hot' | 'warm' | 'cold' | 'local' | 'disabled' | 'unknown';

export interface CardLibraryBackendEndpointStatus {
    ok: boolean;
    skipped?: boolean;
    statusCode?: number;
    durationMs: number;
    url: string;
    body?: any;
    error?: string;
}

export interface CardLibraryBackendStatus {
    ok: boolean;
    checkedAt: string;
    mode: 'auto' | 'overwind' | 'local' | 'off';
    activeBackend: CardLibrarySearchBackend;
    searchBackend: CardLibrarySearchBackend;
    cacheState: CardLibraryCacheState;
    fallbackReason?: string;
    latencyMs: number;
    config: {
        mode: 'auto' | 'overwind' | 'local' | 'off';
        baseUrl: string;
        tokenConfigured: boolean;
        timeoutMs: number;
    };
    overwind: {
        configured: boolean;
        tokenConfigured: boolean;
        reachable: boolean;
        available: boolean;
        health: CardLibraryBackendEndpointStatus;
        capabilities: CardLibraryBackendEndpointStatus;
        services: {
            postgres: CardLibraryBackendEndpointStatus;
            elasticsearch: CardLibraryBackendEndpointStatus;
            redis: CardLibraryBackendEndpointStatus;
        };
    };
    local: {
        sqliteReady: boolean;
        hypercoreAvailable: boolean;
    };
}

export type CardLibrarySearchGroupBy = 'none' | 'type' | 'source' | 'tag' | 'grade' | 'schema' | 'validation' | 'mediaKind' | 'relationshipClass';
export type CardLibrarySearchBackendPreference = 'auto' | 'overwind' | 'sqlite' | 'local';

export interface CardLibrarySearchFacetBucket {
    id: string;
    label: string;
    count: number;
}

export interface CardLibrarySearchFacets {
    types: CardLibrarySearchFacetBucket[];
    sources: CardLibrarySearchFacetBucket[];
    tags: CardLibrarySearchFacetBucket[];
    grades: CardLibrarySearchFacetBucket[];
    schemas: CardLibrarySearchFacetBucket[];
    validationStates: CardLibrarySearchFacetBucket[];
    mediaKinds: CardLibrarySearchFacetBucket[];
}

export interface CardLibrarySearchGroupBucket {
    id: string;
    label: string;
    count: number;
    itemIds: string[];
}

export interface CardLibrarySearchPayload {
    coreName?: string;
    query?: string;
    search?: string;
    cursor?: number | string | null;
    limit?: number;
    sortBy?: string;
    sort?: string;
    filters?: {
        types?: string[];
        filterTypes?: string[];
        mediaKinds?: string[];
        sources?: string[];
        tags?: string[];
        grades?: string[];
        schemas?: string[];
        validationStates?: string[];
        contentProfile?: 'all' | 'complete';
    };
    filterTypes?: string[];
    contentProfile?: 'all' | 'complete';
    groupBy?: CardLibrarySearchGroupBy;
    includeFacets?: boolean;
    backend?: CardLibrarySearchBackendPreference;
}

export interface CardLibrarySearchResult {
    items: any[];
    nextCursor: number;
    hasMore: boolean;
    totalLength: number;
    facets: CardLibrarySearchFacets;
    groups: CardLibrarySearchGroupBucket[];
    groupBy: CardLibrarySearchGroupBy;
    backend: CardLibrarySearchBackend;
    searchBackend: CardLibrarySearchBackend;
    cacheState: CardLibraryCacheState;
    fallbackReason?: string;
    latencyMs: number;
    truthState?: 'overwind-acknowledged' | 'local-stale';
    offline?: boolean;
    staleAsOf?: string;
    asOfWatermark?: number;
    originWatermark?: number;
    projectionWatermarks?: Record<string, number | null>;
    consistencyState?: string;
    servingBackend?: string;
    fallbackPolicy?: { bounded: boolean; maxStaleSeconds: number; reversible: boolean };
}

export interface CardLibraryLocalOverlayPayload {
    cardId?: string;
    masterCardId?: string;
    stableKey?: string;
    actor?: string;
    reason?: string;
    addTags?: string[];
    removeTags?: string[];
    note?: string;
    hidden?: boolean;
    archived?: boolean;
    gradeOverride?: string;
    originalQualityGrade?: string;
    originalQualityEvaluation?: unknown;
    sourceRefs?: Array<Record<string, unknown>>;
}

export interface CardLibraryBatchOverlayPlanPayload {
    selection: { mode: 'ids'; cardIds: string[] } | { mode: 'query'; searchPayload: Record<string, unknown>; estimatedCount?: number };
    edit: CardLibraryLocalOverlayPayload;
    chunkSize?: number;
}

export interface CardLibraryPromotionPayload {
    cardId?: string;
    masterCardId?: string;
    stableKey?: string;
    title?: string;
    name?: string;
    mediaKind?: string;
    typeId?: string;
    typeName?: string;
    sourceGroups?: string[];
    sourceRefs?: Array<Record<string, unknown>>;
    tags?: string[];
    schemaVersions?: string[];
    qualityGrade?: string;
    qualityRank?: number;
    qualityEvaluation?: unknown;
    actor?: string;
    reason?: string;
}

export interface CardLibraryOpsSnapshot {
    generatedAt: string;
    sourceTruthOrder: string[];
    runbookCommands: Array<{ label: string; command: string }>;
    docs: string[];
    projection: any;
    backend: any;
    import: any;
    performance: any;
}

export interface CardLibraryMasterImportConflictSample {
    key: string;
    firstMasterCardId?: string;
    nextMasterCardId?: string;
    label?: string;
}

export interface CardLibraryMasterImportPayload {
    artifactPath?: string;
    action?: 'dry-run' | 'import' | 'clear';
    dryRun?: boolean;
    limit?: number;
    batchSize?: number;
    clearImportedFirst?: boolean;
    includeOverlays?: boolean;
}

export interface CardLibraryMasterImportReport {
    ok: boolean;
    dryRun: boolean;
    action: 'dry-run' | 'import' | 'clear';
    artifactPath: string;
    artifactDigest?: string;
    artifactBytes?: number;
    schemaVersion?: string;
    generatedAt?: string;
    totalCards: number;
    scannedCards: number;
    importedCards: number;
    appliedEvents: number;
    batches: number;
    clearedRows: number;
    estimatedIndexBytes: number;
    projectedRows: {
        cards: number;
        facetValues: number;
        sourceRefs: number;
    };
    counts: {
        sources: Record<string, number>;
        grades: Record<string, number>;
        types: Record<string, number>;
        validationStates: Record<string, number>;
    };
    mediaBearingCards: number;
    conflicts: {
        duplicateMasterCardIds: number;
        duplicateSourceLocalIds: number;
        duplicateMediaPaths: number;
        similarTitleTypeCollisions: number;
        samples: {
            masterCardIds: CardLibraryMasterImportConflictSample[];
            sourceLocalIds: CardLibraryMasterImportConflictSample[];
            mediaPaths: CardLibraryMasterImportConflictSample[];
            titleTypes: CardLibraryMasterImportConflictSample[];
        };
    };
    error?: string;
}

export type SkillCardForgeStage =
    | 'IDLE'
    | 'DISCOVERING'
    | 'DISTILLING'
    | 'MECHANIZING'
    | 'TEACHING'
    | 'VISUALIZING'
    | 'REVIEW'
    | 'PUBLISHING'
    | 'COMPLETE'
    | 'ERROR'
    | 'CANCELLED';

export interface SkillCardForgeCluster {
    turn_skill_id: string;
    source_skill_id?: string | null;
    source_skill_label?: string | null;
    label: string;
    skill_family?: string | null;
    ask_action?: string | null;
    ask_pattern?: string | null;
    response_pattern?: string | null;
    learning_notes?: string | null;
    bruce_lee_compression?: string | null;
    turn_count?: number | null;
    card_count?: number | null;
    example_count?: number | null;
    repeated_ask_count?: number | null;
    updated_at?: string | null;
}

export interface SkillCardForgeExample {
    example_id?: string | null;
    turn_skill_id: string;
    turn_id?: string | null;
    card_id?: string | null;
    thread_id?: string | null;
    platform?: string | null;
    example_rank?: number | null;
    ask_signature?: string | null;
    response_signature?: string | null;
    usage_note?: string | null;
}

export interface SkillCardForgeVisualPrompt {
    id: 'relic' | 'practitioner' | 'arena' | 'dao';
    title: string;
    intent: string;
    technicalAnchor: string;
    visualMotif: string;
    modelProfile: 'flux2-klein-hapa-v1';
    semanticBeats: {
        input: string;
        action: string;
        proof: string;
        costOrFailure: string;
    };
    aesthetic: string;
    geometry: string;
    character: string;
    scene: string;
    color: string;
    styleMood: string;
    materials: string;
    lighting: string;
    cameraComposition: string;
    mustShow: string[];
    avoid: string[];
    prompt: string;
    negativePrompt: string;
    aspectRatio: string;
    dimensions: { width: number; height: number };
    seed: number;
}

export interface SkillCardForgeGameRun {
    id: 'calibration' | 'pressure' | 'transfer' | 'integration';
    name: string;
    purpose: string;
    setup: string[];
    playerActions: string[];
    winCondition: string;
    failureSignals: string[];
    evidenceWriteback: string[];
}

export interface SkillCardForgeCard {
    schemaVersion: 'hapa.skill-card.v2';
    id: string;
    status: 'generated-draft' | 'reviewed' | 'published';
    technicalName: string;
    displayName: string;
    shortName: string;
    daoName: string;
    family: string;
    action: string;
    signal: { band: string; explanation: string; turns: number; cards: number; examples: number; repeatedAsks: number; platformBreadth: number };
    provenance: { sourceSystem: string; clusterId: string; rootSkillId?: string; rootSkillLabel?: string; clusterUpdatedAt?: string; sourceDigest: string; generatedAt: string; sourceRefs: Array<{ type: string; id: string; label?: string }> };
    technicalRoot: {
        askPattern: string;
        responsePattern: string;
        learningNotes: string;
        compression: string;
        exampleProtocol: string;
        agentNodeProtocol: string;
        implementation: { contract: string; steps: string[]; verification: string[]; writebackOwner: string };
    };
    dao: { concept: string; invariant: string; principles: string[]; antiPatterns: string[]; interpretationQuestions: string[] };
    mechanics: {
        verb: string;
        trigger: string;
        inputs: string[];
        cost: string;
        stateTransition: string;
        effect: string;
        constraints: string[];
        counterplay: string[];
        failure: string;
        mastery: string;
        telemetry: string[];
        frameworkAdapters: Array<{ framework: string; translation: string; mechanic: string; proof: string }>;
        unknownFrameworkProtocol: string[];
    };
    gameRuns: SkillCardForgeGameRun[];
    visualPrompts: SkillCardForgeVisualPrompt[];
    evidence: Array<{ exampleId?: string; turnId?: string; cardId?: string; threadId?: string; platform?: string; rank?: number; ask: string; response: string; use: string }>;
    connections: Array<{ targetType: string; targetId: string; label?: string; relation: string }>;
}

export interface SkillCardForgeRun {
    schema: 'hapa.skill-card-forge.run.v1';
    runId: string;
    status: 'draft' | 'review' | 'published' | 'error' | 'cancelled';
    stage: SkillCardForgeStage;
    progress: number;
    createdAt: string;
    updatedAt: string;
    cards: SkillCardForgeCard[];
    logs: Array<{ at: string; stage: SkillCardForgeStage; message: string }>;
    validation: { valid: boolean; errors: string[]; warnings: string[] };
    publish?: { coreName: string; setCardId: string; publishedAt: string; cardCount: number };
}

export interface SkillCardForgeRunSummary {
    runId: string;
    status: SkillCardForgeRun['status'];
    stage: SkillCardForgeStage;
    progress: number;
    cardCount: number;
    reviewedCount: number;
    createdAt: string;
    updatedAt: string;
    valid: boolean;
    mediaCount?: number;
    publishedAt?: string;
}

export interface SkillCardForgeMediaAsset {
    cardId: string;
    clusterId: string;
    variationId: 'relic' | 'practitioner' | 'arena' | 'dao';
    roleTitle: string;
    status: 'reused' | 'succeeded';
    batchNumber: number;
    outputPath: string;
    fileUrl: string;
    mimeType: string;
    bytes: number;
    sha256: string;
    width: number;
    height: number;
    taskId: string;
    assetId: string;
    jobKey: string;
    prompt: string;
    promptSha256: string;
    promptOrigin?: string;
    requestFingerprint: string;
    sourceDigest: string;
}

export interface SkillCardForgeMediaIndex {
    schema: 'hapa.skill-card-forge.media-index.v1';
    runId: string;
    importedAt: string;
    sourceRunPath: string;
    sourceManifestPath: string;
    summary: { cards: number; rolesPerCard: number; total: number; complete: number; reused: number; succeeded: number; totalBytes: number };
    assets: SkillCardForgeMediaAsset[];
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
    hermesListProfiles: () => Promise<HermesProfileSummary[]>;
    hermesStatus: () => Promise<HermesHarnessStatus>;
    hermesBootContext: () => Promise<HermesHarnessBootContext>;
    hermesChat: (data: {
        profileId?: string;
        message?: string;
        history?: Array<{ role?: string; content?: string }>;
        attachments?: HermesHarnessAttachmentInput[];
        includeBootContext?: boolean;
        skills?: string[];
        maxTurns?: number;
    }) => Promise<HermesHarnessChatResult>;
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
    getGenerationTemplateSettings?: () => Promise<GenerationTemplateSettings>;
    saveGenerationTemplateSettings?: (settings: GenerationTemplateSettings) => Promise<GenerationTemplateSettings>;

    getProfile?: () => Promise<UserProfile>;
    saveProfile?: (profile: UserProfile) => Promise<boolean>;
    saveProfileImage?: (params: { bytesBase64: string; mimeType: string }) => Promise<{ cardId: string; imageUrl: string }>;
    getSystemStats?: () => Promise<SystemStats>;
    getDiagnosticsSnapshot?: () => Promise<{
        time: string;
        storageDir: string;
        cwd: string;
        p2p: P2PStatsSnapshot;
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
    hapaMasterNodeStatus?: (payload: { id: string }) => Promise<HapaMasterNodeEntry>;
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
    p2pOpenCoreByKey?: (payload: { name: string; keyHex?: string; key?: string; joinDiscovery?: boolean }) => Promise<{ key: string; discoveryKey: string; length: number }>;
    p2pOpenCoreByDiscoveryKey?: (payload: { discoveryKeyHex?: string; discoveryKey?: string; label?: string }) => Promise<any>;
    p2pSyncCoreByKey: (payload: { name: string; keyHex: string }) => Promise<any>;
    p2pStartSyncCoreByKey?: (payload: { name: string; keyHex?: string; key?: string }) => Promise<any>;
    p2pStopSyncCore: (payload: { name: string }) => Promise<any>;
    p2pCoreStatus: (payload: { name: string }) => Promise<any>;
    p2pListCores?: () => Promise<P2PCoreSnapshot[]>;
    p2pGetCoreStatus?: (name: string) => Promise<P2PCoreSnapshot | { ok: false; name?: string; error: string } | null>;
    p2pGetStats?: () => Promise<P2PStatsSnapshot>;
    p2pGetObservability?: (payload?: { sinceSequence?: number }) => Promise<P2PObservabilitySnapshot>;
    onP2PEvent?: (callback: (event: P2PObservabilityEvent) => void) => () => void;
    p2pGetConfig?: () => Promise<P2PStatsSnapshot['config']>;
    p2pGetNodeDirectory?: () => Promise<P2PNodeDirectorySnapshot>;
    p2pSetNodeTrust?: (payload: { nodeId: string; trust: 'trusted' | 'unknown' | 'blocked' }) => Promise<P2PNodeDirectoryRecord>;
    p2pExportSelection?: (payload: { cardIds?: string[]; setIds?: string[]; includeLibrary?: boolean; includeSetMembers?: boolean }) => Promise<P2PTransferPayload>;
    p2pImportSelection?: (payload: P2PTransferPayload, options?: { appendIndexEntries?: boolean; startSync?: boolean; renameConflicts?: boolean; dedupeItems?: boolean }) => Promise<P2PImportSelectionResult>;
    p2pSendSelectionToNode?: (payload: { recipientNodeId: string; selection: { cardIds?: string[]; setIds?: string[]; includeLibrary?: boolean; includeSetMembers?: boolean }; appendIndexEntries?: boolean }) => Promise<P2PTransferJobRecord>;
    p2pListTransferJobs?: (payload?: { direction?: 'outbound' | 'inbound' }) => Promise<P2PTransferJobRecord[]>;
    p2pGetTransferJob?: (payload: { direction: 'outbound' | 'inbound'; manifestId: string }) => Promise<P2PTransferJobRecord | null>;
    p2pCancelTransferJob?: (payload: { direction: 'outbound' | 'inbound'; manifestId: string }) => Promise<any>;
    p2pRetryTransferJob?: (payload: { manifestId: string }) => Promise<P2PTransferJobRecord & { retryRequestedAt?: string }>;
    p2pSyncCardCoresFromIndex: (payload: { indexCoreName?: string; maxCores?: number }) => Promise<any>;

    persistenceRebuildCardLibraryIndex?: () => Promise<{ ok: boolean; indexed: number; totalBlocks: number; error?: string }>;
    nexusGetSettings?: () => Promise<{ globalRenderCap: number; globalPageSize: number }>;
    nexusSaveSettings?: (settings: { globalRenderCap?: number; globalPageSize?: number }) => Promise<{ globalRenderCap: number; globalPageSize: number }>;
	    cardLibraryBackendStatus?: () => Promise<CardLibraryBackendStatus>;
	    cardLibraryMasterLedgerImport?: (payload: CardLibraryMasterImportPayload) => Promise<CardLibraryMasterImportReport>;
	    cardLibraryOpenSourcePath?: (payload: { path?: string; uri?: string }) => Promise<{ ok: boolean; mode: 'path' | 'url'; target: string }>;
	    cardLibraryLocalOverlayPlan?: (payload: CardLibraryBatchOverlayPlanPayload) => Promise<any>;
	    cardLibraryLocalOverlaySave?: (payload: CardLibraryLocalOverlayPayload) => Promise<{ ok: boolean; record: any }>;
	    cardLibraryOpsSnapshot?: () => Promise<CardLibraryOpsSnapshot>;
	    cardLibraryPromoteMasterCard?: (payload: CardLibraryPromotionPayload) => Promise<{ ok: boolean; record: any }>;
	    cardLibrarySearch?: (payload: CardLibrarySearchPayload) => Promise<CardLibrarySearchResult>;
	    cardLibraryOverwindGet?: (payload: { cardId: string }) => Promise<any>;
	    cardLibraryOverwindHistory?: (payload: { cardId: string }) => Promise<any>;
	    cardLibraryOverwindComments?: (payload: { cardId: string }) => Promise<any>;
	    cardLibraryOverwindLineage?: (payload: { cardId: string }) => Promise<any>;
	    atlasOverwindStatus?: () => Promise<any>;
	    atlasOverwindRebuild?: () => Promise<any>;
	    atlasOverwindSync?: () => Promise<any>;
    nexusIndexPage?: (payload: { coreName?: string; cursor?: number; limit?: number; direction?: 'reverse' | 'forward'; search?: string; sortBy?: string; filterTypes?: string[]; contentProfile?: 'all' | 'complete' }) => Promise<{ items: any[]; nextCursor: number; hasMore: boolean; totalLength: number; searchBackend?: CardLibrarySearchBackend; cacheState?: CardLibraryCacheState; fallbackReason?: string; latencyMs?: number }>;
    nexusCardLatestBatch?: (payload: { entries: Array<{ cardId: string; coreName?: string }> }) => Promise<{ recordsById: Record<string, any> }>;
    nexusSearchStart?: (payload: { query: string; coreName?: string; limit?: number }) => Promise<{ jobId: string }>;
    nexusSearchCancel?: (payload: { jobId: string }) => Promise<{ ok: true }>;
    onNexusSearchUpdate?: (callback: (data: any) => void) => () => void;
    readFileAsBase64?: (filePath: string) => Promise<{ base64: string; mimeType?: string; path?: string; missing?: boolean; errorCode?: string } | string>;
    overwatchListFlows?: () => Promise<OverwatchListFlowsResult>;
    overwatchGetFlow?: (params: { id: string }) => Promise<OverwatchGetFlowResult>;
    overwatchBoardStatus?: (params?: { projectId?: string }) => Promise<OverwatchBoardStatus>;
    overwatchAppendBoardEvent?: (payload: OverwatchBoardEventInput) => Promise<OverwatchBoardWritebackResult>;
    onChatStream?: (
        listener: (payload: { provider: 'gemini' | 'openai' | 'llama'; delta: string; done?: boolean }) => void,
    ) => void;
    bootRendererReady?: () => void;
    overcardGetStartupStatus?: () => Promise<import('./overcard/canonicalAdapter').DevProtoOvercardStartupStatus>;
    overcardGetOpaqueRendererCredential?: () => Promise<string | null>;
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
        workflow?: GenerationWorkflow;
        templateId?: string;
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
    pipelineStart?: (filePath: string, executionContext?: unknown) => Promise<any>;
    pipelineStartWithContent?: (fileName: string, content: string, executionContext?: unknown) => Promise<any>;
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
    formationGetState?: () => Promise<any>;
    formationPutState?: (state: unknown) => Promise<any>;
    formationGetCapabilities?: () => Promise<any>;
    formationListExecutionEvents?: (limit?: number) => Promise<any[]>;

    // Skill Card Forge
    skillCardForgeGetSettings?: () => Promise<{ sourceUrl: string; examplesPerSkill: number }>;
    skillCardForgeSaveSettings?: (settings: { sourceUrl: string; examplesPerSkill: number }) => Promise<{ sourceUrl: string; examplesPerSkill: number }>;
    skillCardForgeGetSnapshot?: () => Promise<{
        stage: SkillCardForgeStage;
        progress: number;
        activeRun?: SkillCardForgeRunSummary;
        message: string;
        busy: boolean;
        source: { configured: boolean; ok: boolean; sourceUrl?: string; appId?: string; name?: string; version?: string; generatedAt?: string; error?: string };
    }>;
    skillCardForgeListClusters?: (params?: { q?: string; action?: string; limit?: number }) => Promise<{
        query?: string;
        summary?: string;
        clusters: SkillCardForgeCluster[];
        examples: SkillCardForgeExample[];
        counts?: Record<string, number>;
        action_counts?: Array<{ ask_action?: string; clusters?: number; turns?: number; cards?: number }>;
        source: { configured: boolean; ok: boolean; sourceUrl?: string; name?: string; generatedAt?: string; error?: string };
    }>;
    skillCardForgeStart?: (params?: { clusterIds?: string[]; mode?: 'selected' | 'top' | 'all'; limit?: number; q?: string; action?: string; examplesPerSkill?: number }) => Promise<{ run: SkillCardForgeRun; outputPath: string }>;
    skillCardForgeListRuns?: () => Promise<SkillCardForgeRunSummary[]>;
    skillCardForgeImportArtifacts?: (params?: { runPath?: string; manifestPath?: string }) => Promise<{ run: SkillCardForgeRun; media: SkillCardForgeMediaIndex; runPath: string; mediaIndexPath: string }>;
    skillCardForgeGetRun?: (runId: string) => Promise<{ run: SkillCardForgeRun; media?: SkillCardForgeMediaIndex; outputPath: string }>;
    skillCardForgeApprove?: (params: { runId: string; cardIds?: string[] }) => Promise<SkillCardForgeRun>;
    skillCardForgePublish?: (runId: string) => Promise<SkillCardForgeRun>;
    skillCardForgeOpenOutput?: (runId: string) => Promise<{ ok: boolean; outputPath: string }>;
    onSkillCardForgeUpdate?: (listener: (event: { type: string; at: string; stage: SkillCardForgeStage; progress: number; message: string; busy: boolean; runId?: string }) => void) => () => void;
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
