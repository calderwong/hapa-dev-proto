import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { SkillForgeRun } from './skill-card-forge-core';

export const SKILL_FORGE_MEDIA_INDEX_SCHEMA = 'hapa.skill-card-forge.media-index.v1' as const;
export const SKILL_FORGE_MEDIA_RUN_SCHEMA = 'hapa.skill-card-forge.media-run.v2' as const;
const ROLE_ORDER = ['relic', 'practitioner', 'arena', 'dao'] as const;

type JsonObject = Record<string, any>;

export interface SkillForgeMediaAsset {
  cardId: string;
  clusterId: string;
  variationId: (typeof ROLE_ORDER)[number];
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

export interface SkillForgeMediaIndex {
  schema: typeof SKILL_FORGE_MEDIA_INDEX_SCHEMA;
  runId: string;
  importedAt: string;
  sourceRunPath: string;
  sourceManifestPath: string;
  summary: {
    cards: number;
    rolesPerCard: number;
    total: number;
    complete: number;
    reused: number;
    succeeded: number;
    totalBytes: number;
  };
  assets: SkillForgeMediaAsset[];
}

const compact = (value: unknown, fallback = '', max = 1_000) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return (text || fallback).slice(0, max);
};

const objectValue = (value: unknown, label: string): JsonObject => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be a JSON object.`);
  return value as JsonObject;
};

const atomicWriteJson = (target: string, value: unknown) => {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, target);
};

const pngDimensions = async (target: string) => {
  const handle = await fs.promises.open(target, 'r');
  try {
    const header = Buffer.alloc(24);
    await handle.read(header, 0, header.length, 0);
    if (header.toString('ascii', 1, 4) !== 'PNG') throw new Error(`Not a PNG file: ${target}`);
    return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
  } finally {
    await handle.close();
  }
};

const sha256File = (target: string) => new Promise<string>((resolve, reject) => {
  const digest = createHash('sha256');
  fs.createReadStream(target)
    .on('data', (chunk) => digest.update(chunk))
    .on('error', reject)
    .on('end', () => resolve(digest.digest('hex')));
});

const mapWithConcurrency = async <T, R>(items: T[], concurrency: number, mapper: (item: T, index: number) => Promise<R>) => {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await mapper(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
};

const safeRunId = (runId: string) => runId.replace(/[^a-zA-Z0-9._-]/g, '_');
export const skillForgeMediaIndexPath = (skillForgeRoot: string, runId: string) => path.join(skillForgeRoot, 'media', `${safeRunId(runId)}.json`);

export const readSkillForgeMediaIndex = (skillForgeRoot: string, runId: string): SkillForgeMediaIndex | undefined => {
  const target = skillForgeMediaIndexPath(skillForgeRoot, runId);
  if (!fs.existsSync(target)) return undefined;
  const parsed = JSON.parse(fs.readFileSync(target, 'utf8')) as SkillForgeMediaIndex;
  if (parsed.schema !== SKILL_FORGE_MEDIA_INDEX_SCHEMA || parsed.runId !== runId || !Array.isArray(parsed.assets)) return undefined;
  return parsed;
};

export const importSkillForgeArtifacts = async (input: {
  runPath: string;
  manifestPath: string;
  skillForgeRoot: string;
}) => {
  const rawRunPath = compact(input.runPath, '', 4_096);
  const rawManifestPath = compact(input.manifestPath, '', 4_096);
  if (!rawRunPath || !rawManifestPath) throw new Error('Both Skill Forge run and media manifest paths are required.');
  const sourceRunPath = path.resolve(rawRunPath);
  const sourceManifestPath = path.resolve(rawManifestPath);
  if (!fs.existsSync(sourceRunPath)) throw new Error(`Skill Forge run JSON does not exist: ${sourceRunPath}`);
  if (!fs.existsSync(sourceManifestPath)) throw new Error(`Skill Forge media manifest does not exist: ${sourceManifestPath}`);

  const run = objectValue(JSON.parse(fs.readFileSync(sourceRunPath, 'utf8')), 'Skill Forge run') as SkillForgeRun;
  const manifest = objectValue(JSON.parse(fs.readFileSync(sourceManifestPath, 'utf8')), 'Skill Forge media manifest');
  if (run.schema !== 'hapa.skill-card-forge.run.v1') throw new Error(`Unsupported Skill Forge run schema: ${compact((run as any).schema, 'missing')}`);
  if (manifest.schema !== SKILL_FORGE_MEDIA_RUN_SCHEMA) throw new Error(`Unsupported Skill Forge media schema: ${compact(manifest.schema, 'missing')}`);
  if (!run.runId || manifest.runId !== run.runId) throw new Error('Skill Forge run and media manifest run IDs do not match.');
  if (!Array.isArray(run.cards) || !run.cards.length) throw new Error('Skill Forge run contains no cards.');
  if (!Array.isArray(manifest.records)) throw new Error('Skill Forge media manifest contains no records array.');
  if (manifest.execution?.status !== 'complete' || Number(manifest.summary?.remaining) !== 0) {
    throw new Error('Only a completed Skill Forge media run can be imported.');
  }

  const expected = new Map<string, { card: JsonObject; prompt: JsonObject }>();
  const cardIds = new Set<string>();
  for (const rawCard of run.cards as unknown as JsonObject[]) {
    const card = objectValue(rawCard, 'Skill Card');
    const cardId = compact(card.id, '', 240);
    if (!cardId || cardIds.has(cardId)) throw new Error(`Duplicate or missing Skill Card ID: ${cardId || 'missing'}`);
    cardIds.add(cardId);
    const prompts = Array.isArray(card.visualPrompts) ? card.visualPrompts : [];
    const roles = prompts.map((prompt) => compact(prompt?.id, '', 40));
    if (prompts.length !== 4 || ROLE_ORDER.some((role) => !roles.includes(role))) {
      throw new Error(`${cardId} does not contain exactly the four required visual roles.`);
    }
    for (const prompt of prompts) expected.set(`${cardId}:${prompt.id}`, { card, prompt });
  }
  if (manifest.records.length !== expected.size) {
    throw new Error(`Media role count mismatch: expected ${expected.size}, found ${manifest.records.length}.`);
  }

  const seenKeys = new Set<string>();
  const seenPaths = new Set<string>();
  const seenTasks = new Set<string>();
  const seenAssets = new Set<string>();
  const assets = await mapWithConcurrency(manifest.records as JsonObject[], 12, async (rawRecord, index): Promise<SkillForgeMediaAsset> => {
    const record = objectValue(rawRecord, `Media record ${index + 1}`);
    const cardId = compact(record.cardId, '', 240);
    const variationId = compact(record.variationId, '', 40) as SkillForgeMediaAsset['variationId'];
    const key = `${cardId}:${variationId}`;
    const source = expected.get(key);
    if (!source || seenKeys.has(key)) throw new Error(`Unexpected or duplicate media role: ${key}`);
    seenKeys.add(key);
    if (!['reused', 'succeeded'].includes(record.status)) throw new Error(`${key} is not complete (${compact(record.status, 'missing')}).`);
    if (compact(record.sourceDigest, '', 200) !== compact(source.card.provenance?.sourceDigest, '', 200)) {
      throw new Error(`${key} source digest does not match its Skill Card.`);
    }

    const output = objectValue(record.output, `${key} output`);
    const generator = objectValue(record.generator, `${key} generator`);
    const outputPath = path.resolve(compact(output.path, '', 4_096));
    const taskId = compact(generator.taskId, '', 240);
    const assetId = compact(generator.assetId, '', 240);
    if (!path.isAbsolute(outputPath) || !fs.existsSync(outputPath)) throw new Error(`${key} output file is missing: ${outputPath}`);
    if (!taskId || !assetId) throw new Error(`${key} is missing task/asset lineage.`);
    if (seenPaths.has(outputPath) || seenTasks.has(taskId) || seenAssets.has(assetId)) throw new Error(`${key} reuses a path, task ID, or asset ID inside the same run.`);
    seenPaths.add(outputPath);
    seenTasks.add(taskId);
    seenAssets.add(assetId);

    const stat = await fs.promises.stat(outputPath);
    const dimensions = await pngDimensions(outputPath);
    const actualSha256 = await sha256File(outputPath);
    const recordedBytes = Number(output.bytes);
    const recordedSha256 = compact(output.sha256, '', 128);
    if (recordedBytes !== stat.size) throw new Error(`${key} byte count mismatch.`);
    if (recordedSha256 !== actualSha256) throw new Error(`${key} SHA-256 mismatch.`);
    if ((output.width !== undefined && Number(output.width) !== dimensions.width)
      || (output.height !== undefined && Number(output.height) !== dimensions.height)) {
      throw new Error(`${key} dimension metadata does not match the PNG.`);
    }

    return {
      cardId,
      clusterId: compact(record.clusterId, '', 240),
      variationId,
      roleTitle: compact(record.roleTitle, source.prompt.title || variationId, 160),
      status: record.status,
      batchNumber: Number(record.batchNumber),
      outputPath,
      fileUrl: pathToFileURL(outputPath).toString(),
      mimeType: compact(output.mimeType, 'image/png', 80),
      bytes: stat.size,
      sha256: actualSha256,
      width: dimensions.width,
      height: dimensions.height,
      taskId,
      assetId,
      jobKey: compact(record.jobKey, '', 160),
      prompt: compact(record.prompt, source.prompt.prompt || '', 8_000),
      promptSha256: compact(record.promptSha256, '', 160),
      promptOrigin: compact(record.promptOrigin, '', 160) || undefined,
      requestFingerprint: compact(record.requestFingerprint, '', 160),
      sourceDigest: compact(record.sourceDigest, '', 200),
    };
  });

  if (seenKeys.size !== expected.size) throw new Error(`Media import is missing ${expected.size - seenKeys.size} card-role records.`);
  const reused = assets.filter((asset) => asset.status === 'reused').length;
  const succeeded = assets.filter((asset) => asset.status === 'succeeded').length;
  const importedAt = new Date().toISOString();
  const media: SkillForgeMediaIndex = {
    schema: SKILL_FORGE_MEDIA_INDEX_SCHEMA,
    runId: run.runId,
    importedAt,
    sourceRunPath,
    sourceManifestPath,
    summary: {
      cards: cardIds.size,
      rolesPerCard: 4,
      total: assets.length,
      complete: assets.length,
      reused,
      succeeded,
      totalBytes: assets.reduce((sum, asset) => sum + asset.bytes, 0),
    },
    assets,
  };

  const runTarget = path.join(input.skillForgeRoot, 'runs', `${safeRunId(run.runId)}.json`);
  const mediaTarget = skillForgeMediaIndexPath(input.skillForgeRoot, run.runId);
  atomicWriteJson(runTarget, run);
  atomicWriteJson(mediaTarget, media);
  return { run, media, runPath: runTarget, mediaIndexPath: mediaTarget };
};
