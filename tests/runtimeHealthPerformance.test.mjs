import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');

test('second-instance handling focuses the supervised app instead of orphaning a relaunch', () => {
  const main = read('../electron/main.ts');
  const start = main.indexOf("app.on('second-instance'");
  const handler = main.slice(start, main.indexOf('registerCardLibraryIndexRebuildHandler', start));
  assert.match(handler, /win\.focus\(\)/);
  assert.doesNotMatch(handler, /app\.relaunch|app\.quit/);
});

test('detached stdio is guarded without recursively logging to the failed stream', () => {
  const main = read('../electron/main.ts');
  assert.match(main, /process\.stdout\?\.on\('error', handleProcessStreamError\)/);
  assert.match(main, /process\.stderr\?\.on\('error', handleProcessStreamError\)/);
  assert.match(main, /hapa-main-process-errors\.ndjson/);
  const fatalHandler = main.slice(main.indexOf("process.on('uncaughtException'"), main.indexOf('const GEMINI_REQUEST_LOG_KEY'));
  assert.doesNotMatch(fatalHandler, /console\.error/);
});

test('expensive Atlas Overwind startup sync is explicit opt-in and interrupted work is downgraded', () => {
  const main = read('../electron/main.ts');
  assert.match(main, /process\.env\.HAPA_STARTUP_ATLAS_OVERWIND_SYNC === '1'/);
  assert.match(main, /recoverInterruptedOverwindCardProjectionRebuild\(\)/);
  assert.doesNotMatch(main, /HAPA_STARTUP_ATLAS_OVERWIND_SYNC !== '0'/);
});

test('runtime status distinguishes Telemetry Node from the embedded Overcard host', () => {
  const main = read('../electron/main.ts');
  const preload = read('../electron/preload.ts');
  const renderer = read('../src/main.tsx');
  const status = read('../src/components/SystemStatusBar.tsx');
  assert.match(main, /id: 'hapa-telemetry-node'/);
  assert.match(main, /id: 'hapa-overcard'/);
  assert.match(main, /ensureLocalOvercardHost/);
  assert.match(preload, /hapa-master:node-status/);
  assert.match(renderer, /<SystemStatusBar \/>/);
  assert.match(status, /Telemetry Node offline/);
  assert.match(status, /Overcard host offline/);
  assert.doesNotMatch(renderer, /OvercardTelemetryBadge/);
});
