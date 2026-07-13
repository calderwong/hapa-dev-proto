export type CardLibraryOpsSnapshotInput = {
  now?: string;
  diagnostics?: any;
  backendStatus?: any;
  persistenceStats?: any;
  performanceReport?: any;
  performanceReportPath?: string;
  importMeta?: {
    artifactPath?: string | null;
    artifactDigest?: string | null;
    generatedAt?: string | null;
    action?: string | null;
    importedItems?: string | number | null;
  };
};

export const CARD_LIBRARY_SOURCE_TRUTH_ORDER = [
  'Hypercore card-library append log',
  'SQLite projection and facet side tables',
  'Dev-proto local overlay records',
  'Hapa master card ledger artifact',
  'Overwind Postgres relational layer',
  'Overwind Elasticsearch search index',
  'Overwind Redis hot cache',
];

export const CARD_LIBRARY_RUNBOOK_COMMANDS = [
  { label: 'Dry-run master import', command: 'npm run card-library:master-import:dry-run -- --json' },
  { label: 'Rebuild SQLite projection', command: 'window.electronAPI.persistenceRebuildCardLibraryIndex()' },
  { label: 'Force local fallback', command: 'Use Local in the Card Library backend banner' },
  { label: 'Run performance budget', command: 'npm run card-library:perf' },
  { label: 'Backend health', command: 'window.electronAPI.cardLibraryBackendStatus()' },
];

export const summarizeCardLibraryPerformanceReport = (report: any) => {
  if (!report || typeof report !== 'object') {
    return {
      ok: false,
      generatedAt: null,
      scenarios: [],
    };
  }
  const scenarios = Array.isArray(report.scenarios) ? report.scenarios : [];
  return {
    ok: report.ok === true && scenarios.every((scenario: any) => scenario?.pass !== false),
    generatedAt: typeof report.generatedAt === 'string' ? report.generatedAt : null,
    scenarios: scenarios.map((scenario: any) => ({
      rowCount: typeof scenario?.rowCount === 'number' ? scenario.rowCount : 0,
      backend: scenario?.backend || 'unknown',
      cacheState: scenario?.cacheState || 'unknown',
      pass: scenario?.pass === true,
      initialUsableLoadMs: Number(scenario?.timings?.initialUsableLoadMs || 0),
      warmQueryP95Ms: Number(scenario?.timings?.warmQueryP95Ms || 0),
      facetCountsMs: Number(scenario?.timings?.facetCountsMs || 0),
      totalLength: Number(scenario?.counts?.totalLength || 0),
    })),
  };
};

export const buildCardLibraryOpsSnapshot = (input: CardLibraryOpsSnapshotInput = {}) => {
  const diagnostics = input.diagnostics || {};
  const cardLibrary = diagnostics.cardLibrary || {};
  const sqlite = cardLibrary.sqlite || {};
  const backend = input.backendStatus || {};
  const performance = summarizeCardLibraryPerformanceReport(input.performanceReport);
  const importMeta = input.importMeta || {};

  return {
    generatedAt: input.now || new Date().toISOString(),
    sourceTruthOrder: CARD_LIBRARY_SOURCE_TRUTH_ORDER,
    runbookCommands: CARD_LIBRARY_RUNBOOK_COMMANDS,
    docs: [
      'docs/CARD_LIBRARY_OPERATIONS_RUNBOOK.md',
      'docs/CARD_LIBRARY_MASTER_LEDGER_CONTRACT.md',
      'docs/CARD_LIBRARY_OVERWIND_BACKEND.md',
      'docs/CARD_LIBRARY_SQL_PROJECTION.md',
      'docs/CARD_LIBRARY_LOCAL_OVERLAY_POLICY.md',
      'docs/CARD_LIBRARY_PERFORMANCE.md',
    ],
    projection: {
      coreName: cardLibrary.coreName || 'card-library',
      hypercoreLength: typeof cardLibrary.hypercoreLength === 'number' ? cardLibrary.hypercoreLength : 0,
      checkpointKey: sqlite.checkpointKey || 'card_library_index_last_seq',
      checkpoint: typeof sqlite.checkpoint === 'number' ? sqlite.checkpoint : null,
      caughtUp: sqlite.caughtUp === true,
      sqliteReady: sqlite.ready === true,
      stats: input.persistenceStats || sqlite.stats || null,
      pagingMode: cardLibrary.paging?.mode || 'unknown',
      pagingReason: cardLibrary.paging?.reason || 'unknown',
    },
    backend: {
      mode: backend.mode || backend.config?.mode || 'unknown',
      activeBackend: backend.activeBackend || backend.searchBackend || 'unknown',
      searchBackend: backend.searchBackend || backend.activeBackend || 'unknown',
      cacheState: backend.cacheState || 'unknown',
      fallbackReason: backend.fallbackReason || '',
      latencyMs: typeof backend.latencyMs === 'number' ? backend.latencyMs : null,
      overwindAvailable: backend.overwind?.available === true,
      elasticsearchReachable: backend.overwind?.services?.elasticsearch?.ok === true || backend.overwind?.services?.elasticsearch?.reachable === true,
      redisReachable: backend.overwind?.services?.redis?.ok === true || backend.overwind?.services?.redis?.reachable === true,
      postgresReachable: backend.overwind?.services?.postgres?.ok === true || backend.overwind?.services?.postgres?.reachable === true,
    },
    import: {
      artifactPath: importMeta.artifactPath || null,
      artifactDigest: importMeta.artifactDigest || null,
      generatedAt: importMeta.generatedAt || null,
      action: importMeta.action || null,
      importedItems: importMeta.importedItems ?? null,
      recorded: !!importMeta.artifactDigest,
    },
    performance: {
      reportPath: input.performanceReportPath || 'artifacts/card-library-performance-report.json',
      ...performance,
    },
  };
};
