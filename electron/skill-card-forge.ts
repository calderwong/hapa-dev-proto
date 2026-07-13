import { app, BrowserWindow, dialog, ipcMain, shell, type OpenDialogOptions } from 'electron';
import Store from 'electron-store';
import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { appendToCore, createCore } from './p2p';
import {
  makeSkillForgeRun,
  type HapaSkillCard,
  type SkillExampleSource,
  type SkillForgeRun,
  type SkillForgeSourceBundle,
  type SkillForgeStage,
  type SkillLinkSource,
} from './skill-card-forge-core';
import {
  SKILL_FORGE_SOURCE_MAX_CLUSTERS,
  fetchSkillForgeClusterDetail,
  fetchSkillForgeClusters,
  inspectSkillForgeSource,
  normalizeSkillForgeSourceUrl,
  projectSkillForgeClusterListForRenderer,
  type SkillForgeClusterPayload,
  type SkillForgeSourceHealth,
} from './skill-card-forge-source';
import {
  importSkillForgeArtifacts,
  readSkillForgeMediaIndex,
  type SkillForgeMediaIndex,
} from './skill-card-forge-media';

const SETTINGS_KEY = 'skillCardForgeSettings';

interface SkillForgeSettings {
  sourceUrl: string;
  examplesPerSkill: number;
}

interface RunSummary {
  runId: string;
  status: SkillForgeRun['status'];
  stage: SkillForgeStage;
  progress: number;
  cardCount: number;
  reviewedCount: number;
  createdAt: string;
  updatedAt: string;
  valid: boolean;
  mediaCount?: number;
  publishedAt?: string;
}

interface WorkflowSnapshot {
  stage: SkillForgeStage;
  progress: number;
  activeRun?: RunSummary;
  message: string;
  busy: boolean;
  source: SkillForgeSourceHealth;
}

const store = new Store() as unknown as {
  get: (key: string, fallback?: unknown) => unknown;
  set: (key: string, value: unknown) => void;
};

let initialized = false;
let activeWindow: BrowserWindow | null = null;
let activeStage: SkillForgeStage = 'IDLE';
let activeProgress = 0;
let activeMessage = 'Ready to discover Skill clusters.';
let activeRunId: string | undefined;
let busy = false;

const compact = (value: unknown, fallback = '', max = 600) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return (text || fallback).slice(0, max);
};

const getSettings = (): SkillForgeSettings => {
  const saved = store.get(SETTINGS_KEY, {}) as Partial<SkillForgeSettings> | undefined;
  const envUrl = compact(process.env.HAPA_SECOND_BRAIN_URL, '', 400);
  return {
    sourceUrl: compact(saved?.sourceUrl, envUrl, 400),
    examplesPerSkill: Math.max(1, Math.min(8, Math.round(Number(saved?.examplesPerSkill) || 4))),
  };
};

const checkSource = () => inspectSkillForgeSource(getSettings().sourceUrl);

const skillForgeRoot = () => path.join(app.getPath('userData'), 'skill-card-forge');
const runRoot = () => path.join(skillForgeRoot(), 'runs');
const runPath = (runId: string) => path.join(runRoot(), `${runId.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`);

const saveRun = (run: SkillForgeRun) => {
  fs.mkdirSync(runRoot(), { recursive: true });
  const target = runPath(run.runId);
  const temporary = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(run, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, target);
  return target;
};

const readRun = (runId: string): SkillForgeRun => {
  const target = runPath(runId);
  if (!fs.existsSync(target)) throw new Error(`Skill Forge run not found: ${runId}`);
  return JSON.parse(fs.readFileSync(target, 'utf8')) as SkillForgeRun;
};

const summarizeRun = (run: SkillForgeRun, media?: SkillForgeMediaIndex): RunSummary => ({
  runId: run.runId,
  status: run.status,
  stage: run.stage,
  progress: run.progress,
  cardCount: run.cards.length,
  reviewedCount: run.cards.filter((card) => card.status === 'reviewed' || card.status === 'published').length,
  createdAt: run.createdAt,
  updatedAt: run.updatedAt,
  valid: run.validation.valid,
  mediaCount: media?.summary.complete,
  publishedAt: run.publish?.publishedAt,
});

const listRuns = (): RunSummary[] => {
  if (!fs.existsSync(runRoot())) return [];
  return fs.readdirSync(runRoot())
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      try {
        const run = JSON.parse(fs.readFileSync(path.join(runRoot(), file), 'utf8')) as SkillForgeRun;
        return summarizeRun(run, readSkillForgeMediaIndex(skillForgeRoot(), run.runId));
      } catch {
        return null;
      }
    })
    .filter((run): run is RunSummary => Boolean(run))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
};

const getActiveSummary = () => {
  if (!activeRunId) return undefined;
  try {
    const run = readRun(activeRunId);
    return summarizeRun(run, readSkillForgeMediaIndex(skillForgeRoot(), run.runId));
  } catch {
    return undefined;
  }
};

const getSnapshot = async (): Promise<WorkflowSnapshot> => ({
  stage: activeStage,
  progress: activeProgress,
  activeRun: getActiveSummary(),
  message: activeMessage,
  busy,
  source: await checkSource(),
});

const emitUpdate = (type: string, data?: Record<string, unknown>) => {
  const win = activeWindow;
  if (!win || win.isDestroyed()) return;
  win.webContents.send('skill-card-forge:update', {
    schema: 'hapa.skill-card-forge.event.v1',
    type,
    at: new Date().toISOString(),
    stage: activeStage,
    progress: activeProgress,
    message: activeMessage,
    busy,
    runId: activeRunId,
    ...data,
  });
};

const chooseJsonFile = async (title: string) => {
  const options: OpenDialogOptions = { title, properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] };
  const result = activeWindow && !activeWindow.isDestroyed()
    ? await dialog.showOpenDialog(activeWindow, options)
    : await dialog.showOpenDialog(options);
  return result.canceled ? '' : result.filePaths[0] || '';
};

const importArtifacts = async (input?: { runPath?: string; manifestPath?: string }) => {
  if (busy) throw new Error('A Skill Forge operation is already active.');
  busy = true;
  try {
    const sourceRunPath = compact(input?.runPath, '', 4_096) || await chooseJsonFile('Select the Skill Forge run JSON');
    if (!sourceRunPath) throw new Error('Skill Forge run import was cancelled.');
    const sourceManifestPath = compact(input?.manifestPath, '', 4_096) || await chooseJsonFile('Select the completed Skill Forge media manifest');
    if (!sourceManifestPath) throw new Error('Skill Forge media import was cancelled.');
    activeMessage = 'Verifying Skill Card media files, hashes, dimensions, and task/asset lineage…';
    emitUpdate('run-import-started');
    const result = await importSkillForgeArtifacts({
      runPath: sourceRunPath,
      manifestPath: sourceManifestPath,
      skillForgeRoot: skillForgeRoot(),
    });
    activeRunId = result.run.runId;
    activeStage = result.run.stage;
    activeProgress = result.run.progress;
    activeMessage = `Imported ${result.run.cards.length} Skill Cards with ${result.media.summary.complete} verified images. Review state was preserved; nothing was published.`;
    emitUpdate('run-imported', {
      run: summarizeRun(result.run, result.media) as unknown as Record<string, unknown>,
      mediaSummary: result.media.summary as unknown as Record<string, unknown>,
    });
    return result;
  } catch (error: unknown) {
    activeMessage = error instanceof Error ? error.message : String(error);
    emitUpdate('run-import-error', { error: activeMessage });
    throw error;
  } finally {
    busy = false;
  }
};

const setStage = async (stage: SkillForgeStage, progress: number, message: string) => {
  activeStage = stage;
  activeProgress = Math.max(0, Math.min(1, progress));
  activeMessage = message;
  emitUpdate('stage-updated');
  await new Promise<void>((resolve) => setImmediate(resolve));
};

const fetchClusters = async (input?: { q?: string; action?: string; limit?: number }) => {
  const result = await fetchSkillForgeClusters(getSettings().sourceUrl, input);
  return { health: result.source, payload: result.payload };
};

const fetchClusterDetail = async (sourceUrl: string, clusterId: string, examplesPerSkill: number) => {
  return fetchSkillForgeClusterDetail(sourceUrl, clusterId, examplesPerSkill);
};

const makeBundles = async (
  payload: SkillForgeClusterPayload,
  sourceUrl: string,
  selectedIds: string[],
  examplesPerSkill: number,
): Promise<SkillForgeSourceBundle[]> => {
  const selected = new Set(selectedIds);
  const clusters = (payload.clusters || []).filter((cluster) => !selected.size || selected.has(cluster.turn_skill_id));
  const examplesByCluster = new Map<string, SkillExampleSource[]>();
  const linksByCluster = new Map<string, SkillLinkSource[]>();
  for (const example of payload.examples || []) {
    const items = examplesByCluster.get(example.turn_skill_id) || [];
    items.push(example);
    examplesByCluster.set(example.turn_skill_id, items);
  }
  for (const link of payload.links || []) {
    const items = linksByCluster.get(link.turn_skill_id) || [];
    items.push(link);
    linksByCluster.set(link.turn_skill_id, items);
  }

  const bundles = new Array<SkillForgeSourceBundle>(clusters.length);
  let nextIndex = 0;
  const buildNext = async () => {
    while (nextIndex < clusters.length) {
      const index = nextIndex;
      nextIndex += 1;
      const cluster = clusters[index];
      let detailExamples = (examplesByCluster.get(cluster.turn_skill_id) || []).slice(0, examplesPerSkill);
      let detailLinks = (linksByCluster.get(cluster.turn_skill_id) || []).slice(0, 16);
      if (detailExamples.length < Math.min(examplesPerSkill, Number(cluster.example_count) || 1)) {
        const detail = await fetchClusterDetail(sourceUrl, cluster.turn_skill_id, Math.max(8, examplesPerSkill));
        detailExamples = (detail.examples || []).filter((example) => example.turn_skill_id === cluster.turn_skill_id).slice(0, examplesPerSkill);
        detailLinks = (detail.links || []).filter((link) => link.turn_skill_id === cluster.turn_skill_id).slice(0, 16);
      }
      const digest = createHash('sha256').update(JSON.stringify({
        cluster,
        examples: detailExamples.map((example) => ({
          example_id: example.example_id,
          turn_id: example.turn_id,
          card_id: example.card_id,
          rank: example.example_rank,
        })),
        links: detailLinks.map((link) => ({
          target_type: link.target_type,
          target_id: link.target_id,
          relation_type: link.relation_type,
        })),
      })).digest('hex');
      const rootSkillLink = detailLinks.find((link) =>
        Boolean(cluster.source_skill_id)
        && link.target_id === cluster.source_skill_id
        && ['skill', 'master_skill', 'root_skill'].includes(compact(link.target_type, '', 40)),
      );
      bundles[index] = {
        cluster: rootSkillLink?.target_label
          ? { ...cluster, source_skill_label: compact(rootSkillLink.target_label, '', 180) }
          : cluster,
        examples: detailExamples,
        links: detailLinks,
        sourceSystem: 'hapa_second_brain',
        sourceRefreshedAt: compact(cluster.updated_at, '', 80) || undefined,
        sourceDigest: `sha256:${digest}`,
      };
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, clusters.length) }, () => buildNext()));
  return bundles;
};

const runWorkflow = async (input?: {
  clusterIds?: string[];
  mode?: 'selected' | 'top' | 'all';
  limit?: number;
  q?: string;
  action?: string;
  examplesPerSkill?: number;
}) => {
  if (busy) throw new Error('A Skill Forge run is already active.');
  busy = true;
  activeRunId = undefined;
  try {
    const examplesPerSkill = Math.max(1, Math.min(8, Math.round(Number(input?.examplesPerSkill) || getSettings().examplesPerSkill)));
    await setStage('DISCOVERING', 0.08, 'Reading immutable Skill-cluster inflows from Hapa Second Brain…');
    const requestedIds = Array.from(new Set((input?.clusterIds || []).map((id) => compact(id, '', 180)).filter(Boolean)));
    const mode = input?.mode || (requestedIds.length ? 'selected' : 'top');
    const limit = mode === 'all' ? SKILL_FORGE_SOURCE_MAX_CLUSTERS : Math.max(1, Math.min(SKILL_FORGE_SOURCE_MAX_CLUSTERS, Number(input?.limit) || (mode === 'top' ? 12 : requestedIds.length || 12)));
    const { health, payload } = await fetchClusters({ q: input?.q, action: input?.action, limit: mode === 'selected' ? SKILL_FORGE_SOURCE_MAX_CLUSTERS : limit });
    const availableIds = new Set((payload.clusters || []).map((cluster) => cluster.turn_skill_id));
    const missing = requestedIds.filter((id) => !availableIds.has(id));
    if (missing.length) throw new Error(`${missing.length} selected Skill cluster${missing.length === 1 ? ' was' : 's were'} not returned by the current source query.`);
    const selectedIds = mode === 'selected' ? requestedIds : (payload.clusters || []).slice(0, limit).map((cluster) => cluster.turn_skill_id);
    if (!selectedIds.length) throw new Error('Select at least one Skill cluster before forging.');

    await setStage('DISTILLING', 0.26, `Distilling technical roots and exemplar evidence for ${selectedIds.length} Skill cluster${selectedIds.length === 1 ? '' : 's'}…`);
    const bundles = await makeBundles(payload, health.sourceUrl as string, selectedIds, examplesPerSkill);
    await setStage('MECHANIZING', 0.48, 'Translating patterns into triggers, costs, effects, counterplay, and game runs…');
    await setStage('TEACHING', 0.66, 'Connecting each Dao to implementation steps, tests, and unknown-framework ports…');
    await setStage('VISUALIZING', 0.82, 'Authoring four distinct visual prompt roles for every Skill Card…');
    const now = new Date().toISOString();
    const run = makeSkillForgeRun(bundles, examplesPerSkill, now);
    const sourceRefreshTimes = bundles
      .map((bundle) => bundle.sourceRefreshedAt)
      .filter((value): value is string => Boolean(value))
      .sort();
    run.source.sourceRefreshedAt = sourceRefreshTimes[sourceRefreshTimes.length - 1];
    run.updatedAt = now;
    activeRunId = run.runId;
    saveRun(run);
    await setStage('REVIEW', 1, `Forged ${run.cards.length} draft Skill Card${run.cards.length === 1 ? '' : 's'}; review is required before publishing.`);
    emitUpdate('run-complete', { run: summarizeRun(run) as unknown as Record<string, unknown> });
    return { run, outputPath: runPath(run.runId) };
  } catch (error: unknown) {
    activeStage = 'ERROR';
    activeProgress = 0;
    activeMessage = error instanceof Error ? error.message : String(error);
    emitUpdate('run-error', { error: activeMessage });
    throw error;
  } finally {
    busy = false;
  }
};

const approveRun = (input: { runId: string; cardIds?: string[] }) => {
  const run = readRun(compact(input?.runId, '', 180));
  if (!run.validation.valid) throw new Error('This run has structural validation errors and cannot be approved.');
  if (run.status === 'published') return run;
  const selected = new Set((input?.cardIds || []).map((id) => compact(id, '', 180)).filter(Boolean));
  run.cards = run.cards.map((card) => selected.size && !selected.has(card.id) ? card : { ...card, status: 'reviewed' as const });
  run.updatedAt = new Date().toISOString();
  run.logs.push({ at: run.updatedAt, stage: 'REVIEW', message: `Human review approved ${selected.size || run.cards.length} Skill Card draft${(selected.size || run.cards.length) === 1 ? '' : 's'}.` });
  saveRun(run);
  activeRunId = run.runId;
  emitUpdate('run-reviewed', { run: summarizeRun(run) as unknown as Record<string, unknown> });
  return run;
};

const publishCard = async (card: HapaSkillCard, run: SkillForgeRun, setCardId: string) => {
  const cardIdParts = card.id.split(':');
  const coreName = `skill-card-${cardIdParts[cardIdParts.length - 1]}`;
  await createCore(coreName);
  await appendToCore(coreName, JSON.stringify({ type: 'skill-card-state', schemaVersion: card.schemaVersion, runId: run.runId, setCardId, card }));
  await appendToCore('card-library', JSON.stringify({
    type: 'card-index',
    cardId: card.id,
    cardType: 'skill-card',
    mediaKind: 'text',
    name: card.displayName,
    createdAt: card.provenance.generatedAt,
    coreName,
    runId: run.runId,
    parentCardId: setCardId,
    cardData: card,
    sourceRefs: card.provenance.sourceRefs,
    metadata: {
      schemaVersion: card.schemaVersion,
      technicalName: card.technicalName,
      displayName: card.displayName,
      family: card.family,
      action: card.action,
      status: 'published',
      sourceSystem: card.provenance.sourceSystem,
      clusterId: card.provenance.clusterId,
      rootSkillId: card.provenance.rootSkillId,
      sourceRefs: card.provenance.sourceRefs,
      tags: ['skill-card', 'skill-forge', card.family, card.action],
    },
  }));
};

const publishRun = async (input: { runId: string }) => {
  if (busy) throw new Error('A Skill Forge operation is already active.');
  const run = readRun(compact(input?.runId, '', 180));
  if (run.status === 'published') return run;
  if (!run.validation.valid) throw new Error('Resolve structural validation errors before publishing.');
  if (run.cards.some((card) => card.status !== 'reviewed')) throw new Error('Every Skill Card must be explicitly reviewed before publishing.');
  busy = true;
  activeRunId = run.runId;
  try {
    await setStage('PUBLISHING', 0.05, `Publishing ${run.cards.length} reviewed Skill Cards to the local Card Library…`);
    const setCardId = `skill-card-set:${run.runId}`;
    const coreName = `skill-card-forge-run-${run.runId}`;
    await createCore(coreName);
    await appendToCore(coreName, JSON.stringify({
      type: 'skill-card-forge-run', schema: run.schema, runId: run.runId, createdAt: run.createdAt,
      source: run.source, cardIds: run.cards.map((card) => card.id),
    }));
    for (let index = 0; index < run.cards.length; index += 1) {
      await publishCard({ ...run.cards[index], status: 'published' }, run, setCardId);
      activeProgress = (index + 1) / Math.max(1, run.cards.length);
      if (index % 4 === 0 || index === run.cards.length - 1) emitUpdate('publish-progress', { published: index + 1, total: run.cards.length });
    }
    const publishedAt = new Date().toISOString();
    const setCard = {
      schemaVersion: 'hapa.skill-card-set.v1', id: setCardId, type: 'set', cardType: 'skill-card-set',
      name: `Skill Forge // ${run.cards.length} Cards // ${publishedAt.slice(0, 10)}`,
      description: 'Human-reviewed Skill Cards forged from Hapa Second Brain turn-skill clusters.',
      runId: run.runId, cardIds: run.cards.map((card) => card.id), source: run.source, createdAt: publishedAt,
    };
    await appendToCore(coreName, JSON.stringify({ type: 'skill-card-set', setCard }));
    await appendToCore('card-library', JSON.stringify({
      type: 'card-index', cardId: setCardId, cardType: 'skill-card-set', mediaKind: 'text', name: setCard.name,
      createdAt: publishedAt, coreName, runId: run.runId, cardData: setCard,
      metadata: { schemaVersion: setCard.schemaVersion, status: 'published', tags: ['skill-card-set', 'skill-forge'] },
    }));
    run.status = 'published';
    run.stage = 'COMPLETE';
    run.progress = 1;
    run.updatedAt = publishedAt;
    run.cards = run.cards.map((card) => ({ ...card, status: 'published' }));
    run.publish = { coreName, setCardId, publishedAt, cardCount: run.cards.length };
    run.logs.push({ at: publishedAt, stage: 'COMPLETE', message: `Published ${run.cards.length} Skill Cards and set ${setCardId} to the local Card Library.` });
    saveRun(run);
    await setStage('COMPLETE', 1, `Published ${run.cards.length} Skill Cards to the local Card Library.`);
    emitUpdate('run-published', { run: summarizeRun(run) as unknown as Record<string, unknown> });
    return run;
  } catch (error: unknown) {
    activeStage = 'ERROR';
    activeMessage = error instanceof Error ? error.message : String(error);
    emitUpdate('publish-error', { error: activeMessage });
    throw error;
  } finally {
    busy = false;
  }
};

const registerHandler = (channel: string, handler: (...args: unknown[]) => unknown) => {
  ipcMain.removeHandler(channel);
  ipcMain.handle(channel, (_event, ...args) => handler(...args));
};

export const initSkillCardForge = (win: BrowserWindow) => {
  activeWindow = win;
  if (initialized) return;
  initialized = true;

  registerHandler('skill-card-forge:get-settings', () => getSettings());
  registerHandler('skill-card-forge:save-settings', (input: unknown) => {
    const raw = (input || {}) as Partial<SkillForgeSettings>;
    const settings: SkillForgeSettings = {
      sourceUrl: raw.sourceUrl ? normalizeSkillForgeSourceUrl(raw.sourceUrl) : '',
      examplesPerSkill: Math.max(1, Math.min(8, Math.round(Number(raw.examplesPerSkill) || 4))),
    };
    store.set(SETTINGS_KEY, settings);
    emitUpdate('settings-updated');
    return settings;
  });
  registerHandler('skill-card-forge:get-snapshot', () => getSnapshot());
  registerHandler('skill-card-forge:list-clusters', async (input: unknown) => {
    const { health, payload } = await fetchClusters((input || {}) as { q?: string; action?: string; limit?: number });
    return { ...projectSkillForgeClusterListForRenderer(payload), source: health };
  });
  registerHandler('skill-card-forge:start', (input: unknown) => runWorkflow((input || {}) as Parameters<typeof runWorkflow>[0]));
  registerHandler('skill-card-forge:list-runs', () => listRuns());
  registerHandler('skill-card-forge:import-artifacts', (input: unknown) => importArtifacts((input || {}) as { runPath?: string; manifestPath?: string }));
  registerHandler('skill-card-forge:get-run', (input: unknown) => {
    const runId = compact((input as { runId?: string })?.runId, '', 180);
    const run = readRun(runId);
    return { run, media: readSkillForgeMediaIndex(skillForgeRoot(), runId), outputPath: runPath(runId) };
  });
  registerHandler('skill-card-forge:approve', (input: unknown) => approveRun((input || {}) as { runId: string; cardIds?: string[] }));
  registerHandler('skill-card-forge:publish', (input: unknown) => publishRun((input || {}) as { runId: string }));
  registerHandler('skill-card-forge:open-output', async (input: unknown) => {
    const runId = compact((input as { runId?: string })?.runId, '', 180);
    const target = runPath(runId);
    if (!fs.existsSync(target)) throw new Error(`Skill Forge output not found: ${runId}`);
    shell.showItemInFolder(target);
    return { ok: true, outputPath: target };
  });

  const importRunPath = compact(process.env.HAPA_SKILL_FORGE_RUN_PATH, '', 4_096);
  const importManifestPath = compact(process.env.HAPA_SKILL_FORGE_MEDIA_MANIFEST_PATH, '', 4_096);
  if (importRunPath && importManifestPath) {
    setImmediate(() => {
      importArtifacts({ runPath: importRunPath, manifestPath: importManifestPath }).catch((error) => {
        console.error('[SkillCardForge] Startup artifact import failed:', error);
      });
    });
  }
};
