import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(repoRoot, 'data', 'atlas-sync', 'hapa-palmier-pro-video-node.json');

test('Palmier Pro video bridge manifest exposes the Hapa collaboration contract', async () => {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  assert.equal(manifest.schema, 'hapa.dev_proto.bridge_node.v1');

  const node = manifest.nodes.find((entry) => entry.id === 'app-palmier-pro-video');
  assert.ok(node, 'expected Palmier bridge node');
  assert.equal(node.kind, 'workspace');
  assert.equal(node.category, 'Media');
  assert.equal(node.iconKey, 'hapa-video-desktop');
  assert.equal(node.protocol.standard, 'hapa.video.palmier_project_packet.v1');
  assert.equal(node.protocol.mcpLoopbackUrl, 'http://127.0.0.1:19789/mcp');
  assert.equal(node.board.projectId, 'hapa-app-palmier-pro-video-protocol');
  assert.ok(node.sourceFiles.includes('Sources/PalmierPro/Agent/Tools/ToolExecutor+Hapa.swift'));
  assert.ok(node.ecosystem.handoffNodes.includes('hapa-avatar-builder'));
  assert.ok(node.ecosystem.handoffNodes.includes('hapa-dev-proto'));
  assert.ok(node.ecosystem.handoffNodes.includes('hapa-overwatch-kanban'));
  assert.ok(node.links.some((link) => link.kind === 'board' && link.href.endsWith('hapa-palmier-pro-kanban-plan.md')));
});

test('Palmier Pro bridge points at the local workspace and board evidence', async () => {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const node = manifest.nodes.find((entry) => entry.id === 'app-palmier-pro-video');

  assert.equal(existsSync(node.repoPath), true, 'Palmier Pro clone should exist for Hapa AG');
  assert.equal(existsSync(node.protocol.documentPath), true, 'Palmier protocol standard should exist');
  assert.equal(existsSync(node.board.eventLogPath), true, 'Overwatch event log should exist');
  assert.equal(existsSync(node.board.planPath), true, 'Kanban plan output should exist');
});

test('Master Dashboard registry loads the Palmier bridge manifest', async () => {
  const mainSource = await readFile(path.join(repoRoot, 'electron', 'main.ts'), 'utf8');

  assert.match(mainSource, /getHapaMasterBridgeNodeDefinitions/);
  assert.match(mainSource, /hapa-palmier-pro-video-node\.json/);
  assert.match(mainSource, /definition\.kind === 'workspace'/);
});
