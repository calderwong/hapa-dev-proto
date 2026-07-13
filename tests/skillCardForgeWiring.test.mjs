import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('Skill Forge is reachable through the workbench route and navigation', () => {
  const app = read('../src/App.tsx');
  const layout = read('../src/components/Layout.tsx');
  assert.match(app, /import SkillCardForge from '\.\/pages\/SkillCardForge'/);
  assert.match(app, /path="skill-card-forge" element={<SkillCardForge \/>}/);
  assert.match(layout, /path: '\/skill-card-forge', label: 'Skill Forge'/);
});

test('Electron initializes the isolated Skill Forge manager beside Hell Week', () => {
  const main = read('../electron/main.ts');
  assert.match(main, /import { initSkillCardForge } from '\.\/skill-card-forge'/);
  assert.ok(main.indexOf('initPipeline(win);') < main.indexOf('initSkillCardForge(win);'));
});

test('preload exposes namespaced calls and cleans up the progress listener', () => {
  const preload = read('../electron/preload.ts');
  for (const channel of [
    'skill-card-forge:get-snapshot',
    'skill-card-forge:list-clusters',
    'skill-card-forge:start',
    'skill-card-forge:list-runs',
    'skill-card-forge:import-artifacts',
    'skill-card-forge:get-run',
    'skill-card-forge:approve',
    'skill-card-forge:publish',
  ]) assert.match(preload, new RegExp(channel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(preload, /removeListener\('skill-card-forge:update', handler\)/);
});

test('source adapter is loopback-only, verifies Second Brain identity, and never calls refresh', () => {
  const manager = read('../electron/skill-card-forge.ts');
  const source = read('../electron/skill-card-forge-source.ts');
  assert.match(source, /world\.hapa\.second-brain/);
  assert.match(source, /Skill Forge only connects to a loopback Hapa Second Brain service/);
  assert.match(source, /\/api\/health/);
  assert.match(source, /\/api\/turn-skills/);
  assert.doesNotMatch(`${manager}\n${source}`, /turn-skills\/refresh/);
  assert.doesNotMatch(`${manager}\n${source}`, /method:\s*'POST'/);
  assert.doesNotMatch(`${manager}\n${source}`, /better-sqlite3|hapa_second_brain\.db/);
});

test('generated drafts remain local until review and explicit Card Library publication', () => {
  const manager = read('../electron/skill-card-forge.ts');
  const core = read('../electron/skill-card-forge-core.ts');
  assert.match(core, /status: 'generated-draft'/);
  assert.match(manager, /Every Skill Card must be explicitly reviewed before publishing/);
  assert.match(manager, /appendToCore\('card-library'/);
  assert.match(manager, /app\.getPath\('userData'\), 'skill-card-forge'/);
  assert.match(manager, /path\.join\(skillForgeRoot\(\), 'runs'\)/);
});
