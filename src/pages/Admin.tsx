// @ts-nocheck
import React, { useEffect, useState } from 'react';
import PageContainer from '../components/PageContainer';
import { formatProviderErrorForOperator, normalizeProviderErrorForRenderer } from '../utils/providerErrors';
import GenerationTemplatesPanel from '../components/GenerationTemplatesPanel';

interface GeminiRequestEntry {
    id: string;
    createdAt: string;
    updatedAt?: string;
    model?: string;
    payload?: any;
    [key: string]: any;
}

interface ImageGenSettings {
    defaultImageModel: string;
    defaultPromptLLM: string;
}

type HellWeekImageProvider = 'hapa-ltx' | 'openai-image' | 'hapa-media';
type HellWeekVideoLoopProvider = 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1' | 'hapa-ltx-and-sora-2';
type HellWeekLlmProvider = 'cloud-auto' | 'local-mtplx-qwen36';
type CardLoopQueueProvider = 'hapa-ltx' | 'sora-2' | 'sora-2-pro' | 'xai-grok-imagine' | 'openrouter-veo-3.1';

const CARD_LOOP_PROVIDER_OPTIONS: Array<{ id: CardLoopQueueProvider; label: string; shortLabel: string; paid: boolean }> = [
    { id: 'hapa-ltx', label: 'Hapa LTX local', shortLabel: 'Hapa LTX', paid: false },
    { id: 'sora-2', label: 'OpenAI Sora 2', shortLabel: 'Sora', paid: true },
    { id: 'sora-2-pro', label: 'OpenAI Sora 2 Pro', shortLabel: 'Sora Pro', paid: true },
    { id: 'xai-grok-imagine', label: 'xAI Grok Imagine', shortLabel: 'Grok', paid: true },
    { id: 'openrouter-veo-3.1', label: 'OpenRouter Veo 3.1', shortLabel: 'Veo 3.1', paid: true },
];

const DEFAULT_CARD_LOOP_PROVIDER_CAPS: Record<CardLoopQueueProvider, number> = {
    'hapa-ltx': 100,
    'sora-2': 100,
    'sora-2-pro': 0,
    'xai-grok-imagine': 100,
    'openrouter-veo-3.1': 100,
};

const DEFAULT_CARD_LOOP_PROVIDER_CONCURRENCY: Record<CardLoopQueueProvider, number> = {
    'hapa-ltx': 1,
    'sora-2': 4,
    'sora-2-pro': 2,
    'xai-grok-imagine': 4,
    'openrouter-veo-3.1': 4,
};

const DEFAULT_CARD_LOOP_PAID_BLAST_PROVIDERS: CardLoopQueueProvider[] = [
    'sora-2',
    'xai-grok-imagine',
    'openrouter-veo-3.1',
    'hapa-ltx',
];

interface PipelineSettings {
    llmProvider: HellWeekLlmProvider;
    thorModel: 'fast-llm' | 'smart-llm';
    thorThrottleMs: number;
    mediaThrottleMs: number;
    imageProvider: HellWeekImageProvider;
    videoLoopProvider: HellWeekVideoLoopProvider;
    openAIImageModel: string;
    localLlmModel: string;
    localLlmEndpoint: string;
}

const DEFAULT_IMAGE_GEN_SETTINGS: ImageGenSettings = {
    defaultImageModel: 'gemini-2.0-flash-preview-image-generation',
    defaultPromptLLM: 'gemini-1.5-pro',
};

const DEFAULT_PIPELINE_SETTINGS: PipelineSettings = {
    llmProvider: 'cloud-auto',
    thorModel: 'fast-llm',
    thorThrottleMs: 2000,
    mediaThrottleMs: 3000,
    imageProvider: 'hapa-media',
    videoLoopProvider: 'hapa-ltx',
    openAIImageModel: 'gpt-image-2',
    localLlmModel: 'mtplx-qwen36-27b-optimized-speed',
    localLlmEndpoint: 'http://127.0.0.1:8000/v1/chat/completions',
};

const mergePipelineSettings = (settings?: Partial<PipelineSettings> | null): PipelineSettings => ({
    ...DEFAULT_PIPELINE_SETTINGS,
    ...(settings || {}),
    llmProvider: settings?.llmProvider === 'local-mtplx-qwen36' ? 'local-mtplx-qwen36' : 'cloud-auto',
    thorModel: settings?.thorModel === 'smart-llm' ? 'smart-llm' : settings?.thorModel === 'fast-llm' ? 'fast-llm' : DEFAULT_PIPELINE_SETTINGS.thorModel,
    imageProvider: ['hapa-ltx', 'openai-image', 'hapa-media'].includes(settings?.imageProvider as any)
        ? settings!.imageProvider as HellWeekImageProvider
        : DEFAULT_PIPELINE_SETTINGS.imageProvider,
    videoLoopProvider: ['hapa-ltx', 'sora-2', 'sora-2-pro', 'xai-grok-imagine', 'openrouter-veo-3.1', 'hapa-ltx-and-sora-2'].includes(settings?.videoLoopProvider as any)
        ? settings!.videoLoopProvider as HellWeekVideoLoopProvider
        : DEFAULT_PIPELINE_SETTINGS.videoLoopProvider,
    openAIImageModel: settings?.openAIImageModel?.trim() || DEFAULT_PIPELINE_SETTINGS.openAIImageModel,
    localLlmModel: settings?.localLlmModel?.trim() || DEFAULT_PIPELINE_SETTINGS.localLlmModel,
    localLlmEndpoint: settings?.localLlmEndpoint?.trim() || DEFAULT_PIPELINE_SETTINGS.localLlmEndpoint,
});

type QueuePreviewKind = 'image' | 'video' | 'audio' | 'card';

const toQueueMediaSrc = (path?: string | null): string | null => {
    const raw = String(path || '').trim();
    if (!raw) return null;
    if (raw.startsWith('data:') || raw.startsWith('blob:') || /^https?:\/\//i.test(raw)) return raw;
    if (raw.startsWith('file://')) return raw.replace(/ /g, '%20').replace(/#/g, '%23');
    const normalized = raw.replace(/\\/g, '/');
    const withoutLeadingSlash = normalized.startsWith('/') ? normalized.slice(1) : normalized;
    const encodedPath = withoutLeadingSlash
        .split('/')
        .map(segment => encodeURIComponent(segment))
        .join('/');
    return `file:///${encodedPath}`;
};

const inferQueuePreviewKind = (kind?: string | null, path?: string | null): QueuePreviewKind => {
    const normalizedKind = String(kind || '').trim().toLowerCase();
    if (normalizedKind === 'image' || normalizedKind === 'video' || normalizedKind === 'audio') return normalizedKind as QueuePreviewKind;
    const normalizedPath = String(path || '').trim().toLowerCase().split('?')[0];
    if (/\.(png|jpe?g|webp|gif|avif|heic|heif)$/.test(normalizedPath)) return 'image';
    if (/\.(mp4|mov|m4v|webm)$/.test(normalizedPath)) return 'video';
    if (/\.(mp3|wav|m4a|aac|aiff|flac|ogg)$/.test(normalizedPath)) return 'audio';
    return 'card';
};

const QueueBusyLabel = ({ busy, idle, active }: { busy: boolean; idle: string; active: string }) => (
    <span className="inline-flex items-center gap-2">
        {busy && <span className="queue-dot-spinner" aria-hidden="true"></span>}
        <span>{busy ? active : idle}</span>
    </span>
);

const QueueActivity = ({ active, label, tone = 'cyan' }: { active: boolean; label: string; tone?: 'cyan' | 'fuchsia' }) => (
    <div className={`queue-activity ${active ? 'is-active' : ''} ${tone === 'fuchsia' ? 'is-fuchsia' : 'is-cyan'}`}>
        <div className="queue-activity-light" aria-hidden="true"></div>
        <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-gray-500">{active ? 'Working' : 'Standby'}</div>
            <div className="text-xs font-mono text-gray-300 truncate">{label}</div>
        </div>
    </div>
);

const QueueMediaPreview = ({
    path,
    kind,
    title,
    label,
    text,
    active = false,
    tone = 'cyan',
}: {
    path?: string | null;
    kind?: string | null;
    title?: string;
    label?: string;
    text?: string;
    active?: boolean;
    tone?: 'cyan' | 'fuchsia';
}) => {
    const src = toQueueMediaSrc(path);
    const resolvedKind = inferQueuePreviewKind(kind, path);
    const [mediaState, setMediaState] = useState<'idle' | 'ready' | 'error'>('idle');
    const [isOpen, setIsOpen] = useState(false);
    const initials = String(title || label || 'HC')
        .split(/\s+/)
        .map(part => part[0])
        .filter(Boolean)
        .slice(0, 2)
        .join('')
        .toUpperCase() || 'HC';

    useEffect(() => {
        setMediaState('idle');
    }, [src, resolvedKind]);

    return (
        <>
            <div
                className={`queue-preview ${active ? 'is-active' : ''} ${tone === 'fuchsia' ? 'is-fuchsia' : 'is-cyan'}`}
                onClick={() => {
                    if (src) setIsOpen(true);
                }}
            >
                {src && resolvedKind === 'image' ? (
                    <img src={src} alt={title || 'Queue preview'} className="queue-preview-media" loading="lazy" />
                ) : src && resolvedKind === 'video' ? (
                    <>
                        <video
                            key={src}
                            src={src}
                            className="queue-preview-media"
                            muted
                            loop
                            playsInline
                            preload="auto"
                            controls
                            onLoadedData={(event) => {
                                setMediaState('ready');
                                try {
                                    if (event.currentTarget.currentTime === 0) {
                                        event.currentTarget.currentTime = 0.04;
                                    }
                                } catch {
                                    // Some local file decoders do not allow seeking before metadata is ready.
                                }
                            }}
                            onCanPlay={(event) => {
                                setMediaState('ready');
                                if (active) {
                                    event.currentTarget.play().catch(() => undefined);
                                }
                            }}
                            onMouseEnter={(event) => {
                                event.currentTarget.play().catch(() => undefined);
                            }}
                            onMouseLeave={(event) => {
                                if (!active) event.currentTarget.pause();
                            }}
                            onError={() => setMediaState('error')}
                        />
                        {mediaState === 'error' && (
                            <div className="queue-preview-state is-error">Video load failed</div>
                        )}
                        {mediaState !== 'error' && (
                            <div className="queue-preview-state">hover / play</div>
                        )}
                    </>
                ) : src && resolvedKind === 'audio' ? (
                    <div className="queue-preview-fallback">
                        <rux-icon icon="volume-up" size="small"></rux-icon>
                        <span>Audio</span>
                    </div>
                ) : (
                    <div className="queue-preview-fallback">
                        <span className="queue-preview-initials">{initials}</span>
                        {text ? <span className="queue-preview-text">{text}</span> : <span>{label || 'Card'}</span>}
                    </div>
                )}
                {label && <div className="queue-preview-label">{label}</div>}
            </div>

            {isOpen && src && (
                <div
                    className="queue-preview-modal-overlay"
                    onClick={(e) => {
                        e.stopPropagation();
                        setIsOpen(false);
                    }}
                >
                    <div
                        className="queue-preview-modal-container"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            className="queue-preview-modal-close"
                            onClick={() => setIsOpen(false)}
                        >
                            ✕
                        </button>
                        {resolvedKind === 'image' ? (
                            <img
                                src={src}
                                alt={title || 'Output preview'}
                                className="queue-preview-modal-media"
                            />
                        ) : resolvedKind === 'video' ? (
                            <video
                                src={src}
                                className="queue-preview-modal-media"
                                controls
                                autoPlay
                                loop
                                playsInline
                            />
                        ) : null}
                        <div className="queue-preview-modal-info font-mono">
                            <div className={`queue-preview-modal-title ${tone === 'fuchsia' ? 'text-fuchsia-400' : 'text-cyan-400'}`}>
                                {title || label || 'Output Preview'}
                            </div>
                            <div className="queue-preview-modal-path">{path}</div>
                            {text && <div className="text-gray-400 text-xs mt-2 leading-relaxed max-w-2xl">{text}</div>}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

const formatQueueDuration = (durationMs?: number | null): string => {
    if (typeof durationMs !== 'number' || !Number.isFinite(durationMs)) return 'time n/a';
    if (durationMs < 1000) return `${Math.round(durationMs)}ms`;
    if (durationMs < 60_000) return `${(durationMs / 1000).toFixed(1)}s`;
    return `${(durationMs / 60_000).toFixed(1)}m`;
};

const QueueTelemetryLine = ({ telemetry, fallbackProvider }: { telemetry?: any; fallbackProvider?: string }) => {
    const provider = telemetry?.provider || fallbackProvider || 'provider n/a';
    const model = telemetry?.modelPath || 'model n/a';
    const cost = typeof telemetry?.costUsd === 'number'
        ? `$${telemetry.costUsd.toFixed(4)}`
        : (telemetry?.costNote ? 'cost pending' : 'cost n/a');
    return (
        <div className="text-gray-500 mt-1 break-words">
            {provider} · {model} · {formatQueueDuration(telemetry?.durationMs)} · {cost}
        </div>
    );
};

interface AdminProps {
    mode?: 'admin' | 'healing';
}

const Admin: React.FC<AdminProps> = ({ mode = 'admin' }) => {
    const isHealing = mode === 'healing';
    const [entries, setEntries] = useState<GeminiRequestEntry[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [editorValue, setEditorValue] = useState('');
    const [error, setError] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [audioMode, setAudioMode] = useState<'transcribe' | 'realtime'>('transcribe');
    const [settingsStatus, setSettingsStatus] = useState('');
    const [settingsSaving, setSettingsSaving] = useState(false);

    // Image Generation Settings
    const [imageGenSettings, setImageGenSettings] = useState<ImageGenSettings>(DEFAULT_IMAGE_GEN_SETTINGS);
    const [availableModels, setAvailableModels] = useState<{name: string, displayName: string}[]>([]);
    const [imageGenStatus, setImageGenStatus] = useState('');

    // Pipeline Settings (Hell Week)
    const [pipelineSettings, setPipelineSettings] = useState<PipelineSettings>(DEFAULT_PIPELINE_SETTINGS);
    const [pipelineStatus, setPipelineStatus] = useState('');

    // Vertex AI Settings
    const [vertexSettings, setVertexSettings] = useState({
        enabled: false,
        projectId: '',
        region: 'us-central1',
        apiKey: '',
        keyFilePath: '',
        defaultSmartLLM: 'gemini-3.0-pro',
        defaultFastLLM: 'gemini-2.5-flash-lite',
        defaultProImage: 'imagen-4.0-generate-001',
        defaultCommonImage: 'gemini-2.0-flash-exp',
        defaultVideo: 'veo-3.1-generate-preview',
    });
    const [vertexStatus, setVertexStatus] = useState('');
    const [vertexSaving, setVertexSaving] = useState(false);
    const [vertexTesting, setVertexTesting] = useState(false);
    const [bootVideoQueue, setBootVideoQueue] = useState<any | null>(null);
    const [bootVideoStatus, setBootVideoStatus] = useState('');
    const [bootVideoError, setBootVideoError] = useState('');
    const [bootVideoBusy, setBootVideoBusy] = useState(false);
    const [bootVideoDragActive, setBootVideoDragActive] = useState(false);
    const [cardImageQueueStatus, setCardImageQueueStatus] = useState<any | null>(null);
    const [cardImageQueueProvider, setCardImageQueueProvider] = useState<'hapa-ltx' | 'openai-image' | 'hapa-media' | 'gemini' | 'local-vision'>('hapa-ltx');
    const [cardImageQueueTargetImages, setCardImageQueueTargetImages] = useState(1);
    const [cardImageQueueAllowFallback, setCardImageQueueAllowFallback] = useState(false);
    const [cardImageQueuePaidBlast, setCardImageQueuePaidBlast] = useState(false);
    const [cardImageQueueMaxQueue, setCardImageQueueMaxQueue] = useState(false);
    const [cardImageQueueReason, setCardImageQueueReason] = useState('admin-ui');
    const [cardImageQueueCardIdsText, setCardImageQueueCardIdsText] = useState('');
    const [cardImageQueueStatusText, setCardImageQueueStatusText] = useState('');
    const [cardImageQueueErrorText, setCardImageQueueErrorText] = useState('');
    const [cardImageQueueLastEnqueueResult, setCardImageQueueLastEnqueueResult] = useState<any | null>(null);
    const [cardImageQueueRefreshing, setCardImageQueueRefreshing] = useState(false);
    const [cardImageQueueEnqueuing, setCardImageQueueEnqueuing] = useState(false);
    const [cardImageQueueStarting, setCardImageQueueStarting] = useState(false);
    const [cardImageQueueStopping, setCardImageQueueStopping] = useState(false);
    const [cardImageQueueDraining, setCardImageQueueDraining] = useState(false);
    const [cardLoopQueueStatus, setCardLoopQueueStatus] = useState<any | null>(null);
    const [cardLoopQueueTelemetry, setCardLoopQueueTelemetry] = useState<any | null>(null);
    const [cardLoopQueueProvider, setCardLoopQueueProvider] = useState<CardLoopQueueProvider>('hapa-ltx');
    const [cardLoopQueuePaidBlastProviders, setCardLoopQueuePaidBlastProviders] = useState<CardLoopQueueProvider[]>(DEFAULT_CARD_LOOP_PAID_BLAST_PROVIDERS);
    const [cardLoopQueueProviderCaps, setCardLoopQueueProviderCaps] = useState<Record<CardLoopQueueProvider, number>>(DEFAULT_CARD_LOOP_PROVIDER_CAPS);
    const [cardLoopQueueProviderConcurrency, setCardLoopQueueProviderConcurrency] = useState<Record<CardLoopQueueProvider, number>>(DEFAULT_CARD_LOOP_PROVIDER_CONCURRENCY);
    const [cardLoopQueueAllowFallback, setCardLoopQueueAllowFallback] = useState(false);
    const [cardLoopQueuePaidBlast, setCardLoopQueuePaidBlast] = useState(false);
    const [cardLoopQueueMaxQueue, setCardLoopQueueMaxQueue] = useState(false);
    const [cardLoopQueueKeepAlive, setCardLoopQueueKeepAlive] = useState(true);
    const [cardLoopQueueAutoScan, setCardLoopQueueAutoScan] = useState(true);
    const [cardLoopQueueMaxAttempts, setCardLoopQueueMaxAttempts] = useState(3);
    const [cardLoopQueueReason, setCardLoopQueueReason] = useState('loop-backfill');
    const [cardLoopQueueCardIdsText, setCardLoopQueueCardIdsText] = useState('');
    const [cardLoopQueueManualCardId, setCardLoopQueueManualCardId] = useState('');
    const [cardLoopQueueManualImagePath, setCardLoopQueueManualImagePath] = useState('');
    const [cardLoopQueueManualPrompt, setCardLoopQueueManualPrompt] = useState('');
    const [cardLoopQueueStatusText, setCardLoopQueueStatusText] = useState('');
    const [cardLoopQueueErrorText, setCardLoopQueueErrorText] = useState('');
    const [cardLoopQueueLastEnqueueResult, setCardLoopQueueLastEnqueueResult] = useState<any | null>(null);
    const [cardLoopQueueRefreshing, setCardLoopQueueRefreshing] = useState(false);
    const [cardLoopQueueEnqueuing, setCardLoopQueueEnqueuing] = useState(false);
    const [cardLoopQueueStarting, setCardLoopQueueStarting] = useState(false);
    const [cardLoopQueueStopping, setCardLoopQueueStopping] = useState(false);
    const [cardLoopQueueDraining, setCardLoopQueueDraining] = useState(false);
    const [cardLoopQueueMutatingTaskId, setCardLoopQueueMutatingTaskId] = useState<string | null>(null);

    const loadEntries = async () => {
        if (!window.electronAPI || !window.electronAPI.geminiListRequests) {
            return;
        }
        const data = await window.electronAPI.geminiListRequests();
        if (Array.isArray(data)) {
            const sorted = [...data].sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
            );
            setEntries(sorted);
            if (!selectedId && sorted.length > 0) {
                const first = sorted[0];
                setSelectedId(first.id);
                setEditorValue(JSON.stringify(first, null, 2));
                setError('');
            } else if (selectedId) {
                const existing = sorted.find((e) => e.id === selectedId);
                if (existing) {
                    setEditorValue(JSON.stringify(existing, null, 2));
                }
            }
        }
    };

    const loadBootVideoQueue = async (quiet = false) => {
        if (!window.electronAPI?.hapaBootVideosList) return null;
        try {
            if (!quiet) setBootVideoBusy(true);
            setBootVideoError('');
            const result = await window.electronAPI.hapaBootVideosList();
            setBootVideoQueue(result);
            return result;
        } catch (err: any) {
            setBootVideoError(err?.message || 'Failed to load boot video queue');
            return null;
        } finally {
            if (!quiet) setBootVideoBusy(false);
        }
    };

    const bufferToBase64 = async (file: File) => {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        return btoa(binary);
    };

    const handleBootVideoOpenFolder = async () => {
        if (!window.electronAPI?.hapaBootVideosOpenFolder) return;
        try {
            setBootVideoBusy(true);
            setBootVideoError('');
            const result = await window.electronAPI.hapaBootVideosOpenFolder();
            setBootVideoQueue(result);
            setBootVideoStatus('Boot video folder opened');
            setTimeout(() => setBootVideoStatus(''), 2500);
        } catch (err: any) {
            setBootVideoError(err?.message || 'Failed to open boot video folder');
        } finally {
            setBootVideoBusy(false);
        }
    };

    const handleBootVideoRemove = async (item: any) => {
        if (!window.electronAPI?.hapaBootVideosRemove) return;
        try {
            setBootVideoBusy(true);
            setBootVideoError('');
            const result = await window.electronAPI.hapaBootVideosRemove({ path: item?.path, name: item?.name });
            setBootVideoQueue(result);
            setBootVideoStatus('Removed from boot queue');
            setTimeout(() => setBootVideoStatus(''), 2500);
        } catch (err: any) {
            setBootVideoError(err?.message || 'Failed to remove boot video');
        } finally {
            setBootVideoBusy(false);
        }
    };

    const addBootVideoPayload = async (payload: any) => {
        if (!window.electronAPI?.hapaBootVideosAdd) return null;
        const result = await window.electronAPI.hapaBootVideosAdd(payload);
        setBootVideoQueue(result);
        return result;
    };

    const handleBootVideoDrop = async (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setBootVideoDragActive(false);
        if (!window.electronAPI?.hapaBootVideosAdd) return;
        try {
            setBootVideoBusy(true);
            setBootVideoError('');
            setBootVideoStatus('');
            let added = 0;
            const jsonData = e.dataTransfer.getData('application/json');
            if (jsonData) {
                try {
                    const card = JSON.parse(jsonData);
                    const result = await addBootVideoPayload({ card });
                    if (result?.ok) added += 1;
                } catch {
                    // Keep looking for ordinary file drops.
                }
            }

            const files = Array.from(e.dataTransfer.files || []);
            for (const file of files) {
                const filePath = (file as any).path;
                if (filePath) {
                    const result = await addBootVideoPayload({ sourcePath: filePath, fileName: file.name });
                    if (result?.ok) added += 1;
                } else {
                    const result = await addBootVideoPayload({
                        fileName: file.name,
                        bytesBase64: await bufferToBase64(file),
                    });
                    if (result?.ok) added += 1;
                }
            }

            if (added > 0) {
                setBootVideoStatus(`Added ${added} boot video${added === 1 ? '' : 's'}`);
                setTimeout(() => setBootVideoStatus(''), 3000);
            } else {
                setBootVideoError('Drop a local video file or a video-backed card.');
            }
            await loadBootVideoQueue(true);
        } catch (err: any) {
            setBootVideoError(err?.message || 'Failed to add boot video');
        } finally {
            setBootVideoBusy(false);
        }
    };

    useEffect(() => {
        loadEntries();
        loadBootVideoQueue(true);
        const loadAdminSettings = async () => {
            if (!window.electronAPI || !window.electronAPI.getAdminSettings) {
                return;
            }
            try {
                const settings = await window.electronAPI.getAdminSettings();
                if (settings && (settings.audioMode === 'transcribe' || settings.audioMode === 'realtime')) {
                    setAudioMode(settings.audioMode);
                }
                // Load image gen settings
                if (settings?.imageGenSettings) {
                    setImageGenSettings({
                        defaultImageModel: settings.imageGenSettings.defaultImageModel || DEFAULT_IMAGE_GEN_SETTINGS.defaultImageModel,
                        defaultPromptLLM: settings.imageGenSettings.defaultPromptLLM || DEFAULT_IMAGE_GEN_SETTINGS.defaultPromptLLM,
                    });
                }
                // Load pipeline settings
                if (settings?.pipelineSettings) {
                    setPipelineSettings(mergePipelineSettings(settings.pipelineSettings));
                }
                if (window.electronAPI?.getPipelineSettings) {
                    const directPipelineSettings = await window.electronAPI.getPipelineSettings();
                    setPipelineSettings(mergePipelineSettings(directPipelineSettings));
                }
                if (window.electronAPI?.getGenerationTemplateSettings) {
                    const generationSettings = await window.electronAPI.getGenerationTemplateSettings();
                    const healingImage = generationSettings.templates.find((item) => item.id === generationSettings.defaults.healing?.image);
                    const healingVideo = generationSettings.templates.find((item) => item.id === generationSettings.defaults.healing?.video);
                    if (healingImage && ['hapa-ltx', 'openai-image', 'hapa-media', 'gemini', 'local-vision'].includes(healingImage.node)) {
                        setCardImageQueueProvider(healingImage.node as any);
                    }
                    if (healingVideo && CARD_LOOP_PROVIDER_OPTIONS.some((item) => item.id === healingVideo.node)) {
                        setCardLoopQueueProvider(healingVideo.node as CardLoopQueueProvider);
                    }
                }
            } catch (err) {
                console.error('Failed to load admin settings', err);
            }
        };
        loadAdminSettings();

        // Load available models
        const loadModels = async () => {
            if (window.electronAPI?.listGeminiModels) {
                try {
                    const models = await window.electronAPI.listGeminiModels();
                    setAvailableModels(models.filter((m: any) => !m.isVideoModel));
                } catch (e) {
                    console.error('Failed to load models', e);
                }
            }
        };
        loadModels();

        // Load Vertex AI settings
        const loadVertexSettings = async () => {
            if (window.electronAPI?.getVertexAISettings) {
                try {
                    const settings = await window.electronAPI.getVertexAISettings();
                    if (settings) {
                        setVertexSettings(prev => ({ ...prev, ...settings }));
                    }
                } catch (e) {
                    console.error('Failed to load Vertex AI settings', e);
                }
            }
        };
        loadVertexSettings();
    }, []);

    const handleSelect = (entry: GeminiRequestEntry) => {
        setSelectedId(entry.id);
        setEditorValue(JSON.stringify(entry, null, 2));
        setError('');
    };

    const handleAudioModeChange = async (mode: 'transcribe' | 'realtime') => {
        setAudioMode(mode);
        if (!window.electronAPI || !window.electronAPI.saveAdminSettings) {
            return;
        }
        try {
            setSettingsSaving(true);
            setSettingsStatus('');
            await window.electronAPI.saveAdminSettings({ audioMode: mode });
            setSettingsStatus('Audio mode saved');
            setTimeout(() => setSettingsStatus(''), 3000);
        } catch (err) {
            console.error('Failed to save admin settings', err);
            setSettingsStatus('Failed to save audio mode');
        } finally {
            setSettingsSaving(false);
        }
    };

    // Vertex AI handlers
    const handleSaveVertexSettings = async () => {
        if (!window.electronAPI?.saveVertexAISettings) return;
        try {
            setVertexSaving(true);
            setVertexStatus('');
            await window.electronAPI.saveVertexAISettings(vertexSettings);
            setVertexStatus('Saved successfully!');
            setTimeout(() => setVertexStatus(''), 3000);
        } catch (err) {
            console.error('Failed to save Vertex AI settings', err);
            setVertexStatus('Failed to save settings');
        } finally {
            setVertexSaving(false);
        }
    };

    const handleTestVertexConnection = async () => {
        if (!window.electronAPI?.testVertexAIConnection) return;
        try {
            setVertexTesting(true);
            setVertexStatus('Testing connection...');
            const result = await window.electronAPI.testVertexAIConnection();
            if (result.success) {
                setVertexStatus(`✓ Connection successful! ${result.message}`);
            } else {
                setVertexStatus(`✗ Connection failed: ${result.message}`);
            }
        } catch (err: any) {
            console.error('Failed to test Vertex AI connection', err);
            setVertexStatus(`✗ Error: ${err.message || 'Unknown error'}`);
        } finally {
            setVertexTesting(false);
        }
    };

    const handleImageGenSettingsChange = async (key: keyof ImageGenSettings, value: string) => {
        const newSettings = { ...imageGenSettings, [key]: value };
        setImageGenSettings(newSettings);

        if (!window.electronAPI || !window.electronAPI.saveAdminSettings) {
            return;
        }
        try {
            setImageGenStatus('Saving...');
            await window.electronAPI.saveAdminSettings({ imageGenSettings: newSettings });
            setImageGenStatus('Saved');
            setTimeout(() => setImageGenStatus(''), 2000);
        } catch (err) {
            console.error('Failed to save image gen settings', err);
            setImageGenStatus('Failed to save');
        }
    };

    const handleSavePipelineSettings = async () => {
        try {
            setPipelineStatus('Saving...');
            if (window.electronAPI?.savePipelineSettings) {
                const saved = await window.electronAPI.savePipelineSettings(pipelineSettings);
                setPipelineSettings(mergePipelineSettings(saved));
            }
            if (window.electronAPI?.saveAdminSettings) {
                await window.electronAPI.saveAdminSettings({ pipelineSettings });
            }
            setPipelineStatus('Saved!');
            setTimeout(() => setPipelineStatus(''), 2000);
        } catch (err) {
            console.error('Failed to save pipeline settings', err);
            setPipelineStatus('Failed to save');
        }
    };

    // Filter models for image generation (contains 'image' or 'nano-banana')
    const imageModels = availableModels.filter(m =>
        m.name.toLowerCase().includes('image') || m.name.toLowerCase().includes('nano-banana')
    );

    // Filter models for LLM (text models, not image or video)
    const llmModels = availableModels.filter(m =>
        !m.name.toLowerCase().includes('image') &&
        !m.name.toLowerCase().includes('nano-banana') &&
        !m.name.toLowerCase().includes('veo')
    );

    const handleSave = async () => {
        if (!window.electronAPI || !window.electronAPI.geminiSaveRequest) {
            return;
        }
        try {
            setIsSaving(true);
            setError('');
            const parsed = JSON.parse(editorValue);
            const saved = await window.electronAPI.geminiSaveRequest(parsed);
            const next = [...entries];
            const index = next.findIndex((e) => e.id === saved.id);
            if (index >= 0) {
                next[index] = saved;
            } else {
                next.unshift(saved);
            }
            setEntries(next);
            setSelectedId(saved.id);
            setEditorValue(JSON.stringify(saved, null, 2));
        } catch (err: any) {
            setError(err?.message || 'Failed to save entry');
        } finally {
            setIsSaving(false);
        }
    };

    const loadCardImageQueueStatus = async (quiet = false) => {
        if (!window.electronAPI?.cardImageQueueStatus) {
            return null;
        }
        try {
            if (!quiet) setCardImageQueueRefreshing(true);
            const next = await window.electronAPI.cardImageQueueStatus();
            setCardImageQueueStatus(next);
            setCardImageQueueErrorText(next?.lastError || '');
            return next;
        } catch (err: any) {
            setCardImageQueueErrorText(err?.message || 'Failed to load card image queue status');
            return null;
        } finally {
            if (!quiet) setCardImageQueueRefreshing(false);
        }
    };

    const parseCardImageQueueCardIds = () => {
        return cardImageQueueCardIdsText
            .split(/[\s,]+/)
            .map((value) => value.trim())
            .filter(Boolean);
    };

    const handleCardImageQueueEnqueue = async () => {
        if (!window.electronAPI?.cardImageQueueEnqueueMissing) {
            return;
        }
        try {
            setCardImageQueueEnqueuing(true);
            setCardImageQueueStatusText('');
            setCardImageQueueErrorText('');
            const cardIds = parseCardImageQueueCardIds();
            const blastEnabled = cardImageQueuePaidBlast && cardImageQueueMaxQueue;
            const result = await window.electronAPI.cardImageQueueEnqueueMissing({
                targetImagesPerCard: Math.max(1, Math.floor(Number(cardImageQueueTargetImages) || 1)),
                provider: cardImageQueueProvider,
                allowFallback: cardImageQueueAllowFallback || blastEnabled,
                paidBlast: cardImageQueuePaidBlast,
                maxQueue: cardImageQueueMaxQueue,
                maxConcurrency: blastEnabled ? 4 : 1,
                reason: cardImageQueueReason.trim() || 'admin-ui',
                cardIds: cardIds.length > 0 ? cardIds : undefined,
            });
            setCardImageQueueLastEnqueueResult(result);
            if (result?.ok) {
                setCardImageQueueStatusText(`Queued ${result.enqueued} card(s) from ${result.eligible} eligible (${result.scanned} scanned)`);
            } else if (Array.isArray(result?.errors) && result.errors.length > 0) {
                setCardImageQueueErrorText(result.errors.slice(0, 5).join(' | '));
            } else {
                setCardImageQueueErrorText('Failed to enqueue missing image candidates');
            }
            await loadCardImageQueueStatus(true);
        } catch (err: any) {
            setCardImageQueueErrorText(err?.message || 'Failed to enqueue missing image candidates');
        } finally {
            setCardImageQueueEnqueuing(false);
        }
    };

    const handleCardImageQueueStart = async () => {
        if (!window.electronAPI?.cardImageQueueStart) {
            return;
        }
        try {
            setCardImageQueueStarting(true);
            setCardImageQueueStatusText('');
            setCardImageQueueErrorText('');
            const blastEnabled = cardImageQueuePaidBlast && cardImageQueueMaxQueue;
            const next = await window.electronAPI.cardImageQueueStart({
                provider: cardImageQueueProvider,
                allowFallback: cardImageQueueAllowFallback || blastEnabled,
                paidBlast: cardImageQueuePaidBlast,
                maxQueue: cardImageQueueMaxQueue,
                maxConcurrency: blastEnabled ? 4 : 1,
            });
            setCardImageQueueStatus(next);
            setCardImageQueueErrorText(next?.lastError || '');
            setCardImageQueueStatusText(`Queue started with ${next?.pending ?? 0} pending task(s)${blastEnabled ? ' in Paid Blast mode' : ''}`);
        } catch (err: any) {
            setCardImageQueueErrorText(err?.message || 'Failed to start card image queue');
        } finally {
            setCardImageQueueStarting(false);
        }
    };

    const handleCardImageQueueStop = async () => {
        if (!window.electronAPI?.cardImageQueueStop) {
            return;
        }
        try {
            setCardImageQueueStopping(true);
            setCardImageQueueStatusText('');
            setCardImageQueueErrorText('');
            const next = await window.electronAPI.cardImageQueueStop();
            setCardImageQueueStatus(next);
            setCardImageQueueErrorText(next?.lastError || '');
            setCardImageQueueStatusText('Queue stop requested');
        } catch (err: any) {
            setCardImageQueueErrorText(err?.message || 'Failed to stop card image queue');
        } finally {
            setCardImageQueueStopping(false);
        }
    };

    const handleCardImageQueueDrain = async () => {
        if (!window.electronAPI?.cardImageQueueDrain) {
            return;
        }
        try {
            setCardImageQueueDraining(true);
            setCardImageQueueStatusText('');
            setCardImageQueueErrorText('');
            const blastEnabled = cardImageQueuePaidBlast && cardImageQueueMaxQueue;
            const result = await window.electronAPI.cardImageQueueDrain({
                provider: cardImageQueueProvider,
                allowFallback: cardImageQueueAllowFallback || blastEnabled,
                paidBlast: cardImageQueuePaidBlast,
                maxQueue: cardImageQueueMaxQueue,
                maxConcurrency: blastEnabled ? 4 : 1,
            });
            const next = await loadCardImageQueueStatus(true);
            if (result?.ok) {
                setCardImageQueueStatusText(`Drain complete: ${result.processed} processed, ${result.skipped} skipped, ${result.errors} error(s)`);
            } else {
                setCardImageQueueErrorText(result?.lastError || next?.lastError || 'Card image queue drain failed');
            }
        } catch (err: any) {
            setCardImageQueueErrorText(err?.message || 'Failed to drain card image queue');
        } finally {
            setCardImageQueueDraining(false);
        }
    };

    useEffect(() => {
        let active = true;
        const unsubscribe = window.electronAPI?.onCardImageQueueStatus?.((nextStatus: any) => {
            if (!active) return;
            setCardImageQueueStatus(nextStatus);
            setCardImageQueueErrorText(nextStatus?.lastError || '');
        });
        loadCardImageQueueStatus(true);
        return () => {
            active = false;
            if (typeof unsubscribe === 'function') {
                unsubscribe();
            }
        };
    }, []);

    const loadCardLoopQueueTelemetry = async () => {
        if (!window.electronAPI?.cardLoopQueueTelemetry) return null;
        try {
            const next = await window.electronAPI.cardLoopQueueTelemetry();
            setCardLoopQueueTelemetry(next);
            return next;
        } catch {
            return null;
        }
    };

    const loadCardLoopQueueStatus = async (quiet = false) => {
        if (!window.electronAPI?.cardLoopQueueStatus) {
            return null;
        }
        try {
            if (!quiet) setCardLoopQueueRefreshing(true);
            const next = await window.electronAPI.cardLoopQueueStatus();
            setCardLoopQueueStatus(next);
            setCardLoopQueueErrorText(next?.lastError || '');
            if (!quiet) await loadCardLoopQueueTelemetry();
            return next;
        } catch (err: any) {
            setCardLoopQueueErrorText(err?.message || 'Failed to load card loop queue status');
            return null;
        } finally {
            if (!quiet) setCardLoopQueueRefreshing(false);
        }
    };

    const parseCardLoopQueueCardIds = () => {
        return cardLoopQueueCardIdsText
            .split(/[\s,]+/)
            .map((value) => value.trim())
            .filter(Boolean);
    };

    const normalizeCardLoopBlastProviders = () => {
        const enabled = cardLoopQueuePaidBlastProviders.filter((provider) => (cardLoopQueueProviderCaps[provider] ?? 0) > 0);
        return enabled.length > 0 ? enabled : [cardLoopQueueProvider];
    };

    const getCardLoopQueueBlastPayload = () => {
        const blastEnabled = cardLoopQueuePaidBlast;
        const paidBlastProviders = normalizeCardLoopBlastProviders();
        const maxConcurrency = blastEnabled
            ? paidBlastProviders.reduce((sum, provider) => sum + Math.max(0, Number(cardLoopQueueProviderConcurrency[provider]) || 0), 0)
            : 1;
        return {
            blastEnabled,
            provider: blastEnabled ? paidBlastProviders[0] : cardLoopQueueProvider,
            paidBlastProviders: blastEnabled ? paidBlastProviders : undefined,
            providerCaps: blastEnabled ? cardLoopQueueProviderCaps : undefined,
            providerConcurrency: blastEnabled ? cardLoopQueueProviderConcurrency : undefined,
            maxConcurrency: blastEnabled ? Math.max(1, maxConcurrency) : 1,
        };
    };

    const toggleCardLoopPaidBlastProvider = (provider: CardLoopQueueProvider, checked: boolean) => {
        setCardLoopQueuePaidBlastProviders((prev) => {
            if (checked) return prev.includes(provider) ? prev : [...prev, provider];
            const next = prev.filter((item) => item !== provider);
            return next.length > 0 ? next : prev;
        });
    };

    const updateCardLoopProviderCap = (provider: CardLoopQueueProvider, value: number) => {
        setCardLoopQueueProviderCaps((prev) => ({
            ...prev,
            [provider]: Math.max(0, Math.floor(Number(value) || 0)),
        }));
    };

    const updateCardLoopProviderConcurrency = (provider: CardLoopQueueProvider, value: number) => {
        setCardLoopQueueProviderConcurrency((prev) => ({
            ...prev,
            [provider]: Math.max(0, Math.min(32, Math.floor(Number(value) || 0))),
        }));
    };

    const handleCardLoopQueueEnqueue = async () => {
        if (!window.electronAPI?.cardLoopQueueEnqueueMissing) return;
        try {
            setCardLoopQueueEnqueuing(true);
            setCardLoopQueueStatusText('');
            setCardLoopQueueErrorText('');
            const cardIds = parseCardLoopQueueCardIds();
            const blast = getCardLoopQueueBlastPayload();
            const result = await window.electronAPI.cardLoopQueueEnqueueMissing({
                provider: blast.provider,
                paidBlastProviders: blast.paidBlastProviders,
                providerCaps: blast.providerCaps,
                providerConcurrency: blast.providerConcurrency,
                allowFallback: cardLoopQueueAllowFallback,
                paidBlast: cardLoopQueuePaidBlast,
                maxQueue: cardLoopQueueMaxQueue,
                maxConcurrency: blast.maxConcurrency,
                reason: cardLoopQueueReason.trim() || 'loop-backfill',
                cardIds: cardIds.length > 0 ? cardIds : undefined,
                maxAttempts: Math.max(1, Math.floor(Number(cardLoopQueueMaxAttempts) || 3)),
            });
            setCardLoopQueueLastEnqueueResult(result);
            if (result?.ok) {
                setCardLoopQueueStatusText(`Queued ${result.enqueued} new loop task(s), updated ${result.updated}, ${result.eligible} eligible`);
            } else if (Array.isArray(result?.errors) && result.errors.length > 0) {
                setCardLoopQueueErrorText(result.errors.slice(0, 5).join(' | '));
            } else {
                setCardLoopQueueErrorText('Failed to enqueue missing loop candidates');
            }
            await loadCardLoopQueueStatus(true);
        } catch (err: any) {
            setCardLoopQueueErrorText(err?.message || 'Failed to enqueue missing loop candidates');
        } finally {
            setCardLoopQueueEnqueuing(false);
        }
    };

    const handleCardLoopQueueAddManual = async () => {
        if (!window.electronAPI?.cardLoopQueueAdd) return;
        try {
            setCardLoopQueueEnqueuing(true);
            setCardLoopQueueStatusText('');
            setCardLoopQueueErrorText('');
            const cardId = cardLoopQueueManualCardId.trim();
            const imagePath = cardLoopQueueManualImagePath.trim();
            if (!cardId || !imagePath) {
                setCardLoopQueueErrorText('Manual add needs a card id and local image path');
                return;
            }
            const blast = getCardLoopQueueBlastPayload();
            const result = await window.electronAPI.cardLoopQueueAdd({
                cardId,
                parentCardId: cardId,
                imageId: cardId,
                imagePath,
                provider: blast.provider,
                paidBlastProviders: blast.paidBlastProviders,
                providerCaps: blast.providerCaps,
                providerConcurrency: blast.providerConcurrency,
                allowFallback: cardLoopQueueAllowFallback,
                paidBlast: cardLoopQueuePaidBlast,
                maxQueue: cardLoopQueueMaxQueue,
                maxConcurrency: blast.maxConcurrency,
                maxAttempts: Math.max(1, Math.floor(Number(cardLoopQueueMaxAttempts) || 3)),
                reason: cardLoopQueueReason.trim() || 'manual',
                originalPrompt: cardLoopQueueManualPrompt.trim() || undefined,
            });
            if (result?.ok) {
                setCardLoopQueueStatusText(`${result.updated ? 'Updated' : 'Added'} loop task ${result.taskId}`);
                setCardLoopQueueManualCardId('');
                setCardLoopQueueManualImagePath('');
                setCardLoopQueueManualPrompt('');
            } else {
                setCardLoopQueueErrorText(result?.error || 'Manual loop task add failed');
            }
            await loadCardLoopQueueStatus(true);
        } catch (err: any) {
            setCardLoopQueueErrorText(err?.message || 'Manual loop task add failed');
        } finally {
            setCardLoopQueueEnqueuing(false);
        }
    };

    const handleCardLoopQueueStart = async () => {
        if (!window.electronAPI?.cardLoopQueueStart) return;
        try {
            setCardLoopQueueStarting(true);
            setCardLoopQueueStatusText('');
            setCardLoopQueueErrorText('');
            const wasRunning = !!cardLoopQueueStatus?.running;
            const blast = getCardLoopQueueBlastPayload();
            const next = await window.electronAPI.cardLoopQueueStart({
                provider: blast.provider,
                paidBlastProviders: blast.paidBlastProviders,
                providerCaps: blast.providerCaps,
                providerConcurrency: blast.providerConcurrency,
                allowFallback: cardLoopQueueAllowFallback,
                keepAlive: cardLoopQueueKeepAlive,
                autoScan: cardLoopQueueAutoScan,
                scanIntervalMs: 60_000,
                paidBlast: cardLoopQueuePaidBlast,
                maxQueue: cardLoopQueueMaxQueue,
                maxConcurrency: blast.maxConcurrency,
            });
            setCardLoopQueueStatus(next);
            setCardLoopQueueStatusText(`${wasRunning ? 'Loop queue settings applied' : 'Loop queue started'}${cardLoopQueueKeepAlive ? ' in keep-alive mode' : ''}${blast.blastEnabled ? ` with ${blast.paidBlastProviders?.length || 0} provider lanes` : ''}`);
        } catch (err: any) {
            setCardLoopQueueErrorText(err?.message || 'Failed to start card loop queue');
        } finally {
            setCardLoopQueueStarting(false);
        }
    };

    const handleCardLoopQueueStop = async () => {
        if (!window.electronAPI?.cardLoopQueueStop) return;
        try {
            setCardLoopQueueStopping(true);
            setCardLoopQueueStatusText('');
            setCardLoopQueueErrorText('');
            const next = await window.electronAPI.cardLoopQueueStop();
            setCardLoopQueueStatus(next);
            setCardLoopQueueStatusText('Loop queue stop requested');
        } catch (err: any) {
            setCardLoopQueueErrorText(err?.message || 'Failed to stop card loop queue');
        } finally {
            setCardLoopQueueStopping(false);
        }
    };

    const handleCardLoopQueueDrain = async () => {
        if (!window.electronAPI?.cardLoopQueueDrain) return;
        try {
            setCardLoopQueueDraining(true);
            setCardLoopQueueStatusText('');
            setCardLoopQueueErrorText('');
            const blast = getCardLoopQueueBlastPayload();
            const result = await window.electronAPI.cardLoopQueueDrain({
                provider: blast.provider,
                paidBlastProviders: blast.paidBlastProviders,
                providerCaps: blast.providerCaps,
                providerConcurrency: blast.providerConcurrency,
                allowFallback: cardLoopQueueAllowFallback,
                paidBlast: cardLoopQueuePaidBlast,
                maxQueue: cardLoopQueueMaxQueue,
                maxConcurrency: blast.maxConcurrency,
            });
            const next = await loadCardLoopQueueStatus(true);
            if (result?.ok) {
                setCardLoopQueueStatusText(`Drain complete: ${result.processed} processed, ${result.errors} error(s)`);
            } else {
                setCardLoopQueueErrorText(result?.lastError || next?.lastError || 'Card loop queue drain failed');
            }
        } catch (err: any) {
            setCardLoopQueueErrorText(err?.message || 'Failed to drain card loop queue');
        } finally {
            setCardLoopQueueDraining(false);
        }
    };

    const handleCardLoopQueueDeleteTask = async (taskId: string) => {
        if (!window.electronAPI?.cardLoopQueueDelete) return;
        try {
            setCardLoopQueueMutatingTaskId(taskId);
            const result = await window.electronAPI.cardLoopQueueDelete({ taskId, reason: 'admin-ui' });
            if (!result?.ok) setCardLoopQueueErrorText(result?.error || 'Could not delete loop task');
            else setCardLoopQueueStatusText(`Deleted loop task ${taskId}`);
            await loadCardLoopQueueStatus(true);
        } catch (err: any) {
            setCardLoopQueueErrorText(err?.message || 'Could not delete loop task');
        } finally {
            setCardLoopQueueMutatingTaskId(null);
        }
    };

    const handleCardLoopQueueUpdateTaskProvider = async (taskId: string, provider: CardLoopQueueProvider) => {
        if (!window.electronAPI?.cardLoopQueueUpdate) return;
        try {
            setCardLoopQueueMutatingTaskId(taskId);
            const result = await window.electronAPI.cardLoopQueueUpdate({ taskId, patch: { provider } });
            if (!result?.ok) setCardLoopQueueErrorText(result?.error || 'Could not update loop task');
            else setCardLoopQueueStatusText(`Updated ${taskId} provider to ${provider}`);
            await loadCardLoopQueueStatus(true);
        } catch (err: any) {
            setCardLoopQueueErrorText(err?.message || 'Could not update loop task');
        } finally {
            setCardLoopQueueMutatingTaskId(null);
        }
    };

    useEffect(() => {
        let active = true;
        const unsubscribe = window.electronAPI?.onCardLoopQueueStatus?.((nextStatus: any) => {
            if (!active) return;
            setCardLoopQueueStatus(nextStatus);
            setCardLoopQueueErrorText(nextStatus?.lastError || '');
        });
        loadCardLoopQueueStatus(true);
        loadCardLoopQueueTelemetry();
        const telemetryInterval = window.setInterval(() => {
            loadCardLoopQueueTelemetry();
        }, 15000);
        return () => {
            active = false;
            window.clearInterval(telemetryInterval);
            if (typeof unsubscribe === 'function') {
                unsubscribe();
            }
        };
    }, []);

    const selectedEntry = selectedId
        ? entries.find((e) => e.id === selectedId) || null
        : null;
    const cardImageQueueActiveTask = cardImageQueueStatus?.activeTask || null;
    const cardImageQueueRecentCompletions = Array.isArray(cardImageQueueStatus?.recentCompletions)
        ? cardImageQueueStatus.recentCompletions.slice(0, 5)
        : [];
    const cardImageQueueTasks = Array.isArray(cardImageQueueStatus?.tasks)
        ? cardImageQueueStatus.tasks.slice(0, 12)
        : [];
    const cardImageQueueHasApi = typeof window !== 'undefined' && !!window.electronAPI?.cardImageQueueStatus;
    const cardLoopQueueActiveTask = cardLoopQueueStatus?.activeTask || null;
    const cardLoopQueueTasks = Array.isArray(cardLoopQueueStatus?.tasks)
        ? cardLoopQueueStatus.tasks.slice(0, 12)
        : [];
    const cardLoopQueueRecentCompletions = Array.isArray(cardLoopQueueStatus?.recentCompletions)
        ? cardLoopQueueStatus.recentCompletions.slice(0, 5)
        : [];
    const cardLoopQueueTelemetryProviders = Array.isArray(cardLoopQueueTelemetry?.providers)
        ? cardLoopQueueTelemetry.providers
        : [];
    const cardLoopQueueProviderStats = Array.isArray(cardLoopQueueStatus?.providerStats)
        ? cardLoopQueueStatus.providerStats
        : [];
    const cardLoopQueueHasApi = typeof window !== 'undefined' && !!window.electronAPI?.cardLoopQueueStatus;
    const bootVideoItems = Array.isArray(bootVideoQueue?.items) ? bootVideoQueue.items : [];
    const bootVideoDir = bootVideoQueue?.dir || '.vibes';
    const bootVideoHasApi = typeof window !== 'undefined' && !!window.electronAPI?.hapaBootVideosList;
    const cardLoopQueueOperatorError = cardLoopQueueErrorText
        ? formatProviderErrorForOperator(
            normalizeProviderErrorForRenderer(cardLoopQueueErrorText, {
                provider: 'unknown',
                model: cardLoopQueueProvider,
            }),
        )
        : null;
    const cardImageQueueOperatorError = cardImageQueueErrorText
        ? formatProviderErrorForOperator(
            normalizeProviderErrorForRenderer(cardImageQueueErrorText, {
                provider: cardImageQueueProvider === 'gemini' ? 'gemini' : 'unknown',
                model: cardImageQueueProvider,
            }),
        )
        : null;

    return (
        <PageContainer>
            <style>{`
                .glass-panel {
                    background: rgba(17, 24, 39, 0.6);
                    backdrop-filter: blur(12px);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
                }
                .glass-panel:hover {
                    border-color: rgba(255, 255, 255, 0.15);
                }
                .section-label {
                    font-size: 0.7rem;
                    letter-spacing: 0.1em;
                    text-transform: uppercase;
                    color: rgba(156, 163, 175, 0.8);
                    font-family: monospace;
                    margin-bottom: 0.5rem;
                }
                .input-base {
                    background: rgba(17, 24, 39, 0.4);
                    border: 1px solid rgba(75, 85, 99, 0.5);
                    color: white;
                    transition: all 0.2s;
                }
                .input-base:focus {
                    border-color: rgba(59, 130, 246, 0.5);
                    box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.1);
                    outline: none;
                }
                .btn-primary {
                    background: rgba(59, 130, 246, 0.2);
                    border: 1px solid rgba(59, 130, 246, 0.4);
                    color: #60a5fa;
                    transition: all 0.2s;
                }
                .btn-primary:hover {
                    background: rgba(59, 130, 246, 0.3);
                    border-color: rgba(59, 130, 246, 0.6);
                    color: #93c5fd;
                }
                .custom-scrollbar::-webkit-scrollbar {
                    width: 6px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: rgba(0, 0, 0, 0.2);
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: rgba(255, 255, 255, 0.1);
                    border-radius: 3px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: rgba(255, 255, 255, 0.2);
                }
                .queue-panel-live {
                    position: relative;
                    border-color: rgba(34, 211, 238, 0.22);
                }
                .queue-panel-live::after {
                    content: "";
                    position: absolute;
                    left: 0;
                    right: 0;
                    top: 0;
                    height: 1px;
                    background: linear-gradient(90deg, transparent, rgba(34, 211, 238, 0.82), rgba(217, 70, 239, 0.72), transparent);
                    animation: queue-scanline 2.1s linear infinite;
                    pointer-events: none;
                }
                .queue-panel-live.is-fuchsia {
                    border-color: rgba(232, 121, 249, 0.22);
                }
                .queue-panel-live.is-fuchsia::after {
                    background: linear-gradient(90deg, transparent, rgba(232, 121, 249, 0.82), rgba(45, 212, 191, 0.62), transparent);
                }
                .queue-activity {
                    display: flex;
                    align-items: center;
                    gap: 0.75rem;
                    min-height: 3.25rem;
                    border: 1px solid rgba(255, 255, 255, 0.06);
                    background: rgba(0, 0, 0, 0.22);
                    border-radius: 0.5rem;
                    padding: 0.65rem 0.75rem;
                    overflow: hidden;
                    position: relative;
                }
                .queue-activity.is-active::before {
                    content: "";
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(110deg, transparent 0%, rgba(255,255,255,0.07) 45%, transparent 70%);
                    transform: translateX(-100%);
                    animation: queue-sheen 1.55s ease-in-out infinite;
                }
                .queue-activity-light {
                    width: 1.45rem;
                    height: 1.45rem;
                    border-radius: 999px;
                    border: 1px solid rgba(255, 255, 255, 0.16);
                    background: rgba(15, 23, 42, 0.8);
                    box-shadow: inset 0 0 12px rgba(255,255,255,0.06);
                    flex: 0 0 auto;
                    position: relative;
                }
                .queue-activity.is-active .queue-activity-light::before {
                    content: "";
                    position: absolute;
                    inset: 0.25rem;
                    border-radius: 999px;
                    background: #22d3ee;
                    box-shadow: 0 0 18px rgba(34, 211, 238, 0.9);
                    animation: queue-pulse 1.2s ease-in-out infinite;
                }
                .queue-activity.is-fuchsia.is-active .queue-activity-light::before {
                    background: #e879f9;
                    box-shadow: 0 0 18px rgba(232, 121, 249, 0.9);
                }
                .queue-dot-spinner {
                    width: 0.8rem;
                    height: 0.8rem;
                    border-radius: 999px;
                    border: 2px solid rgba(255,255,255,0.22);
                    border-top-color: currentColor;
                    animation: queue-spin 0.8s linear infinite;
                }
                .queue-preview {
                    width: 5.75rem;
                    height: 4.35rem;
                    border-radius: 0.5rem;
                    overflow: hidden;
                    border: 1px solid rgba(255, 255, 255, 0.09);
                    background: rgba(3, 7, 18, 0.72);
                    flex: 0 0 auto;
                    position: relative;
                    cursor: pointer;
                    transition: border-color 0.2s, box-shadow 0.2s;
                }
                .queue-preview:hover {
                    border-color: rgba(255, 255, 255, 0.22);
                    box-shadow: 0 0 8px rgba(255, 255, 255, 0.08);
                }
                .queue-preview-modal-overlay {
                    position: fixed;
                    inset: 0;
                    background: rgba(3, 7, 18, 0.88);
                    backdrop-filter: blur(12px);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    z-index: 9999;
                    animation: queue-fade-in 0.2s ease-out;
                }
                .queue-preview-modal-container {
                    background: rgba(17, 24, 39, 0.95);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 12px;
                    padding: 1.5rem;
                    max-width: 90vw;
                    max-height: 90vh;
                    display: flex;
                    flex-direction: column;
                    gap: 1rem;
                    position: relative;
                    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);
                }
                .queue-preview-modal-close {
                    position: absolute;
                    top: 1rem;
                    right: 1rem;
                    background: rgba(255, 255, 255, 0.1);
                    border: none;
                    color: white;
                    width: 2rem;
                    height: 2rem;
                    border-radius: 999px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                    transition: background 0.2s;
                }
                .queue-preview-modal-close:hover {
                    background: rgba(255, 255, 255, 0.2);
                }
                .queue-preview-modal-media {
                    max-width: 100%;
                    max-height: 70vh;
                    object-fit: contain;
                    border-radius: 6px;
                    border: 1px solid rgba(255, 255, 255, 0.05);
                }
                .queue-preview-modal-info {
                    color: white;
                }
                .queue-preview-modal-title {
                    font-size: 1.1rem;
                    font-weight: 600;
                }
                .queue-preview-modal-path {
                    font-size: 0.8rem;
                    color: #9ca3af;
                    word-break: break-all;
                    margin-top: 0.25rem;
                }
                @keyframes queue-fade-in {
                    from { opacity: 0; }
                    to { opacity: 1; }
                }
                .queue-preview.is-active {
                    border-color: rgba(34, 211, 238, 0.55);
                    box-shadow: 0 0 0 1px rgba(34, 211, 238, 0.16), 0 0 24px rgba(34, 211, 238, 0.12);
                }
                .queue-preview.is-fuchsia.is-active {
                    border-color: rgba(232, 121, 249, 0.55);
                    box-shadow: 0 0 0 1px rgba(232, 121, 249, 0.16), 0 0 24px rgba(232, 121, 249, 0.12);
                }
                .queue-preview.is-active::after {
                    content: "";
                    position: absolute;
                    inset: 0;
                    background: linear-gradient(180deg, transparent, rgba(34, 211, 238, 0.2), transparent);
                    transform: translateY(-100%);
                    animation: queue-preview-scan 1.8s linear infinite;
                    pointer-events: none;
                }
                .queue-preview-media {
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                    display: block;
                }
                .queue-preview video.queue-preview-media {
                    background: rgba(3, 7, 18, 0.92);
                }
                .queue-preview-state {
                    position: absolute;
                    left: 0.3rem;
                    bottom: 0.25rem;
                    max-width: calc(100% - 0.6rem);
                    padding: 0.05rem 0.28rem;
                    border-radius: 0.25rem;
                    background: rgba(3, 7, 18, 0.68);
                    color: rgba(226, 232, 240, 0.76);
                    font-size: 0.52rem;
                    line-height: 1rem;
                    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    pointer-events: none;
                }
                .queue-preview-state.is-error {
                    color: #fecaca;
                    background: rgba(127, 29, 29, 0.82);
                }
                .queue-preview-fallback {
                    width: 100%;
                    height: 100%;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 0.25rem;
                    padding: 0.45rem;
                    color: rgba(209, 213, 219, 0.88);
                    font-family: monospace;
                    font-size: 0.58rem;
                    line-height: 1.1;
                    text-align: center;
                }
                .queue-preview-initials {
                    font-size: 0.9rem;
                    color: white;
                    letter-spacing: 0.08em;
                    font-weight: 700;
                }
                .queue-preview-text {
                    display: -webkit-box;
                    -webkit-line-clamp: 2;
                    -webkit-box-orient: vertical;
                    overflow: hidden;
                    color: rgba(156, 163, 175, 0.95);
                }
                .queue-text-clamp {
                    display: -webkit-box;
                    -webkit-line-clamp: 2;
                    -webkit-box-orient: vertical;
                    overflow: hidden;
                }
                .queue-preview-label {
                    position: absolute;
                    left: 0.25rem;
                    right: 0.25rem;
                    bottom: 0.25rem;
                    padding: 0.1rem 0.25rem;
                    border-radius: 0.25rem;
                    background: rgba(0,0,0,0.58);
                    color: rgba(255,255,255,0.82);
                    font-size: 0.52rem;
                    font-family: monospace;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
                .queue-row-live {
                    border-color: rgba(34, 211, 238, 0.25);
                    background: rgba(8, 47, 73, 0.16);
                }
                .queue-row-live.is-fuchsia {
                    border-color: rgba(232, 121, 249, 0.25);
                    background: rgba(112, 26, 117, 0.14);
                }
                @keyframes queue-spin { to { transform: rotate(360deg); } }
                @keyframes queue-scanline {
                    0% { transform: translateX(-100%); opacity: 0; }
                    15% { opacity: 1; }
                    85% { opacity: 1; }
                    100% { transform: translateX(100%); opacity: 0; }
                }
                @keyframes queue-sheen {
                    0% { transform: translateX(-100%); }
                    100% { transform: translateX(120%); }
                }
                @keyframes queue-pulse {
                    0%, 100% { transform: scale(0.78); opacity: 0.65; }
                    50% { transform: scale(1); opacity: 1; }
                }
                @keyframes queue-preview-scan {
                    0% { transform: translateY(-100%); }
                    100% { transform: translateY(100%); }
                }
            `}</style>

            <div className="w-full max-w-[1600px] mx-auto pb-24">
                {/* Header */}
                <div className="flex items-end justify-between border-b border-gray-800 pb-6 mb-8">
                    <div>
                        <h2 className="text-3xl font-bold text-white tracking-tight flex items-center gap-3">
                            <rux-icon icon={isHealing ? 'healing' : 'settings-remote'} size="large"></rux-icon>
                            {isHealing ? 'MEDIA HEALING' : 'ADMIN CONSOLE'} <span className={`${isHealing ? 'text-fuchsia-400' : 'text-red-400'} text-lg font-mono font-normal opacity-80`}>// {isHealing ? 'IMAGE + VIDEO BACKFILL' : 'SYSTEM OVERVIEW'}</span>
                        </h2>
                        <p className="text-gray-400 mt-2 font-mono text-xs tracking-wide pl-12">
                            {isHealing ? 'FIND MISSING CARD MEDIA, GENERATE REPLACEMENTS, AND CONTROL CMS GENERATION TEMPLATES' : 'MANAGE SYSTEM SETTINGS AND INSPECT REQUEST LOGS'}
                        </p>
                    </div>
                </div>

                <div className={`grid grid-cols-1 ${isHealing ? '' : 'lg:grid-cols-3 h-[calc(100vh-250px)]'} gap-8`}>
                    {/* Left Column: Controls & Logs */}
                    {!isHealing && (
                    <div className="space-y-6 flex flex-col h-full">
                        {/* System Controls */}
                        <div className="space-y-2">
                            <div className="flex items-center gap-2 text-red-400 font-bold tracking-widest text-xs uppercase mb-2">
                                <rux-icon icon="tune" size="extra-small"></rux-icon>
                                System Controls
                            </div>
                            <div className="glass-panel p-4 rounded-xl relative overflow-hidden">
                                <div className="absolute top-0 left-0 w-1 h-full bg-red-500 opacity-60"></div>
                                <div className="flex items-center justify-between mb-3">
                                    <span className="text-xs font-bold text-white">AUDIO PROCESSING MODE</span>
                                    {settingsStatus && (
                                        <span className="text-[10px] text-green-400 font-mono animate-pulse">{settingsStatus}</span>
                                    )}
                                </div>
                                <div className="flex gap-4">
                                    <label className={`flex-1 cursor-pointer p-2 rounded border transition-all ${audioMode === 'transcribe' ? 'bg-red-500/20 border-red-500/50' : 'bg-gray-900/50 border-gray-700 hover:border-gray-600'}`}>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="radio"
                                                name="audio-mode"
                                                value="transcribe"
                                                checked={audioMode === 'transcribe'}
                                                onChange={() => handleAudioModeChange('transcribe')}
                                                disabled={settingsSaving}
                                                className="hidden"
                                            />
                                            <div className={`w-2 h-2 rounded-full ${audioMode === 'transcribe' ? 'bg-red-400' : 'bg-gray-600'}`}></div>
                                            <span className="text-xs font-mono text-gray-300">TRANSCRIBE</span>
                                        </div>
                                    </label>
                                    <label className={`flex-1 cursor-pointer p-2 rounded border transition-all ${audioMode === 'realtime' ? 'bg-red-500/20 border-red-500/50' : 'bg-gray-900/50 border-gray-700 hover:border-gray-600'}`}>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="radio"
                                                name="audio-mode"
                                                value="realtime"
                                                checked={audioMode === 'realtime'}
                                                onChange={() => handleAudioModeChange('realtime')}
                                                disabled={settingsSaving}
                                                className="hidden"
                                            />
                                            <div className={`w-2 h-2 rounded-full ${audioMode === 'realtime' ? 'bg-red-400' : 'bg-gray-600'}`}></div>
                                            <span className="text-xs font-mono text-gray-300">REALTIME</span>
                                        </div>
                                    </label>
                                </div>
                                <div className="border-t border-gray-800 mt-4 pt-4 space-y-3">
                                    <div className="flex items-center justify-between gap-3">
                                        <div>
                                            <div className="text-xs font-bold text-white">HAPA BOOT VIDEO QUEUE</div>
                                            <div className="text-[10px] text-gray-500 font-mono truncate max-w-[260px]">{bootVideoDir}</div>
                                        </div>
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() => loadBootVideoQueue()}
                                                disabled={bootVideoBusy || !bootVideoHasApi}
                                                className="px-2 py-1 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-900 disabled:text-gray-600 text-gray-200 text-[10px] rounded font-mono"
                                                title="Refresh boot video queue"
                                            >
                                                Refresh
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleBootVideoOpenFolder}
                                                disabled={bootVideoBusy || !bootVideoHasApi}
                                                className="px-2 py-1 bg-red-900/40 hover:bg-red-800/60 disabled:bg-gray-900 disabled:text-gray-600 text-red-200 text-[10px] rounded font-mono"
                                                title="Open the .vibes boot video folder"
                                            >
                                                Open Folder
                                            </button>
                                        </div>
                                    </div>
                                    <div
                                        onDrop={handleBootVideoDrop}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setBootVideoDragActive(true);
                                        }}
                                        onDragEnter={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setBootVideoDragActive(true);
                                        }}
                                        onDragLeave={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setBootVideoDragActive(false);
                                        }}
                                        className={`border border-dashed rounded-lg p-3 transition-colors ${bootVideoDragActive ? 'border-red-400 bg-red-500/15' : 'border-red-500/25 bg-black/20'}`}
                                    >
                                        <div className="flex items-center gap-2 text-xs font-mono text-gray-300">
                                            <rux-icon icon="video-library" size="small"></rux-icon>
                                            <span>Drop videos or video cards</span>
                                            <span className="ml-auto text-[10px] text-gray-500">{bootVideoItems.length} queued</span>
                                        </div>
                                        <div className="text-[10px] text-gray-600 font-mono mt-1">mp4, webm, mov, m4v</div>
                                    </div>
                                    {(bootVideoStatus || bootVideoError) && (
                                        <div className={`text-[10px] font-mono ${bootVideoError ? 'text-red-400' : 'text-emerald-400'}`}>
                                            {bootVideoError || bootVideoStatus}
                                        </div>
                                    )}
                                    <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                                        {bootVideoItems.length > 0 ? (
                                            bootVideoItems.slice(0, 8).map((item: any) => (
                                                <div key={item.path || item.name} className="flex gap-2 items-center bg-black/20 border border-white/5 rounded-lg p-2">
                                                    <video
                                                        src={item.fileUrl}
                                                        className="w-16 h-10 object-cover rounded bg-black border border-white/10"
                                                        muted
                                                        playsInline
                                                        preload="metadata"
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-[11px] text-white font-mono truncate">{item.name}</div>
                                                        <div className="text-[10px] text-gray-500 font-mono">
                                                            {typeof item.size === 'number' ? `${(item.size / 1024 / 1024).toFixed(1)} MB` : 'size n/a'}
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleBootVideoRemove(item)}
                                                        disabled={bootVideoBusy}
                                                        className="px-2 py-1 bg-red-950/50 hover:bg-red-900/70 disabled:bg-gray-900 disabled:text-gray-600 text-red-200 text-[10px] rounded font-mono"
                                                        title="Remove from boot video queue"
                                                    >
                                                        Remove
                                                    </button>
                                                </div>
                                            ))
                                        ) : (
                                            <div className="text-[10px] text-gray-600 font-mono bg-black/20 border border-white/5 rounded-lg p-2">No boot videos queued.</div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Vertex AI Configuration - PRIMARY PROVIDER */}
                        <div className="space-y-2">
                            <div className="flex items-center gap-2 text-emerald-400 font-bold tracking-widest text-xs uppercase mb-2">
                                <rux-icon icon="cloud" size="extra-small"></rux-icon>
                                Vertex AI (Default Provider)
                            </div>
                            <div className="glass-panel p-4 rounded-xl relative overflow-hidden">
                                <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500 opacity-60"></div>

                                {/* Enable Toggle */}
                                <div className="flex items-center justify-between mb-4">
                                    <span className="text-xs font-bold text-white">ENABLE VERTEX AI</span>
                                    <label className="relative inline-flex items-center cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={vertexSettings.enabled}
                                            onChange={(e) => setVertexSettings(prev => ({ ...prev, enabled: e.target.checked }))}
                                            className="sr-only peer"
                                        />
                                        <div className="w-9 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                                    </label>
                                </div>

                                {/* Project ID */}
                                <div className="mb-3">
                                    <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                        Google Cloud Project ID
                                    </label>
                                    <input
                                        type="text"
                                        value={vertexSettings.projectId}
                                        onChange={(e) => setVertexSettings(prev => ({ ...prev, projectId: e.target.value }))}
                                        placeholder="my-gcp-project-id"
                                        className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                                    />
                                </div>

                                {/* Region */}
                                <div className="mb-3">
                                    <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                        Region
                                    </label>
                                    <select
                                        value={vertexSettings.region}
                                        onChange={(e) => setVertexSettings(prev => ({ ...prev, region: e.target.value }))}
                                        className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                                    >
                                        <option value="us-central1">US Central (Iowa)</option>
                                        <option value="us-east4">US East (Virginia)</option>
                                        <option value="us-west1">US West (Oregon)</option>
                                        <option value="europe-west4">Europe West (Netherlands)</option>
                                        <option value="asia-northeast1">Asia Northeast (Tokyo)</option>
                                    </select>
                                </div>

                                {/* API Key */}
                                <div className="mb-4">
                                    <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                        Vertex AI API Key
                                    </label>
                                    <input
                                        type="password"
                                        value={vertexSettings.apiKey}
                                        onChange={(e) => setVertexSettings(prev => ({ ...prev, apiKey: e.target.value }))}
                                        placeholder="Enter your Vertex AI API key"
                                        className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                                    />
                                </div>

                                {/* Service Account Key File (Optional) */}
                                <div className="mb-4">
                                    <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                        Service Account Key File (Optional)
                                    </label>
                                    <div className="text-[9px] text-gray-500 mb-1.5 leading-tight">
                                        Required for advanced features (e.g., Veo Video) on regional endpoints.
                                        Path to your downloaded JSON key.
                                    </div>
                                    <input
                                        type="text"
                                        value={vertexSettings.keyFilePath || ''}
                                        onChange={(e) => setVertexSettings(prev => ({ ...prev, keyFilePath: e.target.value }))}
                                        onDrop={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                                                const file = e.dataTransfer.files[0];
                                                // Electron/Chrome exposes full path on File object
                                                const filePath = (file as any).path;
                                                if (filePath) {
                                                    setVertexSettings(prev => ({ ...prev, keyFilePath: filePath }));
                                                }
                                            }
                                        }}
                                        onDragOver={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                        }}
                                        placeholder="C:\path\to\service-account-key.json (Drag & Drop file here)"
                                        className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                                    />
                                </div>

                                {/* Model Shortcuts */}
                                <div className="border-t border-gray-700 pt-3 mb-3">
                                    <div className="text-[10px] text-gray-400 uppercase tracking-wider mb-2">Default Models</div>
                                    <div className="grid grid-cols-2 gap-2 text-[10px]">
                                        <div className="flex justify-between items-center bg-gray-800/50 rounded px-2 py-1">
                                            <span className="text-emerald-300">Smart LLM</span>
                                            <span className="text-gray-400 font-mono">Gemini 2.5 Pro</span>
                                        </div>
                                        <div className="flex justify-between items-center bg-gray-800/50 rounded px-2 py-1">
                                            <span className="text-emerald-300">Fast LLM</span>
                                            <span className="text-gray-400 font-mono">Gemini 2.5 Flash</span>
                                        </div>
                                        <div className="flex justify-between items-center bg-gray-800/50 rounded px-2 py-1">
                                            <span className="text-emerald-300">Pro Image</span>
                                            <span className="text-gray-400 font-mono">Imagen 3</span>
                                        </div>
                                        <div className="flex justify-between items-center bg-gray-800/50 rounded px-2 py-1">
                                            <span className="text-emerald-300">Common Image</span>
                                            <span className="text-gray-400 font-mono">Gemini 2.0 Flash</span>
                                        </div>
                                        <div className="flex justify-between items-center bg-gray-800/50 rounded px-2 py-1 col-span-2">
                                            <span className="text-emerald-300">Video</span>
                                            <span className="text-gray-400 font-mono">Veo 2</span>
                                        </div>
                                    </div>
                                </div>

                                {/* Actions */}
                                <div className="flex gap-2">
                                    <button
                                        onClick={handleSaveVertexSettings}
                                        disabled={vertexSaving}
                                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-gray-600 text-white text-xs rounded transition-colors font-mono"
                                    >
                                        {vertexSaving ? 'Saving...' : 'Save Settings'}
                                    </button>
                                    <button
                                        onClick={handleTestVertexConnection}
                                        disabled={vertexTesting || !vertexSettings.projectId || !vertexSettings.apiKey}
                                        className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                    >
                                        {vertexTesting ? 'Testing...' : 'Test Connection'}
                                    </button>
                                </div>
                                {vertexStatus && (
                                    <div className={`mt-2 text-xs font-mono ${vertexStatus.includes('success') || vertexStatus.includes('Saved') ? 'text-emerald-400' : 'text-red-400'}`}>
                                        {vertexStatus}
                                    </div>
                                )}

                                <div className="mt-3 text-[9px] text-gray-500 font-mono">
                                    Vertex AI provides enterprise-grade access to Gemini 2.5, Imagen 3, and Veo 2
                                </div>
                            </div>
                        </div>

                        {/* Image Generation Settings */}
                        <div className="space-y-2">
                            <div className="flex items-center gap-2 text-cyan-400 font-bold tracking-widest text-xs uppercase mb-2">
                                <rux-icon icon="image" size="extra-small"></rux-icon>
                                Image Generation (Legacy)
                            </div>
                            <div className="glass-panel p-4 rounded-xl relative overflow-hidden">
                                <div className="absolute top-0 left-0 w-1 h-full bg-cyan-500 opacity-60"></div>
                                <div className="flex items-center justify-between mb-3">
                                    <span className="text-xs font-bold text-white">AI IMAGE DEFAULTS (Google AI Studio)</span>
                                    {imageGenStatus && (
                                        <span className={`text-[10px] font-mono animate-pulse ${imageGenStatus === 'Saved' ? 'text-green-400' : 'text-cyan-400'}`}>
                                            {imageGenStatus}
                                        </span>
                                    )}
                                </div>

                                {/* Image Model Selector */}
                                <div className="mb-4">
                                    <label className="text-[10px] text-gray-400 uppercase tracking-wider block mb-1">
                                        Image Generation Model
                                    </label>
                                    <select
                                        value={imageGenSettings.defaultImageModel}
                                        onChange={(e) => handleImageGenSettingsChange('defaultImageModel', e.target.value)}
                                        className="w-full bg-gray-900/80 border border-gray-700 rounded px-3 py-2 text-xs text-gray-200 focus:border-cyan-500 focus:outline-none"
                                        title="Select the model for generating images"
                                    >
                                        {imageModels.length > 0 ? (
                                            imageModels.map(m => (
                                                <option key={m.name} value={m.name}>{m.displayName}</option>
                                            ))
                                        ) : (
                                            <>
                                                <option value="gemini-2.0-flash-preview-image-generation">Gemini 2.0 Flash Image</option>
                                                <option value="imagen-3.0-generate-002">Imagen 3</option>
                                            </>
                                        )}
                                    </select>
                                </div>

                                {/* Prompt LLM Selector */}
                                <div>
                                    <label className="text-[10px] text-gray-400 uppercase tracking-wider block mb-1">
                                        Prompt Crafting LLM
                                    </label>
                                    <select
                                        value={imageGenSettings.defaultPromptLLM}
                                        onChange={(e) => handleImageGenSettingsChange('defaultPromptLLM', e.target.value)}
                                        className="w-full bg-gray-900/80 border border-gray-700 rounded px-3 py-2 text-xs text-gray-200 focus:border-cyan-500 focus:outline-none"
                                        title="Select the LLM model for crafting image prompts"
                                    >
                                        {llmModels.length > 0 ? (
                                            llmModels.map(m => (
                                                <option key={m.name} value={m.name}>{m.displayName}</option>
                                            ))
                                        ) : (
                                            <>
                                                <option value="gemini-1.5-pro">Gemini 1.5 Pro</option>
                                                <option value="gemini-pro-latest">Gemini Pro Latest</option>
                                            </>
                                        )}
                                    </select>
                                </div>

                                <div className="mt-3 text-[9px] text-gray-500 font-mono">
                                    Used for one-click "Create Image" on cards
                                </div>
                            </div>
                        </div>

                        {/* Hell Week Pipeline Settings */}
                        <div className="space-y-2">
                            <div className="flex items-center gap-2 text-orange-400 font-bold tracking-widest text-xs uppercase mb-2">
                                <rux-icon icon="rocket" size="extra-small"></rux-icon>
                                Hell Week Pipeline
                            </div>
                            <div className="glass-panel rounded-xl p-4 relative">
                                <div className="absolute top-0 left-0 w-1 h-full bg-orange-500 opacity-60"></div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                            LLM Provider
                                        </label>
                                        <select
                                            value={pipelineSettings.llmProvider}
                                            onChange={(e) => setPipelineSettings(prev => ({ ...prev, llmProvider: e.target.value as HellWeekLlmProvider }))}
                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                                            title="Choose whether Leo and Thor use cloud models or the local MTPLX server"
                                        >
                                            <option value="cloud-auto">Cloud Auto - OpenAI, Vertex, Gemini fallback</option>
                                            <option value="local-mtplx-qwen36">Local MTPLX - Qwen 3.6</option>
                                        </select>
                                        <div className="text-[9px] text-gray-500 mt-1">Local mode bypasses paid LLM APIs for Leo and Thor</div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                            THOR Cloud LLM
                                        </label>
                                        <select
                                            value={pipelineSettings.thorModel}
                                            onChange={(e) => setPipelineSettings(prev => ({ ...prev, thorModel: e.target.value as 'fast-llm' | 'smart-llm' }))}
                                            disabled={pipelineSettings.llmProvider === 'local-mtplx-qwen36'}
                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono disabled:opacity-50"
                                            title="Default Hell Week card-writing model"
                                        >
                                            <option value="fast-llm">Fast - GPT-4o Mini</option>
                                            <option value="smart-llm">Smart - GPT-4o</option>
                                        </select>
                                        <div className="text-[9px] text-gray-500 mt-1">
                                            {pipelineSettings.llmProvider === 'local-mtplx-qwen36' ? 'Ignored while Local MTPLX is selected' : 'OpenAI direct by default, with Vertex/Gemini fallback'}
                                        </div>
                                    </div>
                                    {pipelineSettings.llmProvider === 'local-mtplx-qwen36' && (
                                        <>
                                            <div>
                                                <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                                    Local MTPLX Model
                                                </label>
                                                <input
                                                    value={pipelineSettings.localLlmModel}
                                                    onChange={(e) => setPipelineSettings(prev => ({ ...prev, localLlmModel: e.target.value }))}
                                                    className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                                                    placeholder="mtplx-qwen36-27b-optimized-speed"
                                                    title="Model id passed to the local MTPLX OpenAI-compatible server"
                                                />
                                                <div className="text-[9px] text-gray-500 mt-1">Advertised by the local MTPLX server on this Mac</div>
                                            </div>
                                            <div>
                                                <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                                    Local MTPLX Endpoint
                                                </label>
                                                <input
                                                    value={pipelineSettings.localLlmEndpoint}
                                                    onChange={(e) => setPipelineSettings(prev => ({ ...prev, localLlmEndpoint: e.target.value }))}
                                                    className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                                                    placeholder="http://127.0.0.1:8000/v1/chat/completions"
                                                    title="OpenAI-compatible chat completion URL for the local MTPLX server"
                                                />
                                                <div className="text-[9px] text-gray-500 mt-1">Launch MTPLX with quickstart/serve on port 8000</div>
                                            </div>
                                        </>
                                    )}
                                    <div>
                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                            Image Provider
                                        </label>
                                        <select
                                            value={pipelineSettings.imageProvider}
                                            onChange={(e) => setPipelineSettings(prev => ({ ...prev, imageProvider: e.target.value as HellWeekImageProvider }))}
                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                                            title="Artwork source for Hell Week card images"
                                        >
                                            <option value="hapa-ltx">Hapa LTX - ERNIE Turbo local</option>
                                            <option value="openai-image">OpenAI Image - Paid</option>
                                            <option value="hapa-media">Hapa Media Node - local</option>
                                        </select>
                                        <div className="text-[9px] text-gray-500 mt-1">Controls automatic artwork during media generation</div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                            OpenAI Image Model
                                        </label>
                                        <select
                                            value={pipelineSettings.openAIImageModel}
                                            onChange={(e) => setPipelineSettings(prev => ({ ...prev, openAIImageModel: e.target.value }))}
                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                                            title="Used when Image Provider is OpenAI Image"
                                        >
                                            <option value="gpt-image-2">gpt-image-2</option>
                                            <option value="gpt-image-1.5">gpt-image-1.5</option>
                                            <option value="gpt-image-1">gpt-image-1</option>
                                            <option value="gpt-image-1-mini">gpt-image-1-mini</option>
                                        </select>
                                        <div className="text-[9px] text-gray-500 mt-1">Paid Image API option; defaults to current GPT Image</div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                            Loop Provider
                                        </label>
                                        <select
                                            value={pipelineSettings.videoLoopProvider}
                                            onChange={(e) => setPipelineSettings(prev => ({ ...prev, videoLoopProvider: e.target.value as HellWeekVideoLoopProvider }))}
                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                                            title="Video loop source for Hell Week card images"
                                        >
                                            <option value="hapa-ltx">Hapa LTX - local LTX 2.3</option>
                                            <option value="sora-2">OpenAI Sora 2 - Paid</option>
                                            <option value="sora-2-pro">OpenAI Sora 2 Pro - Paid</option>
                                            <option value="xai-grok-imagine">xAI Grok Imagine - Paid</option>
                                            <option value="openrouter-veo-3.1">OpenRouter Veo 3.1 - Paid</option>
                                            <option value="hapa-ltx-and-sora-2">Hapa LTX + Sora 2 alternate</option>
                                        </select>
                                        <div className="text-[9px] text-gray-500 mt-1">Paid video references are resized to 1280x720 before submit</div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                            Thor Throttle (ms)
                                        </label>
                                        <input
                                            type="number"
                                            value={pipelineSettings.thorThrottleMs}
                                            onChange={(e) => setPipelineSettings(prev => ({ ...prev, thorThrottleMs: parseInt(e.target.value) || 0 }))}
                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                                            min={0}
                                            step={500}
                                            title="Delay between chunk processing (ms)"
                                            placeholder="2000"
                                        />
                                        <div className="text-[9px] text-gray-500 mt-1">Delay between chunks</div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">
                                            Media Throttle (ms)
                                        </label>
                                        <input
                                            type="number"
                                            value={pipelineSettings.mediaThrottleMs}
                                            onChange={(e) => setPipelineSettings(prev => ({ ...prev, mediaThrottleMs: parseInt(e.target.value) || 0 }))}
                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                                            min={0}
                                            step={500}
                                            title="Delay between image generations (ms)"
                                            placeholder="3000"
                                        />
                                        <div className="text-[9px] text-gray-500 mt-1">Delay between images</div>
                                    </div>
                                </div>

                                <button
                                    onClick={handleSavePipelineSettings}
                                    className="mt-3 px-3 py-1.5 bg-orange-600 hover:bg-orange-500 text-white text-xs rounded transition-colors font-mono"
                                >
                                    Save Pipeline Settings
                                </button>
                                {pipelineStatus && (
                                    <span className="ml-2 text-xs text-orange-400">{pipelineStatus}</span>
                                )}

                                <div className="mt-3 text-[9px] text-gray-500 font-mono">
                                    Hell Week can now run LLMs locally through MTPLX Qwen 3.6, and media can use paid OpenAI Image/Sora or the local Hapa nodes.
                                </div>
                            </div>
                        </div>

                        {/* Request Log */}
                        <div className="flex-1 flex flex-col min-h-0">
                            <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2 text-blue-400 font-bold tracking-widest text-xs uppercase">
                                    <rux-icon icon="history" size="extra-small"></rux-icon>
                                    Request Log
                                </div>
                                <button
                                    onClick={loadEntries}
                                    className="text-gray-400 hover:text-white transition-colors p-1 rounded hover:bg-gray-800"
                                    title="Refresh Logs"
                                >
                                    <rux-icon icon="refresh" size="small"></rux-icon>
                                </button>
                            </div>

                            <div className="glass-panel rounded-xl flex-1 overflow-hidden flex flex-col relative">
                                <div className="absolute top-0 left-0 w-1 h-full bg-blue-500 opacity-60"></div>
                                <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1">
                                    {entries.length === 0 ? (
                                        <div className="h-full flex flex-col items-center justify-center text-gray-600 opacity-50">
                                            <rux-icon icon="assignment" size="large" className="mb-2"></rux-icon>
                                            <p className="text-xs font-mono">NO LOGS FOUND</p>
                                        </div>
                                    ) : (
                                        entries.map((entry) => (
                                            <button
                                                key={entry.id}
                                                onClick={() => handleSelect(entry)}
                                                className={`w-full text-left p-3 rounded-lg border transition-all group ${entry.id === selectedId
                                                        ? 'bg-blue-500/20 border-blue-500/50'
                                                        : 'bg-transparent border-transparent hover:bg-white/5 hover:border-white/10'
                                                    }`}
                                            >
                                                <div className="flex justify-between items-start mb-1">
                                                    <span className={`text-xs font-bold font-mono ${entry.id === selectedId ? 'text-blue-300' : 'text-gray-300 group-hover:text-white'}`}>
                                                        {entry.model || 'UNKNOWN_MODEL'}
                                                    </span>
                                                    <rux-icon icon="chevron-right" size="extra-small" className={`transition-transform ${entry.id === selectedId ? 'text-blue-400 rotate-90' : 'text-gray-600'}`}></rux-icon>
                                                </div>
                                                <div className="text-[10px] text-gray-500 font-mono truncate">
                                                    ID: {entry.id}
                                                </div>
                                                <div className="text-[10px] text-gray-600 font-mono mt-1">
                                                    {new Date(entry.createdAt).toLocaleString()}
                                                </div>
                                            </button>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                    )}

                    {/* Right Column: Payload Inspector */}
                    <div className={`${isHealing ? '' : 'lg:col-span-2'} flex flex-col h-full min-h-0 gap-6`}>
                        {isHealing && <GenerationTemplatesPanel />}
                        {isHealing && (<>
                        <div className="space-y-2">
                            <div className="flex items-center gap-2 text-cyan-400 font-bold tracking-widest text-xs uppercase">
                                <rux-icon icon="video" size="extra-small"></rux-icon>
                                Card Loop Queue
                            </div>
                            <div className={`glass-panel rounded-xl p-4 relative overflow-hidden ${(cardLoopQueueStatus?.running || cardLoopQueueActiveTask || cardLoopQueueStarting || cardLoopQueueDraining || cardLoopQueueEnqueuing) ? 'queue-panel-live' : ''}`}>
                                <div className="absolute top-0 left-0 w-1 h-full bg-cyan-500 opacity-60"></div>
                                {!cardLoopQueueHasApi ? (
                                    <div className="text-xs text-gray-400 font-mono">Card loop queue API is not available in this renderer build.</div>
                                ) : (
                                    <div className="space-y-4">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <div className="text-xs font-bold text-white">LOOP BACKFILL + NODE TELEMETRY</div>
                                                <div className="text-[10px] text-gray-500 font-mono mt-1">
                                                    Updated {cardLoopQueueStatus?.updatedAt ? new Date(cardLoopQueueStatus.updatedAt).toLocaleString() : 'never'}
                                                    {cardLoopQueueStatus?.lastAutoScanAt ? ` · last scan ${new Date(cardLoopQueueStatus.lastAutoScanAt).toLocaleTimeString()}` : ''}
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    onClick={() => loadCardLoopQueueStatus()}
                                                    disabled={cardLoopQueueRefreshing}
                                                    className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                >
                                                    <QueueBusyLabel busy={cardLoopQueueRefreshing} idle="Refresh" active="Refreshing" />
                                                </button>
                                                <button
                                                    onClick={handleCardLoopQueueStart}
                                                    disabled={cardLoopQueueStarting}
                                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                >
                                                    <QueueBusyLabel busy={cardLoopQueueStarting} idle={cardLoopQueueStatus?.running ? 'Apply Lanes' : 'Start'} active={cardLoopQueueStatus?.running ? 'Applying' : 'Starting'} />
                                                </button>
                                                <button
                                                    onClick={handleCardLoopQueueDrain}
                                                    disabled={cardLoopQueueDraining}
                                                    className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                >
                                                    <QueueBusyLabel busy={cardLoopQueueDraining} idle="Drain Once" active="Draining" />
                                                </button>
                                                <button
                                                    onClick={handleCardLoopQueueStop}
                                                    disabled={cardLoopQueueStopping}
                                                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                >
                                                    <QueueBusyLabel busy={cardLoopQueueStopping} idle="Stop" active="Stopping" />
                                                </button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 xl:grid-cols-9 gap-2">
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Running</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.running ? 'yes' : 'no'}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Queued</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.queued ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Active</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.runningTasks ?? 0}/{cardLoopQueueStatus?.maxConcurrency ?? 1}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Succeeded</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.succeeded ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Failed</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.failed ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Skipped</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.skipped ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Errors</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.errors ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Videos</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.totalGeneratedVideos ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Blast</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardLoopQueueStatus?.paidBlast ? 'on' : 'off'}</div>
                                            </div>
                                        </div>

                                        <QueueActivity
                                            active={!!(cardLoopQueueStatus?.running || cardLoopQueueActiveTask)}
                                            tone="cyan"
                                            label={
                                                cardLoopQueueActiveTask
                                                    ? `${cardLoopQueueActiveTask.cardName || cardLoopQueueActiveTask.cardId} · ${cardLoopQueueActiveTask.stage || 'working'}`
                                                    : `${cardLoopQueueStatus?.queued ?? 0} queued · ${cardLoopQueueStatus?.totalGeneratedVideos ?? 0} videos generated`
                                            }
                                        />

	                                        <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
	                                            {cardLoopQueueTelemetryProviders.map((provider: any) => (
                                                <div key={provider.id} className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="text-[10px] uppercase tracking-wider text-gray-400">{provider.label}</div>
                                                        <span className={`text-[10px] font-mono ${provider.ok ? 'text-emerald-400' : provider.configured ? 'text-amber-400' : 'text-red-400'}`}>
                                                            {provider.ok ? 'online' : provider.configured ? 'check' : 'missing'}
                                                        </span>
                                                    </div>
                                                    <div className="text-[10px] text-gray-500 font-mono truncate mt-1">{provider.model || provider.baseUrl || provider.kind}</div>
                                                    <div className="text-[10px] text-gray-600 font-mono truncate mt-1">{provider.message || 'No status'}</div>
                                                </div>
	                                            ))}
	                                        </div>

                                            {cardLoopQueueProviderStats.length > 0 && (
                                                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2">
                                                    {cardLoopQueueProviderStats.map((stats: any) => {
                                                        const option = CARD_LOOP_PROVIDER_OPTIONS.find((item) => item.id === stats.provider);
                                                        return (
                                                            <div key={stats.provider} className={`bg-black/20 border rounded-lg px-3 py-2 ${stats.enabled ? 'border-cyan-500/30' : 'border-white/5'}`}>
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <div className="text-[10px] uppercase tracking-wider text-gray-400">{option?.shortLabel || stats.provider}</div>
                                                                    <span className={`text-[10px] font-mono ${stats.enabled ? 'text-cyan-300' : 'text-gray-600'}`}>{stats.running}/{stats.concurrency}</span>
                                                                </div>
                                                                <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] font-mono text-gray-400">
                                                                    <div><span className="text-gray-600">q</span> {stats.queued}</div>
                                                                    <div><span className="text-gray-600">ok</span> {stats.succeeded}</div>
                                                                    <div><span className="text-gray-600">run</span> {stats.completedThisRun}/{stats.cap}</div>
                                                                </div>
                                                                <div className="mt-2 h-1 bg-gray-800 rounded overflow-hidden">
                                                                    <div
                                                                        className="h-full bg-cyan-400"
                                                                        style={{ width: `${Math.min(100, stats.cap > 0 ? (stats.completedThisRun / stats.cap) * 100 : 0)}%` }}
                                                                    />
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                            <div className="space-y-3 xl:col-span-2">
                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                                    <div>
	                                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">Single Provider</label>
                                                        <select
                                                            value={cardLoopQueueProvider}
                                                            onChange={(e) => setCardLoopQueueProvider(e.target.value as CardLoopQueueProvider)}
                                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500 font-mono"
                                                        >
                                                            <option value="hapa-ltx">hapa-ltx (local LTX 2.3)</option>
                                                            <option value="sora-2">sora-2 (paid)</option>
                                                            <option value="sora-2-pro">sora-2-pro (paid)</option>
                                                            <option value="xai-grok-imagine">xAI Grok Imagine (paid)</option>
                                                            <option value="openrouter-veo-3.1">OpenRouter Veo 3.1 (paid)</option>
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">Max Attempts</label>
                                                        <input
                                                            type="number"
                                                            min={1}
                                                            max={10}
                                                            value={cardLoopQueueMaxAttempts}
                                                            onChange={(e) => setCardLoopQueueMaxAttempts(Math.max(1, parseInt(e.target.value || '3', 10) || 3))}
                                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500 font-mono"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">Reason</label>
                                                        <input
                                                            type="text"
                                                            value={cardLoopQueueReason}
                                                            onChange={(e) => setCardLoopQueueReason(e.target.value)}
                                                            placeholder="loop-backfill"
                                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500 font-mono"
                                                        />
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
                                                    <label className="flex items-center gap-2 text-sm text-gray-300 font-mono">
                                                        <input
                                                            type="checkbox"
                                                            checked={cardLoopQueueKeepAlive}
                                                            onChange={(e) => setCardLoopQueueKeepAlive(e.target.checked)}
                                                            className="h-4 w-4 rounded border-gray-600 bg-gray-900/50"
                                                        />
                                                        Keep running
                                                    </label>
                                                    <label className="flex items-center gap-2 text-sm text-gray-300 font-mono">
                                                        <input
                                                            type="checkbox"
                                                            checked={cardLoopQueueAutoScan}
                                                            onChange={(e) => setCardLoopQueueAutoScan(e.target.checked)}
                                                            className="h-4 w-4 rounded border-gray-600 bg-gray-900/50"
                                                        />
                                                        Auto scan
                                                    </label>
                                                    <label className="flex items-center gap-2 text-sm text-gray-300 font-mono">
                                                        <input
                                                            type="checkbox"
                                                            checked={cardLoopQueueAllowFallback}
                                                            onChange={(e) => setCardLoopQueueAllowFallback(e.target.checked)}
                                                            className="h-4 w-4 rounded border-gray-600 bg-gray-900/50"
                                                        />
                                                        Provider fallback
                                                    </label>
                                                    <label className="flex items-center gap-2 text-sm text-gray-300 font-mono">
                                                        <input
                                                            type="checkbox"
	                                                            checked={cardLoopQueuePaidBlast}
	                                                            onChange={(e) => setCardLoopQueuePaidBlast(e.target.checked)}
	                                                            className="h-4 w-4 rounded border-gray-600 bg-gray-900/50"
	                                                        />
                                                        Paid Blast
                                                    </label>
                                                    <label className="flex items-center gap-2 text-sm text-gray-300 font-mono">
                                                        <input
                                                            type="checkbox"
                                                            checked={cardLoopQueueMaxQueue}
                                                            onChange={(e) => setCardLoopQueueMaxQueue(e.target.checked)}
                                                            className="h-4 w-4 rounded border-gray-600 bg-gray-900/50"
                                                        />
                                                        Max Queue
                                                    </label>
	                                                </div>

                                                    <div className="bg-black/20 border border-cyan-500/10 rounded-lg p-4 space-y-3">
                                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                                            <div>
                                                                <div className="text-xs text-gray-300 uppercase tracking-wider font-bold">Provider Lanes</div>
                                                                <div className="text-[11px] text-gray-500 font-mono mt-1">
                                                                    Paid Blast uses every enabled lane up to that provider's cap and slot count. Max Queue can stay off when you only want lane-based throughput.
                                                                </div>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setCardLoopQueuePaidBlastProviders(DEFAULT_CARD_LOOP_PAID_BLAST_PROVIDERS);
                                                                    setCardLoopQueueProviderCaps(DEFAULT_CARD_LOOP_PROVIDER_CAPS);
                                                                    setCardLoopQueueProviderConcurrency(DEFAULT_CARD_LOOP_PROVIDER_CONCURRENCY);
                                                                }}
                                                                className="px-3 py-2 bg-cyan-900/40 hover:bg-cyan-800/60 text-cyan-200 text-xs rounded font-mono"
                                                            >
                                                                Reset lanes
                                                            </button>
                                                        </div>
                                                        <div className="space-y-2">
                                                            {CARD_LOOP_PROVIDER_OPTIONS.map((provider) => {
                                                                const checked = cardLoopQueuePaidBlastProviders.includes(provider.id);
                                                                return (
                                                                    <div
                                                                        key={provider.id}
                                                                        className={`grid grid-cols-1 lg:grid-cols-[minmax(220px,1fr)_minmax(140px,180px)_minmax(140px,180px)] gap-3 items-center border rounded-lg p-3 ${checked ? 'border-cyan-500/30 bg-cyan-500/5' : 'border-white/5 bg-black/10'}`}
                                                                    >
                                                                        <label className="flex items-center gap-3 text-sm text-white font-mono min-w-0">
                                                                            <input
                                                                                type="checkbox"
                                                                                checked={checked}
                                                                                onChange={(e) => toggleCardLoopPaidBlastProvider(provider.id, e.target.checked)}
                                                                                className="h-4 w-4 rounded border-gray-600 bg-gray-900/50"
                                                                            />
                                                                            <span className="min-w-0">
                                                                                <span className="block truncate">{provider.shortLabel}</span>
                                                                                <span className="block text-[11px] text-gray-500">{provider.paid ? 'paid provider' : 'local default'}</span>
                                                                            </span>
                                                                        </label>
                                                                        <label className="text-[10px] text-gray-500 uppercase tracking-wider font-mono">
                                                                            Cap
                                                                            <input
                                                                                type="number"
                                                                                min={0}
                                                                                max={10000}
                                                                                value={cardLoopQueueProviderCaps[provider.id] ?? 0}
                                                                                onChange={(e) => updateCardLoopProviderCap(provider.id, Number(e.target.value))}
                                                                                className="mt-1 w-full bg-gray-900/60 border border-gray-700 rounded px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-cyan-500"
                                                                            />
                                                                        </label>
                                                                        <label className="text-[10px] text-gray-500 uppercase tracking-wider font-mono">
                                                                            Concurrent Slots
                                                                            <input
                                                                                type="number"
                                                                                min={0}
                                                                                max={32}
                                                                                value={cardLoopQueueProviderConcurrency[provider.id] ?? 0}
                                                                                onChange={(e) => updateCardLoopProviderConcurrency(provider.id, Number(e.target.value))}
                                                                                className="mt-1 w-full bg-gray-900/60 border border-gray-700 rounded px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-cyan-500"
                                                                            />
                                                                        </label>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>

                                                </div>

                                            <div className="space-y-3">
	                                                <div>
                                                    <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">Specific Card IDs (optional)</label>
                                                    <textarea
                                                        value={cardLoopQueueCardIdsText}
                                                        onChange={(e) => setCardLoopQueueCardIdsText(e.target.value)}
                                                        placeholder="Leave blank to scan all image-backed cards with no loop video."
                                                        rows={3}
                                                        className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-mono resize-none custom-scrollbar"
                                                    />
                                                </div>

                                                <div className="flex flex-wrap gap-2">
                                                    <button
                                                        onClick={handleCardLoopQueueEnqueue}
                                                        disabled={cardLoopQueueEnqueuing}
                                                        className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                    >
                                                        <QueueBusyLabel busy={cardLoopQueueEnqueuing} idle="Scan + Enqueue Missing" active="Scanning" />
                                                    </button>
                                                </div>

                                                <div className="bg-black/20 border border-white/5 rounded-lg p-3 space-y-2">
                                                    <div className="text-[10px] uppercase tracking-wider text-gray-500">Manual Add</div>
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                        <input
                                                            type="text"
                                                            value={cardLoopQueueManualCardId}
                                                            onChange={(e) => setCardLoopQueueManualCardId(e.target.value)}
                                                            placeholder="card id"
                                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500 font-mono"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={cardLoopQueueManualImagePath}
                                                            onChange={(e) => setCardLoopQueueManualImagePath(e.target.value)}
                                                            placeholder="/local/image/path.png"
                                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500 font-mono"
                                                        />
                                                    </div>
                                                    <textarea
                                                        value={cardLoopQueueManualPrompt}
                                                        onChange={(e) => setCardLoopQueueManualPrompt(e.target.value)}
                                                        placeholder="optional motion/source prompt"
                                                        rows={2}
                                                        className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-mono resize-none custom-scrollbar"
                                                    />
                                                    <button
                                                        onClick={handleCardLoopQueueAddManual}
                                                        disabled={cardLoopQueueEnqueuing}
                                                        className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                    >
                                                        Add Manual Task
                                                    </button>
                                                </div>

                                                {(cardLoopQueueStatusText || cardLoopQueueErrorText) && (
                                                    <div className="space-y-1">
                                                        {cardLoopQueueStatusText && (
                                                            <div className="text-xs text-emerald-400 font-mono">{cardLoopQueueStatusText}</div>
                                                        )}
                                                        {cardLoopQueueOperatorError && (
                                                            <div className="rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-100 font-mono space-y-1">
                                                                <div className="font-bold">{cardLoopQueueOperatorError.title}</div>
                                                                <div>{cardLoopQueueOperatorError.message}</div>
                                                                <div>Next: {cardLoopQueueOperatorError.action}</div>
                                                                <div className="text-red-300/70">{cardLoopQueueOperatorError.meta}</div>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                                {cardLoopQueueLastEnqueueResult && (
                                                    <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2 text-[11px] font-mono text-gray-300">
                                                        <div className="text-[10px] uppercase tracking-wider text-gray-500 mb-1">Last Scan Result</div>
                                                        <div>scanned: {cardLoopQueueLastEnqueueResult.scanned ?? 0}</div>
                                                        <div>eligible: {cardLoopQueueLastEnqueueResult.eligible ?? 0}</div>
                                                        <div>enqueued: {cardLoopQueueLastEnqueueResult.enqueued ?? 0}</div>
                                                        <div>updated: {cardLoopQueueLastEnqueueResult.updated ?? 0}</div>
                                                        <div>existingVideo: {cardLoopQueueLastEnqueueResult.skippedExistingVideo ?? 0}</div>
	                                                        <div>alreadyQueued: {cardLoopQueueLastEnqueueResult.skippedAlreadyQueued ?? 0}</div>
	                                                        <div>unsupported: {cardLoopQueueLastEnqueueResult.skippedUnsupported ?? 0}</div>
                                                            <div>providerCap: {cardLoopQueueLastEnqueueResult.skippedProviderCap ?? 0}</div>
                                                            {Array.isArray(cardLoopQueueLastEnqueueResult.providerPlan) && cardLoopQueueLastEnqueueResult.providerPlan.length > 0 && (
                                                                <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-1">
                                                                    {cardLoopQueueLastEnqueueResult.providerPlan.map((plan: any) => (
                                                                        <div key={plan.provider} className="text-gray-400">
                                                                            {plan.provider}: {plan.assigned}/{plan.cap} · slots {plan.concurrency}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
	                                                    </div>
	                                                )}
                                            </div>

                                            <div className="space-y-3">
                                                <div className={`bg-black/20 border border-white/5 rounded-lg px-3 py-3 ${cardLoopQueueActiveTask ? 'queue-row-live' : ''}`}>
                                                    <div className="text-[10px] uppercase tracking-wider text-gray-500 mb-2">Active Loop Task</div>
                                                    {cardLoopQueueActiveTask ? (
                                                        <div className="flex gap-3">
                                                            <QueueMediaPreview
                                                                path={cardLoopQueueActiveTask.imagePath}
                                                                kind="image"
                                                                title={cardLoopQueueActiveTask.cardName || cardLoopQueueActiveTask.cardId}
                                                                label="source"
                                                                active
                                                                tone="cyan"
                                                            />
                                                            <div className="space-y-1 text-[11px] font-mono text-gray-300 min-w-0">
                                                                <div><span className="text-gray-500">card:</span> {cardLoopQueueActiveTask.cardName || cardLoopQueueActiveTask.cardId}</div>
                                                                <div><span className="text-gray-500">provider:</span> {cardLoopQueueActiveTask.provider}</div>
                                                                <div><span className="text-gray-500">attempt:</span> {cardLoopQueueActiveTask.attempt}</div>
                                                                <div><span className="text-gray-500">stage:</span> {cardLoopQueueActiveTask.stage || 'working'}</div>
                                                                <div><span className="text-gray-500">message:</span> {cardLoopQueueActiveTask.message || '—'}</div>
                                                                <div className="text-gray-500 truncate">{cardLoopQueueActiveTask.imagePath}</div>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="text-xs text-gray-500 font-mono">No active loop task.</div>
                                                    )}
                                                </div>

                                                <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-3 min-h-[240px]">
                                                    <div className="flex items-center justify-between gap-2 mb-2">
                                                        <div className="text-[10px] uppercase tracking-wider text-gray-500">Queue Items</div>
                                                        <div className="text-[10px] text-gray-600 font-mono">showing {cardLoopQueueTasks.length}</div>
                                                    </div>
                                                    {cardLoopQueueTasks.length > 0 ? (
                                                        <div className="space-y-2 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
                                                            {cardLoopQueueTasks.map((task: any) => (
                                                                <div key={task.taskId} className={`border border-white/5 rounded-lg px-3 py-2 text-[11px] font-mono bg-black/20 text-gray-300 ${task.status === 'running' ? 'queue-row-live' : ''}`}>
                                                                    <div className="flex gap-3">
                                                                        <QueueMediaPreview
                                                                            path={task.imagePath}
                                                                            kind="image"
                                                                            title={task.cardName || task.cardId}
                                                                            label="source"
                                                                            active={task.status === 'running'}
                                                                            tone="cyan"
                                                                        />
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="flex items-start justify-between gap-2">
                                                                                <div className="min-w-0">
                                                                                    <div className="text-white truncate">{task.cardName || task.cardId}</div>
                                                                                    <div className={`mt-1 ${task.status === 'failed' ? 'text-red-400' : task.status === 'succeeded' ? 'text-emerald-400' : task.status === 'running' ? 'text-cyan-400' : 'text-gray-400'}`}>
                                                                                        {task.status} · attempts {task.attempts}/{task.maxAttempts}
                                                                                    </div>
                                                                                </div>
                                                                                <div className="flex items-center gap-2 shrink-0">
                                                                                    <select
                                                                                        value={task.provider}
                                                                                        disabled={task.status === 'running' || task.status === 'succeeded' || cardLoopQueueMutatingTaskId === task.taskId}
                                                                                        onChange={(e) => handleCardLoopQueueUpdateTaskProvider(task.taskId, e.target.value as CardLoopQueueProvider)}
                                                                                        className="bg-gray-900/50 border border-gray-600 rounded px-2 py-1 text-[10px] text-white focus:outline-none focus:border-cyan-500 font-mono"
                                                                                    >
                                                                                        <option value="hapa-ltx">hapa-ltx</option>
                                                                                        <option value="sora-2">sora-2</option>
                                                                                        <option value="sora-2-pro">sora-2-pro</option>
                                                                                        <option value="xai-grok-imagine">xai-grok-imagine</option>
                                                                                        <option value="openrouter-veo-3.1">openrouter-veo-3.1</option>
                                                                                    </select>
                                                                                    <button
                                                                                        onClick={() => handleCardLoopQueueDeleteTask(task.taskId)}
                                                                                        disabled={task.status === 'running' || cardLoopQueueMutatingTaskId === task.taskId}
                                                                                        className="px-2 py-1 bg-red-900/40 hover:bg-red-800/60 disabled:bg-gray-800 disabled:text-gray-500 text-red-200 text-[10px] rounded transition-colors"
                                                                                    >
                                                                                        Delete
                                                                                    </button>
                                                                                </div>
                                                                            </div>
                                                                            <div className="text-gray-500 truncate mt-1">{task.imagePath}</div>
                                                                            {task.lastError && <div className="text-red-400 mt-1 break-words">{task.lastError}</div>}
                                                                            {task.videoPath && <div className="text-emerald-500 truncate mt-1">{task.videoPath}</div>}
                                                                            {task.telemetry && <QueueTelemetryLine telemetry={task.telemetry} fallbackProvider={task.provider} />}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="text-xs text-gray-500 font-mono">No queued loop work yet.</div>
                                                    )}
                                                </div>

                                                <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-3 min-h-[180px]">
                                                    <div className="text-[10px] uppercase tracking-wider text-gray-500 mb-2">Recent Outputs</div>
                                                    {cardLoopQueueRecentCompletions.length > 0 ? (
                                                        <div className="space-y-2 max-h-[220px] overflow-y-auto custom-scrollbar pr-1">
                                                            {cardLoopQueueRecentCompletions.map((completion: any) => (
                                                                <div key={`${completion.videoCardId || completion.taskId}-${completion.completedAt}`} className="border border-white/5 rounded-lg px-3 py-2 text-[11px] font-mono bg-black/20 text-gray-300">
                                                                    <div className="flex gap-3">
                                                                        <QueueMediaPreview
                                                                            path={completion.outputPreviewPath || completion.videoPath}
                                                                            kind={completion.outputPreviewKind || 'video'}
                                                                            title={completion.cardName || completion.cardId}
                                                                            label="output"
                                                                            text={completion.outputPreviewText || completion.loopPrompt}
                                                                            tone="cyan"
                                                                        />
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="text-white truncate">{completion.cardName || completion.cardId}</div>
                                                                            <div className="text-gray-400 mt-1">loop · {completion.provider}</div>
                                                                            <div className="text-gray-500 truncate mt-1">{completion.videoPath || completion.videoCardId || 'No video path recorded'}</div>
                                                                            <QueueTelemetryLine telemetry={completion.telemetry} fallbackProvider={completion.provider} />
                                                                            <div className="text-gray-600 mt-1">{completion.completedAt ? new Date(completion.completedAt).toLocaleString() : 'Unknown time'}</div>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="text-xs text-gray-500 font-mono">No completed loop outputs yet.</div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center gap-2 text-fuchsia-400 font-bold tracking-widest text-xs uppercase">
                                <rux-icon icon="image" size="extra-small"></rux-icon>
                                Card Image Queue
                            </div>
                            <div className={`glass-panel rounded-xl p-4 relative overflow-hidden ${(cardImageQueueStatus?.running || cardImageQueueActiveTask || cardImageQueueStarting || cardImageQueueDraining || cardImageQueueEnqueuing) ? 'queue-panel-live is-fuchsia' : ''}`}>
                                <div className="absolute top-0 left-0 w-1 h-full bg-fuchsia-500 opacity-60"></div>
                                {!cardImageQueueHasApi ? (
                                    <div className="text-xs text-gray-400 font-mono">Card image queue API is not available in this renderer build.</div>
                                ) : (
                                    <div className="space-y-4">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <div className="text-xs font-bold text-white">QUEUE CONTROLS + LIVE STATUS</div>
                                                <div className="text-[10px] text-gray-500 font-mono mt-1">
                                                    Updated {cardImageQueueStatus?.updatedAt ? new Date(cardImageQueueStatus.updatedAt).toLocaleString() : 'never'}
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    onClick={() => loadCardImageQueueStatus()}
                                                    disabled={cardImageQueueRefreshing}
                                                    className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                >
                                                    <QueueBusyLabel busy={cardImageQueueRefreshing} idle="Refresh" active="Refreshing" />
                                                </button>
                                                <button
                                                    onClick={handleCardImageQueueStart}
                                                    disabled={cardImageQueueStarting}
                                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                >
                                                    <QueueBusyLabel busy={cardImageQueueStarting} idle="Start" active="Starting" />
                                                </button>
                                                <button
                                                    onClick={handleCardImageQueueDrain}
                                                    disabled={cardImageQueueDraining}
                                                    className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                >
                                                    <QueueBusyLabel busy={cardImageQueueDraining} idle="Drain" active="Draining" />
                                                </button>
                                                <button
                                                    onClick={handleCardImageQueueStop}
                                                    disabled={cardImageQueueStopping}
                                                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                >
                                                    <QueueBusyLabel busy={cardImageQueueStopping} idle="Stop" active="Stopping" />
                                                </button>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 xl:grid-cols-8 gap-2">
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Running</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardImageQueueStatus?.running ? 'yes' : 'no'}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Pending</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardImageQueueStatus?.pending ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Active</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardImageQueueStatus?.runningTasks ?? 0}/{cardImageQueueStatus?.maxConcurrency ?? 1}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Processed</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardImageQueueStatus?.processed ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Skipped</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardImageQueueStatus?.skipped ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Errors</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardImageQueueStatus?.errors ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Generated</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardImageQueueStatus?.totalGeneratedImages ?? 0}</div>
                                            </div>
                                            <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2">
                                                <div className="text-[10px] text-gray-500 uppercase tracking-wider">Blast</div>
                                                <div className="text-sm font-mono text-white mt-1">{cardImageQueueStatus?.paidBlast && cardImageQueueStatus?.maxQueue ? 'on' : 'off'}</div>
                                            </div>
                                        </div>

                                        <QueueActivity
                                            active={!!(cardImageQueueStatus?.running || cardImageQueueActiveTask)}
                                            tone="fuchsia"
                                            label={
                                                cardImageQueueActiveTask
                                                    ? `${cardImageQueueActiveTask.cardName || cardImageQueueActiveTask.cardId} · ${cardImageQueueActiveTask.stage || 'working'}`
                                                    : `${cardImageQueueStatus?.pending ?? 0} pending · ${cardImageQueueStatus?.totalGeneratedImages ?? 0} images generated`
                                            }
                                        />

                                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                                            <div className="space-y-3">
                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">Provider</label>
                                                        <select
                                                            value={cardImageQueueProvider}
                                                            onChange={(e) => setCardImageQueueProvider(e.target.value as 'hapa-ltx' | 'openai-image' | 'hapa-media' | 'gemini' | 'local-vision')}
                                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-fuchsia-500 font-mono"
                                                        >
                                                            <option value="hapa-ltx">hapa-ltx (ERNIE + LTX local)</option>
                                                            <option value="openai-image">OpenAI Image (paid)</option>
                                                            <option value="hapa-media">hapa-media</option>
                                                            <option value="gemini">gemini</option>
                                                            <option value="local-vision">local-vision</option>
                                                        </select>
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">Target Images / Card</label>
                                                        <input
                                                            type="number"
                                                            min={1}
                                                            step={1}
                                                            value={cardImageQueueTargetImages}
                                                            onChange={(e) => setCardImageQueueTargetImages(Math.max(1, parseInt(e.target.value || '1', 10) || 1))}
                                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-fuchsia-500 font-mono"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">Reason</label>
                                                        <input
                                                            type="text"
                                                            value={cardImageQueueReason}
                                                            onChange={(e) => setCardImageQueueReason(e.target.value)}
                                                            placeholder="admin-ui"
                                                            className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-fuchsia-500 font-mono"
                                                        />
                                                    </div>
                                                </div>

                                                <div>
                                                    <label className="text-[10px] text-gray-400 uppercase tracking-wider mb-1 block">Specific Card IDs (optional)</label>
                                                    <textarea
                                                        value={cardImageQueueCardIdsText}
                                                        onChange={(e) => setCardImageQueueCardIdsText(e.target.value)}
                                                        placeholder="Leave blank to scan all eligible cards. Separate IDs with commas, spaces, or new lines."
                                                        rows={3}
                                                        className="w-full bg-gray-900/50 border border-gray-600 rounded px-2 py-2 text-xs text-white focus:outline-none focus:border-fuchsia-500 font-mono resize-none custom-scrollbar"
                                                    />
                                                </div>

                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                                    <label className="flex items-center gap-2 text-xs text-gray-300 font-mono">
                                                        <input
                                                            type="checkbox"
                                                            checked={cardImageQueueAllowFallback}
                                                            onChange={(e) => setCardImageQueueAllowFallback(e.target.checked)}
                                                            className="rounded border-gray-600 bg-gray-900/50"
                                                        />
                                                        Provider fallback
                                                    </label>
                                                    <label className="flex items-center gap-2 text-xs text-gray-300 font-mono">
                                                        <input
                                                            type="checkbox"
                                                            checked={cardImageQueuePaidBlast}
                                                            onChange={(e) => {
                                                                const checked = e.target.checked;
                                                                setCardImageQueuePaidBlast(checked);
                                                                if (checked && (cardImageQueueProvider === 'hapa-ltx' || cardImageQueueProvider === 'local-vision')) {
                                                                    setCardImageQueueProvider('openai-image');
                                                                }
                                                            }}
                                                            className="rounded border-gray-600 bg-gray-900/50"
                                                        />
                                                        Paid Blast
                                                    </label>
                                                    <label className="flex items-center gap-2 text-xs text-gray-300 font-mono">
                                                        <input
                                                            type="checkbox"
                                                            checked={cardImageQueueMaxQueue}
                                                            onChange={(e) => setCardImageQueueMaxQueue(e.target.checked)}
                                                            className="rounded border-gray-600 bg-gray-900/50"
                                                        />
                                                        Max Queue
                                                    </label>
                                                </div>

                                                <div className="flex flex-wrap gap-2">
                                                    <button
                                                        onClick={handleCardImageQueueEnqueue}
                                                        disabled={cardImageQueueEnqueuing}
                                                        className="px-3 py-1.5 bg-fuchsia-600 hover:bg-fuchsia-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-xs rounded transition-colors font-mono"
                                                    >
                                                        <QueueBusyLabel busy={cardImageQueueEnqueuing} idle="Enqueue Missing" active="Enqueueing" />
                                                    </button>
                                                </div>

                                                {(cardImageQueueStatusText || cardImageQueueErrorText) && (
                                                    <div className="space-y-1">
                                                        {cardImageQueueStatusText && (
                                                            <div className="text-xs text-emerald-400 font-mono">{cardImageQueueStatusText}</div>
                                                        )}
                                                        {cardImageQueueOperatorError && (
                                                            <div className="rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-100 font-mono space-y-1">
                                                                <div className="font-bold">{cardImageQueueOperatorError.title}</div>
                                                                <div>{cardImageQueueOperatorError.message}</div>
                                                                <div>Next: {cardImageQueueOperatorError.action}</div>
                                                                <div className="text-red-300/70">{cardImageQueueOperatorError.meta}</div>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                                {cardImageQueueLastEnqueueResult && (
                                                    <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-2 text-[11px] font-mono text-gray-300">
                                                        <div className="text-[10px] uppercase tracking-wider text-gray-500 mb-1">Last Enqueue Result</div>
                                                        <div>scanned: {cardImageQueueLastEnqueueResult.scanned ?? 0}</div>
                                                        <div>eligible: {cardImageQueueLastEnqueueResult.eligible ?? 0}</div>
                                                        <div>enqueued: {cardImageQueueLastEnqueueResult.enqueued ?? 0}</div>
                                                        <div>skippedExisting: {cardImageQueueLastEnqueueResult.skippedExisting ?? 0}</div>
                                                        <div>skippedUnsupported: {cardImageQueueLastEnqueueResult.skippedUnsupported ?? 0}</div>
                                                        {cardImageQueueLastEnqueueResult.breakdown && (
                                                            <div className="mt-2 space-y-1 text-[10px] text-gray-400">
                                                                <div>noRecord: {cardImageQueueLastEnqueueResult.breakdown.noRecord ?? 0}</div>
                                                                <div>unsupportedType: {cardImageQueueLastEnqueueResult.breakdown.unsupportedType ?? 0}</div>
                                                                <div>noPromptableContext: {cardImageQueueLastEnqueueResult.breakdown.noPromptableContext ?? 0}</div>
                                                                <div>existingImages: {cardImageQueueLastEnqueueResult.breakdown.existingImages ?? 0}</div>
                                                                {Array.isArray(cardImageQueueLastEnqueueResult.breakdown.samples) && cardImageQueueLastEnqueueResult.breakdown.samples.length > 0 && (
                                                                    <div className="pt-1 space-y-1">
                                                                        <div className="text-[10px] uppercase tracking-wider text-gray-500">Samples</div>
                                                                        {cardImageQueueLastEnqueueResult.breakdown.samples.slice(0, 5).map((sample: any, index: number) => (
                                                                            <div key={`${sample.cardId || 'sample'}-${index}`} className="text-[10px] text-gray-500 break-all">
                                                                                {sample.cardId} [{sample.reason}]
                                                                                {sample.detail ? ` ${sample.detail}` : ''}
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="space-y-3">
                                                <div className={`bg-black/20 border border-white/5 rounded-lg px-3 py-3 ${cardImageQueueActiveTask ? 'queue-row-live is-fuchsia' : ''}`}>
                                                    <div className="text-[10px] uppercase tracking-wider text-gray-500 mb-2">Active Task</div>
                                                    {cardImageQueueActiveTask ? (
                                                        <div className="flex gap-3">
                                                            <QueueMediaPreview
                                                                path={cardImageQueueActiveTask.previewPath}
                                                                kind={cardImageQueueActiveTask.previewKind}
                                                                title={cardImageQueueActiveTask.cardName || cardImageQueueActiveTask.cardId}
                                                                label="card"
                                                                text={cardImageQueueActiveTask.previewText}
                                                                active
                                                                tone="fuchsia"
                                                            />
                                                            <div className="space-y-1 text-[11px] font-mono text-gray-300 min-w-0">
                                                                <div><span className="text-gray-500">card:</span> {cardImageQueueActiveTask.cardName || cardImageQueueActiveTask.cardId}</div>
                                                                <div><span className="text-gray-500">provider:</span> {cardImageQueueActiveTask.provider}</div>
                                                                <div><span className="text-gray-500">stage:</span> {cardImageQueueActiveTask.stage || 'working'}</div>
                                                                <div><span className="text-gray-500">message:</span> {cardImageQueueActiveTask.message || '—'}</div>
                                                                <div><span className="text-gray-500">progress:</span> {cardImageQueueActiveTask.generatedThisTask ?? 0} generated / target {cardImageQueueActiveTask.targetImagesPerCard ?? 0}</div>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="text-xs text-gray-500 font-mono">No active task.</div>
                                                    )}
                                                </div>

                                                <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-3 min-h-[180px]">
                                                    <div className="flex items-center justify-between gap-2 mb-2">
                                                        <div className="text-[10px] uppercase tracking-wider text-gray-500">Queue Items</div>
                                                        <div className="text-[10px] text-gray-600 font-mono">showing {cardImageQueueTasks.length}</div>
                                                    </div>
                                                    {cardImageQueueTasks.length > 0 ? (
                                                        <div className="space-y-2 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
                                                            {cardImageQueueTasks.map((task: any) => (
                                                                <div key={`${task.taskId}-${task.queueIndex}`} className={`border border-white/5 rounded-lg px-3 py-2 text-[11px] font-mono bg-black/20 text-gray-300 ${task.status === 'running' ? 'queue-row-live is-fuchsia' : ''}`}>
                                                                    <div className="flex gap-3">
                                                                        <QueueMediaPreview
                                                                            path={task.previewPath}
                                                                            kind={task.previewKind}
                                                                            title={task.cardName || task.cardId}
                                                                            label={task.status}
                                                                            text={task.previewText}
                                                                            active={task.status === 'running'}
                                                                            tone="fuchsia"
                                                                        />
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="flex items-start justify-between gap-2">
                                                                                <div className="min-w-0">
                                                                                    <div className="text-white truncate">{task.cardName || task.cardId}</div>
                                                                                    <div className={task.status === 'running' ? 'text-fuchsia-300 mt-1' : 'text-gray-400 mt-1'}>
                                                                                        {task.status} · target {task.targetImagesPerCard}
                                                                                    </div>
                                                                                </div>
                                                                                <span className="text-[10px] text-gray-500 shrink-0">#{task.queueIndex}</span>
                                                                            </div>
                                                                            {task.previewText && <div className="text-gray-500 mt-1 queue-text-clamp">{task.previewText}</div>}
                                                                            <div className="text-gray-600 truncate mt-1">{task.previewPath || task.coreName}</div>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="text-xs text-gray-500 font-mono">No pending image work yet.</div>
                                                    )}
                                                </div>

                                                <div className="bg-black/20 border border-white/5 rounded-lg px-3 py-3 min-h-[180px]">
                                                    <div className="text-[10px] uppercase tracking-wider text-gray-500 mb-2">Recent Outputs</div>
                                                    {cardImageQueueRecentCompletions.length > 0 ? (
                                                        <div className="space-y-2 max-h-[220px] overflow-y-auto custom-scrollbar pr-1">
                                                            {cardImageQueueRecentCompletions.map((completion: any) => (
                                                                <div key={`${completion.imageCardId || completion.cardId}-${completion.completedAt}`} className="border border-white/5 rounded-lg px-3 py-2 text-[11px] font-mono bg-black/20 text-gray-300">
                                                                    <div className="flex gap-3">
                                                                        <QueueMediaPreview
                                                                            path={completion.outputPreviewPath || completion.imageLocalPath}
                                                                            kind={completion.outputPreviewKind || 'image'}
                                                                            title={completion.cardName || completion.cardId}
                                                                            label="output"
                                                                            text={completion.outputPreviewText}
                                                                            tone="fuchsia"
                                                                        />
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="text-white truncate">{completion.cardName || completion.cardId}</div>
                                                                            <div className="text-gray-400 mt-1">image #{completion.imageNumber} · {completion.provider}</div>
                                                                            <div className="text-gray-500 truncate mt-1">{completion.imageLocalPath || completion.imageCardId || 'No image path recorded'}</div>
                                                                            <QueueTelemetryLine telemetry={completion.telemetry} fallbackProvider={completion.provider} />
                                                                            <div className="text-gray-600 mt-1">{completion.completedAt ? new Date(completion.completedAt).toLocaleString() : 'Unknown time'}</div>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <div className="text-xs text-gray-500 font-mono">No completed tasks yet.</div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        </>)}

                        {!isHealing && (
                        <div className="flex flex-col h-full min-h-0">
                            <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2 text-purple-400 font-bold tracking-widest text-xs uppercase">
                                    <rux-icon icon="code" size="extra-small"></rux-icon>
                                    Payload Inspector
                                </div>
                                <div className="flex items-center gap-2">
                                    {error && (
                                        <span className="text-xs text-red-400 font-mono bg-red-900/20 px-2 py-1 rounded border border-red-900/50">
                                            {error}
                                        </span>
                                    )}
                                    <button
                                        onClick={handleSave}
                                        disabled={isSaving || !editorValue}
                                        className="btn-primary px-4 py-1.5 rounded text-xs font-bold uppercase tracking-wider flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <rux-icon icon="save" size="extra-small"></rux-icon>
                                        {isSaving ? 'Saving...' : 'Save Changes'}
                                    </button>
                                </div>
                            </div>

                            <div className="glass-panel rounded-xl flex-1 overflow-hidden relative flex flex-col">
                                <div className="absolute top-0 left-0 w-1 h-full bg-purple-500 opacity-60"></div>
                                {selectedEntry ? (
                                    <textarea
                                        className="flex-1 w-full bg-black/30 p-4 font-mono text-xs text-gray-300 resize-none focus:outline-none custom-scrollbar leading-relaxed"
                                        value={editorValue}
                                        onChange={(e) => setEditorValue(e.target.value)}
                                        spellCheck={false}
                                    />
                                ) : (
                                    <div className="flex-1 flex flex-col items-center justify-center text-gray-600 opacity-50">
                                        <rux-icon icon="touch-app" size="large" className="mb-2"></rux-icon>
                                        <p className="text-xs font-mono">SELECT A REQUEST TO INSPECT</p>
                                    </div>
                                )}

                                {selectedEntry && (
                                    <div className="bg-black/40 border-t border-gray-800 p-2 flex justify-between items-center text-[10px] font-mono text-gray-500 px-4">
                                        <span>JSON EDITOR MODE</span>
                                        <span>{editorValue.length} BYTES</span>
                                    </div>
                                )}
                            </div>
                        </div>
                        )}
                    </div>
                </div>
            </div>
        </PageContainer>
    );
};

export default Admin;
