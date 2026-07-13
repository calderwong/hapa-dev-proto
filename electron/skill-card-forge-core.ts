export const SKILL_CARD_SCHEMA = 'hapa.skill-card.v2' as const;
export const SKILL_FORGE_RUN_SCHEMA = 'hapa.skill-card-forge.run.v1' as const;
export const SKILL_FORGE_TEMPLATE_VERSION = 'skill-card-forge-2026-07-10.3' as const;

export type SkillForgeStage =
  | 'IDLE'
  | 'DISCOVERING'
  | 'DISTILLING'
  | 'MECHANIZING'
  | 'TEACHING'
  | 'VISUALIZING'
  | 'REVIEW'
  | 'PUBLISHING'
  | 'COMPLETE'
  | 'ERROR'
  | 'CANCELLED';

export interface SkillClusterSource {
  turn_skill_id: string;
  source_skill_id?: string | null;
  source_skill_label?: string | null;
  label: string;
  label_norm?: string | null;
  skill_family?: string | null;
  ask_action?: string | null;
  ask_pattern?: string | null;
  response_pattern?: string | null;
  example_reference_note?: string | null;
  learning_notes?: string | null;
  bruce_lee_compression?: string | null;
  example_protocol?: string | null;
  agent_node_protocol?: string | null;
  image_prompt?: string | null;
  video_prompt?: string | null;
  platform_mix?: unknown;
  topic_mix?: unknown;
  knowledge_mix?: unknown;
  connected_skill_ids?: unknown;
  connected_node_skill_ids?: unknown;
  connected_agent_ids?: unknown;
  score?: number | null;
  turn_count?: number | null;
  card_count?: number | null;
  example_count?: number | null;
  repeated_ask_count?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface SkillExampleSource {
  example_id?: string | null;
  turn_skill_id: string;
  turn_id?: string | null;
  card_id?: string | null;
  thread_id?: string | null;
  platform?: string | null;
  model_slug?: string | null;
  turn_type?: string | null;
  example_rank?: number | null;
  example_role?: string | null;
  ask_signature?: string | null;
  response_signature?: string | null;
  usage_note?: string | null;
  bruce_lee_line?: string | null;
  evidence_text?: string | null;
  objective?: string | null;
  response_summary?: string | null;
  reusable_insight?: string | null;
}

export interface SkillLinkSource {
  turn_skill_id: string;
  target_type?: string | null;
  target_id?: string | null;
  target_label?: string | null;
  relation_type?: string | null;
  score?: number | null;
  evidence_text?: string | null;
  explanation?: string | null;
}

export interface SkillForgeSourceBundle {
  cluster: SkillClusterSource;
  examples: SkillExampleSource[];
  links?: SkillLinkSource[];
  sourceSystem?: string;
  sourceRefreshedAt?: string;
  sourceDigest?: string;
}

export interface SkillVisualPrompt {
  id: 'relic' | 'practitioner' | 'arena' | 'dao';
  title: string;
  intent: string;
  technicalAnchor: string;
  visualMotif: string;
  modelProfile: 'flux2-klein-hapa-v1';
  semanticBeats: {
    input: string;
    action: string;
    proof: string;
    costOrFailure: string;
  };
  aesthetic: string;
  geometry: string;
  character: string;
  scene: string;
  color: string;
  styleMood: string;
  materials: string;
  lighting: string;
  cameraComposition: string;
  mustShow: string[];
  avoid: string[];
  prompt: string;
  negativePrompt: string;
  aspectRatio: string;
  dimensions: { width: number; height: number };
  seed: number;
}

export interface SkillGameRun {
  id: 'calibration' | 'pressure' | 'transfer' | 'integration';
  name: string;
  purpose: string;
  setup: string[];
  playerActions: string[];
  winCondition: string;
  failureSignals: string[];
  evidenceWriteback: string[];
}

export interface SkillFrameworkAdapter {
  framework: string;
  translation: string;
  mechanic: string;
  proof: string;
}

export interface HapaSkillCard {
  schemaVersion: typeof SKILL_CARD_SCHEMA;
  templateVersion: typeof SKILL_FORGE_TEMPLATE_VERSION;
  id: string;
  cardType: 'skill-card';
  type: 'skill';
  status: 'generated-draft' | 'reviewed' | 'published';
  technicalName: string;
  displayName: string;
  shortName: string;
  daoName: string;
  aliases: string[];
  family: string;
  action: string;
  signal: {
    band: 'emerging' | 'established' | 'repeated' | 'foundational';
    explanation: string;
    turns: number;
    cards: number;
    examples: number;
    repeatedAsks: number;
    platformBreadth: number;
  };
  provenance: {
    sourceSystem: string;
    clusterId: string;
    rootSkillId?: string;
    rootSkillLabel?: string;
    clusterUpdatedAt?: string;
    sourceRefreshedAt?: string;
    sourceDigest: string;
    generatedAt: string;
    relation: 'turn_skill_example_synthesis';
    sourceRefs: Array<{ type: string; id: string; label?: string }>;
  };
  technicalRoot: {
    askPattern: string;
    responsePattern: string;
    learningNotes: string;
    compression: string;
    exampleProtocol: string;
    agentNodeProtocol: string;
    implementation: {
      contract: string;
      steps: string[];
      verification: string[];
      writebackOwner: string;
    };
  };
  dao: {
    concept: string;
    invariant: string;
    principles: string[];
    antiPatterns: string[];
    interpretationQuestions: string[];
  };
  mechanics: {
    verb: string;
    trigger: string;
    inputs: string[];
    cost: string;
    stateTransition: string;
    effect: string;
    constraints: string[];
    counterplay: string[];
    failure: string;
    mastery: string;
    telemetry: string[];
    frameworkAdapters: SkillFrameworkAdapter[];
    unknownFrameworkProtocol: string[];
  };
  gameRuns: SkillGameRun[];
  visualPrompts: SkillVisualPrompt[];
  evidence: Array<{
    exampleId?: string;
    turnId?: string;
    cardId?: string;
    threadId?: string;
    platform?: string;
    rank?: number;
    ask: string;
    response: string;
    use: string;
  }>;
  connections: Array<{
    targetType: string;
    targetId: string;
    label?: string;
    relation: string;
  }>;
  existingMedia: { imagePrompt?: string; videoPrompt?: string };
}

export interface SkillForgeRun {
  schema: typeof SKILL_FORGE_RUN_SCHEMA;
  runId: string;
  status: 'draft' | 'review' | 'published' | 'error' | 'cancelled';
  stage: SkillForgeStage;
  progress: number;
  createdAt: string;
  updatedAt: string;
  source: {
    system: string;
    clusterIds: string[];
    sourceRefreshedAt?: string;
  };
  options: { examplesPerSkill: number };
  cards: HapaSkillCard[];
  logs: Array<{ at: string; stage: SkillForgeStage; message: string }>;
  validation: { valid: boolean; errors: string[]; warnings: string[] };
  publish?: { coreName: string; setCardId: string; publishedAt: string; cardCount: number };
  error?: string;
}

interface FamilyTheme {
  title: string;
  relics: string[];
  daoNoun: string;
  archetype: string;
  geometry: string;
  scene: string;
  palette: string[];
}

interface ActionTheme {
  title: string;
  verb: string;
  trigger: string;
}

const FAMILY_THEMES: Record<string, FamilyTheme> = {
  agent_systems: { title: 'Agent Systems', relics: ['Command Sigil', 'Phamiliar Chorus', 'Delegation Crown'], daoNoun: 'Agency', archetype: 'a coordinated operator and its translucent familiars', geometry: 'orbiting role-glyphs joined by explicit handoff paths', scene: 'a living command sanctum where agents exchange verified work', palette: ['electric violet', 'cyan', 'signal white', 'obsidian'] },
  product_engineering: { title: 'Product Engineering', relics: ['Builder Compass', 'Interface Crucible', 'Release Engine'], daoNoun: 'Making', archetype: 'a systems builder shaping a functioning artifact', geometry: 'modular frames, dovetail joints, and measurable state lanes', scene: 'a midnight prototyping bay with a working product under test', palette: ['cobalt', 'safety orange', 'ice blue', 'graphite'] },
  hapa_curation: { title: 'Hapa Curation', relics: ['Sovereign Lens', 'Lore Crucible', 'Signal Reliquary'], daoNoun: 'Discernment', archetype: 'a neon archivist separating durable signal from glittering noise', geometry: 'nested blank card frames, provenance threads, and selective apertures', scene: 'the Hapa archive forge with evidence streams entering a card press', palette: ['magenta', 'cyan', 'amber', 'deep indigo'] },
  knowledge_architecture: { title: 'Knowledge Architecture', relics: ['Schema Temple', 'Memory Lattice', 'Index Key'], daoNoun: 'Structure', archetype: 'a cartographer of concepts holding an illuminated lattice', geometry: 'unmarked lattices, graph edges, and nested vault cells', scene: 'an infinite index hall where concepts resolve into linked structures', palette: ['teal', 'gold', 'ultraviolet', 'charcoal'] },
  data_operations: { title: 'Data Operations', relics: ['Ledger Engine', 'Truth Conveyor', 'Reconciliation Seal'], daoNoun: 'Continuity', archetype: 'a vigilant data steward guiding blank blocks through checkpoints', geometry: 'parallel blank block lanes, checkpoints, and reversible transformation gates', scene: 'a sovereign data mill with physical inflow, quarantine, and paired-output lanes', palette: ['emerald', 'amber', 'steel blue', 'black'] },
  data_engineering: { title: 'Data Engineering', relics: ['Pipeline Spine', 'Transform Loom', 'Warehouse Gate'], daoNoun: 'Flow', archetype: 'an engineer routing luminous blank blocks through resilient channels', geometry: 'directed pipes, precise junctions, and fault-tolerant reservoirs', scene: 'a nocturnal data foundry with observable pipelines crossing levels', palette: ['aqua', 'lime', 'navy', 'tungsten'] },
  music_production: { title: 'Music Production', relics: ['Rhythm Prism', 'Stem Loom', 'Resonance Blade'], daoNoun: 'Resonance', archetype: 'a producer conducting visible stems and harmonic forces', geometry: 'waveforms, radial meters, and tempo-locked repeating arcs', scene: 'a neon studio where sound becomes architecture and motion', palette: ['hot pink', 'ultraviolet', 'laser blue', 'midnight'] },
  runtime: { title: 'Runtime', relics: ['Execution Core', 'Lifecycle Beacon', 'State Reactor'], daoNoun: 'Execution', archetype: 'a runtime guardian stabilizing a live system', geometry: 'state rings, event rails, and guarded lifecycle boundaries', scene: 'a live operations chamber surrounding an active execution core', palette: ['plasma blue', 'warning red', 'white', 'black'] },
  retrieval: { title: 'Retrieval', relics: ['Query Spear', 'Recall Lens', 'Search Lantern'], daoNoun: 'Finding', archetype: 'a seeker drawing the precise result from a vast dark corpus', geometry: 'converging rays, ranked result planes, and semantic contours', scene: 'an information cavern illuminated by one exact retrieval path', palette: ['cyan', 'acid yellow', 'indigo', 'smoke'] },
  design_system: { title: 'Design Systems', relics: ['Pattern Codex', 'Token Crown', 'Interface Loom'], daoNoun: 'Coherence', archetype: 'a design steward composing reusable visual rules', geometry: 'grids, blank tiles, component frames, and proportional guides', scene: 'a modular atelier where consistent physical parts assemble themselves', palette: ['warm salmon-pink', 'cyan', 'cream', 'ink'] },
  ai_collaboration: { title: 'AI Collaboration', relics: ['Dialogue Mirror', 'Intent Relay', 'Co-Creation Pact'], daoNoun: 'Cooperation', archetype: 'a human and synthetic partner sharing a single working surface', geometry: 'interlocking speech fields, feedback spirals, and shared cursors', scene: 'a collaborative chamber where intent and execution stay visibly aligned', palette: ['violet', 'mint', 'warm white', 'slate'] },
  simulation: { title: 'Simulation', relics: ['World Seed', 'Causal Orrery', 'Scenario Engine'], daoNoun: 'Possibility', archetype: 'a world-builder testing branching futures', geometry: 'causal loops, branching state maps, and nested miniature worlds', scene: 'a simulation observatory containing several possible outcomes', palette: ['turquoise', 'solar gold', 'purple', 'night blue'] },
  media_production: { title: 'Media Production', relics: ['Frame Forge', 'Story Lens', 'Motion Reliquary'], daoNoun: 'Expression', archetype: 'a media artisan directing image, motion, and sound', geometry: 'framing guides, motion paths, and layered timelines', scene: 'a cinematic production deck with visible source-to-output stages', palette: ['crimson', 'cyan', 'gold', 'black'] },
  quality: { title: 'Quality', relics: ['Verification Aegis', 'Test Prism', 'Acceptance Seal'], daoNoun: 'Proof', archetype: 'a precise verifier exposing hidden failure states', geometry: 'test vectors, boundary boxes, and pass-fail apertures', scene: 'a validation arena where claims must survive observable trials', palette: ['green', 'white', 'amber', 'gunmetal'] },
  integrity: { title: 'Integrity', relics: ['Trust Anchor', 'Lineage Chain', 'Sovereign Seal'], daoNoun: 'Trust', archetype: 'a custodian protecting identity, lineage, and consent', geometry: 'unbroken chains, signed facets, and concentric trust boundaries', scene: 'a guarded provenance vault with every change visibly attributed', palette: ['gold', 'deep blue', 'white', 'obsidian'] },
};

const DEFAULT_FAMILY: FamilyTheme = { title: 'General Craft', relics: ['Practice Sigil', 'Transfer Compass', 'Mastery Key'], daoNoun: 'Practice', archetype: 'a focused practitioner translating knowledge into action', geometry: 'clear nodes, directional paths, and a stable central form', scene: 'a Hapa training chamber connecting concept, action, and proof', palette: ['cyan', 'violet', 'amber', 'black'] };

const ACTION_THEMES: Record<string, ActionTheme> = {
  build: { title: 'Forged', verb: 'forge', trigger: 'a working artifact must be made from a stated need' },
  debug: { title: 'Mended', verb: 'mend', trigger: 'observed behavior diverges from the intended contract' },
  sync: { title: 'Braided', verb: 'braid', trigger: 'two or more truths must remain consistent across boundaries' },
  design: { title: 'Shaped', verb: 'shape', trigger: 'a possibility needs a coherent form and explicit constraints' },
  research: { title: 'Sought', verb: 'seek', trigger: 'a decision depends on evidence that is not yet known' },
  generate: { title: 'Summoned', verb: 'summon', trigger: 'new candidate material must be produced from a clear brief' },
  review: { title: 'Audited', verb: 'audit', trigger: 'an artifact or claim must earn trust before acceptance' },
  explain: { title: 'Illuminated', verb: 'illuminate', trigger: 'knowledge must transfer without hiding its mechanism' },
  map: { title: 'Charted', verb: 'chart', trigger: 'relationships and routes are unclear or fragmented' },
  apply: { title: 'Embodied', verb: 'embody', trigger: 'a known method must survive contact with a real context' },
  decide: { title: 'Judged', verb: 'judge', trigger: 'competing paths require an explicit, evidence-backed choice' },
  plan: { title: 'Seeded', verb: 'seed', trigger: 'future action needs ordered commitments and checkpoints' },
};

const DEFAULT_ACTION: ActionTheme = { title: 'Practiced', verb: 'practice', trigger: 'a repeatable capability is needed in a live context' };

const compact = (value: unknown, fallback = '', max = 520) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return (text || fallback).slice(0, max);
};

const numberOrZero = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const listOfStrings = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map((item) => compact(item, '', 180)).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map((item) => compact(item, '', 180)).filter(Boolean);
  } catch {
    // Non-JSON strings are handled as a single pointer.
  }
  return [compact(value, '', 180)].filter(Boolean);
};

const platformBreadth = (value: unknown) => {
  if (Array.isArray(value)) return value.length;
  if (value && typeof value === 'object') return Object.keys(value as Record<string, unknown>).length;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.length;
      if (parsed && typeof parsed === 'object') return Object.keys(parsed).length;
    } catch {
      return 1;
    }
  }
  return 0;
};

export const stableHash = (value: string) => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

export const slugifySkill = (value: string) => compact(value, 'skill', 240)
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 72) || 'skill';

const pick = <T>(values: T[], seed: string) => values[Number.parseInt(stableHash(seed).slice(0, 4), 16) % values.length];

const toGerund = (verb: string) => {
  if (verb.endsWith('ie')) return `${verb.slice(0, -2)}ying`;
  if (verb.endsWith('e') && !verb.endsWith('ee')) return `${verb.slice(0, -1)}ing`;
  return `${verb}ing`;
};

const getSignal = (cluster: SkillClusterSource) => {
  const turns = numberOrZero(cluster.turn_count);
  const examples = numberOrZero(cluster.example_count);
  const repeatedAsks = numberOrZero(cluster.repeated_ask_count);
  const breadth = platformBreadth(cluster.platform_mix);
  const band = turns >= 50 && breadth >= 3 ? 'foundational' : turns >= 10 ? 'repeated' : turns >= 3 ? 'established' : 'emerging';
  return {
    band: band as HapaSkillCard['signal']['band'],
    explanation: `${band} evidence signal from ${turns} turns across ${Math.max(1, breadth)} platform source${breadth === 1 ? '' : 's'}; this is recurrence, not a quality score.`,
    turns,
    cards: numberOrZero(cluster.card_count),
    examples,
    repeatedAsks,
    platformBreadth: breadth,
  };
};

const buildGameRuns = (technicalName: string, action: ActionTheme, family: FamilyTheme): SkillGameRun[] => [
  {
    id: 'calibration', name: `First Contact: ${technicalName}`, purpose: 'Teach the smallest complete skill loop before adding pressure.',
    setup: ['Give the player one visible objective, one valid input, and one safe sandbox.', `Expose the ${action.verb} trigger and the expected evidence of success.`],
    playerActions: ['Name the contract in their own words.', `Perform one ${action.verb} action.`, 'Compare the result with the acceptance test and record the delta.'],
    winCondition: 'The player produces one observable result and can explain why it satisfies the contract.',
    failureSignals: ['The result is decorative but not functional.', 'The player cannot identify the input, transformation, or proof.'],
    evidenceWriteback: ['chosen input', 'action trace', 'acceptance result', 'one learned adjustment'],
  },
  {
    id: 'pressure', name: `Constraint Trial: ${family.daoNoun}`, purpose: 'Reveal whether the skill survives limited resources and conflicting signals.',
    setup: ['Introduce a time, resource, or information limit.', 'Add one plausible distraction and one recoverable failure.'],
    playerActions: ['Prioritize the invariant.', 'Spend a named cost.', 'Recover using the recorded failure signal.'],
    winCondition: 'The invariant survives and the player can show what was deliberately sacrificed.',
    failureSignals: ['Hidden tradeoffs.', 'Irreversible action without a checkpoint.', 'Success declared without telemetry.'],
    evidenceWriteback: ['constraint chosen', 'cost paid', 'recovery path', 'invariant check'],
  },
  {
    id: 'transfer', name: 'Unknown World Translation', purpose: 'Port the Dao into a game framework that did not exist when the card was authored.',
    setup: ['Provide only the future framework rules, state model, player verbs, and success condition.', 'Ban direct reuse of implementation-specific nouns.'],
    playerActions: ['Extract the invariant.', 'Map trigger/input/transform/output/failure/proof to native framework hooks.', 'Run a minimal playable test.'],
    winCondition: 'The port feels native to the framework while preserving the original invariant and evidence contract.',
    failureSignals: ['Only the visual metaphor was transferred.', 'The mechanic has no counterplay or observable proof.', 'Framework assumptions remain implicit.'],
    evidenceWriteback: ['framework contract', 'mapping table', 'playtest trace', 'preserved invariant', 'adaptation notes'],
  },
  {
    id: 'integration', name: `${family.title} Constellation Raid`, purpose: 'Combine this skill with connected skills without losing ownership or causality.',
    setup: ['Select two connected Skill Cards.', 'Assign one input owner, one transformation owner, and one writeback owner.'],
    playerActions: ['Declare handoffs.', 'Execute the combined loop.', 'Trace which skill caused each state change.', 'Resolve one cross-skill conflict.'],
    winCondition: 'The combined mechanic creates a result none of the cards could create alone, with full lineage.',
    failureSignals: ['Duplicate ownership.', 'Invisible handoff.', 'A connection exists only in lore, not behavior.'],
    evidenceWriteback: ['participating cards', 'handoff log', 'causal trace', 'conflict resolution', 'emergent result'],
  },
];

const promptFragment = (value: string, maxWords = 18) => compact(value, '', 320)
  .replace(/[“”"]/g, '')
  .split(/\s+/)
  .slice(0, maxWords)
  .join(' ')
  .replace(/[,:;.]+$/g, '');

const technicalVisualMotif = (technicalName: string, action: ActionTheme) => {
  const subject = compact(technicalName, 'repeatable practice', 180)
    .replace(/^[^:]{1,40}:\s*/, '')
    .replace(/\bAPI\b/gi, 'service exchange')
    .replace(/\bCLI\b/gi, 'command flow')
    .replace(/\bUI\b/gi, 'operator surface')
    .replace(/\bUX\b/gi, 'operator experience')
    .replace(/\bMCP\b/gi, 'tool protocol')
    .replace(/\bCRM\b/gi, 'relationship memory')
    .replace(/\bIDE\b/gi, 'code workspace')
    .replace(/\bETL\b/gi, 'migration flow')
    .replace(/\bSQLite\b/gi, 'indexed local database')
    .replace(/[\/+&]+/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return `${action.title.toLowerCase()} ${promptFragment(subject, 8) || 'repeatable practice'}`;
};

const visualSeed = (technicalName: string, role: SkillVisualPrompt['id']) => (
  Number.parseInt(stableHash(`${technicalName}:${role}:flux2-klein-hapa-v1`), 16) % 1_000_000_000
);

const buildVisualPrompts = (
  technicalName: string,
  relic: string,
  family: FamilyTheme,
  action: ActionTheme,
  askPattern: string,
  responsePattern: string,
): SkillVisualPrompt[] => {
  const palette = family.palette.join(', ');
  const visualMotif = technicalVisualMotif(technicalName, action);
  const commonNegative = 'illegible text, decorative orb, generic magic sphere, cluttered composition, unrelated symbols, watermark, logo, extra limbs, muddy values, photoreal celebrity';
  const semanticBeats = {
    input: promptFragment(askPattern),
    action: `${action.verb} through ${family.geometry}`,
    proof: promptFragment(responsePattern),
    costOrFailure: 'one visible exception path returns to a reversible checkpoint',
  };
  const commonAvoid = ['typography', 'logos', 'watermarks', 'floating symbols', 'generic spheres', 'decorative clutter'];
  return [
    {
      id: 'relic', title: 'Relic / Card Front', intent: 'Show the skill as a readable sovereign artifact.',
      technicalAnchor: technicalName, visualMotif, modelProfile: 'flux2-klein-hapa-v1', semanticBeats,
      aesthetic: 'vibrant Hapa NeonBlade archival relic, editorial game-card concept art', geometry: family.geometry,
      character: 'no character; the artifact itself is the hero', scene: `a black-glass plinth inside ${family.scene}`, color: palette,
      styleMood: 'cyber-mythic, precise, radiant, sovereign', materials: 'matte obsidian, translucent glass, brushed dark metal',
      lighting: 'hard cyan rim light with separated saturated accents and true black shadows',
      cameraComposition: 'centered front elevation, portrait 2:3, crisp silhouette, generous dark negative space',
      mustShow: ['one coherent artifact', 'input aperture', `${action.verb} transformation core`, 'proof seal', 'one rollback seam'],
      avoid: [...commonAvoid, 'people'],
      prompt: `A sovereign ${relic.toLowerCase()}: input aperture, ${action.verb} core shaped by ${family.geometry}, proof seal, and rollback seam. On black glass in ${family.scene}. Its blank physical motif evokes ${visualMotif}. Vibrant Hapa NeonBlade card art: obsidian, translucent glass, spectral green, ${palette}; hard cyan rim light, black shadows. Centered portrait, crisp silhouette, dark negative space. Blank surfaces: no writing, letters, numbers, icons, screens, logos, people, symbols, spheres, or clutter.`,
      negativePrompt: commonNegative, aspectRatio: '2:3', dimensions: { width: 768, height: 1152 }, seed: visualSeed(technicalName, 'relic'),
    },
    {
      id: 'practitioner', title: 'Practitioner / Skill in Use', intent: 'Show agency, cost, and observable effect.',
      technicalAnchor: technicalName, visualMotif, modelProfile: 'flux2-klein-hapa-v1', semanticBeats,
      aesthetic: 'cinematic Hapa worldbuilding keyframe with readable action choreography', geometry: `motion follows ${family.geometry}`,
      character: family.archetype, scene: family.scene, color: palette,
      styleMood: 'cinematic, kinetic, purposeful, luminous', materials: 'technical fabric, dark metal, translucent energy-glass',
      lighting: 'directional magenta-cyan crosslight with a bright proof-state accent',
      cameraComposition: '35mm three-quarter action view, input left, actor center, verified output right',
      mustShow: ['one practitioner', 'one visible input', `decisive ${action.verb} gesture`, 'one cost signal', 'one verified output'],
      avoid: [...commonAvoid, 'extra characters', 'ambiguous gestures'],
      prompt: `${family.archetype} makes one ${action.verb} gesture, routing input through ${family.geometry} into proof. The blank mechanism evokes ${visualMotif}. A stressed element shows cost; a bypass recovers within ${family.scene}. Cinematic Hapa NeonBlade keyframe: technical fabric, energy-glass, ${palette}; magenta-cyan crosslight, bright proof accent. 35mm view, input left, actor center, result right. Blank props: no words, numbers, charts, screens, interface text, logos, extra figures, symbols, spheres, or clutter.`,
      negativePrompt: commonNegative, aspectRatio: '16:9', dimensions: { width: 1152, height: 648 }, seed: visualSeed(technicalName, 'practitioner'),
    },
    {
      id: 'arena', title: 'Arena / Operational Scene', intent: 'Expose inputs, outputs, handoffs, and counterplay as a whole system.',
      technicalAnchor: technicalName, visualMotif, modelProfile: 'flux2-klein-hapa-v1', semanticBeats,
      aesthetic: 'isometric operational diorama, premium strategy-game environment art', geometry: family.geometry,
      character: 'small operators placed only where ownership or handoff matters', scene: family.scene, color: palette,
      styleMood: 'strategic, legible, energized, operational', materials: 'blackened steel, smoked glass, luminous routing channels',
      lighting: 'cool overhead grid light with saturated zone accents and one red exception lane',
      cameraComposition: '35-degree isometric cutaway, one dominant flow from lower-left to upper-right',
      mustShow: ['three large zones: inflow, transformation, proof', 'one exception lane', 'one return checkpoint', 'one to three operators'],
      avoid: [...commonAvoid, 'six-zone overload', 'crowds', 'tiny unreadable details'],
      prompt: `An isometric arena in ${family.scene}: three open platforms hold input, a ${action.verb} mechanism, and proof, linked by ${family.geometry}. Their blank physical motif evokes ${visualMotif}. One red exception lane returns to a checkpoint; two operators show ownership. Premium Hapa strategy diorama: blackened steel, smoked glass, ${palette}; cool overhead light, saturated accents. 35-degree cutaway, lower-left to upper-right flow. Blank surfaces: no writing, letters, numbers, signage, screens, dashboards, logos, crowds, or tiny clutter.`,
      negativePrompt: commonNegative, aspectRatio: '16:9', dimensions: { width: 1152, height: 648 }, seed: visualSeed(technicalName, 'arena'),
    },
    {
      id: 'dao', title: 'Dao / Concept Geometry', intent: 'Express the invariant beneath any particular implementation.',
      technicalAnchor: technicalName, visualMotif, modelProfile: 'flux2-klein-hapa-v1', semanticBeats,
      aesthetic: 'abstract systems sculpture with technical restraint, Hapa NeonBlade causal geometry', geometry: `one exact topology derived from ${family.geometry}`,
      character: 'no character; scale comes from material and shadow', scene: 'an infinite obsidian field containing one causal structure', color: palette,
      styleMood: 'elemental, lucid, restrained, numinous', materials: 'smoked crystal, black ceramic, luminous conductive filaments',
      lighting: 'single grazing key light with precise colored edge emission',
      cameraComposition: 'orthographic square view, four large components, vast negative space',
      mustShow: ['input', 'constraint', 'transformation', 'proof', 'one learning return path'],
      avoid: [...commonAvoid, 'mandalas', 'cosmic portals', 'characters', 'tiny components'],
      prompt: `A causal sculpture on an infinite obsidian field: four large components for input, constraint, ${action.verb} transformation, and proof, joined by one learning return path. Its blank topology evokes ${visualMotif} through ${family.geometry}. Restrained Hapa NeonBlade systems art: smoked crystal, black ceramic, luminous filaments, ${palette}; one grazing light and precise colored edges. Orthographic square view, strong spacing, vast negative space. No typography, logos, characters, mandalas, portals, floating symbols, spheres, or tiny clutter.`,
      negativePrompt: commonNegative, aspectRatio: '1:1', dimensions: { width: 1024, height: 1024 }, seed: visualSeed(technicalName, 'dao'),
    },
  ];
};

export const forgeSkillCard = (bundle: SkillForgeSourceBundle, generatedAt = new Date().toISOString()): HapaSkillCard => {
  const cluster = bundle.cluster;
  const technicalName = compact(cluster.label, 'Unnamed technical skill', 180);
  const familyKey = compact(cluster.skill_family, 'general', 80).toLowerCase();
  const actionKey = compact(cluster.ask_action, 'practice', 80).toLowerCase();
  const family = FAMILY_THEMES[familyKey] || DEFAULT_FAMILY;
  const action = ACTION_THEMES[actionKey] || DEFAULT_ACTION;
  const relic = pick(family.relics, cluster.turn_skill_id || technicalName);
  const shortName = `The ${action.title} ${relic}`;
  const displayName = `${shortName} // ${technicalName}`;
  const clusterIdTail = compact(cluster.turn_skill_id, '', 180).split(':').filter(Boolean).pop() || '';
  const clusterToken = /^[a-zA-Z0-9_-]{8,80}$/.test(clusterIdTail)
    ? clusterIdTail
    : `${stableHash(cluster.turn_skill_id || technicalName)}${stableHash(`${technicalName}:${actionKey}`)}`;
  const cardId = `hapa-skill-cluster-card:${clusterToken}`;
  const examples = [...(bundle.examples || [])]
    .sort((left, right) => numberOrZero(left.example_rank) - numberOrZero(right.example_rank))
    .slice(0, 8);
  const askPattern = compact(cluster.ask_pattern, `Use ${technicalName} to turn an explicit need into an observable result.`);
  const responsePattern = compact(cluster.response_pattern, `Translate the request into a contract, execute it, verify the result, and preserve the learning.`);
  const compression = compact(cluster.bruce_lee_compression, compact(cluster.learning_notes, `Keep what makes ${technicalName} work; remove everything that does not survive proof.`));
  const sourceRefs: HapaSkillCard['provenance']['sourceRefs'] = [
    { type: 'turn_skill_cluster', id: cluster.turn_skill_id, label: technicalName },
    ...examples.flatMap((example) => [
      ...(example.turn_id ? [{ type: 'ai_turn', id: example.turn_id }] : []),
      ...(example.card_id ? [{ type: 'hapa_turn_card', id: example.card_id }] : []),
    ]),
  ];
  const directConnections = (bundle.links || []).slice(0, 16).map((link) => ({
    targetType: compact(link.target_type, 'unknown', 60),
    targetId: compact(link.target_id, '', 180),
    label: compact(link.target_label, '', 180) || undefined,
    relation: compact(link.relation_type, 'connected', 100),
  })).filter((link) => link.targetId);
  const fallbackConnections = [
    ...listOfStrings(cluster.connected_skill_ids).map((id) => ({ targetType: 'skill', targetId: id, relation: 'connected' })),
    ...listOfStrings(cluster.connected_node_skill_ids).map((id) => ({ targetType: 'node_skill', targetId: id, relation: 'implementation_route' })),
    ...listOfStrings(cluster.connected_agent_ids).map((id) => ({ targetType: 'agent', targetId: id, relation: 'agent_route' })),
  ];
  const rootSkillId = compact(cluster.source_skill_id, '', 180) || undefined;
  const rootSkillLabel = compact(cluster.source_skill_label, '', 180) || undefined;
  const sourceDigest = compact(bundle.sourceDigest, '', 160) || stableHash(JSON.stringify({
    id: cluster.turn_skill_id, updated: cluster.updated_at, label: technicalName, asks: cluster.ask_pattern,
  }));
  const writebackOwner = directConnections.find((connection) => connection.targetType === 'node_skill')?.targetId
    || listOfStrings(cluster.connected_node_skill_ids)[0]
    || 'hapa-dev-proto/skill-card-forge';

  return {
    schemaVersion: SKILL_CARD_SCHEMA,
    templateVersion: SKILL_FORGE_TEMPLATE_VERSION,
    id: cardId,
    cardType: 'skill-card',
    type: 'skill',
    status: 'generated-draft',
    technicalName,
    displayName,
    shortName,
    daoName: `Dao of ${toGerund(action.verb).replace(/^./, (letter) => letter.toUpperCase())} ${family.daoNoun}`,
    aliases: Array.from(new Set([technicalName, cluster.turn_skill_id, rootSkillId, rootSkillLabel].filter((value): value is string => Boolean(value)))),
    family: familyKey,
    action: actionKey,
    signal: getSignal(cluster),
    provenance: {
      sourceSystem: bundle.sourceSystem || 'hapa_second_brain',
      clusterId: cluster.turn_skill_id,
      rootSkillId,
      rootSkillLabel,
      clusterUpdatedAt: compact(cluster.updated_at, '', 80) || undefined,
      sourceRefreshedAt: compact(bundle.sourceRefreshedAt, '', 80) || undefined,
      sourceDigest,
      generatedAt,
      relation: 'turn_skill_example_synthesis',
      sourceRefs,
    },
    technicalRoot: {
      askPattern,
      responsePattern,
      learningNotes: compact(cluster.learning_notes, compression),
      compression,
      exampleProtocol: compact(cluster.example_protocol, `Study an exemplar, perform the pattern once, compare result to contract, then record the adjustment.`),
      agentNodeProtocol: compact(cluster.agent_node_protocol, `Route execution to the node that owns the implementation; preserve the cluster, turn, card, and run identifiers in writeback.`),
      implementation: {
        contract: `Implement ${technicalName}: given a context matching “${askPattern}”, ${action.verb} a result that can be checked against “${responsePattern}”.`,
        steps: [
          'Name the user-visible objective and the system boundary.',
          `Extract the smallest repeatable ${technicalName} pattern from the examples.`,
          'Map inputs, transformation, output, failure state, and evidence before choosing tools.',
          'Implement the thinnest end-to-end slice, then exercise one failure path.',
          'Write the result, test evidence, and new connection back to the owning node.',
        ],
        verification: ['A real input reaches a real output.', 'The invariant is observable.', 'At least one failure is recoverable.', 'A future agent can trace source → decision → artifact → result.'],
        writebackOwner,
      },
    },
    dao: {
      concept: compression,
      invariant: `Preserve the causal heart of ${technicalName}: explicit intent enters, a bounded transformation occurs, and evidence leaves.` ,
      principles: ['Truth before ornament.', 'Make state transitions visible.', 'Prefer a reversible checkpoint before an irreversible action.', 'Transfer the invariant, not the implementation costume.', 'Return learning to the system that owns the work.'],
      antiPatterns: ['Renaming a generic mechanic without preserving the technical root.', 'Treating recurrence score as mastery or quality.', 'Shipping an effect with no trigger, cost, counterplay, or proof.', 'Copying framework-specific nouns into an unknown framework.'],
      interpretationQuestions: ['What must remain true if every technology and genre changes?', 'What enters, what changes, and what leaves?', 'Who or what pays the cost?', 'How can another player or agent counter, test, or verify it?', 'Which framework-native hook owns each state transition?', 'Where does the learning write back?'],
    },
    mechanics: {
      verb: action.verb,
      trigger: `When ${action.trigger}.`,
      inputs: [askPattern, 'one representative example or test vector', 'the target framework contract and available verbs'],
      cost: 'Spend attention, time, or a named in-world resource to make the transformation explicit and testable.',
      stateTransition: `unresolved intent → bounded ${technicalName} action → observable result → evidence-backed learning`,
      effect: responsePattern,
      constraints: ['Keep the technical root addressable.', 'Expose assumptions before execution.', 'Do not claim success without an acceptance signal.', 'Preserve provenance through every port.'],
      counterplay: ['Withhold or corrupt an input.', 'Apply a conflicting constraint.', 'Challenge the acceptance signal.', 'Force transfer into a framework with different native verbs.'],
      failure: `The ${action.verb} action creates output, but the invariant, lineage, or verification cannot be shown.`,
      mastery: `The player can recognize, execute, diagnose, and port ${technicalName} while explaining what changed and what did not.`,
      telemetry: ['trigger observed', 'inputs selected', 'cost paid', 'state before/after', 'acceptance result', 'failure/recovery', 'source and output refs'],
      frameworkAdapters: [
        { framework: 'Deck-builder / Card battler', translation: 'Represent the trigger as play conditions, the cost as resources, and proof as a board-state predicate.', mechanic: `${shortName} converts a declared input card into a verified effect; unresolved lineage creates a temporary Debt card.`, proof: 'Replay log shows cost, source card, state delta, and counter window.' },
        { framework: 'Tactical RPG / Action RPG', translation: 'Bind the skill to an actor ability, targeting rule, cooldown or risk, and a world-state change.', mechanic: `The actor channels ${action.verb}; success creates a persistent, inspectable state rather than a cosmetic burst.`, proof: 'Combat or quest telemetry records target, constraint, effect, failure, and recovery.' },
        { framework: 'Strategy / Simulation', translation: 'Model the skill as a policy over resources, agents, queues, and measurable system state.', mechanic: `${family.daoNoun} becomes a repeatable operation whose throughput is limited by explicit validation and writeback capacity.`, proof: 'Before/after metrics and event lineage show the causal impact.' },
        { framework: 'Narrative / World simulation', translation: 'Express the invariant through character intent, consequence, knowledge, and changed relationships.', mechanic: `A choice can invoke ${technicalName} only when the character can name their intent and accept its consequence.`, proof: 'Story state records the choice, sacrificed alternative, consequence, and learned truth.' },
      ],
      unknownFrameworkProtocol: ['Read the framework contract: state model, player verbs, resources, timing, failure, persistence, and feedback.', 'State the Skill Card invariant without technical or genre-specific nouns.', 'Map trigger, inputs, cost, transform, output, counterplay, failure, and proof to native framework hooks.', 'Build the smallest playable or executable slice.', 'Test one success, one failure, one counter, and one recovery.', 'Record the mapping, evidence, and adaptations as a new framework binding; never overwrite the root skill.'],
    },
    gameRuns: buildGameRuns(technicalName, action, family),
    visualPrompts: buildVisualPrompts(technicalName, relic, family, action, askPattern, responsePattern),
    evidence: examples.map((example) => ({
      exampleId: compact(example.example_id, '', 180) || undefined,
      turnId: compact(example.turn_id, '', 180) || undefined,
      cardId: compact(example.card_id, '', 180) || undefined,
      threadId: compact(example.thread_id, '', 180) || undefined,
      platform: compact(example.platform, '', 80) || undefined,
      rank: numberOrZero(example.example_rank) || undefined,
      ask: compact(example.ask_signature || example.objective, 'Ask not captured.', 340),
      response: compact(example.response_signature || example.response_summary || example.reusable_insight, 'Response pattern not captured.', 420),
      use: compact(example.usage_note || example.bruce_lee_line, 'Use as a worked example and verification vector.', 280),
    })),
    connections: (directConnections.length ? directConnections : fallbackConnections).slice(0, 24),
    existingMedia: {
      imagePrompt: compact(cluster.image_prompt, '', 800) || undefined,
      videoPrompt: compact(cluster.video_prompt, '', 800) || undefined,
    },
  };
};

export const validateSkillCard = (card: HapaSkillCard) => {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (card.schemaVersion !== SKILL_CARD_SCHEMA) errors.push('Unsupported Skill Card schema.');
  if (!card.provenance.clusterId || !card.technicalName) errors.push('Technical cluster identity is missing.');
  if (!card.displayName.includes(card.technicalName)) errors.push('Stylized name does not retain the exact technical name.');
  if (card.visualPrompts.length !== 4) errors.push('A Skill Card requires exactly four visual prompts.');
  if (new Set(card.visualPrompts.map((prompt) => prompt.id)).size !== 4) errors.push('Visual prompt roles must be distinct.');
  if (card.visualPrompts.some((prompt) => prompt.technicalAnchor !== card.technicalName)) errors.push('Every visual prompt must retain the exact technical skill anchor.');
  if (card.visualPrompts.some((prompt) => !prompt.visualMotif?.trim())) errors.push('Every visual prompt must retain a text-safe physical motif.');
  if (card.visualPrompts.some((prompt) => prompt.modelProfile === 'flux2-klein-hapa-v1' && prompt.prompt.split(/\s+/).length > 100)) errors.push('Flux 2 Klein prompts must stay at or below 100 words.');
  if (card.visualPrompts.some((prompt) => !prompt.dimensions?.width || !prompt.dimensions?.height)) errors.push('Every visual prompt must declare generation dimensions.');
  if (card.gameRuns.length !== 4) errors.push('A Skill Card requires four learning/game runs.');
  if (card.mechanics.unknownFrameworkProtocol.length < 6) errors.push('Unknown-framework transfer protocol is incomplete.');
  if (card.evidence.length === 0) warnings.push('No representative examples are attached; review before publishing.');
  if (!card.provenance.rootSkillId) warnings.push('This turn-skill cluster is not attached to a root Skill inventory record.');
  return { valid: errors.length === 0, errors, warnings };
};

export const validateSkillForgeRun = (cards: HapaSkillCard[]) => {
  const validations = cards.map((card) => ({ card, result: validateSkillCard(card) }));
  return {
    valid: cards.length > 0 && validations.every((entry) => entry.result.valid),
    errors: cards.length ? validations.flatMap((entry) => entry.result.errors.map((error) => `${entry.card.technicalName}: ${error}`)) : ['The run contains no Skill Cards.'],
    warnings: validations.flatMap((entry) => entry.result.warnings.map((warning) => `${entry.card.technicalName}: ${warning}`)),
  };
};

export const makeSkillForgeRun = (bundles: SkillForgeSourceBundle[], examplesPerSkill = 4, now = new Date().toISOString()): SkillForgeRun => {
  const safeExamples = Math.max(1, Math.min(8, Math.round(examplesPerSkill || 4)));
  const normalized = bundles.map((bundle) => ({ ...bundle, examples: (bundle.examples || []).slice(0, safeExamples) }));
  const cards = normalized.map((bundle) => forgeSkillCard(bundle, now));
  const validation = validateSkillForgeRun(cards);
  const runId = `skill-forge-${now.replace(/[^0-9]/g, '').slice(0, 14)}-${stableHash(normalized.map((bundle) => bundle.cluster.turn_skill_id).join('|'))}`;
  return {
    schema: SKILL_FORGE_RUN_SCHEMA,
    runId,
    status: 'review',
    stage: 'REVIEW',
    progress: 1,
    createdAt: now,
    updatedAt: now,
    source: {
      system: normalized[0]?.sourceSystem || 'hapa_second_brain',
      clusterIds: normalized.map((bundle) => bundle.cluster.turn_skill_id),
      sourceRefreshedAt: normalized.map((bundle) => bundle.sourceRefreshedAt).find(Boolean),
    },
    options: { examplesPerSkill: safeExamples },
    cards,
    logs: [
      { at: now, stage: 'DISCOVERING', message: `Loaded ${normalized.length} immutable Skill cluster inflow${normalized.length === 1 ? '' : 's'}.` },
      { at: now, stage: 'DISTILLING', message: 'Preserved technical roots, exemplar evidence, lineage, and connections.' },
      { at: now, stage: 'MECHANIZING', message: 'Built universal mechanic kernels and four game-framework runs.' },
      { at: now, stage: 'TEACHING', message: 'Added implementation contracts, tests, Dao, and unknown-framework transfer scaffolds.' },
      { at: now, stage: 'VISUALIZING', message: 'Authored four role-specific visual prompts for every Skill Card.' },
      { at: now, stage: 'REVIEW', message: validation.valid ? 'Drafts passed structural validation and await human review.' : 'Drafts require correction before publishing.' },
    ],
    validation,
  };
};
