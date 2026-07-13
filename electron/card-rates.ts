import { createHash } from 'crypto';

export type HapaCardRateStatus =
  | 'reported'
  | 'estimated'
  | 'free-local'
  | 'missing-usage'
  | 'unknown-rate';

export interface HapaCardRateUsage {
  inputTokens?: number;
  outputTokens?: number;
  audioDurationSeconds?: number;
  durationSeconds?: number;
  images?: number;
  megapixels?: number;
  promptChars?: number;
  localWallTimeMs?: number;
}

export interface HapaCardRateInput {
  cardId?: string;
  task: string;
  provider?: string;
  model?: string;
  prompt?: string;
  generatedAt?: string;
  usage?: HapaCardRateUsage;
  parameters?: Record<string, any>;
  telemetry?: {
    costUsd?: number;
    costCurrency?: string;
    costNote?: string;
    durationMs?: number;
    startedAt?: string;
    completedAt?: string;
    provider?: string;
    modelPath?: string;
  };
  reportedCostUsd?: number;
  note?: string;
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
  status: HapaCardRateStatus;
  basis: string;
  rateSource: string;
  rateSourceUpdated: string;
  usage?: HapaCardRateUsage;
  parameters?: Record<string, any>;
  telemetry?: HapaCardRateInput['telemetry'];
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

const RATE_SOURCE = 'Hapa Provider Cost Survey';
const RATE_SOURCE_UPDATED = '2026-05-27';

const finiteNumber = (value: unknown): number | undefined => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
};

const roundUsd = (value: number): number => {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (value === 0) return 0;
  if (value < 0.0001) return Number(value.toFixed(8));
  if (value < 0.01) return Number(value.toFixed(6));
  return Number(value.toFixed(4));
};

const normalize = (value: unknown): string => String(value || '').trim().toLowerCase();

const promptHash = (prompt: string | undefined): string | undefined => {
  const text = typeof prompt === 'string' ? prompt : '';
  if (!text.trim()) return undefined;
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
};

const estimatePromptTokens = (prompt: string | undefined): number | undefined => {
  if (!prompt || !prompt.trim()) return undefined;
  return Math.max(1, Math.ceil(prompt.length / 4));
};

const estimateOutputTokensForTask = (task: string): number => {
  const normalizedTask = normalize(task);
  if (normalizedTask.includes('keyterm')) return 250;
  if (normalizedTask.includes('wiki')) return 150;
  if (normalizedTask.includes('prompt')) return 180;
  if (normalizedTask.includes('summary') || normalizedTask.includes('summarization')) return 700;
  if (normalizedTask.includes('analysis')) return 800;
  return 500;
};

const getParameterNumber = (
  parameters: Record<string, any> | undefined,
  names: string[],
): number | undefined => {
  if (!parameters) return undefined;
  for (const name of names) {
    const value = finiteNumber(parameters[name]);
    if (value !== undefined) return value;
  }
  return undefined;
};

const getDurationSeconds = (input: HapaCardRateInput, fallback = 4): number => {
  return (
    finiteNumber(input.usage?.durationSeconds) ??
    getParameterNumber(input.parameters, ['durationSeconds', 'seconds', 'duration']) ??
    fallback
  );
};

const getImageCount = (input: HapaCardRateInput, fallback = 1): number => {
  return (
    finiteNumber(input.usage?.images) ??
    getParameterNumber(input.parameters, ['images', 'sampleCount', 'imageCount']) ??
    fallback
  );
};

const getMegapixels = (input: HapaCardRateInput, fallback = 1): number => {
  const direct = finiteNumber(input.usage?.megapixels) ?? getParameterNumber(input.parameters, ['megapixels', 'mp']);
  if (direct !== undefined) return direct;
  const width = getParameterNumber(input.parameters, ['width']);
  const height = getParameterNumber(input.parameters, ['height']);
  if (width && height) return Math.max(0.01, (width * height) / 1_000_000);
  return fallback;
};

const getResolution = (input: HapaCardRateInput): string => {
  const raw = input.parameters?.resolution || input.parameters?.size || '';
  return normalize(raw);
};

const isLocalOrNoChargeProvider = (provider: string, model: string): boolean => {
  return (
    provider === 'local' ||
    provider === 'none' ||
    provider === 'system' ||
    provider === 'wormhole' ||
    provider === 'llama' ||
    provider === 'llama-local' ||
    provider === 'local-vision' ||
    provider === 'hapa-ltx' ||
    provider === 'hapa ltx node' ||
    provider === 'hapa-media' ||
    provider === 'hapa media node' ||
    provider.includes('local') ||
    model.includes('mlx') ||
    model.includes('mtplx') ||
    model.includes('qwen')
  );
};

const isProviderLikeModel = (value: unknown): boolean => {
  const text = normalize(value);
  return [
    'hapa-ltx',
    'hapa-media',
    'openai-image',
    'gemini',
    'local-vision',
    'sora-2',
    'sora-2-pro',
    'xai-grok-imagine',
    'openrouter-veo-3.1',
  ].includes(text);
};

const modelForProvider = (provider: unknown): string | undefined => {
  const text = normalize(provider);
  if (text === 'hapa-media') return 'flux2-klein-9b';
  if (text === 'hapa-ltx') return 'baidu/ERNIE-Image-Turbo';
  if (text === 'local-vision') return 'local-vision-active-model';
  if (text === 'openai-image') return 'gpt-image-1';
  return undefined;
};

const textRatesForModel = (
  provider: string,
  model: string,
): { inputPerMillion: number; outputPerMillion: number; label: string } | null => {
  if (provider.includes('gemini') || model.includes('gemini')) {
    if (model.includes('flash-lite')) {
      return { inputPerMillion: 0.10, outputPerMillion: 0.40, label: 'Gemini 2.5 Flash-Lite text/image/video input tier' };
    }
    if (model.includes('flash')) {
      return { inputPerMillion: 0.30, outputPerMillion: 2.50, label: 'Gemini 2.5 Flash text/image/video input tier' };
    }
    if (model.includes('pro')) {
      return { inputPerMillion: 1.25, outputPerMillion: 10.00, label: 'Gemini 2.5 Pro standard <=200k token tier' };
    }
  }

  if (provider.includes('openai') || model.startsWith('gpt-')) {
    if (model.includes('gpt-5.5')) return { inputPerMillion: 5.00, outputPerMillion: 30.00, label: 'OpenAI GPT-5.5 text tier' };
    if (model.includes('gpt-5.4-mini')) return { inputPerMillion: 0.75, outputPerMillion: 4.50, label: 'OpenAI GPT-5.4 mini text tier' };
    if (model.includes('gpt-5.4')) return { inputPerMillion: 2.50, outputPerMillion: 15.00, label: 'OpenAI GPT-5.4 text tier' };
    if (model.includes('gpt-4.1-mini')) return { inputPerMillion: 0.40, outputPerMillion: 1.60, label: 'OpenAI GPT-4.1 mini text tier' };
    if (model.includes('gpt-4.1')) return { inputPerMillion: 2.00, outputPerMillion: 8.00, label: 'OpenAI GPT-4.1 text tier' };
    if (model.includes('gpt-4o-mini')) return { inputPerMillion: 0.15, outputPerMillion: 0.60, label: 'OpenAI GPT-4o mini text tier' };
    if (model.includes('gpt-4o')) return { inputPerMillion: 2.50, outputPerMillion: 10.00, label: 'OpenAI GPT-4o text tier' };
  }

  return null;
};

const estimateTextCost = (
  input: HapaCardRateInput,
  provider: string,
  model: string,
): Pick<HapaCardRateRecord, 'costUsd' | 'status' | 'basis' | 'estimated' | 'usage'> | null => {
  const rates = textRatesForModel(provider, model);
  if (!rates) return null;

  const inputTokens = finiteNumber(input.usage?.inputTokens) ?? estimatePromptTokens(input.prompt) ?? 0;
  const outputTokens = finiteNumber(input.usage?.outputTokens) ?? estimateOutputTokensForTask(input.task);
  const cost = (inputTokens * rates.inputPerMillion + outputTokens * rates.outputPerMillion) / 1_000_000;

  return {
    costUsd: roundUsd(cost),
    status: 'estimated',
    estimated: true,
    basis: `${rates.label}; estimated ${inputTokens} input tokens and ${outputTokens} output tokens because provider usage was not returned.`,
    usage: {
      ...(input.usage || {}),
      inputTokens,
      outputTokens,
      promptChars: typeof input.prompt === 'string' ? input.prompt.length : input.usage?.promptChars,
    },
  };
};

const buildRateId = (input: HapaCardRateInput, generatedAt: string, hash?: string): string => {
  const raw = [
    input.cardId || 'card',
    input.task || 'task',
    input.provider || '',
    input.model || '',
    generatedAt,
    hash || '',
  ].join('|');
  return `rate-${createHash('sha256').update(raw).digest('hex').slice(0, 18)}`;
};

export const estimateCardRate = (input: HapaCardRateInput): HapaCardRateRecord => {
  const generatedAt = input.generatedAt || input.telemetry?.completedAt || new Date().toISOString();
  const providerRaw = input.provider || input.telemetry?.provider || '';
  const modelRaw = input.model || input.telemetry?.modelPath || '';
  const provider = normalize(providerRaw);
  const model = normalize(modelRaw);
  const hash = promptHash(input.prompt);

  const base: HapaCardRateRecord = {
    type: 'hapa-card-rate',
    schemaVersion: 1,
    rateId: buildRateId(input, generatedAt, hash),
    cardId: input.cardId,
    task: input.task,
    provider: providerRaw || undefined,
    model: modelRaw || undefined,
    prompt: input.prompt,
    promptHash: hash,
    generatedAt,
    costCurrency: 'USD',
    estimated: true,
    status: 'unknown-rate',
    basis: 'No rate rule matched this provider/model yet.',
    rateSource: RATE_SOURCE,
    rateSourceUpdated: RATE_SOURCE_UPDATED,
    usage: input.usage,
    parameters: input.parameters,
    telemetry: input.telemetry,
    note: input.note,
  };

  const reportedCost = finiteNumber(input.reportedCostUsd);
  if (reportedCost !== undefined) {
    return {
      ...base,
      costUsd: roundUsd(reportedCost),
      estimated: false,
      status: 'reported',
      basis: input.note || 'Provider response returned a concrete cost for this generation.',
    };
  }

  if (isLocalOrNoChargeProvider(provider, model)) {
    return {
      ...base,
      costUsd: 0,
      estimated: false,
      status: 'free-local',
      basis: 'Local/no-charge Hapa route; no external API charge is recorded. Operational cost is Mac Studio wall time and occupancy.',
      usage: {
        ...(input.usage || {}),
        localWallTimeMs: input.usage?.localWallTimeMs ?? input.telemetry?.durationMs,
      },
    };
  }

  if (provider.includes('xai') || provider.includes('grok') || model.includes('grok-imagine-video')) {
    const seconds = getDurationSeconds(input);
    const imageInputFee = input.parameters?.sourceImage === false ? 0 : 0.002;
    const ratePerSecond = getResolution(input).includes('480') ? 0.05 : 0.07;
    return {
      ...base,
      costUsd: roundUsd(seconds * ratePerSecond + imageInputFee),
      status: 'estimated',
      estimated: true,
      basis: `xAI Grok Imagine image-to-video estimate: ${seconds}s at $${ratePerSecond.toFixed(2)}/sec plus $${imageInputFee.toFixed(3)} image input fee.`,
      usage: { ...(input.usage || {}), durationSeconds: seconds },
    };
  }

  if (provider.includes('openrouter') || model.includes('google/veo-3.1')) {
    const seconds = getDurationSeconds(input);
    return {
      ...base,
      costUsd: roundUsd(seconds * 0.40),
      status: 'estimated',
      estimated: true,
      basis: `OpenRouter google/veo-3.1 estimate: ${seconds}s at $0.40/sec for the Hapa 720p no-audio loop route.`,
      usage: { ...(input.usage || {}), durationSeconds: seconds },
    };
  }

  if (model.includes('sora-2-pro') || provider.includes('sora-2-pro')) {
    const seconds = getDurationSeconds(input);
    const resolution = getResolution(input);
    const perSecond = resolution.includes('1080') ? 0.70 : resolution.includes('1024') ? 0.50 : 0.30;
    return {
      ...base,
      costUsd: roundUsd(seconds * perSecond),
      status: 'estimated',
      estimated: true,
      basis: `OpenAI Sora 2 Pro estimate: ${seconds}s at $${perSecond.toFixed(2)}/sec for ${resolution || '720p/default'} output.`,
      usage: { ...(input.usage || {}), durationSeconds: seconds },
    };
  }

  if (model.includes('sora-2') || provider.includes('sora-2')) {
    const seconds = getDurationSeconds(input);
    return {
      ...base,
      costUsd: roundUsd(seconds * 0.10),
      status: 'estimated',
      estimated: true,
      basis: `OpenAI Sora 2 standard estimate: ${seconds}s at $0.10/sec.`,
      usage: { ...(input.usage || {}), durationSeconds: seconds },
    };
  }

  if (model.includes('veo-3.1-fast')) {
    const seconds = getDurationSeconds(input);
    const noAudio = input.parameters?.generateAudio === false || input.parameters?.audio === false;
    const perSecond = noAudio ? 0.08 : 0.10;
    return {
      ...base,
      costUsd: roundUsd(seconds * perSecond),
      status: 'estimated',
      estimated: true,
      basis: `Google Veo 3.1 Fast estimate: ${seconds}s at $${perSecond.toFixed(2)}/sec (${noAudio ? 'Vertex no-audio 720p' : 'Gemini API 720p with audio'} lane).`,
      usage: { ...(input.usage || {}), durationSeconds: seconds },
    };
  }

  if (model.includes('veo-3.1-lite')) {
    const seconds = getDurationSeconds(input);
    const noAudio = input.parameters?.generateAudio === false || input.parameters?.audio === false;
    const perSecond = noAudio ? 0.03 : 0.05;
    return {
      ...base,
      costUsd: roundUsd(seconds * perSecond),
      status: 'estimated',
      estimated: true,
      basis: `Google Veo 3.1 Lite estimate: ${seconds}s at $${perSecond.toFixed(2)}/sec (${noAudio ? 'Vertex no-audio 720p' : 'Gemini API 720p with audio'} lane).`,
      usage: { ...(input.usage || {}), durationSeconds: seconds },
    };
  }

  if (model.includes('veo-3.1')) {
    const seconds = getDurationSeconds(input);
    const noAudio = input.parameters?.generateAudio === false || input.parameters?.audio === false;
    const perSecond = noAudio ? 0.20 : 0.40;
    return {
      ...base,
      costUsd: roundUsd(seconds * perSecond),
      status: 'estimated',
      estimated: true,
      basis: `Google Veo 3.1 estimate: ${seconds}s at $${perSecond.toFixed(2)}/sec (${noAudio ? 'Vertex no-audio' : 'Gemini API with audio'} lane).`,
      usage: { ...(input.usage || {}), durationSeconds: seconds },
    };
  }

  if (model.includes('imagen-4-fast')) {
    const images = getImageCount(input);
    return { ...base, costUsd: roundUsd(images * 0.02), status: 'estimated', estimated: true, basis: `Imagen 4 Fast estimate: ${images} image(s) at $0.02/image.`, usage: { ...(input.usage || {}), images } };
  }
  if (model.includes('imagen-4-ultra')) {
    const images = getImageCount(input);
    return { ...base, costUsd: roundUsd(images * 0.06), status: 'estimated', estimated: true, basis: `Imagen 4 Ultra estimate: ${images} image(s) at $0.06/image.`, usage: { ...(input.usage || {}), images } };
  }
  if (model.includes('imagen-4')) {
    const images = getImageCount(input);
    return { ...base, costUsd: roundUsd(images * 0.04), status: 'estimated', estimated: true, basis: `Imagen 4 estimate: ${images} image(s) at $0.04/image.`, usage: { ...(input.usage || {}), images } };
  }

  if (provider.includes('fal') || model.includes('fal-ai/')) {
    if (model.includes('hunyuan3d')) {
      return { ...base, costUsd: 0.14, status: 'estimated', estimated: true, basis: 'fal Hunyuan3D v2 turbo estimate: $0.14/generation.' };
    }
    const megapixels = getMegapixels(input);
    const perMp = model.includes('flux') ? 0.003 : 0.005;
    return {
      ...base,
      costUsd: roundUsd(megapixels * perMp),
      status: 'estimated',
      estimated: true,
      basis: `fal image estimate: ${megapixels.toFixed(2)}MP at $${perMp.toFixed(3)}/MP.`,
      usage: { ...(input.usage || {}), megapixels },
    };
  }

  if (model.includes('transcribe') || model.includes('whisper')) {
    const seconds = finiteNumber(input.usage?.audioDurationSeconds) ?? getParameterNumber(input.parameters, ['audioDurationSeconds', 'durationSeconds']);
    if (seconds === undefined) {
      return {
        ...base,
        status: 'missing-usage',
        estimated: true,
        basis: 'OpenAI transcription pricing is per audio minute; audio duration was not available on this card record.',
      };
    }
    const perMinute = model.includes('mini') ? 0.003 : 0.006;
    return {
      ...base,
      costUsd: roundUsd((seconds / 60) * perMinute),
      status: 'estimated',
      estimated: true,
      basis: `OpenAI transcription estimate: ${(seconds / 60).toFixed(2)} min at $${perMinute.toFixed(3)}/min.`,
      usage: { ...(input.usage || {}), audioDurationSeconds: seconds },
    };
  }

  if (model.includes('gpt-image')) {
    return {
      ...base,
      status: 'missing-usage',
      estimated: true,
      basis: 'OpenAI image generation is tokenized; the image token count was not returned, so this record is flagged for billing reconciliation.',
    };
  }

  const textCost = estimateTextCost(input, provider, model);
  if (textCost) {
    return {
      ...base,
      ...textCost,
    };
  }

  const telemetryCost = finiteNumber(input.telemetry?.costUsd);
  if (telemetryCost !== undefined) {
    const note = input.telemetry?.costNote || '';
    return {
      ...base,
      costUsd: roundUsd(telemetryCost),
      status: note.toLowerCase().includes('reported') ? 'reported' : 'estimated',
      estimated: !note.toLowerCase().includes('reported'),
      basis: note || 'Cost supplied by Hapa queue telemetry.',
    };
  }

  return base;
};

export const summarizeRateRecords = (rates: HapaCardRateRecord[]): HapaCardRateSummary => {
  const summary: HapaCardRateSummary = {
    costUsd: 0,
    knownCostUsd: 0,
    unknownCount: 0,
    rateCount: rates.length,
    currency: 'USD',
    byProvider: {},
    byTask: {},
  };

  for (const rate of rates) {
    const provider = rate.provider || 'unknown';
    const task = rate.task || 'unknown';
    if (typeof rate.costUsd === 'number' && Number.isFinite(rate.costUsd)) {
      summary.knownCostUsd = roundUsd(summary.knownCostUsd + rate.costUsd);
      summary.byProvider[provider] = roundUsd((summary.byProvider[provider] || 0) + rate.costUsd);
      summary.byTask[task] = roundUsd((summary.byTask[task] || 0) + rate.costUsd);
    } else {
      summary.unknownCount += 1;
    }
    if (!summary.lastGeneratedAt || rate.generatedAt > summary.lastGeneratedAt) {
      summary.lastGeneratedAt = rate.generatedAt;
    }
  }

  summary.costUsd = summary.knownCostUsd;
  return summary;
};

export const withCardRate = <T extends Record<string, any>>(
  record: T,
  input: HapaCardRateInput,
): T & { rates: HapaCardRateRecord[]; rateSummary: HapaCardRateSummary } => {
  const cardId = input.cardId || record.cardId || record.id;
  const generatedAt = input.generatedAt || record.generatedAt || record.createdAt || new Date().toISOString();
  const rate = estimateCardRate({ ...input, cardId, generatedAt });
  const existing = Array.isArray(record.rates) ? record.rates.filter((item: any) => item && item.type === 'hapa-card-rate') : [];
  const rates = [...existing, rate];
  return {
    ...record,
    rates,
    rateSummary: summarizeRateRecords(rates),
  };
};

export const extractCardRatesFromRecord = (record: any): HapaCardRateRecord[] => {
  if (!record || typeof record !== 'object') return [];
  const direct = Array.isArray(record.rates)
    ? record.rates.filter((item: any) => item && item.type === 'hapa-card-rate')
    : [];
  if (direct.length > 0) return direct;

  const generationParams = record.generationParams && typeof record.generationParams === 'object' ? record.generationParams : null;
  const mediaPrompts = record.mediaPrompts || record.media_prompts || record.cardData?.mediaPrompts || record.cardData?.media_prompts || {};
  const prompt =
    typeof record.generationPrompt === 'string'
      ? record.generationPrompt
      : typeof generationParams?.loopPrompt === 'string'
        ? generationParams.loopPrompt
        : typeof mediaPrompts.generated_image_prompt === 'string'
          ? mediaPrompts.generated_image_prompt
          : typeof mediaPrompts.generated_video_prompt === 'string'
            ? mediaPrompts.generated_video_prompt
            : typeof mediaPrompts.base_image === 'string'
              ? mediaPrompts.base_image
              : typeof mediaPrompts.video_loop === 'string'
                ? mediaPrompts.video_loop
                : typeof record.prompt === 'string'
                  ? record.prompt
                  : undefined;
  const generationModel = typeof record.generationModel === 'string' ? record.generationModel : undefined;
  const provider =
    typeof generationParams?.provider === 'string'
      ? generationParams.provider
      : typeof record.provider === 'string'
        ? record.provider
        : typeof record.generationProvider === 'string'
          ? record.generationProvider
          : typeof mediaPrompts.generated_image_provider === 'string'
            ? mediaPrompts.generated_image_provider
            : typeof mediaPrompts.generated_video_provider === 'string'
              ? mediaPrompts.generated_video_provider
              : isProviderLikeModel(generationModel)
                ? generationModel
                : undefined;
  const model =
    typeof generationParams?.model === 'string'
      ? generationParams.model
      : generationModel && !isProviderLikeModel(generationModel)
        ? generationModel
        : typeof record.model === 'string'
          ? record.model
          : typeof mediaPrompts.generated_image_model === 'string'
            ? mediaPrompts.generated_image_model
            : typeof mediaPrompts.generated_video_model === 'string'
              ? mediaPrompts.generated_video_model
              : modelForProvider(provider);

  if (!prompt && !provider && !model && typeof generationParams?.costUsd !== 'number') return [];

  return [
    estimateCardRate({
      cardId: record.cardId || record.id,
      task: record.mediaKind === 'video' || record.mediaType === 'video'
        ? 'card-loop-video'
        : record.mediaKind === 'image' || record.mediaType === 'image' || record.subType === 'generated'
          ? 'card-image-generation'
          : 'card-generation',
      provider,
      model,
      prompt,
      generatedAt: record.generatedAt || record.createdAt || record.updatedAt,
      parameters: generationParams || {
        outputLocalPath:
          record.mediaLocalPath ||
          record.image?.localPath ||
          mediaPrompts.generated_image_local ||
          mediaPrompts.generated_video_local,
      },
      reportedCostUsd: finiteNumber(generationParams?.costUsd),
      note: typeof generationParams?.costNote === 'string' ? generationParams.costNote : undefined,
    }),
  ];
};
