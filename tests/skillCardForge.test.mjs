import assert from 'node:assert/strict';
import test from 'node:test';

import {
  forgeSkillCard,
  makeSkillForgeRun,
  validateSkillCard,
} from '../electron/skill-card-forge-core.ts';

const cluster = {
  turn_skill_id: 'turn_skill:704a3b9969be24fc',
  source_skill_id: 'skill:6c53f8440aaf1249',
  source_skill_label: 'Schema and Data Modeling',
  label: 'Build: Schema / Data Modeling',
  skill_family: 'knowledge_architecture',
  ask_action: 'build',
  ask_pattern: 'Turn a changing domain into an explicit, queryable schema.',
  response_pattern: 'Define stable identity, typed relations, migrations, and verification queries.',
  learning_notes: 'Model the invariant first, then add projections for each consumer.',
  bruce_lee_compression: 'A schema is a promise about identity, relation, and change.',
  example_protocol: 'Extract nouns, verbs, constraints, and lifecycle; test with real queries.',
  agent_node_protocol: 'Write schema truth to the owning node and publish read contracts to consumers.',
  connected_skill_ids: ['skill:query-design'],
  connected_node_skill_ids: ['hapa-second-brain:schema'],
  connected_agent_ids: ['agent:archivist'],
  platform_mix: [{ platform: 'codex', turns: 12 }, { platform: 'chatgpt', turns: 8 }, { platform: 'gemini', turns: 4 }],
  turn_count: 24,
  card_count: 24,
  example_count: 9,
  repeated_ask_count: 7,
  updated_at: '2026-07-10T22:32:53+00:00',
};

const examples = [
  {
    example_id: 'example:one',
    turn_skill_id: cluster.turn_skill_id,
    turn_id: 'ai_turn:one',
    card_id: 'hapa_turn_card:one',
    thread_id: 'thread:one',
    platform: 'codex',
    example_rank: 1,
    ask_signature: 'Design the storage model.',
    response_signature: 'A stable schema plus migration and acceptance queries.',
    usage_note: 'Use when a domain has multiple readers and changing writes.',
  },
];

const bundle = {
  cluster,
  examples,
  links: [{ turn_skill_id: cluster.turn_skill_id, target_type: 'node_skill', target_id: 'hapa-second-brain:schema', relation_type: 'implementation_route' }],
  sourceSystem: 'hapa_second_brain',
  sourceRefreshedAt: cluster.updated_at,
  sourceDigest: 'sha256:fixture',
};

test('Skill Forge keeps stable technical identity underneath the stylized Hapa name', () => {
  const first = forgeSkillCard(bundle, '2026-07-10T23:00:00.000Z');
  const second = forgeSkillCard(bundle, '2026-07-11T01:00:00.000Z');
  assert.equal(first.id, second.id);
  assert.equal(first.id, 'hapa-skill-cluster-card:704a3b9969be24fc');
  assert.equal(first.displayName, second.displayName);
  assert.match(first.displayName, /\/\/ Build: Schema \/ Data Modeling$/);
  assert.equal(first.technicalName, cluster.label);
  assert.equal(first.provenance.clusterId, cluster.turn_skill_id);
  assert.equal(first.provenance.rootSkillId, cluster.source_skill_id);
  assert.ok(first.aliases.includes(cluster.turn_skill_id));
});

test('Skill Card provides a portable mechanic, implementation lesson, Dao, and four game runs', () => {
  const card = forgeSkillCard(bundle, '2026-07-10T23:00:00.000Z');
  assert.match(card.technicalRoot.implementation.contract, /Schema \/ Data Modeling/);
  assert.ok(card.technicalRoot.implementation.steps.length >= 5);
  assert.ok(card.technicalRoot.implementation.verification.length >= 4);
  assert.ok(card.dao.interpretationQuestions.length >= 6);
  assert.ok(card.mechanics.frameworkAdapters.length >= 4);
  assert.ok(card.mechanics.unknownFrameworkProtocol.length >= 6);
  assert.deepEqual(card.gameRuns.map((run) => run.id), ['calibration', 'pressure', 'transfer', 'integration']);
  assert.ok(card.gameRuns.every((run) => run.evidenceWriteback.length > 0));
});

test('Skill Card creates exactly four role-specific visual prompts with complete art direction', () => {
  const card = forgeSkillCard(bundle, '2026-07-10T23:00:00.000Z');
  assert.deepEqual(card.visualPrompts.map((prompt) => prompt.id), ['relic', 'practitioner', 'arena', 'dao']);
  for (const prompt of card.visualPrompts) {
    assert.equal(prompt.technicalAnchor, 'Build: Schema / Data Modeling');
    assert.equal(prompt.visualMotif, 'forged schema and data modeling');
    assert.equal(prompt.modelProfile, 'flux2-klein-hapa-v1');
    assert.ok(prompt.prompt.split(/\s+/).length <= 100);
    assert.ok(prompt.semanticBeats.input);
    assert.ok(prompt.semanticBeats.action);
    assert.ok(prompt.semanticBeats.proof);
    assert.ok(prompt.semanticBeats.costOrFailure);
    assert.ok(prompt.aesthetic);
    assert.ok(prompt.geometry);
    assert.ok(prompt.character);
    assert.ok(prompt.scene);
    assert.ok(prompt.color);
    assert.ok(prompt.materials);
    assert.ok(prompt.lighting);
    assert.ok(prompt.cameraComposition);
    assert.ok(prompt.mustShow.length >= 4);
    assert.ok(prompt.avoid.length >= 4);
    assert.ok(prompt.negativePrompt);
    assert.ok(prompt.aspectRatio);
    assert.ok(prompt.dimensions.width > 0);
    assert.ok(prompt.dimensions.height > 0);
    assert.ok(Number.isInteger(prompt.seed));
  }
  assert.equal(validateSkillCard(card).valid, true);
});

test('technical motifs prevent same-family Skill cards from collapsing into repeated prompt text', () => {
  const siblingBundle = {
    ...bundle,
    cluster: {
      ...cluster,
      turn_skill_id: 'turn_skill:sibling',
      label: 'Build: API Contract / Payload Design',
    },
  };
  const actionBundle = {
    ...bundle,
    cluster: {
      ...cluster,
      turn_skill_id: 'turn_skill:action-variant',
      label: 'Debug: Schema / Data Modeling',
      ask_action: 'debug',
    },
  };
  const cards = [bundle, siblingBundle, actionBundle].map((source) => forgeSkillCard(source, '2026-07-10T23:00:00.000Z'));
  assert.equal(new Set(cards.map((card) => card.visualPrompts[0].visualMotif)).size, 3);
  for (const role of ['relic', 'practitioner', 'arena', 'dao']) {
    assert.equal(new Set(cards.map((card) => card.visualPrompts.find((prompt) => prompt.id === role).prompt)).size, 3);
  }
});

test('Skill Forge run retains exemplar lineage and requires review before publication', () => {
  const run = makeSkillForgeRun([bundle], 4, '2026-07-10T23:00:00.000Z');
  assert.equal(run.status, 'review');
  assert.equal(run.stage, 'REVIEW');
  assert.equal(run.validation.valid, true);
  assert.equal(run.cards[0].status, 'generated-draft');
  assert.equal(run.cards[0].evidence[0].turnId, 'ai_turn:one');
  assert.ok(run.cards[0].provenance.sourceRefs.some((ref) => ref.id === 'hapa_turn_card:one'));
  assert.match(run.logs.map((entry) => entry.message).join(' '), /four role-specific visual prompts/i);
});

test('validation rejects a visual projection that loses the exact technical anchor', () => {
  const card = forgeSkillCard(bundle, '2026-07-10T23:00:00.000Z');
  card.visualPrompts[0] = { ...card.visualPrompts[0], technicalAnchor: 'A pretty but untraceable relic.' };
  const result = validateSkillCard(card);
  assert.equal(result.valid, false);
  assert.match(result.errors.join(' '), /exact technical skill/i);
});
