import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  importSkillForgeArtifacts,
  readSkillForgeMediaIndex,
} from '../electron/skill-card-forge-media.ts';

const roles = ['relic', 'practitioner', 'arena', 'dao'];

const fixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-skill-forge-media-'));
  const outputs = path.join(root, 'outputs');
  fs.mkdirSync(outputs, { recursive: true });
  const bytes = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(1, 16);
  bytes.writeUInt32BE(1, 20);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const cardId = 'hapa-skill-cluster-card:fixture';
  const sourceDigest = 'sha256:fixture';
  const runId = 'skill-forge-fixture';
  const paths = roles.map((role) => {
    const target = path.join(outputs, `${role}.png`);
    fs.writeFileSync(target, bytes);
    return target;
  });
  const run = {
    schema: 'hapa.skill-card-forge.run.v1', runId, status: 'review', stage: 'REVIEW', progress: 1,
    createdAt: '2026-07-11T00:00:00Z', updatedAt: '2026-07-11T00:00:00Z', logs: [],
    validation: { valid: true, errors: [], warnings: [] },
    cards: [{
      id: cardId,
      provenance: { sourceDigest },
      visualPrompts: roles.map((id) => ({ id, title: id, prompt: `Prompt ${id}` })),
    }],
  };
  const manifest = {
    schema: 'hapa.skill-card-forge.media-run.v2', runId, execution: { status: 'complete' }, summary: { remaining: 0 },
    records: roles.map((variationId, index) => ({
      cardId, clusterId: 'turn_skill:fixture', variationId, roleTitle: variationId, status: 'succeeded',
      batchNumber: 1, sourceDigest, jobKey: `job-${index}`, prompt: `Prompt ${variationId}`,
      promptSha256: `prompt-${index}`, promptOrigin: 'fixture', requestFingerprint: `request-${index}`,
      generator: { taskId: `task-${index}`, assetId: `asset-${index}` },
      output: { path: paths[index], mimeType: 'image/png', bytes: bytes.length, sha256, width: 1, height: 1 },
    })),
  };
  const runPath = path.join(root, 'run.json');
  const manifestPath = path.join(root, 'manifest.json');
  fs.writeFileSync(runPath, JSON.stringify(run));
  fs.writeFileSync(manifestPath, JSON.stringify(manifest));
  return { root, runPath, manifestPath, skillForgeRoot: path.join(root, 'user-data', 'skill-card-forge'), manifest };
};

test('completed Skill Forge run imports as review-only cards with a verified lean media index', async (t) => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  const result = await importSkillForgeArtifacts(data);
  assert.equal(result.run.status, 'review');
  assert.equal(result.media.summary.cards, 1);
  assert.equal(result.media.summary.complete, 4);
  assert.equal(result.media.assets.length, 4);
  assert.ok(result.media.assets.every((asset) => asset.fileUrl.startsWith('file://')));
  assert.ok(result.media.assets.every((asset) => asset.width === 1 && asset.height === 1));
  assert.equal(readSkillForgeMediaIndex(data.skillForgeRoot, result.run.runId)?.summary.complete, 4);
  assert.ok(fs.existsSync(result.runPath));
  assert.ok(fs.existsSync(result.mediaIndexPath));
});

test('media import rejects broken card lineage before writing user data', async (t) => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  data.manifest.records[0].sourceDigest = 'sha256:wrong';
  fs.writeFileSync(data.manifestPath, JSON.stringify(data.manifest));
  await assert.rejects(() => importSkillForgeArtifacts(data), /source digest/i);
  assert.equal(fs.existsSync(data.skillForgeRoot), false);
});

test('media import rejects file hash mismatches', async (t) => {
  const data = fixture();
  t.after(() => fs.rmSync(data.root, { recursive: true, force: true }));
  data.manifest.records[0].output.sha256 = '0'.repeat(64);
  fs.writeFileSync(data.manifestPath, JSON.stringify(data.manifest));
  await assert.rejects(() => importSkillForgeArtifacts(data), /SHA-256 mismatch/i);
});
