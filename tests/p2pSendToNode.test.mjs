import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const sourcePath = path.resolve('src/utils/p2pSendToNode.ts');
const source = await fs.readFile(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, fileName: sourcePath }).outputText;
const module = { exports: {} };
new Function('require', 'module', 'exports', compiled)(require, module, module.exports);
const { buildP2PSendDestinations, buildP2PSendPreflight, summarizeP2PTransferJob } = module.exports;

test('destination model permits only trusted compatible connected nodes and shows recent result', () => {
  const stats = {
    connectivity: { profile: 'lan-only' },
    nodeDirectory: { localNode: { nodeId: 'self' }, nodes: [
      { nodeId: 'self', displayName: 'Self', trust: 'self' },
      { nodeId: 'good', displayName: 'Good', trust: 'trusted', availability: 'online', compatibility: 'compatible', advertisedLibraries: [{}] },
      { nodeId: 'unknown', displayName: 'Unknown', trust: 'unknown', availability: 'online' },
      { nodeId: 'old', displayName: 'Old', trust: 'trusted', availability: 'incompatible', compatibility: 'incompatible' },
    ] },
    peerList: [{ nodeId: 'good' }, { nodeId: 'unknown' }, { nodeId: 'old' }],
  };
  const destinations = buildP2PSendDestinations(stats, [{ direction: 'outbound', status: 'complete', updatedAt: '2026-01-01', manifest: { recipientNodeId: 'good' } }]);
  assert.deepEqual(destinations.map((item) => [item.nodeId, item.sendable]), [['good', true], ['old', false], ['unknown', false]]);
  assert.equal(destinations[0].recentResult, 'complete');
  assert.equal(destinations[1].reason, 'Protocol is incompatible');
});

test('preflight reports item/core shape, nested sets, and missing-key gates', () => {
  const ready = buildP2PSendPreflight({ items: [
    { type: 'set', coreName: 'set-a' }, { type: 'card', coreName: 'card-a' }, { type: 'library', coreName: 'card-library' },
  ], summary: { missingKeys: [] } }, { setIds: ['set-a'], includeSetMembers: true });
  assert.equal(ready.itemCount, 3);
  assert.equal(ready.coreCount, 3);
  assert.equal(ready.includesNestedMembers, true);
  assert.equal(ready.canSend, true);
  assert.equal(buildP2PSendPreflight({ items: [{}], summary: { missingKeys: [{}] } }, {}).canSend, false);
});

test('job summary separates acknowledged success, partial failures, and terminal state', () => {
  const summary = summarizeP2PTransferJob({ status: 'partial', manifest: { items: [{}, {}, {}] }, receipts: [
    { status: 'accepted' }, { status: 'duplicate' }, { status: 'quarantined' },
  ] });
  assert.deepEqual(summary, { status: 'partial', requested: 3, acknowledged: 3, accepted: 2, failed: 1, terminal: true });
});

test('Card Library, Nexus, and P2P Manager expose the shared typed send workflow', async () => {
  const [dialog, cardLibrary, nexus, p2p, main] = await Promise.all([
    fs.readFile('src/components/p2p/SendToNodeDialog.tsx', 'utf8'),
    fs.readFile('src/pages/CardLibrary.tsx', 'utf8'),
    fs.readFile('src/pages/Nexus.tsx', 'utf8'),
    fs.readFile('src/pages/P2P.tsx', 'utf8'),
    fs.readFile('electron/main.ts', 'utf8'),
  ]);
  assert.match(dialog, /p2pSendSelectionToNode/);
  assert.match(dialog, /p2pRetryTransferJob/);
  assert.match(dialog, /p2pCancelTransferJob/);
  assert.match(dialog, /onP2PEvent/);
  assert.doesNotMatch(dialog, /readFileAsBase64|privateKey|storagePath/);
  assert.match(cardLibrary, /data-p2p-send-card/);
  assert.match(nexus, /data-p2p-send-focused-card/);
  assert.match(p2p, /data-p2p-send-selection/);
  assert.match(main, /app\.on\('before-quit'/);
  assert.match(main, /Promise\.allSettled\(\[\s*shutdownP2P\(\)/);
});
