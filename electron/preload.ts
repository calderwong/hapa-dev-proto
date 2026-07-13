import { contextBridge, ipcRenderer } from 'electron';

console.log('Preload script is running!');

contextBridge.exposeInMainWorld('electronAPI', {
    getSettings: () => ipcRenderer.invoke('get-settings'),
    saveSettings: (settings: unknown) => ipcRenderer.invoke('save-settings', settings),
    listGeminiModels: () => ipcRenderer.invoke('list-gemini-models'),
    listOpenAIModels: () => ipcRenderer.invoke('list-openai-models'),
    listAimlApiModels: () => ipcRenderer.invoke('list-aimlapi-models'),
    listLlamaModels: () => ipcRenderer.invoke('list-llama-models'),
    chatWithAimlApi: (data: { message: string; history: unknown[]; model?: string; attachments?: { mimeType: string; data: string }[] }) =>
        ipcRenderer.invoke('chat-with-aimlapi', data),
    chatWithGemini: (data: { message: string; history: unknown[]; model?: string; attachments?: { mimeType: string; data: string }[] }) =>
        ipcRenderer.invoke('chat-with-gemini', data),
    chatWithOpenAI: (data: { message: string; history: unknown[]; model?: string; attachments?: { mimeType: string; data: string }[] }) =>
        ipcRenderer.invoke('chat-with-openai', data),
    chatWithLlama: (data: { message: string; history: unknown[]; model?: string; attachments?: { mimeType: string; data: string }[] }) =>
        ipcRenderer.invoke('chat-with-llama', data),
    hermesListProfiles: () => ipcRenderer.invoke('hermes:list-profiles'),
    hermesStatus: () => ipcRenderer.invoke('hermes:status'),
    hermesBootContext: () => ipcRenderer.invoke('hermes:boot-context'),
    hermesChat: (data: unknown) => ipcRenderer.invoke('hermes:chat', data),
    getLlamaSettings: () => ipcRenderer.invoke('get-llama-settings'),
    saveLlamaSettings: (settings: unknown) => ipcRenderer.invoke('save-llama-settings', settings),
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
    saveLocalVisionSettings: (settings: unknown) => ipcRenderer.invoke('save-local-vision-settings', settings),
    getLocalVisionStatus: () => ipcRenderer.invoke('get-local-vision-status'),
    startLocalVision: () => ipcRenderer.invoke('start-local-vision'),
    stopLocalVision: () => ipcRenderer.invoke('stop-local-vision'),
    listVisionModels: () => ipcRenderer.invoke('list-vision-models'),
    downloadVisionModel: (params: { repo_id: string }) => ipcRenderer.invoke('download-vision-model', params),
    generateLocalImage: (params: unknown) => ipcRenderer.invoke('generate-local-image', params),
    // End Local Vision
    geminiListRequests: () => ipcRenderer.invoke('gemini-list-requests'),
    geminiSaveRequest: (entry: unknown) => ipcRenderer.invoke('gemini-save-request', entry),
    getAdminSettings: () => ipcRenderer.invoke('get-admin-settings'),
    saveAdminSettings: (settings: unknown) => ipcRenderer.invoke('save-admin-settings', settings),
    getGenerationTemplateSettings: () => ipcRenderer.invoke('generation-templates:get'),
    saveGenerationTemplateSettings: (settings: unknown) => ipcRenderer.invoke('generation-templates:save', settings),
    onChatStream: (listener: (payload: unknown) => void) => {
        ipcRenderer.on('chat-stream', (_event, payload) => listener(payload));
    },
    bootRendererReady: () => ipcRenderer.send('boot:renderer-ready'),
    overcardGetStartupStatus: () => ipcRenderer.invoke('overcard:get-startup-status'),
    overcardGetOpaqueRendererCredential: () => ipcRenderer.invoke('overcard:get-opaque-renderer-credential'),
    hapaBootVideosList: () => ipcRenderer.invoke('hapa-boot-videos:list'),
    hapaBootVideosOpenFolder: () => ipcRenderer.invoke('hapa-boot-videos:open-folder'),
    hapaBootVideosAdd: (payload: {
        sourcePath?: string;
        fileName?: string;
        bytesBase64?: string;
        card?: unknown;
    }) => ipcRenderer.invoke('hapa-boot-videos:add', payload || {}),
    hapaBootVideosRemove: (payload: { path?: string; name?: string }) =>
        ipcRenderer.invoke('hapa-boot-videos:remove', payload || {}),
    openaiStartAudioSession: () => ipcRenderer.invoke('openai-audio-start-session'),
    openaiAppendAudioChunk: (params: { sessionId: string; base64: string; mimeType: string }) =>
        ipcRenderer.invoke('openai-audio-append-chunk', params),
    openaiStopAudioSession: (params: { sessionId: string }) =>
        ipcRenderer.invoke('openai-audio-stop-session', params),
    onAudioTranscriptStream: (listener: (payload: unknown) => void) => {
        ipcRenderer.on('audio-transcript-stream', (_event, payload) => listener(payload));
    },
    revidEstimateCredits: (params: { creationParams: unknown }) =>
        ipcRenderer.invoke('revid-estimate-credits', params),
    revidRender: (params: unknown) =>
        ipcRenderer.invoke('revid-render', params),
    revidGetStatus: (params: { pid: string }) =>
        ipcRenderer.invoke('revid-get-status', params),
    revidListProjects: (params: { limit?: number }) =>
        ipcRenderer.invoke('revid-list-projects', params),
    revidSearchMedia: (params: { search?: string; mediaType?: string; topK?: number }) =>
        ipcRenderer.invoke('revid-search-media', params),
    revidDownloadMedia: (params: { mediaUrl: string; id: string; type?: string; fileType?: string }) =>
        ipcRenderer.invoke('revid-download-media', params),
    wormholeIngestContent: (params: unknown) =>
        ipcRenderer.invoke('wormhole-ingest-content', params),
    wormholeRunTranscription: (params: unknown) =>
        ipcRenderer.invoke('wormhole-run-transcription', params),
    wormholeRunSummarization: (params: unknown) =>
        ipcRenderer.invoke('wormhole-run-summarization', params),
    wormholeRunKeyTerms: (params: unknown) =>
        ipcRenderer.invoke('wormhole-run-keyterms', params),
    wormholeRunWikiUpdate: (params: unknown) =>
        ipcRenderer.invoke('wormhole-run-wiki-update', params),
    wormholeGetStatus: (params: unknown) =>
        ipcRenderer.invoke('wormhole-get-status', params),
    wormholeGetDerivedArtifacts: (params: { cardId: string }) =>
        ipcRenderer.invoke('wormhole-get-derived-artifacts', params),
    wormholeGetCardText: (params: { cardId: string }) =>
        ipcRenderer.invoke('wormhole-get-card-text', params),
    wormholeGetWikiIndex: () => ipcRenderer.invoke('wormhole-get-wiki-index'),
    readFileAsBase64: (filePath: string) => ipcRenderer.invoke('read-file-as-base64', filePath),
    overwatchListFlows: () => ipcRenderer.invoke('overwatch:list-flows'),
    overwatchGetFlow: (params: { id: string }) => ipcRenderer.invoke('overwatch:get-flow', params),
    overwatchBoardStatus: (params?: { projectId?: string }) => ipcRenderer.invoke('overwatch:board-status', params || {}),
    overwatchAppendBoardEvent: (payload: unknown) => ipcRenderer.invoke('overwatch:append-board-event', payload || {}),
    phoneBridgeStart: (params?: { session?: string }) => ipcRenderer.invoke('phone-bridge:start', params || {}),
    phoneBridgeInfo: (params?: { session?: string }) => ipcRenderer.invoke('phone-bridge:info', params || {}),
    phoneBridgeStop: () => ipcRenderer.invoke('phone-bridge:stop'),
    // Scroll attachment handlers
    attachCardScroll: (params: { cardId: string; scrollCardId: string; label?: string; includeInSummarization?: boolean; includeInKeyTerms?: boolean; includeInWikiUpdate?: boolean }) =>
        ipcRenderer.invoke('attach-card-scroll', params),
    detachCardScroll: (params: { cardId: string; scrollCardId: string }) =>
        ipcRenderer.invoke('detach-card-scroll', params),
    getTextCardsForScroll: () => ipcRenderer.invoke('get-text-cards-for-scroll'),
    p2pCreateCore: (name: string) => ipcRenderer.invoke('p2p-create-core', name),
    p2pAppend: (data: { name: string; data: string }) => ipcRenderer.invoke('p2p-append', data),
    p2pRead: (name: string, options?: unknown) => ipcRenderer.invoke('p2p-read', name, options),
    p2pGetLength: (name: string) => ipcRenderer.invoke('p2p-get-length', name),
    p2pOpenCoreByKey: (payload: { name: string; keyHex?: string; key?: string; joinDiscovery?: boolean }) =>
        ipcRenderer.invoke('p2p-open-core-by-key', payload),
    p2pOpenCoreByDiscoveryKey: (payload: { discoveryKeyHex?: string; discoveryKey?: string; label?: string }) =>
        ipcRenderer.invoke('p2p-open-core-by-discovery-key', payload),
    p2pSyncCoreByKey: (payload: { name: string; keyHex: string }) => ipcRenderer.invoke('p2p-sync-core-by-key', payload),
    p2pStartSyncCoreByKey: (payload: { name: string; keyHex?: string; key?: string }) =>
        ipcRenderer.invoke('p2p-start-sync-core-by-key', payload),
    p2pStopSyncCore: (payload: { name: string }) => ipcRenderer.invoke('p2p-stop-sync-core', payload),
    p2pCoreStatus: (payload: { name: string }) => ipcRenderer.invoke('p2p-core-status', payload),
    p2pListCores: () => ipcRenderer.invoke('p2p-list-cores'),
    p2pGetCoreStatus: (name: string) => ipcRenderer.invoke('p2p-get-core-status', name),
    p2pGetStats: () => ipcRenderer.invoke('p2p-get-stats'),
    p2pGetObservability: (payload?: { sinceSequence?: number }) => ipcRenderer.invoke('p2p-get-observability', payload || {}),
    onP2PEvent: (callback: (data: unknown) => void) => {
        const listener = (_event: unknown, data: unknown) => callback(data);
        ipcRenderer.on('p2p:event', listener);
        return () => ipcRenderer.removeListener('p2p:event', listener);
    },
    p2pGetConfig: () => ipcRenderer.invoke('p2p-get-config'),
    p2pGetNodeDirectory: () => ipcRenderer.invoke('p2p-get-node-directory'),
    p2pSetNodeTrust: (payload: { nodeId: string; trust: 'trusted' | 'unknown' | 'blocked' }) =>
        ipcRenderer.invoke('p2p-set-node-trust', payload),
    p2pExportSelection: (payload: unknown) => ipcRenderer.invoke('p2p-export-selection', payload),
    p2pImportSelection: (payload: unknown, options?: unknown) => ipcRenderer.invoke('p2p-import-selection', payload, options),
    p2pSendSelectionToNode: (payload: unknown) => ipcRenderer.invoke('p2p-send-selection-to-node', payload),
    p2pListTransferJobs: (payload?: { direction?: 'outbound' | 'inbound' }) => ipcRenderer.invoke('p2p-list-transfer-jobs', payload || {}),
    p2pGetTransferJob: (payload: { direction: 'outbound' | 'inbound'; manifestId: string }) => ipcRenderer.invoke('p2p-get-transfer-job', payload),
    p2pCancelTransferJob: (payload: { direction: 'outbound' | 'inbound'; manifestId: string }) => ipcRenderer.invoke('p2p-cancel-transfer-job', payload),
    p2pRetryTransferJob: (payload: { manifestId: string }) => ipcRenderer.invoke('p2p-retry-transfer-job', payload),
    p2pSyncCardCoresFromIndex: (payload: { indexCoreName?: string; maxCores?: number }) => ipcRenderer.invoke('p2p-sync-card-cores-from-index', payload),

    // Nexus (Phase 2)
    nexusGetSettings: () => ipcRenderer.invoke('nexus:get-settings'),
    nexusSaveSettings: (settings: unknown) => ipcRenderer.invoke('nexus:save-settings', settings),
    cardLibraryBackendStatus: () => ipcRenderer.invoke('card-library:backend-status'),
    cardLibraryMasterLedgerImport: (payload: unknown) => ipcRenderer.invoke('card-library:master-ledger-import', payload),
    cardLibraryOpenSourcePath: (payload: { path?: string; uri?: string }) => ipcRenderer.invoke('card-library:open-source-path', payload),
    cardLibraryLocalOverlayPlan: (payload: unknown) => ipcRenderer.invoke('card-library:local-overlay-plan', payload),
    cardLibraryLocalOverlaySave: (payload: unknown) => ipcRenderer.invoke('card-library:local-overlay-save', payload),
    cardLibraryOpsSnapshot: () => ipcRenderer.invoke('card-library:ops-snapshot'),
    cardLibraryPromoteMasterCard: (payload: unknown) => ipcRenderer.invoke('card-library:promote-master-card', payload),
    cardLibrarySearch: (payload: unknown) => ipcRenderer.invoke('card-library:search', payload),
    cardLibraryOverwindGet: (payload: unknown) => ipcRenderer.invoke('card-library:overwind-get', payload),
    cardLibraryOverwindHistory: (payload: unknown) => ipcRenderer.invoke('card-library:overwind-history', payload),
    cardLibraryOverwindComments: (payload: unknown) => ipcRenderer.invoke('card-library:overwind-comments', payload),
    cardLibraryOverwindLineage: (payload: unknown) => ipcRenderer.invoke('card-library:overwind-lineage', payload),
    nexusIndexPage: (payload: unknown) => ipcRenderer.invoke('nexus:index-page', payload),
    nexusCardLatestBatch: (payload: unknown) => ipcRenderer.invoke('nexus:card-latest-batch', payload),
    nexusSearchStart: (payload: unknown) => ipcRenderer.invoke('nexus:search-start', payload),
    nexusSearchCancel: (payload: unknown) => ipcRenderer.invoke('nexus:search-cancel', payload),
    onNexusSearchUpdate: (callback: (data: unknown) => void) => {
        const listener = (_event: unknown, data: unknown) => callback(data);
        ipcRenderer.on('nexus:search-update', listener);
        return () => ipcRenderer.removeListener('nexus:search-update', listener);
    },

    toggleDevTools: () => ipcRenderer.invoke('toggle-dev-tools'),
    getProfile: () => ipcRenderer.invoke('get-profile'),
    saveProfile: (profile: unknown) => ipcRenderer.invoke('save-profile', profile),
    saveProfileImage: (params: unknown) => ipcRenderer.invoke('save-profile-image', params),
    getSystemStats: () => ipcRenderer.invoke('get-system-stats'),
    getDiagnosticsSnapshot: () => ipcRenderer.invoke('diagnostics:get-snapshot'),
    hapaMasterSnapshot: () => ipcRenderer.invoke('hapa-master:snapshot'),
    hapaMasterNodeStatus: (payload: { id: string }) => ipcRenderer.invoke('hapa-master:node-status', payload),
    hapaMasterSpawnSubApp: (payload: { id: string; test?: boolean }) => ipcRenderer.invoke('hapa-master:spawn-sub-app', payload),
    hapaMasterOpenUrl: (payload: { id?: string; url?: string }) => ipcRenderer.invoke('hapa-master:open-url', payload),
    hapaMasterControlNode: (payload: { id: string; action: 'start' | 'stop' | 'restart' }) =>
        ipcRenderer.invoke('hapa-master:control-node', payload),
    atlasGetStats: () => ipcRenderer.invoke('atlas:get-stats'),
    atlasSearch: (payload: unknown) => ipcRenderer.invoke('atlas:search', payload),
    atlasOverwindStatus: () => ipcRenderer.invoke('atlas:overwind-status'),
    atlasOverwindRebuild: () => ipcRenderer.invoke('atlas:overwind-rebuild'),
    atlasOverwindSync: () => ipcRenderer.invoke('atlas:overwind-sync'),
    atlasHeal: (payload: unknown) => ipcRenderer.invoke('atlas:heal', payload),
    atlasGetOrphans: (payload: unknown) => ipcRenderer.invoke('atlas:get-orphans', payload),
    atlasQuery: (payload: unknown) => ipcRenderer.invoke('atlas:query', payload),
    atlasAppendContextAttribute: (payload: unknown) => ipcRenderer.invoke('atlas:append-context-attribute', payload),
    atlasGetContextAttributes: (payload: unknown) => ipcRenderer.invoke('atlas:get-context-attributes', payload),
    atlasUpsertAssetAnalysis: (payload: unknown) => ipcRenderer.invoke('atlas:upsert-asset-analysis', payload),
    atlasGetAssetAnalysis: (payload: unknown) => ipcRenderer.invoke('atlas:get-asset-analysis', payload),
    atlasGetAnalysisQueue: (payload: unknown) => ipcRenderer.invoke('atlas:get-analysis-queue', payload),
    atlasAnalyzeAssets: (payload: unknown) => ipcRenderer.invoke('atlas:analyze-assets', payload),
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
    onVideoGenerationProgress: (listener: (payload: unknown) => void) => {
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
        workflow?: 'cms' | 'healing' | 'hell-week' | 'wormhole' | 'forge';
        templateId?: string;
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
        workflow?: 'cms' | 'healing' | 'hell-week' | 'wormhole' | 'forge';
        templateId?: string;
    }) => ipcRenderer.invoke('create-loop-video-for-image', data),

    // Listen for loop video generation progress
    onLoopVideoProgress: (listener: (payload: unknown) => void) => {
        ipcRenderer.on('loop-video-progress', (_event, payload) => listener(payload));
    },

    // Hell Week Pipeline
    pipelineStart: (filePath: string, executionContext?: unknown) => ipcRenderer.invoke('pipeline:start', { filePath, executionContext }),
    pipelineStartWithContent: (fileName: string, content: string, executionContext?: unknown) =>
        ipcRenderer.invoke('pipeline:start-with-content', { fileName, content, executionContext }),
    pipelineAdvance: () => ipcRenderer.invoke('pipeline:advance'),
    onPipelineUpdate: (listener: (state: unknown) => void) => {
        ipcRenderer.on('pipeline:update', (_event, state) => listener(state));
    },
    // Pipeline Settings
    getPipelineSettings: () => ipcRenderer.invoke('pipeline:get-settings'),
    savePipelineSettings: (settings: unknown) => ipcRenderer.invoke('pipeline:save-settings', settings),
    setThorModel: (model: 'fast-llm' | 'smart-llm') => ipcRenderer.invoke('pipeline:set-thor-model', model),
    // Skip/Retry for failed images
    pipelineSkipMedia: () => ipcRenderer.invoke('pipeline:skip-media'),
    pipelineSkipFailed: () => ipcRenderer.invoke('pipeline:skip-failed'),
    pipelineRetryFailed: () => ipcRenderer.invoke('pipeline:retry-failed'),
    pipelineGetFailedCount: () => ipcRenderer.invoke('pipeline:get-failed-count'),
    // Recovery for orphaned cards
    pipelineRecoverCards: () => ipcRenderer.invoke('pipeline:recover-cards'),
    formationGetState: () => ipcRenderer.invoke('formation:get-state'),
    formationPutState: (state: unknown) => ipcRenderer.invoke('formation:put-state', state),
    formationGetCapabilities: () => ipcRenderer.invoke('formation:get-capabilities'),
    formationListExecutionEvents: (limit?: number) => ipcRenderer.invoke('formation:list-execution-events', limit),

    // Skill Card Forge
    skillCardForgeGetSettings: () => ipcRenderer.invoke('skill-card-forge:get-settings'),
    skillCardForgeSaveSettings: (settings: unknown) => ipcRenderer.invoke('skill-card-forge:save-settings', settings),
    skillCardForgeGetSnapshot: () => ipcRenderer.invoke('skill-card-forge:get-snapshot'),
    skillCardForgeListClusters: (params?: unknown) => ipcRenderer.invoke('skill-card-forge:list-clusters', params || {}),
    skillCardForgeStart: (params?: unknown) => ipcRenderer.invoke('skill-card-forge:start', params || {}),
    skillCardForgeListRuns: () => ipcRenderer.invoke('skill-card-forge:list-runs'),
    skillCardForgeImportArtifacts: (params?: unknown) => ipcRenderer.invoke('skill-card-forge:import-artifacts', params || {}),
    skillCardForgeGetRun: (runId: string) => ipcRenderer.invoke('skill-card-forge:get-run', { runId }),
    skillCardForgeApprove: (params: unknown) => ipcRenderer.invoke('skill-card-forge:approve', params || {}),
    skillCardForgePublish: (runId: string) => ipcRenderer.invoke('skill-card-forge:publish', { runId }),
    skillCardForgeOpenOutput: (runId: string) => ipcRenderer.invoke('skill-card-forge:open-output', { runId }),
    onSkillCardForgeUpdate: (listener: (event: unknown) => void) => {
        const handler = (_event: Electron.IpcRendererEvent, payload: unknown) => listener(payload);
        ipcRenderer.on('skill-card-forge:update', handler);
        return () => ipcRenderer.removeListener('skill-card-forge:update', handler);
    },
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
    onCardImageQueueStatus: (listener: (payload: unknown) => void) => {
        const wrapped = (_event: unknown, payload: unknown) => listener(payload);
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
    cardLoopQueueUpdate: (payload: { taskId: string; patch: unknown }) =>
        ipcRenderer.invoke('card-loop-queue:update', payload),
    cardLoopQueueDelete: (payload: { taskId: string; reason?: string }) =>
        ipcRenderer.invoke('card-loop-queue:delete', payload),
    cardLoopQueueTelemetry: () => ipcRenderer.invoke('card-loop-queue:telemetry'),
    onCardLoopQueueStatus: (listener: (payload: unknown) => void) => {
        const wrapped = (_event: unknown, payload: unknown) => listener(payload);
        ipcRenderer.on('card-loop-queue:status', wrapped);
        return () => ipcRenderer.removeListener('card-loop-queue:status', wrapped);
    },
    // Repair Hell Week card parents
    repairHellWeekParents: () => ipcRenderer.invoke('repair-hell-week-parents'),

    // Card Sets
    cardSetsCreate: (cardSet: unknown) => ipcRenderer.invoke('card-sets:create', cardSet),
    cardSetsList: () => ipcRenderer.invoke('card-sets:list'),
    cardSetsGet: (setId: string) => ipcRenderer.invoke('card-sets:get', setId),
    cardSetsCreateMerged: (mergedSet: unknown) => ipcRenderer.invoke('card-sets:create-merged', mergedSet),
    cardSetsGetCardIds: (setId: string) => ipcRenderer.invoke('card-sets:get-card-ids', setId),

    // Vertex AI
    getVertexAISettings: () => ipcRenderer.invoke('get-vertex-ai-settings'),
    saveVertexAISettings: (settings: unknown) => ipcRenderer.invoke('save-vertex-ai-settings', settings),
    testVertexAIConnection: () => ipcRenderer.invoke('test-vertex-ai-connection'),
    getVertexAIModels: () => ipcRenderer.invoke('get-vertex-ai-models'),

    // Persistence Layer (SQLite Projection Engine)
    persistenceSearchCards: (query: unknown) => ipcRenderer.invoke('persistence:search-cards', query),
    persistenceGetRagContext: (query: unknown) => ipcRenderer.invoke('persistence:get-rag-context', query),
    persistenceGetNeighbors: (query: unknown) => ipcRenderer.invoke('persistence:get-neighbors', query),
    getPersistenceStats: () => ipcRenderer.invoke('persistence:get-stats'),
    persistenceRebuildCardLibraryIndex: () => ipcRenderer.invoke('persistence:rebuild-card-library-index'),

    // Thor's Hamma
    processThorUrl: (url: string, handCards: unknown[]) => ipcRenderer.invoke('thor:process-url', { url, handCards }),
    onThorUpdate: (callback: (data: { type: string; payload: unknown }) => void) => {
        const listener = (_event: unknown, data: { type: string; payload: unknown }) => callback(data);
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

console.log(
    'Electron API exposed successfully!',
    typeof window !== 'undefined'
        ? (window as Window & { electronAPI?: unknown }).electronAPI
        : 'window not defined',
);
