#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import os from 'os';
import Hypercore from 'hypercore';

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const wikiRoot = process.env.HAPA_WIKI_ROOT || path.join(os.homedir(), 'Desktop', 'Hapa_Worldbuilding_Wiki');
const wikiCardsDir = path.join(wikiRoot, 'Cards');
const wikiOperationsDir = path.join(wikiRoot, 'Operations');
const outputDir = path.join(repoRoot, 'data', 'card-rates');
const outputJsonPath = path.join(outputDir, 'card-generation-rates.json');
const outputMarkdownPath = path.join(wikiOperationsDir, 'Card Generation Rates Ledger.md');
const hapaAgUserDataDir = process.env.HAPA_AG_USER_DATA_DIR || path.join(os.homedir(), 'Library', 'Application Support', 'hapa-ag');
const hapaAgStorageDir = path.join(hapaAgUserDataDir, 'storage');
const hapaAgCardLibraryDir = path.join(hapaAgStorageDir, 'card-library');
const hapaAgImageQueueTasksDir = path.join(hapaAgStorageDir, 'card-image-queue-tasks');

const args = new Set(process.argv.slice(2));
const includeHapaAgHypercore = !args.has('--no-hapa-ag');
const includeWikiMarkdown = !args.has('--no-wiki-markdown');
const includeDataJson = !args.has('--no-data-json');
const now = new Date().toISOString();

const hash = (value) => crypto.createHash('sha256').update(String(value || '')).digest('hex');
const shortHash = (value) => hash(value).slice(0, 16);
const slugFromPath = (filePath) => path.basename(filePath, path.extname(filePath));

const walkFiles = (dir, predicate, limit = Infinity) => {
  const out = [];
  const stack = [dir];
  while (stack.length > 0 && out.length < limit) {
    const current = stack.pop();
    if (!current || !fs.existsSync(current)) continue;
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (!predicate || predicate(fullPath)) {
        out.push(fullPath);
        if (out.length >= limit) break;
      }
    }
  }
  return out.sort();
};

const frontmatter = (text) => {
  if (!text.startsWith('---')) return {};
  const end = text.indexOf('\n---', 3);
  if (end < 0) return {};
  const block = text.slice(3, end).trim();
  const meta = {};
  for (const line of block.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!match) continue;
    meta[match[1]] = match[2].replace(/^"|"$/g, '').trim();
  }
  return meta;
};

const pickString = (...values) => {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
};

const finiteNumber = (value) => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
};

const estimateTokens = (value) => {
  if (!value) return undefined;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return Math.max(1, Math.ceil(text.length / 4));
};

const looksLikeProvider = (value) => {
  const text = String(value || '').trim().toLowerCase();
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

const modelForProvider = (provider) => {
  const text = String(provider || '').trim().toLowerCase();
  if (text === 'hapa-media') return 'z-image-turbo';
  if (text === 'hapa-ltx') return 'baidu/ERNIE-Image-Turbo';
  if (text === 'local-vision') return 'local-vision-active-model';
  if (text === 'openai-image') return 'gpt-image-1';
  return undefined;
};

const estimateCost = ({ provider, model, task, prompt, parameters, usage, reportedCostUsd }) => {
  const providerText = String(provider || '').toLowerCase();
  const modelText = String(model || '').toLowerCase();
  const taskText = String(task || '').toLowerCase();
  const params = parameters && typeof parameters === 'object' ? parameters : {};
  const seconds = finiteNumber(params.durationSeconds) ?? finiteNumber(params.seconds) ?? finiteNumber(params.duration) ?? 4;
  const width = finiteNumber(params.width);
  const height = finiteNumber(params.height);
  const megapixels = finiteNumber(params.megapixels) ?? (width && height ? (width * height) / 1_000_000 : 1);
  const promptTokens = prompt ? Math.max(1, Math.ceil(prompt.length / 4)) : 0;
  const outputTokens =
    finiteNumber(usage?.outputTokens) ??
    finiteNumber(params.outputTokens) ??
    (taskText.includes('keyterm') ? 250 : taskText.includes('summary') ? 700 : 500);

  if (reportedCostUsd !== undefined) {
    return { costUsd: Number(reportedCostUsd.toFixed(6)), status: 'reported', estimated: false, basis: 'Reported by existing Hapa card generation metadata.' };
  }
  if (
    providerText.includes('local') ||
    providerText.includes('hapa-ltx') ||
    providerText.includes('hapa media') ||
    providerText === 'hapa-media' ||
    providerText === 'wormhole' ||
    providerText === 'none' ||
    providerText === 'system' ||
    modelText.includes('mlx') ||
    modelText.includes('qwen')
  ) {
    return { costUsd: 0, status: 'free-local', estimated: false, basis: 'Local/no-charge Hapa route; operational cost is Mac Studio time.' };
  }
  if (providerText.includes('xai') || modelText.includes('grok-imagine-video')) {
    return { costUsd: Number((seconds * 0.07 + 0.002).toFixed(4)), status: 'estimated', estimated: true, basis: `xAI 720p image-to-video estimate: ${seconds}s at $0.07/sec plus $0.002 image input.` };
  }
  if (providerText.includes('openrouter') || modelText.includes('google/veo-3.1')) {
    return { costUsd: Number((seconds * 0.40).toFixed(4)), status: 'estimated', estimated: true, basis: `OpenRouter google/veo-3.1 estimate: ${seconds}s at $0.40/sec.` };
  }
  if (modelText.includes('sora-2-pro')) {
    return { costUsd: Number((seconds * 0.30).toFixed(4)), status: 'estimated', estimated: true, basis: `OpenAI Sora 2 Pro 720p estimate: ${seconds}s at $0.30/sec.` };
  }
  if (modelText.includes('sora-2')) {
    return { costUsd: Number((seconds * 0.10).toFixed(4)), status: 'estimated', estimated: true, basis: `OpenAI Sora 2 estimate: ${seconds}s at $0.10/sec.` };
  }
  if (modelText.includes('imagen-4-fast')) {
    return { costUsd: 0.02, status: 'estimated', estimated: true, basis: 'Imagen 4 Fast estimate: $0.02/image.' };
  }
  if (modelText.includes('imagen-4-ultra')) {
    return { costUsd: 0.06, status: 'estimated', estimated: true, basis: 'Imagen 4 Ultra estimate: $0.06/image.' };
  }
  if (modelText.includes('imagen-4')) {
    return { costUsd: 0.04, status: 'estimated', estimated: true, basis: 'Imagen 4 estimate: $0.04/image.' };
  }
  if (providerText.includes('fal') || modelText.includes('fal-ai/')) {
    if (modelText.includes('hunyuan3d')) return { costUsd: 0.14, status: 'estimated', estimated: true, basis: 'fal Hunyuan3D estimate: $0.14/generation.' };
    const perMp = modelText.includes('flux') ? 0.003 : 0.005;
    return { costUsd: Number((megapixels * perMp).toFixed(6)), status: 'estimated', estimated: true, basis: `fal image estimate: ${megapixels.toFixed(2)}MP at $${perMp.toFixed(3)}/MP.` };
  }
  if (modelText.includes('gemini-2.5-flash-lite')) {
    return { costUsd: Number(((promptTokens * 0.10 + outputTokens * 0.40) / 1_000_000).toFixed(8)), status: 'estimated', estimated: true, basis: 'Gemini 2.5 Flash-Lite token estimate from preserved prompt.' };
  }
  if (modelText.includes('gemini-2.5-flash') || (modelText.includes('gemini') && modelText.includes('flash')) || providerText.includes('gemini')) {
    return { costUsd: Number(((promptTokens * 0.30 + outputTokens * 2.50) / 1_000_000).toFixed(8)), status: 'estimated', estimated: true, basis: 'Gemini 2.5 Flash token estimate from preserved prompt.' };
  }
  if (modelText.includes('gemini-2.5-pro') || (modelText.includes('gemini') && modelText.includes('pro'))) {
    return { costUsd: Number(((promptTokens * 1.25 + outputTokens * 10.00) / 1_000_000).toFixed(8)), status: 'estimated', estimated: true, basis: 'Gemini Pro-family token estimate from preserved Hapa provenance.' };
  }
  if (providerText === 'notebooklm' || providerText.includes('notebooklm')) {
    return { status: 'unknown-rate', estimated: true, basis: 'Imported NotebookLM card did not preserve generation usage or billable API route.' };
  }
  return { status: 'unknown-rate', estimated: true, basis: 'No ledger estimate rule matched this provider/model.' };
};

const makeRateRecord = ({ cardId, task, provider, model, prompt, generatedAt, parameters, usage, output, reportedCostUsd, sourcePath, note }) => {
  const cost = estimateCost({ provider, model, task, prompt, parameters, usage, reportedCostUsd });
  return {
    type: 'hapa-card-rate',
    schemaVersion: 1,
    rateId: `rate-${shortHash([cardId, task, provider, model, generatedAt, prompt, sourcePath].join('|'))}`,
    cardId,
    task,
    provider,
    model,
    prompt,
    promptHash: prompt ? shortHash(prompt) : undefined,
    generatedAt: generatedAt || now,
    costUsd: cost.costUsd,
    costCurrency: 'USD',
    estimated: cost.estimated,
    status: cost.status,
    basis: cost.basis,
    rateSource: 'Hapa Provider Cost Survey',
    rateSourceUpdated: '2026-05-27',
    usage,
    parameters,
    output,
    sourcePath,
    note,
  };
};

const parseHypercoreJson = async (corePath) => {
  if (!fs.existsSync(corePath)) return [];
  const core = new Hypercore(corePath);
  const records = [];
  try {
    await core.ready();
    for (let i = 0; i < core.length; i += 1) {
      const raw = await core.get(i);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw.toString());
        if (parsed && typeof parsed === 'object') {
          records.push({ ...parsed, __hypercoreIndex: i });
        }
      } catch {
        // Historical app data can include malformed append rows; skip them.
      }
    }
  } finally {
    await core.close().catch(() => undefined);
  }
  return records;
};

const parseLatestHypercoreRecord = async (coreName, cache) => {
  if (!coreName || typeof coreName !== 'string') return undefined;
  if (cache.has(coreName)) return cache.get(coreName);
  const corePath = path.join(hapaAgStorageDir, coreName);
  if (!fs.existsSync(corePath)) {
    cache.set(coreName, undefined);
    return undefined;
  }
  const core = new Hypercore(corePath);
  try {
    await core.ready();
    if (!core.length) {
      cache.set(coreName, undefined);
      return undefined;
    }
    const raw = await core.get(core.length - 1);
    const parsed = raw ? JSON.parse(raw.toString()) : undefined;
    const record = parsed?.type === 'card-state' && parsed.card ? parsed.card : parsed;
    cache.set(coreName, record);
    return record;
  } catch {
    cache.set(coreName, undefined);
    return undefined;
  } finally {
    await core.close().catch(() => undefined);
  }
};

const newerRecord = (current, candidate) => {
  if (!current) return candidate;
  const currentTime = Date.parse(current.updatedAt || current.createdAt || '') || 0;
  const candidateTime = Date.parse(candidate.updatedAt || candidate.createdAt || '') || 0;
  if (candidateTime !== currentTime) return candidateTime > currentTime ? candidate : current;
  return (candidate.__hypercoreIndex || 0) > (current.__hypercoreIndex || 0) ? candidate : current;
};

const hasHellWeekRun = (entry) => Boolean(
  entry?.runId ||
  entry?.hellweekRunId ||
  entry?.cardRecord?.runId ||
  entry?.cardRecord?.hellweekRunId ||
  entry?.cardData?.hellweekRunId,
);

const getRunId = (entry, record) => pickString(
  entry?.runId,
  entry?.hellweekRunId,
  entry?.cardRecord?.runId,
  entry?.cardRecord?.hellweekRunId,
  record?.runId,
  record?.hellweekRunId,
);

const getMediaPrompts = (entry, record) => (
  entry?.mediaPrompts ||
  entry?.media_prompts ||
  entry?.cardRecord?.mediaPrompts ||
  entry?.cardRecord?.media_prompts ||
  record?.mediaPrompts ||
  record?.media_prompts ||
  record?.cardData?.mediaPrompts ||
  record?.cardData?.media_prompts ||
  {}
);

const getCardOutput = (entry, record) => {
  const cardData = record?.cardData || entry?.cardData || entry?.cardRecord?.cardData;
  const output = {
    kind: 'hell-week-card',
    name: pickString(record?.cardData?.name, entry?.cardData?.name, record?.name, entry?.name),
    cardType: pickString(entry?.cardType, record?.cardType, cardData?.type),
    lore: pickString(cardData?.lore, record?.lore, entry?.lore),
    thumbnail: pickString(entry?.thumbnail, record?.thumbnail),
    mediaLocalPath: pickString(entry?.mediaLocalPath, record?.mediaLocalPath),
    cardData,
  };
  return Object.fromEntries(Object.entries(output).filter(([, value]) => value !== undefined));
};

const loadHapaAgImageQueueTasks = async () => {
  const tasks = await parseHypercoreJson(hapaAgImageQueueTasksDir);
  const byParentCardId = new Map();
  for (const task of tasks) {
    if (!task?.cardId) continue;
    byParentCardId.set(task.cardId, newerRecord(byParentCardId.get(task.cardId), task));
  }
  return byParentCardId;
};

const resolveGeneratedImageProviderModel = (record, entry, parentTask) => {
  const generationModel = pickString(record?.generationModel, record?.model, entry?.model);
  const provider = pickString(
    record?.generationProvider,
    record?.provider,
    entry?.provider,
    looksLikeProvider(generationModel) ? generationModel : undefined,
    parentTask?.provider,
  );
  const model = pickString(
    record?.generationModel && !looksLikeProvider(record.generationModel) ? record.generationModel : undefined,
    record?.model && !looksLikeProvider(record.model) ? record.model : undefined,
    entry?.model && !looksLikeProvider(entry.model) ? entry.model : undefined,
    modelForProvider(provider),
  );
  return { provider, model };
};

const makeGeneratedImageRate = ({ entry, record, parentEntry, parentRunId, parentTask }) => {
  const { provider, model } = resolveGeneratedImageProviderModel(record, entry, parentTask);
  const prompt = pickString(record?.generationPrompt, record?.prompt, entry?.generationPrompt);
  const outputPath = pickString(entry?.mediaLocalPath, record?.mediaLocalPath, record?.image?.localPath, entry?.thumbnail, record?.imageUrl, record?.url);
  if (!prompt && !outputPath && !provider && !model) return undefined;
  const mimeType = pickString(record?.image?.mimeType, record?.wormhole?.ingest?.mimeType);
  return makeRateRecord({
    cardId: pickString(entry?.cardId, record?.cardId, record?.id),
    task: 'hell-week-generated-image',
    provider,
    model,
    prompt,
    generatedAt: pickString(record?.generatedAt, record?.createdAt, entry?.createdAt, parentTask?.createdAt),
    parameters: {
      parentCardId: pickString(entry?.parentCardId, record?.parentCardId, record?.parentId),
      parentRunId,
      parentName: pickString(parentEntry?.name, parentEntry?.cardRecord?.name),
      queueTaskId: parentTask?.taskId,
      queueReason: parentTask?.reason,
      generationIndex: finiteNumber(record?.generationIndex),
      width: 1024,
      height: 1024,
      images: 1,
      mimeType,
    },
    output: {
      kind: 'image',
      localPath: outputPath,
      previewPath: pickString(entry?.thumbnail, record?.imageUrl, record?.url, outputPath),
      parentCardId: pickString(entry?.parentCardId, record?.parentCardId, record?.parentId),
    },
    sourcePath: `${hapaAgCardLibraryDir}#${entry.__hypercoreIndex}`,
    note: parentTask?.provider
      ? 'Backfilled from live Hapa AG card-library generated image child card; provider inferred from card-image-queue-tasks.'
      : 'Backfilled from live Hapa AG card-library generated image child card.',
  });
};

const makeParentContentRate = ({ entry, record, runId }) => {
  const provenance = record?.leoContext?.provenance || record?.provenance || entry?.cardRecord?.leoContext?.provenance;
  const provider = pickString(provenance?.provider, provenance?.commonName);
  const model = pickString(provenance?.modelName, provenance?.model, provenance?.modelPath);
  if (!provider && !model) return undefined;
  const output = getCardOutput(entry, record);
  const outputTokens = estimateTokens(output) || 500;
  return makeRateRecord({
    cardId: pickString(entry?.cardId, record?.cardId, record?.id),
    task: 'hell-week-card-content',
    provider,
    model,
    generatedAt: pickString(provenance?.timestamp, record?.createdAt, entry?.createdAt),
    usage: {
      outputTokens,
      promptChars: 0,
    },
    parameters: {
      runId,
      requestId: provenance?.requestId,
      providerCommonName: provenance?.commonName,
      sourceFile: pickString(entry?.sourceFile, record?.parentArtifact?.name),
      promptPreserved: false,
      outputChars: JSON.stringify(output).length,
      outputTokens,
    },
    output,
    sourcePath: `${hapaAgCardLibraryDir}#${entry.__hypercoreIndex}`,
    note: 'Hell Week LLM provenance preserved provider/model/request id and card output, but not the exact prompt text.',
  });
};

const scanHapaAgCardLibrary = async () => {
  if (!includeHapaAgHypercore || !fs.existsSync(hapaAgCardLibraryDir)) return [];
  const [entries, imageTasksByParentCardId] = await Promise.all([
    parseHypercoreJson(hapaAgCardLibraryDir),
    loadHapaAgImageQueueTasks(),
  ]);
  const latestHellParents = new Map();
  const latestGeneratedChildren = new Map();
  const latestRecordsByCore = new Map();

  for (const entry of entries) {
    if (!entry || entry.type !== 'card-index') continue;
    const cardId = pickString(entry.cardId, entry.id);
    if (!cardId) continue;
    if (hasHellWeekRun(entry) || String(entry.coreName || '').startsWith('hell-week-card-')) {
      latestHellParents.set(cardId, newerRecord(latestHellParents.get(cardId), entry));
    }
  }

  for (const entry of entries) {
    if (!entry || entry.type !== 'card-index') continue;
    const cardId = pickString(entry.cardId, entry.id);
    const parentCardId = pickString(entry.parentCardId, entry.cardRecord?.parentCardId, entry.cardRecord?.parentId);
    if (!cardId || !parentCardId || !latestHellParents.has(parentCardId)) continue;
    if (entry.mediaKind === 'image' && entry.subType === 'generated') {
      latestGeneratedChildren.set(cardId, newerRecord(latestGeneratedChildren.get(cardId), entry));
    }
  }

  const records = [];
  for (const entry of latestHellParents.values()) {
    const latestCoreRecord = await parseLatestHypercoreRecord(entry.coreName, latestRecordsByCore);
    const record = latestCoreRecord || entry.cardRecord || entry;
    const runId = getRunId(entry, record);
    const contentRate = makeParentContentRate({ entry, record, runId });
    if (contentRate) records.push(contentRate);

    const mediaPrompts = getMediaPrompts(entry, record);
    const outputPath = pickString(
      mediaPrompts.generated_image_local,
      mediaPrompts.generated_image_path,
      entry.mediaLocalPath,
      record?.mediaLocalPath,
      entry.thumbnail,
      record?.thumbnail,
    );
    const basePrompt = pickString(mediaPrompts.base_image);
    const task = imageTasksByParentCardId.get(pickString(entry.cardId, record?.cardId));
    if (outputPath && (basePrompt || task?.provider)) {
      const provider = pickString(mediaPrompts.generated_image_provider, task?.provider);
      records.push(makeRateRecord({
        cardId: pickString(entry.cardId, record?.cardId, record?.id),
        task: 'hell-week-parent-image-output',
        provider,
        model: pickString(mediaPrompts.generated_image_model, modelForProvider(provider)),
        prompt: basePrompt,
        generatedAt: pickString(task?.createdAt, record?.updatedAt, entry.updatedAt, record?.createdAt, entry.createdAt),
        parameters: {
          runId,
          queueTaskId: task?.taskId,
          queueReason: task?.reason,
          sourceFile: pickString(entry.sourceFile, record?.parentArtifact?.name),
          width: 1024,
          height: 1024,
          images: 1,
          promptPreserved: Boolean(basePrompt),
        },
        output: {
          kind: 'image',
          localPath: outputPath,
          previewPath: pickString(entry.thumbnail, record?.thumbnail, outputPath),
        },
        sourcePath: `${hapaAgCardLibraryDir}#${entry.__hypercoreIndex}`,
        note: task?.provider
          ? 'Backfilled from live Hapa AG Hell Week parent card; provider inferred from card-image-queue-tasks.'
          : 'Backfilled from live Hapa AG Hell Week parent card.',
      }));
    }
  }

  for (const entry of latestGeneratedChildren.values()) {
    const record = entry.cardRecord || await parseLatestHypercoreRecord(entry.coreName, latestRecordsByCore) || entry;
    const parentCardId = pickString(entry.parentCardId, record?.parentCardId, record?.parentId);
    const parentEntry = latestHellParents.get(parentCardId);
    const parentCoreRecord = parentEntry ? await parseLatestHypercoreRecord(parentEntry.coreName, latestRecordsByCore) : undefined;
    const parentRunId = getRunId(parentEntry, parentCoreRecord || parentEntry);
    const parentTask = imageTasksByParentCardId.get(parentCardId);
    const imageRate = makeGeneratedImageRate({
      entry,
      record,
      parentEntry,
      parentRunId,
      parentTask,
    });
    if (imageRate) records.push(imageRate);
  }

  return records;
};

const scanDataJsonCards = () => {
  if (!includeDataJson) return [];
  const dataDir = path.join(repoRoot, 'data');
  const files = walkFiles(dataDir, (filePath) => filePath.endsWith('.json'), 50000);
  const records = [];
  for (const filePath of files) {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      continue;
    }

    const candidates = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of candidates) {
      if (!item || typeof item !== 'object') continue;
      if (Array.isArray(item.rates)) {
        for (const rate of item.rates) {
          if (rate && rate.type === 'hapa-card-rate') records.push({ ...rate, sourcePath: filePath });
        }
        continue;
      }
      const generationParams = item.generationParams || item.generation_params || {};
      const mediaPrompts = item.mediaPrompts || item.media_prompts || {};
      const prompt = pickString(
        item.generationPrompt,
        generationParams.loopPrompt,
        mediaPrompts.generated_image_prompt,
        mediaPrompts.generated_video_prompt,
        item.prompt,
        item.craftedPrompt,
      );
      const provider = pickString(generationParams.provider, item.provider, item.sourceProvider);
      const model = pickString(generationParams.model, item.generationModel, item.model, mediaPrompts.model);
      if (!prompt && !provider && !model && typeof generationParams.costUsd !== 'number') continue;

      const cardId = pickString(item.cardId, item.id, item.assetId) || slugFromPath(filePath);
      const task =
        item.mediaKind === 'video' || item.mediaType === 'video' || generationParams.loopPrompt
          ? 'card-loop-video'
          : item.mediaKind === 'image' || item.mediaType === 'image'
            ? 'card-image-generation'
            : 'card-generation';

      records.push(makeRateRecord({
        cardId,
        task,
        provider,
        model,
        prompt,
        generatedAt: pickString(item.generatedAt, item.createdAt, item.updatedAt),
        parameters: generationParams && Object.keys(generationParams).length > 0 ? generationParams : undefined,
        reportedCostUsd: finiteNumber(generationParams.costUsd),
        sourcePath: filePath,
      }));
    }
  }
  return records;
};

const scanWikiMarkdownCards = () => {
  if (!includeWikiMarkdown) return [];
  const files = walkFiles(wikiCardsDir, (filePath) => filePath.endsWith('.md'), 50000);
  const records = [];
  for (const filePath of files) {
    const text = fs.readFileSync(filePath, 'utf8');
    const meta = frontmatter(text);
    const source = pickString(meta.source);
    if (!source) continue;
    const cardId = slugFromPath(filePath);
    if (source.toLowerCase().includes('notebooklm')) {
      records.push(makeRateRecord({
        cardId,
        task: 'wiki-card-extraction',
        provider: 'NotebookLM',
        model: 'unknown',
        generatedAt: pickString(meta.created, meta.updated) || now,
        sourcePath: filePath,
        note: 'Imported markdown card has source provenance but did not preserve the original NotebookLM prompt or usage.',
      }));
    }
  }
  return records;
};

const summarize = (records) => {
  const summary = {
    costUsd: 0,
    knownCostUsd: 0,
    unknownCount: 0,
    rateCount: records.length,
    currency: 'USD',
    byProvider: {},
    byTask: {},
  };
  for (const record of records) {
    if (typeof record.costUsd === 'number' && Number.isFinite(record.costUsd)) {
      summary.knownCostUsd = Number((summary.knownCostUsd + record.costUsd).toFixed(6));
      summary.byProvider[record.provider || 'unknown'] = Number(((summary.byProvider[record.provider || 'unknown'] || 0) + record.costUsd).toFixed(6));
      summary.byTask[record.task || 'unknown'] = Number(((summary.byTask[record.task || 'unknown'] || 0) + record.costUsd).toFixed(6));
    } else {
      summary.unknownCount += 1;
    }
  }
  summary.costUsd = summary.knownCostUsd;
  return summary;
};

const renderMarkdown = (payload) => {
  const providerRows = Object.entries(payload.summary.byProvider)
    .sort((a, b) => b[1] - a[1])
    .map(([provider, cost]) => `| ${provider} | $${cost.toFixed(6)} |`)
    .join('\n') || '| none | $0.000000 |';
  const providerCountRows = Object.entries(payload.records.reduce((acc, record) => {
    const provider = record.provider || 'unknown';
    acc[provider] = (acc[provider] || 0) + 1;
    return acc;
  }, {}))
    .sort((a, b) => b[1] - a[1])
    .map(([provider, count]) => `| ${provider} | ${count} |`)
    .join('\n') || '| none | 0 |';
  const taskRows = Object.entries(payload.summary.byTask)
    .sort((a, b) => b[1] - a[1])
    .map(([task, cost]) => `| ${task} | $${cost.toFixed(6)} |`)
    .join('\n') || '| none | $0.000000 |';
  const taskCountRows = Object.entries(payload.records.reduce((acc, record) => {
    const task = record.task || 'unknown';
    acc[task] = (acc[task] || 0) + 1;
    return acc;
  }, {}))
    .sort((a, b) => b[1] - a[1])
    .map(([task, count]) => `| ${task} | ${count} |`)
    .join('\n') || '| none | 0 |';
  const sampleRows = payload.records
    .slice(0, 25)
    .map((record) => {
      const cost = typeof record.costUsd === 'number' ? `$${record.costUsd.toFixed(6)}` : 'unknown';
      return `| ${record.cardId || ''} | ${record.task || ''} | ${record.provider || ''} | ${record.model || ''} | ${cost} | ${record.status} |`;
    })
    .join('\n') || '| none | none | none | none | unknown | none |';

  return `---
title: Card Generation Rates Ledger
type: operations
kind: card-generation-rates
status: generated
updated: ${payload.generatedAt}
source: Hapa Dev Proto card rate export
---

# Card Generation Rates Ledger

This ledger consolidates per-card \`rates[]\` metadata and inferred legacy card rates. New Hapa card outputs now carry a first-class rate record with prompt, generated time, provider/model, and cost status. Older imported cards are flagged when prompt or billable usage was not preserved.

## Summary

- Generated: ${payload.generatedAt}
- Records: ${payload.records.length}
- Known cost: $${payload.summary.knownCostUsd.toFixed(6)}
- Unknown / needs reconciliation: ${payload.summary.unknownCount}
- JSON artifact: \`${outputJsonPath}\`

## Cost By Provider

| Provider | Known cost |
| --- | ---: |
${providerRows}

## Record Count By Provider

| Provider | Records |
| --- | ---: |
${providerCountRows}

## Cost By Task

| Task | Known cost |
| --- | ---: |
${taskRows}

## Record Count By Task

| Task | Records |
| --- | ---: |
${taskCountRows}

## Sample Records

| Card | Task | Provider | Model | Cost | Status |
| --- | --- | --- | --- | ---: | --- |
${sampleRows}
`;
};

const main = async () => {
  const sourceRecords = [
    ...scanDataJsonCards(),
    ...(await scanHapaAgCardLibrary()),
    ...scanWikiMarkdownCards(),
  ];
  const recordsById = new Map();
  for (const record of sourceRecords) {
    recordsById.set(record.rateId, record);
  }
  const records = Array.from(recordsById.values()).sort((a, b) => String(b.generatedAt || '').localeCompare(String(a.generatedAt || '')));
  const payload = {
    generatedAt: now,
    source: 'hapa-dev-proto card rate export',
    rateSource: 'Hapa Provider Cost Survey',
    rateSourceUpdated: '2026-05-27',
    records,
    summary: summarize(records),
  };

  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(wikiOperationsDir, { recursive: true });
  fs.writeFileSync(outputJsonPath, `${JSON.stringify(payload, null, 2)}\n`);
  fs.writeFileSync(outputMarkdownPath, renderMarkdown(payload));

  console.log(JSON.stringify({
    ok: true,
    outputJsonPath,
    outputMarkdownPath,
    records: records.length,
    knownCostUsd: payload.summary.knownCostUsd,
    unknownCount: payload.summary.unknownCount,
  }, null, 2));
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
