const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { AtlasStore } = require('../dist-electron/atlas-store.js');
const { rebuildAtlasFromOverwind, syncAtlasFromOverwind } = require('../dist-electron/atlas-overwind.js');

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hapa-atlas-overwind-live-'));
  const store = new AtlasStore(path.join(root, 'atlas.db'));
  await store.initialize();
  try {
    const rebuilt = await rebuildAtlasFromOverwind(store);
    const synced = await syncAtlasFromOverwind(store);
    const status = store.getOverwindCardProjectionStatus();
    const search = store.search({ kind: 'card', limit: 5, offset: 0 });
    const result = { ok: rebuilt.ok && synced.ok && status.count === rebuilt.records && status.cursor === rebuilt.watermark && synced.lag === 0, rebuilt, synced, status, searchSampleCount: search.items.length, databaseDisposition: 'temporary_deleted' };
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exitCode = result.ok ? 0 : 1;
  } finally {
    store.close(); fs.rmSync(root, { recursive: true, force: true });
  }
  setImmediate(() => process.exit(process.exitCode || 0));
})().catch((error) => { console.error(error); process.exitCode = 1; });
