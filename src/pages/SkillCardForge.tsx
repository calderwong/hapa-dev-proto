import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  SkillCardForgeCard,
  SkillCardForgeCluster,
  SkillCardForgeExample,
  SkillCardForgeMediaAsset,
  SkillCardForgeMediaIndex,
  SkillCardForgeRun,
  SkillCardForgeRunSummary,
  SkillCardForgeStage,
} from '../types';

type InspectorTab = 'overview' | 'mechanic' | 'transfer' | 'visual' | 'evidence';

const CARD_PAGE_SIZE = 36;

const PHASES: Array<{ stage: SkillCardForgeStage; label: string; hint: string }> = [
  { stage: 'DISCOVERING', label: 'Discover', hint: 'clusters' },
  { stage: 'DISTILLING', label: 'Distill', hint: 'evidence' },
  { stage: 'MECHANIZING', label: 'Mechanize', hint: 'rules' },
  { stage: 'TEACHING', label: 'Teach', hint: 'Dao + code' },
  { stage: 'VISUALIZING', label: 'Vision', hint: '4 prompts' },
  { stage: 'REVIEW', label: 'Review', hint: 'human gate' },
  { stage: 'PUBLISHING', label: 'Publish', hint: 'Card Library' },
];

const STAGE_ORDER: SkillCardForgeStage[] = [
  'IDLE', 'DISCOVERING', 'DISTILLING', 'MECHANIZING', 'TEACHING', 'VISUALIZING', 'REVIEW', 'PUBLISHING', 'COMPLETE',
];

const FAMILY_COLORS: Record<string, string> = {
  agent_systems: 'from-violet-500/30 via-cyan-400/10 to-black',
  product_engineering: 'from-blue-500/30 via-orange-400/10 to-black',
  hapa_curation: 'from-fuchsia-500/30 via-amber-400/10 to-black',
  knowledge_architecture: 'from-teal-500/30 via-yellow-400/10 to-black',
  data_operations: 'from-emerald-500/30 via-amber-400/10 to-black',
  data_engineering: 'from-cyan-500/30 via-lime-400/10 to-black',
  music_production: 'from-pink-500/30 via-purple-400/10 to-black',
  runtime: 'from-blue-500/30 via-red-400/10 to-black',
  retrieval: 'from-cyan-500/30 via-yellow-300/10 to-black',
  design_system: 'from-rose-500/30 via-cyan-400/10 to-black',
  ai_collaboration: 'from-violet-500/30 via-emerald-300/10 to-black',
  simulation: 'from-teal-500/30 via-amber-400/10 to-black',
  media_production: 'from-red-500/30 via-cyan-400/10 to-black',
  quality: 'from-green-500/30 via-white/10 to-black',
  integrity: 'from-yellow-500/30 via-blue-500/10 to-black',
};

const friendly = (value: string) => value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const formatNumber = (value?: number | null) => Number(value || 0).toLocaleString();
const timeLabel = (value?: string) => value ? new Date(value).toLocaleString() : '—';

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="rounded-xl border border-white/10 bg-black/30 p-4">
    <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-300">{title}</h3>
    {children}
  </section>
);

const Bullets = ({ items, ordered = false }: { items: string[]; ordered?: boolean }) => {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className={`${ordered ? 'list-decimal' : 'list-disc'} space-y-2 pl-5 text-sm leading-6 text-slate-300`}>
      {items.map((item, index) => <li key={`${index}-${item.slice(0, 24)}`}>{item}</li>)}
    </Tag>
  );
};

const StageRail = ({ stage, progress }: { stage: SkillCardForgeStage; progress: number }) => {
  const currentIndex = stage === 'COMPLETE' ? PHASES.length : Math.max(0, STAGE_ORDER.indexOf(stage) - 1);
  return (
    <div className="rounded-2xl border border-cyan-400/20 bg-slate-950/90 p-3 shadow-[0_0_40px_rgba(34,211,238,0.08)]">
      <div className="grid grid-cols-7 gap-2">
        {PHASES.map((phase, index) => {
          const active = phase.stage === stage || (stage === 'COMPLETE' && index === PHASES.length - 1);
          const done = stage === 'COMPLETE' || index < currentIndex;
          return (
            <div key={phase.stage} className="relative min-w-0 text-center">
              {index < PHASES.length - 1 && <div className={`absolute left-[55%] top-3 h-px w-[90%] ${done ? 'bg-cyan-300' : 'bg-slate-700'}`} />}
              <div className={`relative mx-auto flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-bold ${active ? 'border-cyan-200 bg-cyan-300 text-black shadow-[0_0_16px_rgba(34,211,238,0.8)]' : done ? 'border-cyan-400 bg-cyan-400/20 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-600'}`}>
                {done && !active ? '✓' : index + 1}
              </div>
              <div className={`mt-2 truncate text-[10px] font-semibold uppercase tracking-wider ${active ? 'text-cyan-200' : done ? 'text-slate-300' : 'text-slate-600'}`}>{phase.label}</div>
              <div className="hidden truncate text-[9px] text-slate-600 xl:block">{phase.hint}</div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-slate-800">
        <div className="h-full bg-gradient-to-r from-fuchsia-500 via-cyan-400 to-amber-300 transition-all duration-500" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
    </div>
  );
};

const SkillCardPreview = memo(({ card, image, active, onSelect }: { card: SkillCardForgeCard; image?: SkillCardForgeMediaAsset; active: boolean; onSelect: (cardId: string) => void }) => (
  <button
    type="button"
    onClick={() => onSelect(card.id)}
    data-skill-card-preview="true"
    data-skill-card-id={card.id}
    aria-pressed={active}
    className={`group min-h-[270px] w-full overflow-hidden rounded-2xl border bg-gradient-to-br p-[1px] text-left transition hover:-translate-y-0.5 hover:shadow-[0_0_28px_rgba(34,211,238,0.15)] ${FAMILY_COLORS[card.family] || 'from-cyan-500/25 via-violet-500/10 to-black'} ${active ? 'border-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.22)]' : 'border-white/10'}`}
  >
    <div className="flex h-full min-h-[268px] flex-col rounded-[15px] bg-slate-950/90 p-4">
      <div className="flex items-center justify-between gap-2 text-[9px] uppercase tracking-[0.18em] text-slate-400">
        <span>{friendly(card.family)}</span>
        <span className={`rounded-full border px-2 py-1 ${card.status === 'published' ? 'border-green-400/40 text-green-300' : card.status === 'reviewed' ? 'border-amber-300/40 text-amber-200' : 'border-fuchsia-400/40 text-fuchsia-300'}`}>{card.status.replace('-', ' ')}</span>
      </div>
      <div className="relative my-4 flex h-36 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.16),transparent_68%)]">
        {image ? <img src={image.fileUrl} alt={`${card.shortName} relic`} loading="lazy" decoding="async" fetchPriority={active ? 'high' : 'low'} className="h-full w-full object-cover" /> : (
          <div className="relative h-12 w-12 rotate-45 border border-cyan-300/60">
            <div className="absolute inset-2 border border-fuchsia-300/50" />
            <div className="absolute left-1/2 top-1/2 h-px w-16 -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-gradient-to-r from-transparent via-amber-200 to-transparent" />
          </div>
        )}
        {image && <span className="absolute bottom-2 right-2 rounded-full border border-green-300/30 bg-black/75 px-2 py-1 text-[8px] uppercase tracking-wider text-green-200">{image.status} · {image.width}×{image.height}</span>}
      </div>
      <h3 className="text-base font-semibold leading-5 text-white group-hover:text-cyan-100">{card.shortName}</h3>
      <p className="mt-1 line-clamp-2 text-xs leading-5 text-cyan-300">// {card.technicalName}</p>
      <p className="mt-3 line-clamp-3 text-xs leading-5 text-slate-400">{card.dao.concept}</p>
      <div className="mt-auto flex items-end justify-between border-t border-white/10 pt-3 text-[10px] text-slate-500">
        <span>{card.mechanics.verb.toUpperCase()} · {card.signal.band}</span>
        <span>{card.visualPrompts.length} VISION · {card.gameRuns.length} RUNS</span>
      </div>
    </div>
  </button>
));

SkillCardPreview.displayName = 'SkillCardPreview';

const SkillCardForge = () => {
  const api = window.electronAPI;
  const [sourceUrl, setSourceUrl] = useState('');
  const [examplesPerSkill, setExamplesPerSkill] = useState(4);
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('');
  const [limit, setLimit] = useState(80);
  const [clusters, setClusters] = useState<SkillCardForgeCluster[]>([]);
  const [examples, setExamples] = useState<SkillCardForgeExample[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [actions, setActions] = useState<Array<{ ask_action?: string; clusters?: number }>>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [runs, setRuns] = useState<SkillCardForgeRunSummary[]>([]);
  const [run, setRun] = useState<SkillCardForgeRun | null>(null);
  const [media, setMedia] = useState<SkillCardForgeMediaIndex | null>(null);
  const [activeCardId, setActiveCardId] = useState<string>('');
  const [cardFilter, setCardFilter] = useState('');
  const [cardPage, setCardPage] = useState(1);
  const [tab, setTab] = useState<InspectorTab>('overview');
  const [stage, setStage] = useState<SkillCardForgeStage>('IDLE');
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState('Configure the local Second Brain source, then discover Skill clusters.');
  const [sourceOk, setSourceOk] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const activeCard = useMemo(() => run?.cards.find((card) => card.id === activeCardId) || run?.cards[0] || null, [activeCardId, run]);
  const mediaByCardRole = useMemo(() => new Map((media?.assets || []).map((asset) => [`${asset.cardId}:${asset.variationId}`, asset])), [media]);
  const filteredCards = useMemo(() => {
    const cards = run?.cards || [];
    const needle = cardFilter.trim().toLocaleLowerCase();
    if (!needle) return cards;
    return cards.filter((card) => [
      card.shortName,
      card.displayName,
      card.technicalName,
      card.daoName,
      card.family,
      card.action,
      card.dao.concept,
      card.mechanics.verb,
    ].some((value) => value.toLocaleLowerCase().includes(needle)));
  }, [cardFilter, run]);
  const cardPageCount = Math.max(1, Math.ceil(filteredCards.length / CARD_PAGE_SIZE));
  const effectiveCardPage = Math.min(cardPage, cardPageCount);
  const cardPageStart = (effectiveCardPage - 1) * CARD_PAGE_SIZE;
  const visibleCards = useMemo(() => filteredCards.slice(cardPageStart, cardPageStart + CARD_PAGE_SIZE), [cardPageStart, filteredCards]);
  const examplesByCluster = useMemo(() => {
    const map = new Map<string, SkillCardForgeExample[]>();
    for (const example of examples) {
      const items = map.get(example.turn_skill_id) || [];
      items.push(example);
      map.set(example.turn_skill_id, items);
    }
    return map;
  }, [examples]);

  const selectPreview = useCallback((cardId: string) => setActiveCardId(cardId), []);

  useEffect(() => {
    setCardFilter('');
    setCardPage(1);
  }, [run?.runId]);

  const refreshRuns = useCallback(async () => {
    if (!api?.skillCardForgeListRuns) return [];
    const next = await api.skillCardForgeListRuns();
    setRuns(next);
    return next;
  }, [api]);

  const loadRun = useCallback(async (runId: string) => {
    if (!api?.skillCardForgeGetRun) return;
    const result = await api.skillCardForgeGetRun(runId);
    setRun(result.run);
    setMedia(result.media || null);
    setActiveCardId((current) => result.run.cards.some((card) => card.id === current) ? current : result.run.cards[0]?.id || '');
    setStage(result.run.stage);
    setProgress(result.run.progress);
    setMessage(result.run.logs[result.run.logs.length - 1]?.message || 'Run loaded.');
  }, [api]);

  const hydrate = useCallback(async () => {
    try {
      const [settings, snapshot] = await Promise.all([
        api?.skillCardForgeGetSettings?.(),
        api?.skillCardForgeGetSnapshot?.(),
      ]);
      if (settings) {
        setSourceUrl(settings.sourceUrl);
        setExamplesPerSkill(settings.examplesPerSkill);
      }
      let loadedActiveRun = false;
      if (snapshot) {
        setStage(snapshot.stage);
        setProgress(snapshot.progress);
        setMessage(snapshot.message);
        setBusy(snapshot.busy);
        setSourceOk(snapshot.source.ok);
        setSourceError(snapshot.source.error || '');
        if (snapshot.activeRun?.runId) {
          await loadRun(snapshot.activeRun.runId);
          loadedActiveRun = true;
        }
      }
      const availableRuns = await refreshRuns();
      if (!loadedActiveRun && availableRuns[0]?.runId) await loadRun(availableRuns[0].runId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [api, loadRun, refreshRuns]);

  useEffect(() => { void hydrate(); }, [hydrate]);

  useEffect(() => {
    if (!api?.onSkillCardForgeUpdate) return undefined;
    return api.onSkillCardForgeUpdate((event) => {
      setStage(event.stage);
      setProgress(event.progress);
      setMessage(event.message);
      setBusy(event.busy);
      if (event.type === 'run-complete' || event.type === 'run-reviewed' || event.type === 'run-published' || event.type === 'run-imported') {
        void refreshRuns();
        if (event.runId) void loadRun(event.runId);
      }
      if (event.type.endsWith('error')) setError(event.message);
    });
  }, [api, loadRun, refreshRuns]);

  const saveSource = async () => {
    if (!api?.skillCardForgeSaveSettings) return;
    setError('');
    setBusy(true);
    try {
      const settings = await api.skillCardForgeSaveSettings({ sourceUrl, examplesPerSkill });
      setSourceUrl(settings.sourceUrl);
      setMessage(settings.sourceUrl ? 'Source settings saved. Discover to verify identity and load clusters.' : 'Source cleared.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const discover = async () => {
    if (!api?.skillCardForgeListClusters || !api?.skillCardForgeSaveSettings) return;
    setError('');
    setBusy(true);
    setStage('DISCOVERING');
    setProgress(0.08);
    setMessage('Verifying Second Brain identity and discovering Skill clusters…');
    try {
      await api.skillCardForgeSaveSettings({ sourceUrl, examplesPerSkill });
      const result = await api.skillCardForgeListClusters({ q: query, action, limit });
      setClusters(result.clusters || []);
      setExamples(result.examples || []);
      setCounts(result.counts || {});
      setActions(result.action_counts || []);
      setSourceOk(result.source.ok);
      setSourceError(result.source.error || '');
      setSelected((current) => new Set([...current].filter((id) => result.clusters.some((cluster) => cluster.turn_skill_id === id))));
      setMessage(result.summary || `Discovered ${result.clusters.length} Skill clusters.`);
      setProgress(0.14);
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : String(caught);
      setSourceOk(false);
      setSourceError(detail);
      setError(detail);
      setStage('ERROR');
      setProgress(0);
    } finally {
      setBusy(false);
    }
  };

  const forge = async (mode: 'selected' | 'top' | 'all') => {
    if (!api?.skillCardForgeStart) return;
    if (mode === 'selected' && !selected.size) {
      setError('Select one or more Skill clusters first.');
      return;
    }
    if (mode === 'all' && !window.confirm('Forge every cluster returned by the current source filter? This can produce hundreds of review drafts.')) return;
    setError('');
    setBusy(true);
    try {
      const result = await api.skillCardForgeStart({
        mode,
        clusterIds: mode === 'selected' ? [...selected] : undefined,
        limit: mode === 'top' ? 12 : limit,
        q: query,
        action,
        examplesPerSkill,
      });
      setRun(result.run);
      setMedia(null);
      setActiveCardId(result.run.cards[0]?.id || '');
      setTab('overview');
      await refreshRuns();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const importArtifacts = async () => {
    if (!api?.skillCardForgeImportArtifacts) return;
    setError('');
    setBusy(true);
    setMessage('Select the Skill Forge run JSON and its completed media manifest.');
    try {
      const result = await api.skillCardForgeImportArtifacts();
      setRun(result.run);
      setMedia(result.media);
      setActiveCardId(result.run.cards[0]?.id || '');
      setTab('visual');
      setStage(result.run.stage);
      setProgress(result.run.progress);
      setMessage(`Imported ${result.run.cards.length} Skill Cards with ${result.media.summary.complete} verified images. Nothing was approved or published.`);
      await refreshRuns();
    } catch (caught) {
      const detail = caught instanceof Error ? caught.message : String(caught);
      if (!/cancelled/i.test(detail)) setError(detail);
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (!run || !api?.skillCardForgeApprove) return;
    setError('');
    setBusy(true);
    try {
      const updated = await api.skillCardForgeApprove({ runId: run.runId });
      setRun(updated);
      setMessage(`Approved ${updated.cards.length} Skill Cards. Publish remains a separate explicit action.`);
      await refreshRuns();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    if (!run || !api?.skillCardForgePublish) return;
    if (!window.confirm(`Publish ${run.cards.length} reviewed Skill Cards to the local Card Library?`)) return;
    setError('');
    setBusy(true);
    try {
      const updated = await api.skillCardForgePublish(run.runId);
      setRun(updated);
      await refreshRuns();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const toggleCluster = (clusterId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(clusterId)) next.delete(clusterId); else next.add(clusterId);
      return next;
    });
  };

  return (
    <div className="min-h-full bg-[radial-gradient(circle_at_15%_0%,rgba(168,85,247,0.10),transparent_32%),radial-gradient(circle_at_85%_10%,rgba(34,211,238,0.10),transparent_30%),#05070d] p-4 text-slate-100 lg:p-6">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.34em] text-fuchsia-300">Hapa Workbench · New Workflow</div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-white">Skill Card Forge</h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-400">Turn mined AI practice clusters into teachable game mechanics, portable Dao, four visual prompt variants, and reviewable Hapa Cards.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${sourceOk ? 'bg-green-400 shadow-[0_0_10px_rgba(74,222,128,0.8)]' : 'bg-amber-400'}`} />
          <span className="text-xs text-slate-400">{sourceOk ? 'Second Brain verified' : 'Source setup needed'}</span>
        </div>
      </header>

      <StageRail stage={stage} progress={progress} />

      <div className="mt-3 flex min-h-10 items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/30 px-4 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className={`h-2 w-2 shrink-0 rounded-full ${busy ? 'animate-pulse bg-cyan-300' : stage === 'ERROR' ? 'bg-red-400' : 'bg-slate-500'}`} />
          <p className="truncate text-xs text-slate-300">{message}</p>
        </div>
        <span className="shrink-0 font-mono text-[10px] text-slate-500">{Math.round(progress * 100)}%</span>
      </div>

      {(error || sourceError) && (
        <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          <strong className="mr-2">Attention:</strong>{error || sourceError}
        </div>
      )}

      <main className="mt-4 grid gap-4 xl:grid-cols-[330px_minmax(440px,1fr)_minmax(420px,0.95fr)]">
        <aside className="space-y-4">
          <section className="rounded-2xl border border-white/10 bg-slate-950/80 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-white">Inflow</h2>
              <span className="rounded-full border border-cyan-400/20 px-2 py-1 text-[9px] uppercase text-cyan-300">read only</span>
            </div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-500">Second Brain URL</label>
            <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="http://127.0.0.1:PORT" className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400/50" />
            <div className="mt-2 grid grid-cols-[1fr_88px] gap-2">
              <button type="button" disabled={busy} onClick={() => void saveSource()} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:border-cyan-400/40 disabled:opacity-50">Save source</button>
              <select value={examplesPerSkill} onChange={(event) => setExamplesPerSkill(Number(event.target.value))} className="rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-xs text-white">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((count) => <option key={count} value={count}>{count} ex.</option>)}
              </select>
            </div>
            <div className="my-4 h-px bg-white/10" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void discover(); }} placeholder="Search skills, patterns, learning…" className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400/50" />
            <div className="mt-2 grid grid-cols-[1fr_82px] gap-2">
              <select value={action} onChange={(event) => setAction(event.target.value)} className="rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-xs text-white">
                <option value="">All actions</option>
                {actions.map((entry) => entry.ask_action && <option key={entry.ask_action} value={entry.ask_action}>{friendly(entry.ask_action)} ({entry.clusters || 0})</option>)}
              </select>
              <select value={limit} onChange={(event) => setLimit(Number(event.target.value))} className="rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-xs text-white">
                {[40, 80, 160, 320, 500].map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
            </div>
            <button type="button" disabled={busy || !sourceUrl} onClick={() => void discover()} className="mt-2 w-full rounded-lg bg-cyan-400 px-3 py-2 text-xs font-bold uppercase tracking-wider text-black hover:bg-cyan-300 disabled:opacity-40">Discover clusters</button>
            {Object.keys(counts).length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[['clusters', counts.clusters], ['examples', counts.examples], ['links', counts.links]].map(([label, value]) => (
                  <div key={String(label)} className="rounded-lg border border-white/10 bg-black/30 p-2"><div className="text-sm font-semibold text-white">{formatNumber(Number(value))}</div><div className="text-[9px] uppercase text-slate-500">{label}</div></div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-white/10 bg-slate-950/80 p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-white">Clusters</h2>
              <button type="button" onClick={() => setSelected(selected.size === clusters.length ? new Set() : new Set(clusters.map((cluster) => cluster.turn_skill_id)))} className="text-[10px] text-cyan-300 hover:text-cyan-100">{selected.size === clusters.length && clusters.length ? 'Clear' : 'Select all'}</button>
            </div>
            <div className="max-h-[630px] space-y-2 overflow-y-auto pr-1">
              {!clusters.length && <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs leading-5 text-slate-500">Verified clusters appear here with recurrence, family, action, and exemplar previews.</p>}
              {clusters.map((cluster) => {
                const checked = selected.has(cluster.turn_skill_id);
                const exemplar = examplesByCluster.get(cluster.turn_skill_id)?.[0];
                return (
                  <button key={cluster.turn_skill_id} type="button" onClick={() => toggleCluster(cluster.turn_skill_id)} className={`w-full rounded-xl border p-3 text-left transition ${checked ? 'border-cyan-300/50 bg-cyan-400/10' : 'border-white/10 bg-black/25 hover:border-white/20'}`}>
                    <div className="flex items-start gap-2">
                      <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[9px] ${checked ? 'border-cyan-300 bg-cyan-300 text-black' : 'border-slate-600'}`}>{checked ? '✓' : ''}</span>
                      <div className="min-w-0">
                        <p className="text-xs font-medium leading-4 text-white">{cluster.label}</p>
                        <p className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">{friendly(cluster.ask_action || 'practice')} · {friendly(cluster.skill_family || 'general')} · {formatNumber(cluster.turn_count)} turns</p>
                        {exemplar?.ask_signature && <p className="mt-2 line-clamp-2 text-[10px] leading-4 text-slate-400">“{exemplar.ask_signature}”</p>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <button type="button" disabled={busy || !selected.size} onClick={() => void forge('selected')} className="rounded-lg bg-fuchsia-500/20 px-2 py-2 text-[10px] font-semibold uppercase text-fuchsia-200 hover:bg-fuchsia-500/30 disabled:opacity-30">Selected {selected.size || ''}</button>
              <button type="button" disabled={busy || !sourceOk} onClick={() => void forge('top')} className="rounded-lg bg-cyan-500/20 px-2 py-2 text-[10px] font-semibold uppercase text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-30">Top 12</button>
              <button type="button" disabled={busy || !sourceOk} onClick={() => void forge('all')} className="rounded-lg border border-white/10 px-2 py-2 text-[10px] font-semibold uppercase text-slate-300 hover:border-amber-300/40 disabled:opacity-30">All</button>
            </div>
          </section>
        </aside>

        <section className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-white">Output Previews</h2>
              <p className="mt-1 text-[10px] text-slate-500">Stylized title ⇄ exact technical root</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" disabled={busy || !api?.skillCardForgeImportArtifacts} onClick={() => void importArtifacts()} className="rounded-lg border border-green-400/20 bg-green-400/5 px-3 py-2 text-[10px] uppercase text-green-200 hover:bg-green-400/10 disabled:opacity-30">Import run</button>
              <select value={run?.runId || ''} onChange={(event) => event.target.value && void loadRun(event.target.value)} className="max-w-[210px] rounded-lg border border-white/10 bg-slate-950 px-2 py-2 text-[10px] text-white">
                <option value="">Past runs…</option>
                {runs.map((item) => <option key={item.runId} value={item.runId}>{item.status} · {item.cardCount} cards{item.mediaCount ? ` · ${item.mediaCount} images` : ''} · {timeLabel(item.createdAt)}</option>)}
              </select>
              {run && <button type="button" onClick={() => void api?.skillCardForgeOpenOutput?.(run.runId)} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] uppercase text-slate-300 hover:border-cyan-400/40">JSON</button>}
            </div>
          </div>

          {!run && (
            <div className="flex min-h-[560px] items-center justify-center rounded-2xl border border-dashed border-white/10 bg-black/20 p-8 text-center">
              <div className="max-w-sm">
                <div className="mx-auto mb-5 flex h-20 w-20 rotate-45 items-center justify-center border border-cyan-300/30 bg-cyan-300/5"><div className="h-10 w-10 border border-fuchsia-300/30" /></div>
                <h3 className="text-lg font-semibold text-white">The forge is waiting</h3>
                <p className="mt-2 text-sm leading-6 text-slate-500">Discover mined Skill clusters, select a constellation, then forge draft cards. Nothing publishes until human review.</p>
              </div>
            </div>
          )}

          {run && (
            <>
              <div className="mb-4 grid grid-cols-5 gap-2">
                <div className="rounded-lg border border-white/10 bg-black/25 p-2 text-center"><div className="text-lg font-semibold text-white">{run.cards.length}</div><div className="text-[9px] uppercase text-slate-500">Cards</div></div>
                <div className="rounded-lg border border-white/10 bg-black/25 p-2 text-center"><div className="text-lg font-semibold text-fuchsia-300">{run.cards.length * 4}</div><div className="text-[9px] uppercase text-slate-500">Prompts</div></div>
                <div className="rounded-lg border border-white/10 bg-black/25 p-2 text-center"><div className="text-lg font-semibold text-cyan-300">{run.cards.length * 4}</div><div className="text-[9px] uppercase text-slate-500">Game Runs</div></div>
                <div className="rounded-lg border border-white/10 bg-black/25 p-2 text-center"><div className={`text-lg font-semibold ${media?.summary.complete === run.cards.length * 4 ? 'text-green-300' : 'text-slate-500'}`}>{media?.summary.complete || 0}</div><div className="text-[9px] uppercase text-slate-500">Images</div></div>
                <div className="rounded-lg border border-white/10 bg-black/25 p-2 text-center"><div className={`text-lg font-semibold ${run.validation.valid ? 'text-green-300' : 'text-red-300'}`}>{run.validation.valid ? 'PASS' : 'HOLD'}</div><div className="text-[9px] uppercase text-slate-500">Validation</div></div>
              </div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 p-3">
                <label className="min-w-[220px] flex-1">
                  <span className="sr-only">Filter forged Skill Cards</span>
                  <input
                    value={cardFilter}
                    onChange={(event) => {
                      setCardFilter(event.target.value);
                      setCardPage(1);
                    }}
                    placeholder={`Filter ${run.cards.length} forged cards…`}
                    className="w-full rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white outline-none placeholder:text-slate-600 focus:border-cyan-300/50"
                  />
                </label>
                <div className="flex items-center gap-3">
                  <span className="whitespace-nowrap text-[10px] text-slate-400">
                    {filteredCards.length ? `${cardPageStart + 1}–${cardPageStart + visibleCards.length}` : '0'} of {filteredCards.length}
                    {filteredCards.length !== run.cards.length ? ` matches · ${run.cards.length} total` : ' cards'}
                  </span>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label="Previous Skill Card page" disabled={effectiveCardPage <= 1} onClick={() => setCardPage((current) => Math.max(1, current - 1))} className="rounded-lg border border-white/10 px-2 py-2 text-[10px] uppercase text-slate-300 hover:border-cyan-400/40 disabled:opacity-30">Prev</button>
                    <span className="min-w-[58px] text-center text-[10px] text-cyan-200">{effectiveCardPage}/{cardPageCount}</span>
                    <button type="button" aria-label="Next Skill Card page" disabled={effectiveCardPage >= cardPageCount} onClick={() => setCardPage((current) => Math.min(cardPageCount, current + 1))} className="rounded-lg border border-white/10 px-2 py-2 text-[10px] uppercase text-slate-300 hover:border-cyan-400/40 disabled:opacity-30">Next</button>
                  </div>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                {visibleCards.map((card) => <SkillCardPreview key={card.id} card={card} image={mediaByCardRole.get(`${card.id}:relic`)} active={activeCard?.id === card.id} onSelect={selectPreview} />)}
              </div>
              {!visibleCards.length && <div className="rounded-xl border border-dashed border-white/10 bg-black/20 p-8 text-center text-sm text-slate-500">No forged cards match this filter.</div>}
              {cardPageCount > 1 && (
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button type="button" disabled={effectiveCardPage <= 1} onClick={() => setCardPage((current) => Math.max(1, current - 1))} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] uppercase text-slate-300 hover:border-cyan-400/40 disabled:opacity-30">Previous page</button>
                  <span className="text-[10px] text-slate-500">Page {effectiveCardPage} of {cardPageCount}</span>
                  <button type="button" disabled={effectiveCardPage >= cardPageCount} onClick={() => setCardPage((current) => Math.min(cardPageCount, current + 1))} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] uppercase text-slate-300 hover:border-cyan-400/40 disabled:opacity-30">Next page</button>
                </div>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 p-3">
                <div className="text-xs text-slate-400">
                  {run.status === 'published' ? `Published ${timeLabel(run.publish?.publishedAt)}` : `${run.cards.filter((card) => card.status !== 'generated-draft').length}/${run.cards.length} reviewed`}
                </div>
                <div className="flex gap-2">
                  {run.status !== 'published' && <button type="button" disabled={busy || !run.validation.valid} onClick={() => void approve()} className="rounded-lg border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-[10px] font-semibold uppercase text-amber-100 hover:bg-amber-400/20 disabled:opacity-30">Approve drafts</button>}
                  {run.status !== 'published' && <button type="button" disabled={busy || run.cards.some((card) => card.status !== 'reviewed')} onClick={() => void publish()} className="rounded-lg bg-green-400 px-3 py-2 text-[10px] font-bold uppercase text-black hover:bg-green-300 disabled:opacity-30">Publish to Cards</button>}
                </div>
              </div>
            </>
          )}
        </section>

        <aside className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/80 p-4">
          {!activeCard && <div className="flex min-h-[640px] items-center justify-center text-center text-sm text-slate-600">Select a forged card to inspect its mechanic, Dao, game ports, prompts, and evidence.</div>}
          {activeCard && (
            <>
              <div className="border-b border-white/10 pb-4">
                <div className="text-[9px] uppercase tracking-[0.22em] text-fuchsia-300">{activeCard.daoName}</div>
                <h2 className="mt-2 text-xl font-semibold leading-6 text-white">{activeCard.shortName}</h2>
                <p className="mt-1 text-sm text-cyan-300">// {activeCard.technicalName}</p>
                <p className="mt-3 text-xs leading-5 text-slate-400">{activeCard.signal.explanation}</p>
              </div>
              <div className="my-3 flex gap-1 overflow-x-auto pb-1">
                {(['overview', 'mechanic', 'transfer', 'visual', 'evidence'] as InspectorTab[]).map((item) => (
                  <button key={item} type="button" onClick={() => setTab(item)} className={`shrink-0 rounded-lg px-3 py-2 text-[9px] font-semibold uppercase tracking-wider ${tab === item ? 'bg-cyan-300 text-black' : 'bg-white/5 text-slate-400 hover:text-white'}`}>{item}</button>
                ))}
              </div>
              <div className="max-h-[780px] space-y-3 overflow-y-auto pr-1">
                {tab === 'overview' && (
                  <>
                    <Section title="Dao"><p className="text-sm leading-6 text-slate-200">{activeCard.dao.concept}</p><p className="mt-3 border-l-2 border-fuchsia-300/50 pl-3 text-xs italic leading-5 text-slate-400">{activeCard.dao.invariant}</p></Section>
                    <Section title="Technical root"><div className="space-y-3 text-xs leading-5"><div><span className="text-slate-500">ASK</span><p className="text-slate-200">{activeCard.technicalRoot.askPattern}</p></div><div><span className="text-slate-500">RESPONSE</span><p className="text-slate-200">{activeCard.technicalRoot.responsePattern}</p></div><div><span className="text-slate-500">COMPRESSION</span><p className="text-cyan-100">{activeCard.technicalRoot.compression}</p></div></div></Section>
                    <Section title="Implementation contract"><p className="text-sm leading-6 text-white">{activeCard.technicalRoot.implementation.contract}</p><div className="mt-3"><Bullets items={activeCard.technicalRoot.implementation.steps} ordered /></div><p className="mt-3 text-[10px] text-slate-500">WRITEBACK → {activeCard.technicalRoot.implementation.writebackOwner}</p></Section>
                    <Section title="Verification"><Bullets items={activeCard.technicalRoot.implementation.verification} /></Section>
                  </>
                )}
                {tab === 'mechanic' && (
                  <>
                    <Section title="Universal mechanic kernel"><div className="grid grid-cols-[90px_1fr] gap-x-3 gap-y-3 text-xs leading-5"><span className="text-slate-500">VERB</span><span className="font-semibold uppercase text-fuchsia-200">{activeCard.mechanics.verb}</span><span className="text-slate-500">TRIGGER</span><span>{activeCard.mechanics.trigger}</span><span className="text-slate-500">COST</span><span>{activeCard.mechanics.cost}</span><span className="text-slate-500">TRANSITION</span><span className="text-cyan-200">{activeCard.mechanics.stateTransition}</span><span className="text-slate-500">EFFECT</span><span>{activeCard.mechanics.effect}</span><span className="text-slate-500">FAILURE</span><span>{activeCard.mechanics.failure}</span><span className="text-slate-500">MASTERY</span><span>{activeCard.mechanics.mastery}</span></div></Section>
                    <Section title="Constraints"><Bullets items={activeCard.mechanics.constraints} /></Section>
                    <Section title="Counterplay"><Bullets items={activeCard.mechanics.counterplay} /></Section>
                    <Section title="Telemetry / proof"><div className="flex flex-wrap gap-2">{activeCard.mechanics.telemetry.map((item) => <span key={item} className="rounded-full border border-cyan-400/20 bg-cyan-400/5 px-2 py-1 text-[10px] text-cyan-200">{item}</span>)}</div></Section>
                  </>
                )}
                {tab === 'transfer' && (
                  <>
                    <Section title="Unknown framework protocol"><Bullets items={activeCard.mechanics.unknownFrameworkProtocol} ordered /></Section>
                    {activeCard.mechanics.frameworkAdapters.map((adapter) => <Section key={adapter.framework} title={adapter.framework}><p className="text-xs leading-5 text-slate-300">{adapter.translation}</p><p className="mt-2 text-sm leading-6 text-white">{adapter.mechanic}</p><p className="mt-2 text-[10px] leading-4 text-green-300">PROOF · {adapter.proof}</p></Section>)}
                    {activeCard.gameRuns.map((gameRun) => <Section key={gameRun.id} title={`Game run · ${gameRun.name}`}><p className="text-xs leading-5 text-cyan-100">{gameRun.purpose}</p><p className="mt-3 text-[10px] uppercase text-slate-500">Setup</p><Bullets items={gameRun.setup} /><p className="mt-3 text-[10px] uppercase text-slate-500">Player actions</p><Bullets items={gameRun.playerActions} ordered /><p className="mt-3 rounded-lg border border-green-400/20 bg-green-400/5 p-2 text-xs leading-5 text-green-100">WIN · {gameRun.winCondition}</p></Section>)}
                  </>
                )}
                {tab === 'visual' && activeCard.visualPrompts.map((prompt) => {
                  const asset = mediaByCardRole.get(`${activeCard.id}:${prompt.id}`);
                  return (
                  <Section key={prompt.id} title={`${prompt.title} · ${prompt.aspectRatio}`}>
                    {asset ? <div className="relative mb-3 overflow-hidden rounded-xl border border-green-400/20 bg-black"><img src={asset.fileUrl} alt={`${activeCard.shortName} ${prompt.title}`} loading="lazy" decoding="async" fetchPriority={prompt.id === 'relic' ? 'high' : 'low'} className="max-h-[520px] w-full object-contain" /><div className="absolute bottom-2 left-2 rounded-lg bg-black/80 px-2 py-1 font-mono text-[9px] text-green-200">{asset.status} · {asset.width}×{asset.height} · task {asset.taskId.slice(0, 8)}</div></div> : <div className="mb-3 rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-600">No verified rendered image is attached to this role.</div>}
                    <p className="mb-3 text-xs leading-5 text-cyan-100">{prompt.intent}</p>
                    <div className="grid grid-cols-[72px_1fr] gap-x-2 gap-y-2 text-[10px] leading-4 text-slate-400"><span>ANCHOR</span><span className="text-cyan-200">{prompt.technicalAnchor}</span><span>MOTIF</span><span className="text-green-200">{prompt.visualMotif}</span><span>MODEL</span><span className="text-slate-200">{prompt.modelProfile} · {prompt.dimensions.width}×{prompt.dimensions.height} · seed {prompt.seed}</span><span>AESTHETIC</span><span className="text-slate-200">{prompt.aesthetic}</span><span>GEOMETRY</span><span className="text-slate-200">{prompt.geometry}</span><span>CHARACTER</span><span className="text-slate-200">{prompt.character}</span><span>SCENE</span><span className="text-slate-200">{prompt.scene}</span><span>MATERIALS</span><span className="text-slate-200">{prompt.materials}</span><span>LIGHTING</span><span className="text-slate-200">{prompt.lighting}</span><span>CAMERA</span><span className="text-slate-200">{prompt.cameraComposition}</span><span>COLOR</span><span className="text-slate-200">{prompt.color}</span></div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-[9px] leading-4"><div className="rounded-lg border border-green-400/15 bg-green-400/5 p-2 text-green-100"><span className="block uppercase text-green-400">Must show</span>{prompt.mustShow.join(' · ')}</div><div className="rounded-lg border border-red-400/15 bg-red-400/5 p-2 text-red-100"><span className="block uppercase text-red-400">Avoid inline</span>{prompt.avoid.join(' · ')}</div></div>
                    <div className="mt-3 rounded-lg border border-fuchsia-400/20 bg-fuchsia-400/5 p-3 text-xs leading-5 text-slate-200">{prompt.prompt}</div>
                    {asset?.prompt && asset.prompt !== prompt.prompt && <div className="mt-2 rounded-lg border border-green-400/20 bg-green-400/5 p-3 text-xs leading-5 text-green-100"><span className="mb-1 block text-[9px] uppercase tracking-wider text-green-400">Executed prompt · {asset.promptOrigin || 'render manifest'}</span>{asset.prompt}</div>}
                    {asset && <p className="mt-2 break-all font-mono text-[9px] leading-4 text-slate-600">ASSET {asset.assetId} · SHA256 {asset.sha256}</p>}
                    <div className="mt-2 flex items-start justify-between gap-3"><p className="text-[9px] leading-4 text-slate-600">FALLBACK NEGATIVE · {prompt.negativePrompt}<br />Flux 2 Klein uses the inline exclusions above.</p><button type="button" onClick={() => void navigator.clipboard?.writeText(prompt.prompt)} className="shrink-0 rounded border border-white/10 px-2 py-1 text-[9px] uppercase text-slate-400 hover:text-white">Copy</button></div>
                  </Section>
                  );
                })}
                {tab === 'evidence' && (
                  <>
                    <Section title="Provenance"><div className="space-y-2 font-mono text-[10px] leading-4 text-slate-400"><p>SOURCE · {activeCard.provenance.sourceSystem}</p><p>CLUSTER · {activeCard.provenance.clusterId}</p><p>ROOT · {activeCard.provenance.rootSkillId || 'incremental / unattached'}</p><p>REVISION · {activeCard.provenance.clusterUpdatedAt || 'not supplied'}</p><p>DIGEST · {activeCard.provenance.sourceDigest}</p><p>GENERATED · {timeLabel(activeCard.provenance.generatedAt)}</p></div></Section>
                    {activeCard.evidence.map((item, index) => <Section key={item.exampleId || item.turnId || index} title={`Example ${item.rank || index + 1} · ${item.platform || 'unknown'}`}><p className="text-[10px] uppercase text-slate-500">Ask</p><p className="mt-1 text-xs leading-5 text-white">{item.ask}</p><p className="mt-3 text-[10px] uppercase text-slate-500">Response pattern</p><p className="mt-1 text-xs leading-5 text-slate-300">{item.response}</p><p className="mt-3 border-l border-cyan-300/40 pl-3 text-[10px] leading-4 text-cyan-200">{item.use}</p><p className="mt-2 font-mono text-[9px] text-slate-600">{item.turnId} {item.cardId && `· ${item.cardId}`}</p></Section>)}
                    <Section title="Connections"><div className="space-y-2">{activeCard.connections.length ? activeCard.connections.map((connection) => <div key={`${connection.targetType}:${connection.targetId}`} className="rounded-lg border border-white/10 bg-black/20 p-2"><p className="text-[9px] uppercase text-fuchsia-300">{connection.targetType} · {connection.relation}</p><p className="mt-1 break-all font-mono text-[10px] text-slate-300">{connection.label || connection.targetId}</p></div>) : <p className="text-xs text-slate-500">No graph links returned for this cluster.</p>}</div></Section>
                  </>
                )}
              </div>
            </>
          )}
        </aside>
      </main>
    </div>
  );
};

export default SkillCardForge;
