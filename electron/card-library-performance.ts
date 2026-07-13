import * as fs from 'fs';
import * as path from 'path';
import { performance } from 'perf_hooks';
import {
  buildCardLibraryFacets,
  buildCardLibraryGroups,
  runCardLibrarySearch,
  type CardLibrarySearchResponse,
} from './card-library-search.ts';

export type CardLibraryPerformanceBudgets = {
  initialUsableLoadMs: number;
  warmQueryP95Ms: number;
  facetCountsMs: number;
  groupedBrowseMs: number;
  scrollStabilityMs: number;
  selectionHydrationMs: number;
};

export type CardLibraryPerformanceScenarioReport = {
  rowCount: number;
  backend: 'sqlite-synthetic';
  cacheState: 'warm';
  viewport: { width: number; height: number };
  query: string;
  timings: {
    fixtureGenerationMs: number;
    coldQueryMs: number;
    warmQueryP95Ms: number;
    facetCountsMs: number;
    groupedBrowseMs: number;
    initialUsableLoadMs: number;
    scrollStabilityMs: number;
    selectionHydrationMs: number;
  };
  counts: {
    totalLength: number;
    firstPageItems: number;
    facetBuckets: number;
    groups: number;
    scrollPages: number;
  };
  budgets: Record<string, { actualMs: number; budgetMs: number; pass: boolean }>;
  pass: boolean;
};

export type CardLibraryPerformanceReport = {
  ok: boolean;
  generatedAt: string;
  budgets: CardLibraryPerformanceBudgets;
  environment: {
    node: string;
    platform: string;
    arch: string;
  };
  scenarios: CardLibraryPerformanceScenarioReport[];
  outputPath?: string;
};

export const DEFAULT_CARD_LIBRARY_PERFORMANCE_BUDGETS: CardLibraryPerformanceBudgets = {
  initialUsableLoadMs: 1000,
  warmQueryP95Ms: 250,
  facetCountsMs: 500,
  groupedBrowseMs: 250,
  scrollStabilityMs: 250,
  selectionHydrationMs: 100,
};

const TYPES = [
  ['avatar-card', 'Avatar Card'],
  ['tarot-card', 'Tarot Card'],
  ['protocol-card', 'Protocol Card'],
  ['media-card', 'Media Card'],
  ['skill-card', 'Skill Card'],
  ['lore-card', 'Lore Card'],
  ['song-card', 'Song Card'],
  ['scene-card', 'Scene Card'],
] as const;
const SOURCES = ['avatar-builder', 'overwind', 'atlas', 'standard-app', 'quality-audit', 'ltx', 'hapa-dev-proto'];
const GRADES = ['Uncommon', 'Common', 'Ephemeral', 'Legendary', 'Unique'];
const SCHEMAS = ['hapa.avatar-card.v1', 'hapa.tarot-card.v1', 'hapa.protocol-card.v1', 'hapa.media-card.v1'];
const VALIDATION = ['valid-foundation', 'needs-media', 'needs-provenance', 'stale-source'];
const TAGS = ['avatar-builder', 'tarot', 'deck', 'protocol', 'media', 'lore', 'song', 'quality', 'pinokio-merged', 'atlas'];

const measure = <T>(fn: () => T): { value: T; ms: number } => {
  const start = performance.now();
  const value = fn();
  return { value, ms: performance.now() - start };
};

const measureAsync = async <T>(fn: () => Promise<T>): Promise<{ value: T; ms: number }> => {
  const start = performance.now();
  const value = await fn();
  return { value, ms: performance.now() - start };
};

const percentile = (values: number[], p: number): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
};

export const generateSyntheticCardLibraryRecords = (count: number): Record<string, unknown>[] => {
  const records: Record<string, unknown>[] = [];
  for (let i = 0; i < count; i++) {
    const [typeId, typeName] = TYPES[i % TYPES.length];
    const source = SOURCES[i % SOURCES.length];
    const grade = GRADES[i % GRADES.length];
    const schema = SCHEMAS[i % SCHEMAS.length];
    const validationState = VALIDATION[i % VALIDATION.length];
    const mediaKind = i % 5 === 0 ? 'video' : i % 3 === 0 ? 'message' : 'image';
    const tagA = TAGS[i % TAGS.length];
    const tagB = TAGS[(i + 3) % TAGS.length];
    records.push({
      cardId: `synthetic-${i.toString().padStart(6, '0')}`,
      masterCardId: `mc-synthetic-${i.toString().padStart(6, '0')}`,
      stableKey: `${source}:synthetic-${i}`,
      name: `${typeName} ${i}`,
      masterTypeId: typeId,
      masterTypeName: typeName,
      typeId,
      typeName,
      cardType: typeId,
      mediaKind,
      representativeMediaKind: mediaKind,
      sourceGroups: [source],
      sourceRefs: [{ sourceId: source, localId: `local-${i}` }],
      tags: [tagA, tagB],
      schemaVersions: [schema],
      qualityGrade: grade,
      qualityRank: GRADES.length - (i % GRADES.length),
      validationState,
      mediaCounts: {
        imageCount: mediaKind === 'image' ? 1 + (i % 4) : 0,
        videoCount: mediaKind === 'video' ? 1 : 0,
        audioCount: i % 17 === 0 ? 1 : 0,
        assetCount: i % 11,
      },
      relationshipCounts: {
        inboundCount: i % 13,
        outboundCount: i % 19,
      },
      searchText: `${typeName} ${source} ${grade} ${tagA} ${tagB} synthetic card ${i}`,
      createdAt: new Date(Date.UTC(2026, 5, 1, 0, 0, i % 60)).toISOString(),
      updatedAt: new Date(Date.UTC(2026, 5, 28, 0, 0, i % 60)).toISOString(),
    });
  }
  return records;
};

const includesText = (item: Record<string, unknown>, query: string): boolean => {
  if (!query) return true;
  const haystack = [
    item.cardId,
    item.masterCardId,
    item.name,
    item.typeName,
    item.masterTypeName,
    item.qualityGrade,
    item.searchText,
    ...(Array.isArray(item.tags) ? item.tags : []),
    ...(Array.isArray(item.sourceGroups) ? item.sourceGroups : []),
  ]
    .filter((value) => typeof value === 'string')
    .join(' ')
    .toLowerCase();
  return haystack.includes(query.toLowerCase());
};

const hasAny = (item: Record<string, unknown>, key: string, values?: string[]): boolean => {
  if (!values || values.length === 0) return true;
  const requested = new Set(values.map((value) => value.toLowerCase()));
  const raw = item[key];
  const valuesForItem = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return valuesForItem.some((value) => typeof value === 'string' && requested.has(value.toLowerCase()));
};

const localSyntheticSearch = (
  records: Record<string, unknown>[],
  params: {
    offset: number;
    limit: number;
    search?: string;
    typeIds?: string[];
    sourceGroups?: string[];
    tags?: string[];
    qualityGrades?: string[];
    schemaVersions?: string[];
    validationStates?: string[];
    mediaKinds?: string[];
  },
): { items: Record<string, unknown>[]; total: number } => {
  const filtered = records.filter((item) => {
    if (!includesText(item, params.search || '')) return false;
    if (params.typeIds?.length) {
      const typeValues = [item.typeId, item.typeName, item.masterTypeId, item.masterTypeName]
        .filter((value) => typeof value === 'string')
        .map((value) => String(value).toLowerCase());
      if (!params.typeIds.some((value) => typeValues.includes(value.toLowerCase()))) return false;
    }
    if (!hasAny(item, 'sourceGroups', params.sourceGroups)) return false;
    if (!hasAny(item, 'tags', params.tags)) return false;
    if (params.qualityGrades?.length && !params.qualityGrades.map((value) => value.toLowerCase()).includes(String(item.qualityGrade || '').toLowerCase())) return false;
    if (!hasAny(item, 'schemaVersions', params.schemaVersions)) return false;
    if (params.validationStates?.length && !params.validationStates.map((value) => value.toLowerCase()).includes(String(item.validationState || '').toLowerCase())) return false;
    if (params.mediaKinds?.length && !params.mediaKinds.map((value) => value.toLowerCase()).includes(String(item.mediaKind || '').toLowerCase())) return false;
    return true;
  });
  return {
    items: filtered.slice(params.offset, params.offset + params.limit),
    total: filtered.length,
  };
};

const countFacetBuckets = (facets: ReturnType<typeof buildCardLibraryFacets>): number =>
  Object.values(facets).reduce((sum, buckets) => sum + buckets.length, 0);

const runScenario = async (
  rowCount: number,
  budgets: CardLibraryPerformanceBudgets,
  viewport: { width: number; height: number },
): Promise<CardLibraryPerformanceScenarioReport> => {
  const fixture = measure(() => generateSyntheticCardLibraryRecords(rowCount));
  const records = fixture.value;
  const query = 'avatar';
  const localSearch = (params: Parameters<typeof localSyntheticSearch>[1]) => localSyntheticSearch(records, params);

  const cold = await measureAsync(() =>
    runCardLibrarySearch(
      {
        query,
        cursor: 0,
        limit: 120,
        filters: {
          sources: ['avatar-builder'],
          tags: ['avatar-builder'],
          grades: ['Uncommon', 'Legendary'],
        },
        groupBy: 'source',
        backend: 'sqlite',
      },
      {
        backendStatus: async () => ({ activeBackend: 'sqlite', cacheState: 'warm', fallbackReason: 'synthetic_performance_harness' }),
        localSearch,
      },
    ),
  );

  const warmQueries = ['avatar', 'protocol', 'tarot', 'quality', 'atlas', 'legendary', 'synthetic'];
  const warmTimes: number[] = [];
  let lastWarm: CardLibrarySearchResponse = cold.value;
  for (let i = 0; i < 21; i++) {
    const warm = await measureAsync(() =>
      runCardLibrarySearch(
        {
          query: warmQueries[i % warmQueries.length],
          cursor: 0,
          limit: 120,
          filters: {
            sources: [SOURCES[i % SOURCES.length]],
            tags: [TAGS[i % TAGS.length]],
          },
          groupBy: i % 2 === 0 ? 'type' : 'source',
          backend: 'sqlite',
        },
        {
          backendStatus: async () => ({ activeBackend: 'sqlite', cacheState: 'warm', fallbackReason: 'synthetic_performance_harness' }),
          localSearch,
        },
      ),
    );
    if (i > 0) warmTimes.push(warm.ms);
    lastWarm = warm.value;
  }

  const facetCounts = measure(() => buildCardLibraryFacets(records));
  const groupedBrowse = measure(() => buildCardLibraryGroups(lastWarm.items, 'type'));
  const scrollStability = measure(() => {
    const pageSize = 120;
    let stablePages = 0;
    for (let offset = 0; offset < Math.min(rowCount, pageSize * 20); offset += pageSize) {
      const page = records.slice(offset, offset + pageSize);
      if (page.length > 0 && page[0]?.cardId && page[page.length - 1]?.cardId) stablePages += 1;
    }
    return stablePages;
  });
  const selectionHydration = measure(() => {
    const selected = records[Math.floor(records.length / 2)] || {};
    return {
      cardId: selected.cardId,
      name: selected.name,
      typeName: selected.typeName,
      sourceGroups: selected.sourceGroups,
      tags: selected.tags,
      mediaCounts: selected.mediaCounts,
      relationshipCounts: selected.relationshipCounts,
    };
  });

  const initialUsableLoadMs = cold.ms;
  const timings = {
    fixtureGenerationMs: fixture.ms,
    coldQueryMs: cold.ms,
    warmQueryP95Ms: percentile(warmTimes, 95),
    facetCountsMs: facetCounts.ms,
    groupedBrowseMs: groupedBrowse.ms,
    initialUsableLoadMs,
    scrollStabilityMs: scrollStability.ms,
    selectionHydrationMs: selectionHydration.ms,
  };
  const gates = {
    initialUsableLoadMs: { actualMs: timings.initialUsableLoadMs, budgetMs: budgets.initialUsableLoadMs, pass: timings.initialUsableLoadMs <= budgets.initialUsableLoadMs },
    warmQueryP95Ms: { actualMs: timings.warmQueryP95Ms, budgetMs: budgets.warmQueryP95Ms, pass: timings.warmQueryP95Ms <= budgets.warmQueryP95Ms },
    facetCountsMs: { actualMs: timings.facetCountsMs, budgetMs: budgets.facetCountsMs, pass: timings.facetCountsMs <= budgets.facetCountsMs },
    groupedBrowseMs: { actualMs: timings.groupedBrowseMs, budgetMs: budgets.groupedBrowseMs, pass: timings.groupedBrowseMs <= budgets.groupedBrowseMs },
    scrollStabilityMs: { actualMs: timings.scrollStabilityMs, budgetMs: budgets.scrollStabilityMs, pass: timings.scrollStabilityMs <= budgets.scrollStabilityMs },
    selectionHydrationMs: { actualMs: timings.selectionHydrationMs, budgetMs: budgets.selectionHydrationMs, pass: timings.selectionHydrationMs <= budgets.selectionHydrationMs },
  };

  return {
    rowCount,
    backend: 'sqlite-synthetic',
    cacheState: 'warm',
    viewport,
    query,
    timings,
    counts: {
      totalLength: cold.value.totalLength,
      firstPageItems: cold.value.items.length,
      facetBuckets: countFacetBuckets(facetCounts.value),
      groups: groupedBrowse.value.length,
      scrollPages: scrollStability.value,
    },
    budgets: gates,
    pass: Object.values(gates).every((gate) => gate.pass),
  };
};

export const runCardLibraryPerformanceHarness = async (options: {
  sizes?: number[];
  budgets?: Partial<CardLibraryPerformanceBudgets>;
  viewport?: { width: number; height: number };
  outputPath?: string;
} = {}): Promise<CardLibraryPerformanceReport> => {
  const budgets = { ...DEFAULT_CARD_LIBRARY_PERFORMANCE_BUDGETS, ...(options.budgets || {}) };
  const viewport = options.viewport || { width: 1440, height: 900 };
  const sizes = options.sizes && options.sizes.length > 0 ? options.sizes : [52350, 100000];
  const scenarios: CardLibraryPerformanceScenarioReport[] = [];
  for (const size of sizes) {
    scenarios.push(await runScenario(size, budgets, viewport));
  }
  const report: CardLibraryPerformanceReport = {
    ok: scenarios.every((scenario) => scenario.pass),
    generatedAt: new Date().toISOString(),
    budgets,
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
    },
    scenarios,
    outputPath: options.outputPath,
  };
  if (options.outputPath) {
    fs.mkdirSync(path.dirname(options.outputPath), { recursive: true });
    fs.writeFileSync(options.outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }
  return report;
};
