import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DATA_MANAGEMENT_EXPORT_SCHEMA,
  buildDataManagementExportPayload,
  clearDataManagementBrowserStorage,
  createDataManagementExportFilename,
  getDataManagementSecretLikeReason,
} from '../src/utils/dataManagement.ts';

class MemoryStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }

  get length() {
    return this.map.size;
  }

  key(index) {
    return Array.from(this.map.keys())[index] || null;
  }

  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }

  removeItem(key) {
    this.map.delete(key);
  }

  has(key) {
    return this.map.has(key);
  }
}

test('Data Management export payload captures browser storage and explicit boundaries', () => {
  const localStorage = new MemoryStorage({
    'hapa-card-hand': '[{\"cardId\":\"card-1\"}]',
    openaiApiKey: 'sk-test',
  });
  const sessionStorage = new MemoryStorage({
    'hapa.nexus.viewMode.v1': 'focus',
  });

  const payload = buildDataManagementExportPayload(
    { localStorage, sessionStorage },
    { now: new Date('2026-06-04T12:00:00.000Z') },
  );

  assert.equal(payload.schema, DATA_MANAGEMENT_EXPORT_SCHEMA);
  assert.equal(payload.exportedAt, '2026-06-04T12:00:00.000Z');
  assert.equal(payload.totals.records, 3);
  assert.equal(payload.totals.secretLikeRecords, 1);
  assert.equal(payload.localStorage.find((record) => record.key === 'openaiApiKey').preservedOnDefaultClear, true);
  assert.match(payload.boundaries.excluded.join(' '), /SQLite/);
  assert.match(payload.boundaries.excluded.join(' '), /Hypercore/);
  assert.match(payload.boundaries.clearPolicy, /Secret-like keys are preserved/);
});

test('Data Management clear preserves secret-like keys by default', () => {
  const localStorage = new MemoryStorage({
    'hapa-card-hand': '[]',
    geminiKey: 'secret',
    authToken: 'token',
  });
  const sessionStorage = new MemoryStorage({
    transientMode: 'theatre',
  });

  const result = clearDataManagementBrowserStorage({ localStorage, sessionStorage });

  assert.equal(result.removedCount, 2);
  assert.equal(result.preservedCount, 2);
  assert.equal(localStorage.has('hapa-card-hand'), false);
  assert.equal(sessionStorage.has('transientMode'), false);
  assert.equal(localStorage.has('geminiKey'), true);
  assert.equal(localStorage.has('authToken'), true);
  assert.equal(result.preserved.some((item) => item.key === 'geminiKey'), true);
});

test('Data Management clear can include secret-like keys only when explicit', () => {
  const localStorage = new MemoryStorage({
    xaiApiKey: 'secret',
    plainKey: 'value',
  });

  const result = clearDataManagementBrowserStorage(
    { localStorage },
    { includeSecretLikeKeys: true },
  );

  assert.equal(result.removedCount, 2);
  assert.equal(result.preservedCount, 0);
  assert.equal(localStorage.has('xaiApiKey'), false);
  assert.equal(localStorage.has('plainKey'), false);
});

test('Data Management helpers classify secret-like keys and generate stable filenames', () => {
  assert.match(getDataManagementSecretLikeReason('openrouterToken'), /token|provider/i);
  assert.equal(getDataManagementSecretLikeReason('hapa-card-hand'), null);
  assert.equal(
    createDataManagementExportFilename(new Date('2026-06-04T01:02:03.004Z')),
    'hapa-dev-proto-browser-storage-export-2026-06-04T01-02-03-004Z.json',
  );
});
