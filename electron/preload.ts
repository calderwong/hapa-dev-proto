import { contextBridge, ipcRenderer } from 'electron';

console.log('Preload script is running!');

contextBridge.exposeInMainWorld('electronAPI', {
    getSettings: () => ipcRenderer.invoke('get-settings'),
    saveSettings: (settings: any) => ipcRenderer.invoke('save-settings', settings),
    listGeminiModels: () => ipcRenderer.invoke('list-gemini-models'),
    listOpenAIModels: () => ipcRenderer.invoke('list-openai-models'),
    listAimlApiModels: () => ipcRenderer.invoke('list-aimlapi-models'),
    listLlamaModels: () => ipcRenderer.invoke('list-llama-models'),
    chatWithAimlApi: (data: { message: string; history: any[]; model?: string; attachments?: { mimeType: string; data: string }[] }) =>
        ipcRenderer.invoke('chat-with-aimlapi', data),
    chatWithGemini: (data: { message: string; history: any[]; model?: string; attachments?: { mimeType: string; data: string }[] }) =>
        ipcRenderer.invoke('chat-with-gemini', data),
    chatWithOpenAI: (data: { message: string; history: any[]; model?: string; attachments?: { mimeType: string; data: string }[] }) =>
        ipcRenderer.invoke('chat-with-openai', data),
    chatWithLlama: (data: { message: string; history: any[]; model?: string; attachments?: { mimeType: string; data: string }[] }) =>
        ipcRenderer.invoke('chat-with-llama', data),
    getLlamaSettings: () => ipcRenderer.invoke('get-llama-settings'),
    saveLlamaSettings: (settings: any) => ipcRenderer.invoke('save-llama-settings', settings),
    getLlamaStatus: () => ipcRenderer.invoke('get-llama-status'),
    startLlamaServer: () => ipcRenderer.invoke('start-llama-server'),
    stopLlamaServer: () => ipcRenderer.invoke('stop-llama-server'),
    listLlamaLocalModels: () => ipcRenderer.invoke('list-llama-local-models'),
    hfSearchGGUFModels: (params: { query: string }) =>
        ipcRenderer.invoke('hf-search-gguf-models', params),
    deleteLlamaModel: (params: { path: string }) => ipcRenderer.invoke('delete-llama-model', params),
    downloadLlamaModel: (params: { url: string; fileName?: string }) =>
        ipcRenderer.invoke('download-llama-model', params),
    // Local Vision
    getLocalVisionSettings: () => ipcRenderer.invoke('get-local-vision-settings'),
    saveLocalVisionSettings: (settings: any) => ipcRenderer.invoke('save-local-vision-settings', settings),
    getLocalVisionStatus: () => ipcRenderer.invoke('get-local-vision-status'),
    startLocalVision: () => ipcRenderer.invoke('start-local-vision'),
    stopLocalVision: () => ipcRenderer.invoke('stop-local-vision'),
    listVisionModels: () => ipcRenderer.invoke('list-vision-models'),
    downloadVisionModel: (params: { repo_id: string }) => ipcRenderer.invoke('download-vision-model', params),
    generateLocalImage: (params: any) => ipcRenderer.invoke('generate-local-image', params),
    // End Local Vision
    geminiListRequests: () => ipcRenderer.invoke('gemini-list-requests'),
    geminiSaveRequest: (entry: any) => ipcRenderer.invoke('gemini-save-request', entry),
    getAdminSettings: () => ipcRenderer.invoke('get-admin-settings'),
    saveAdminSettings: (settings: any) => ipcRenderer.invoke('save-admin-settings', settings),
    onChatStream: (listener: (payload: any) => void) => {
        ipcRenderer.on('chat-stream', (_event, payload) => listener(payload));
    },
    bootRendererReady: () => ipcRenderer.send('boot:renderer-ready'),
    hapaBootVideosList: () => ipcRenderer.invoke('hapa-boot-videos:list'),
    hapaBootVideosOpenFolder: () => ipcRenderer.invoke('hapa-boot-videos:open-folder'),
    hapaBootVideosAdd: (payload: {
        sourcePath?: string;
        fileName?: string;
        bytesBase64?: string;
        card?: any;
    }) => ipcRenderer.invoke('hapa-boot-videos:add', payload || {}),
    hapaBootVideosRemove: (payload: { path?: string; name?: string }) =>
        ipcRenderer.invoke('hapa-boot-videos:remove', payload || {}),
    openaiStartAudioSession: () => ipcRenderer.invoke('openai-audio-start-session'),
    openaiAppendAudioChunk: (params: { sessionId: string; base64: string; mimeType: string }) =>
        ipcRenderer.invoke('openai-audio-append-chunk', params),
    openaiStopAudioSession: (params: { sessionId: string }) =>
        ipcRenderer.invoke('openai-audio-stop-session', params),
    onAudioTranscriptStream: (listener: (payload: any) => void) => {
        ipcRenderer.on('audio-transcript-stream', (_event, payload) => listener(payload));
    },
    revidEstimateCredits: (params: { creationParams: any }) =>
        ipcRenderer.invoke('revid-estimate-credits', params),
    revidRender: (params: any) =>
        ipcRenderer.invoke('revid-render', params),
    revidGetStatus: (params: { pid: string }) =>
        ipcRenderer.invoke('revid-get-status', params),
    revidListProjects: (params: { limit?: number }) =>
        ipcRenderer.invoke('revid-list-projects', params),
    revidSearchMedia: (params: { search?: string; mediaType?: string; topK?: number }) =>
        ipcRenderer.invoke('revid-search-media', params),
    revidDownloadMedia: (params: { mediaUrl: string; id: string; type?: string; fileType?: string }) =>
        ipcRenderer.invoke('revid-download-media', params),
    wormholeIngestContent: (params: any) =>
        ipcRenderer.invoke('wormhole-ingest-content', params),
    wormholeRunTranscription: (params: any) =>
        ipcRenderer.invoke('wormhole-run-transcription', params),
    wormholeRunSummarization: (params: any) =>
        ipcRenderer.invoke('wormhole-run-summarization', params),
    wormholeRunKeyTerms: (params: any) =>
        ipcRenderer.invoke('wormhole-run-keyterms', params),
    wormholeRunWikiUpdate: (params: any) =>
        ipcRenderer.invoke('wormhole-run-wiki-update', params),
    wormholeGetStatus: (params: any) =>
        ipcRenderer.invoke('wormhole-get-status', params),
    wormholeGetDerivedArtifacts: (params: { cardId: string }) =>
        ipcRenderer.invoke('wormhole-get-derived-artifacts', params),
    wormholeGetCardText: (params: { cardId: string }) =>
        ipcRenderer.invoke('wormhole-get-card-text', params),
    wormholeGetWikiIndex: () => ipcRenderer.invoke('wormhole-get-wiki-index'),
    readFileAsBase64: (filePath: string) => ipcRenderer.invoke('read-file-as-base64', filePath),
    overwatchListFlows: () => ipcRenderer.invoke('overwatch:list-flows'),
    overwatchGetFlow: (params: { id: string }) => ipcRenderer.invoke('overwatch:get-flow', params),
    // Scroll attachment handlers
    attachCardScroll: (params: { cardId: string; scrollCardId: string; label?: string; includeInSummarization?: boolean; includeInKeyTerms?: boolean; includeInWikiUpdate?: boolean }) =>
        ipcRenderer.invoke('attach-card-scroll', params),
    detachCardScroll: (params: { cardId: string; scrollCardId: string }) =>
        ipcRenderer.invoke('detach-card-scroll', params),
    getTextCardsForScroll: () => ipcRenderer.invoke('get-text-cards-for-scroll'),
    p2pCreateCore: (name: string) => ipcRenderer.invoke('p2p-create-core', name),
    p2pAppend: (data: { name: string; data: string }) => ipcRenderer.invoke('p2p-append', data),
    p2pRead: (name: string, options?: any) => ipcRenderer.invoke('p2p-read', name, options),
    p2pGetLength: (name: string) => ipcRenderer.invoke('p2p-get-length', name),
    p2pSyncCoreByKey: (payload: { name: string; keyHex: string }) => ipcRenderer.invoke('p2p-sync-core-by-key', payload),
    p2pStopSyncCore: (payload: { name: string }) => ipcRenderer.invoke('p2p-stop-sync-core', payload),
    p2pCoreStatus: (payload: { name: string }) => ipcRenderer.invoke('p2p-core-status', payload),
    p2pSyncCardCoresFromIndex: (payload: { indexCoreName?: string; maxCores?: number }) => ipcRenderer.invoke('p2p-sync-card-cores-from-index', payload),

    // Nexus (Phase 2)
    nexusGetSettings: () => ipcRenderer.invoke('nexus:get-settings'),
    nexusSaveSettings: (settings: any) => ipcRenderer.invoke('nexus:save-settings', settings),
    nexusIndexPage: (payload: any) => ipcRenderer.invoke('nexus:index-page', payload),
    nexusCardLatestBatch: (payload: any) => ipcRenderer.invoke('nexus:card-latest-batch', payload),
    nexusSearchStart: (payload: any) => ipcRenderer.invoke('nexus:search-start', payload),
    nexusSearchCancel: (payload: any) => ipcRenderer.invoke('nexus:search-cancel', payload),
    onNexusSearchUpdate: (callback: (data: any) => void) => {
        const listener = (_event: any, data: any) => callback(data);
        ipcRenderer.on('nexus:search-update', listener);
        return () => ipcRenderer.removeListener('nexus:search-update', listener);
    },

    toggleDevTools: () => ipcRenderer.invoke('toggle-dev-tools'),
    getProfile: () => ipcRenderer.invoke('get-profile'),
    saveProfile: (profile: any) => ipcRenderer.invoke('save-profile', profile),
    saveProfileImage: (params: any) => ipcRenderer.invoke('save-profile-image', params),
    getSystemStats: () => ipcRenderer.invoke('get-system-stats'),
    getDiagnosticsSnapshot: () => ipcRenderer.invoke('diagnostics:get-snapshot'),
    hapaMasterSnapshot: () => ipcRenderer.invoke('hapa-master:snapshot'),
    hapaMasterSpawnSubApp: (payload: { id: string; test?: boolean }) => ipcRenderer.invoke('hapa-master:spawn-sub-app', payload),
    hapaMasterOpenUrl: (payload: { id?: string; url?: string }) => ipcRenderer.invoke('hapa-master:open-url', payload),
    hapaMasterControlNode: (payload: { id: string; action: 'start' | 'stop' | 'restart' }) =>
        ipcRenderer.invoke('hapa-master:control-node', payload),
    atlasGetStats: () => ipcRenderer.invoke('atlas:get-stats'),
    atlasSearch: (payload: any) => ipcRenderer.invoke('atlas:search', payload),
    atlasHeal: (payload: any) => ipcRenderer.invoke('atlas:heal', payload),
    atlasGetOrphans: (payload: any) => ipcRenderer.invoke('atlas:get-orphans', payload),
    atlasQuery: (payload: any) => ipcRenderer.invoke('atlas:query', payload),
    atlasAppendContextAttribute: (payload: any) => ipcRenderer.invoke('atlas:append-context-attribute', payload),
    atlasGetContextAttributes: (payload: any) => ipcRenderer.invoke('atlas:get-context-attributes', payload),
    atlasUpsertAssetAnalysis: (payload: any) => ipcRenderer.invoke('atlas:upsert-asset-analysis', payload),
    atlasGetAssetAnalysis: (payload: any) => ipcRenderer.invoke('atlas:get-asset-analysis', payload),
    atlasGetAnalysisQueue: (payload: any) => ipcRenderer.invoke('atlas:get-analysis-queue', payload),
    atlasAnalyzeAssets: (payload: any) => ipcRenderer.invoke('atlas:analyze-assets', payload),
    // Video generation with Veo models
    // Supports: text-to-video, image-to-video (start frame), interpolation (start+end frame)
    generateVideoWithGemini: (data: {
        prompt: string;
        model?: string;
        // Start frame
        imageBase64?: string;
        imageMimeType?: string;
        // End frame for interpolation
        lastFrameBase64?: string;
        lastFrameMimeType?: string;
        // Video parameters
        aspectRatio?: '16:9' | '9:16';
        resolution?: '720p' | '1080p';
        durationSeconds?: '4' | '5' | '6' | '8';
        negativePrompt?: string;
        personGeneration?: 'allow_all' | 'allow_adult' | 'dont_allow';
        loopMode?: boolean;
    }) => ipcRenderer.invoke('generate-video-with-gemini', data),
    onVideoGenerationProgress: (listener: (payload: any) => void) => {
        ipcRenderer.on('video-generation-progress', (_event, payload) => listener(payload));
    },
    // Video extraction utilities
    extractVideoFrame: (data: { videoPath: string; frameType: 'first' | 'last' }) =>
        ipcRenderer.invoke('extract-video-frame', data),
    extractVideoAudio: (data: { videoPath: string }) =>
        ipcRenderer.invoke('extract-video-audio', data),
    // Image generation for cards (supports series continuation)
    generateImageForCard: (data: {
        cardContext: {
            name: string;
            mediaKind?: string;
            text?: string;
            tags?: string[];
            messageContent?: string;
            image?: string;
            mimeType?: string;
        };
        seriesContext?: {
            imageNumber: number;
            previousPrompt?: string;
            previousImagePath?: string;
        };
        provider?: 'hapa-ltx' | 'openai-image' | 'gemini' | 'local-vision' | 'hapa-media';
    }) => ipcRenderer.invoke('generate-image-for-card', data),

    // Create looping video from an image
    createLoopVideoForImage: (data: {
        parentCardId: string;
        imageId: string;
        imagePath: string;
        originalPrompt: string;
        cardName: string;
        imageOrder: number;
        provider?: 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';
    }) => ipcRenderer.invoke('create-loop-video-for-image', data),

    // Listen for loop video generation progress
    onLoopVideoProgress: (listener: (payload: any) => void) => {
        ipcRenderer.on('loop-video-progress', (_event, payload) => listener(payload));
    },

    // Hell Week Pipeline
    pipelineStart: (filePath: string) => ipcRenderer.invoke('pipeline:start', filePath),
    pipelineStartWithContent: (fileName: string, content: string) =>
        ipcRenderer.invoke('pipeline:start-with-content', { fileName, content }),
    pipelineAdvance: () => ipcRenderer.invoke('pipeline:advance'),
    onPipelineUpdate: (listener: (state: any) => void) => {
        ipcRenderer.on('pipeline:update', (_event, state) => listener(state));
    },
    // Pipeline Settings
    getPipelineSettings: () => ipcRenderer.invoke('pipeline:get-settings'),
    savePipelineSettings: (settings: any) => ipcRenderer.invoke('pipeline:save-settings', settings),
    setThorModel: (model: 'fast-llm' | 'smart-llm') => ipcRenderer.invoke('pipeline:set-thor-model', model),
    // Skip/Retry for failed images
    pipelineSkipMedia: () => ipcRenderer.invoke('pipeline:skip-media'),
    pipelineSkipFailed: () => ipcRenderer.invoke('pipeline:skip-failed'),
    pipelineRetryFailed: () => ipcRenderer.invoke('pipeline:retry-failed'),
    pipelineGetFailedCount: () => ipcRenderer.invoke('pipeline:get-failed-count'),
    // Recovery for orphaned cards
    pipelineRecoverCards: () => ipcRenderer.invoke('pipeline:recover-cards'),
    cardIngestQueueStatus: () => ipcRenderer.invoke('card-ingest-queue:status'),
    cardIngestQueuePreviewRecovery: (payload?: { reason?: string; prefix?: string }) =>
        ipcRenderer.invoke('card-ingest-queue:preview-recovery', payload || {}),
    cardIngestQueueStart: () => ipcRenderer.invoke('card-ingest-queue:start'),
    cardIngestQueueStop: () => ipcRenderer.invoke('card-ingest-queue:stop'),
    cardIngestQueueDrain: () => ipcRenderer.invoke('card-ingest-queue:drain'),
    cardImageQueueStatus: () => ipcRenderer.invoke('card-image-queue:status'),
    cardImageQueueStart: (payload?: {
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
        provider?: 'hapa-ltx' | 'openai-image' | 'gemini' | 'local-vision' | 'hapa-media';
        allowFallback?: boolean;
    }) => ipcRenderer.invoke('card-image-queue:start', payload || {}),
    cardImageQueueStop: () => ipcRenderer.invoke('card-image-queue:stop'),
    cardImageQueueDrain: (payload?: {
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
        provider?: 'hapa-ltx' | 'openai-image' | 'gemini' | 'local-vision' | 'hapa-media';
        allowFallback?: boolean;
    }) => ipcRenderer.invoke('card-image-queue:drain', payload || {}),
    cardImageQueueEnqueueMissing: (payload: {
        targetImagesPerCard?: number;
        provider?: 'hapa-ltx' | 'openai-image' | 'gemini' | 'local-vision' | 'hapa-media';
        allowFallback?: boolean;
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
        reason?: string;
        cardIds?: string[];
    }) => ipcRenderer.invoke('card-image-queue:enqueue-missing', payload),
    onCardImageQueueStatus: (listener: (payload: any) => void) => {
        const wrapped = (_event: any, payload: any) => listener(payload);
        ipcRenderer.on('card-image-queue:status', wrapped);
        return () => ipcRenderer.removeListener('card-image-queue:status', wrapped);
    },
    cardLoopQueueStatus: () => ipcRenderer.invoke('card-loop-queue:status'),
    cardLoopQueueStart: (payload?: {
        keepAlive?: boolean;
	        autoScan?: boolean;
	        scanIntervalMs?: number;
	        provider?: 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';
	        paidBlastProviders?: Array<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1'>;
	        providerCaps?: Partial<Record<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1', number>>;
	        providerConcurrency?: Partial<Record<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1', number>>;
	        allowFallback?: boolean;
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
    }) => ipcRenderer.invoke('card-loop-queue:start', payload || {}),
    cardLoopQueueStop: () => ipcRenderer.invoke('card-loop-queue:stop'),
	    cardLoopQueueDrain: (payload?: {
	        provider?: 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';
	        paidBlastProviders?: Array<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1'>;
	        providerCaps?: Partial<Record<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1', number>>;
	        providerConcurrency?: Partial<Record<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1', number>>;
	        allowFallback?: boolean;
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
    }) => ipcRenderer.invoke('card-loop-queue:drain', payload || {}),
	    cardLoopQueueEnqueueMissing: (payload: {
	        provider?: 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';
	        paidBlastProviders?: Array<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1'>;
	        providerCaps?: Partial<Record<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1', number>>;
	        providerConcurrency?: Partial<Record<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1', number>>;
	        allowFallback?: boolean;
        reason?: string;
        cardIds?: string[];
        maxAttempts?: number;
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
    }) => ipcRenderer.invoke('card-loop-queue:enqueue-missing', payload),
    cardLoopQueueAdd: (payload: {
        cardId: string;
        coreName?: string;
        parentCardId?: string;
        imageId?: string;
	        imagePath: string;
	        provider?: 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';
	        paidBlastProviders?: Array<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1'>;
	        providerCaps?: Partial<Record<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1', number>>;
	        providerConcurrency?: Partial<Record<'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1', number>>;
	        allowFallback?: boolean;
        paidBlast?: boolean;
        maxQueue?: boolean;
        maxConcurrency?: number;
        maxAttempts?: number;
        reason?: string;
        cardName?: string;
        originalPrompt?: string;
    }) => ipcRenderer.invoke('card-loop-queue:add', payload),
    cardLoopQueueUpdate: (payload: { taskId: string; patch: any }) =>
        ipcRenderer.invoke('card-loop-queue:update', payload),
    cardLoopQueueDelete: (payload: { taskId: string; reason?: string }) =>
        ipcRenderer.invoke('card-loop-queue:delete', payload),
    cardLoopQueueTelemetry: () => ipcRenderer.invoke('card-loop-queue:telemetry'),
    onCardLoopQueueStatus: (listener: (payload: any) => void) => {
        const wrapped = (_event: any, payload: any) => listener(payload);
        ipcRenderer.on('card-loop-queue:status', wrapped);
        return () => ipcRenderer.removeListener('card-loop-queue:status', wrapped);
    },
    // Repair Hell Week card parents
    repairHellWeekParents: () => ipcRenderer.invoke('repair-hell-week-parents'),

    // Card Sets
    cardSetsCreate: (cardSet: any) => ipcRenderer.invoke('card-sets:create', cardSet),
    cardSetsList: () => ipcRenderer.invoke('card-sets:list'),
    cardSetsGet: (setId: string) => ipcRenderer.invoke('card-sets:get', setId),
    cardSetsCreateMerged: (mergedSet: any) => ipcRenderer.invoke('card-sets:create-merged', mergedSet),
    cardSetsGetCardIds: (setId: string) => ipcRenderer.invoke('card-sets:get-card-ids', setId),

    // Vertex AI
    getVertexAISettings: () => ipcRenderer.invoke('get-vertex-ai-settings'),
    saveVertexAISettings: (settings: any) => ipcRenderer.invoke('save-vertex-ai-settings', settings),
    testVertexAIConnection: () => ipcRenderer.invoke('test-vertex-ai-connection'),
    getVertexAIModels: () => ipcRenderer.invoke('get-vertex-ai-models'),

    // Persistence Layer (SQLite Projection Engine)
    persistenceSearchCards: (query: any) => ipcRenderer.invoke('persistence:search-cards', query),
    persistenceGetRagContext: (query: any) => ipcRenderer.invoke('persistence:get-rag-context', query),
    persistenceGetNeighbors: (query: any) => ipcRenderer.invoke('persistence:get-neighbors', query),
    getPersistenceStats: () => ipcRenderer.invoke('persistence:get-stats'),
    persistenceRebuildCardLibraryIndex: () => ipcRenderer.invoke('persistence:rebuild-card-library-index'),

    // Thor's Hamma
    processThorUrl: (url: string, handCards: any[]) => ipcRenderer.invoke('thor:process-url', { url, handCards }),
    onThorUpdate: (callback: (data: { type: string; payload: any }) => void) => {
        const listener = (_event: any, data: { type: string; payload: any }) => callback(data);
        ipcRenderer.on('thor-update', listener);
        return () => ipcRenderer.removeListener('thor-update', listener);
    },

    // Media download/export
    saveMedia: (params: { mediaPath: string; suggestedFilename?: string; mediaType?: 'image' | 'video' }) =>
        ipcRenderer.invoke('save-media', params),
    exportMedia: (params: { mediaPath: string; fileName: string; mediaType?: 'image' | 'video' }) =>
        ipcRenderer.invoke('export-media', params),
    exportAllMedia: () =>
        ipcRenderer.invoke('export-all-media'),
    cardDelete: (params: { cardId: string; deleteAssets?: boolean }) =>
        ipcRenderer.invoke('card:delete', params),
    cardRatesLedger: (params?: { limit?: number; cardIds?: string[]; includeRecords?: boolean }) =>
        ipcRenderer.invoke('card-rates:ledger', params || {}),
    cardRatesSummary: (params?: { limit?: number; cardIds?: string[] }) =>
        ipcRenderer.invoke('card-rates:summary', params || {}),
    cardRatesAttachMissing: (params?: { limit?: number; dryRun?: boolean }) =>
        ipcRenderer.invoke('card-rates:attach-missing', params || {}),
    savePrototype: (data: { title: string; content: string }) =>
        ipcRenderer.invoke('save-prototype', data),
});

console.log('Electron API exposed successfully!', typeof window !== 'undefined' ? (window as any).electronAPI : 'window not defined');
