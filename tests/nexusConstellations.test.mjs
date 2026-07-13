import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createSavedConstellation,
  createSavedConstellationExport,
  deleteSavedConstellation,
  isNexusCameraPose,
  NEXUS_SAVED_CONSTELLATION_CARD_LIMIT,
  NEXUS_SAVED_CONSTELLATION_EXPORT_SCHEMA,
  NEXUS_SAVED_CONSTELLATION_LIMIT,
  NEXUS_SAVED_CONSTELLATIONS_KEY,
  parseSavedConstellationImport,
  readSavedConstellations,
  renameSavedConstellation,
  sanitizeSavedConstellation,
  upsertSavedConstellation,
  writeSavedConstellations,
} from '../src/components/Card3DViewer/nexusConstellations.ts';

class MemoryStorage {
  constructor(seed = {}) {
    this.values = new Map(Object.entries(seed));
  }

  getItem(key) {
    return this.values.has(key) ? this.values.get(key) : null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }
}

test('Nexus saved constellations build a named camera bookmark contract', () => {
  const cardIds = Array.from({ length: NEXUS_SAVED_CONSTELLATION_CARD_LIMIT + 4 }, (_, index) => `card-${index}`);
  const item = createSavedConstellation({
    activeModeLabel: 'CONSTELLATION',
    name: 'Named Genesis Loop',
    focusedCardId: 'card-1',
    focusedCardName: 'Long Focused Card Name For The Map',
    cardIds,
    pinnedNodeIds: ['card-1', 'card-2', 'card-1'],
    viewMode: 'constellation',
    scopeMode: 'local',
    activeLayers: ['lineage', 'generated', 'generated'],
    showComponents: true,
    cameraPose: {
      target: [1, 2, 3],
      position: [4, 5, 6],
    },
    cameraPreset: 'focus',
    notes: 'Loop handoff notes',
    now: '2026-06-04T00:00:00.000Z',
  });

  assert.match(item.id, /^constellation-card-1-constellation-local-/);
  assert.equal(item.name, 'Named Genesis Loop');
  assert.equal(item.focusedCardId, 'card-1');
  assert.equal(item.cardIds.length, NEXUS_SAVED_CONSTELLATION_CARD_LIMIT);
  assert.deepEqual(item.pinnedNodeIds, ['card-1', 'card-2']);
  assert.deepEqual(item.activeLayers, ['lineage', 'generated']);
  assert.equal(item.showComponents, true);
  assert.deepEqual(item.cameraPose, { target: [1, 2, 3], position: [4, 5, 6] });
  assert.equal(item.cameraPreset, 'focus');
  assert.equal(item.notes, 'Loop handoff notes');
});

test('Nexus saved constellations sanitize malformed storage data', () => {
  assert.equal(isNexusCameraPose({ target: [1, 2, 3], position: [4, 5, 6] }), true);
  assert.equal(isNexusCameraPose({ target: [1, 2, Number.NaN], position: [4, 5, 6] }), false);

  const sanitized = sanitizeSavedConstellation({
    id: 'map-1',
    name: 'Map',
    cardIds: ['a', 'a', '', 'b'],
    viewMode: 'unknown',
    scopeMode: 'maybe',
    cameraPose: { target: [0, 0, 0], position: [0, 0, 8] },
    createdAt: '2026-06-04T00:00:00.000Z',
  });

  assert.equal(sanitized?.viewMode, 'constellation');
  assert.equal(sanitized?.scopeMode, 'local');
  assert.deepEqual(sanitized?.cardIds, ['a', 'b']);
  assert.deepEqual(sanitized?.cameraPose, { target: [0, 0, 0], position: [0, 0, 8] });
});

test('Nexus saved constellations read, write, and cap persisted maps', () => {
  const storage = new MemoryStorage();
  const maps = Array.from({ length: NEXUS_SAVED_CONSTELLATION_LIMIT + 3 }, (_, index) => createSavedConstellation({
    activeModeLabel: 'MAP',
    focusedCardId: `card-${index}`,
    cardIds: [`card-${index}`],
    viewMode: 'focus',
    scopeMode: 'local',
    now: `2026-06-04T00:00:${String(index).padStart(2, '0')}.000Z`,
  }));

  assert.equal(writeSavedConstellations(maps, storage), true);
  const raw = JSON.parse(storage.getItem(NEXUS_SAVED_CONSTELLATIONS_KEY));
  assert.equal(raw.length, NEXUS_SAVED_CONSTELLATION_LIMIT);

  const read = readSavedConstellations(storage);
  assert.equal(read.length, NEXUS_SAVED_CONSTELLATION_LIMIT);
  assert.equal(read[0].focusedCardId, 'card-0');

  const replacement = { ...read[1], name: 'Replacement', updatedAt: '2026-06-04T01:00:00.000Z' };
  const upserted = upsertSavedConstellation(read, replacement);
  assert.equal(upserted.length, NEXUS_SAVED_CONSTELLATION_LIMIT);
  assert.equal(upserted[0].name, 'Replacement');
  assert.equal(upserted.filter((item) => item.id === replacement.id).length, 1);
});

test('Nexus saved constellations rename, delete, export, and import JSON', () => {
  const original = createSavedConstellation({
    activeModeLabel: 'MAP',
    focusedCardId: 'card-export',
    cardIds: ['card-export'],
    viewMode: 'lineage',
    scopeMode: 'local',
    activeLayers: ['lineage', 'generated'],
    notes: 'Original note',
    now: '2026-06-04T00:00:00.000Z',
  });

  const renamed = renameSavedConstellation([original], original.id, 'Renamed Map', 'Updated note', '2026-06-04T02:00:00.000Z');
  assert.equal(renamed[0].name, 'Renamed Map');
  assert.equal(renamed[0].notes, 'Updated note');
  assert.equal(renamed[0].updatedAt, '2026-06-04T02:00:00.000Z');

  const exported = createSavedConstellationExport(renamed, '2026-06-04T03:00:00.000Z');
  assert.equal(exported.schema, NEXUS_SAVED_CONSTELLATION_EXPORT_SCHEMA);
  assert.equal(exported.exportedAt, '2026-06-04T03:00:00.000Z');
  assert.equal(exported.constellations.length, 1);

  const importedFromEnvelope = parseSavedConstellationImport(JSON.stringify(exported));
  assert.equal(importedFromEnvelope.length, 1);
  assert.equal(importedFromEnvelope[0].name, 'Renamed Map');
  assert.deepEqual(importedFromEnvelope[0].activeLayers, ['lineage', 'generated']);

  const importedFromBareArray = parseSavedConstellationImport(JSON.stringify(renamed));
  assert.equal(importedFromBareArray.length, 1);

  const deleted = deleteSavedConstellation(renamed, original.id);
  assert.equal(deleted.length, 0);
});
