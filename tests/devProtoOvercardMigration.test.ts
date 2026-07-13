import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { planLegacyMigration } from '@hapa/overcard/core';
import { createDevProtoLegacyAdapter, readDevProtoLegacyBundle } from '../src/overcard/devProtoMigration.tsx';

class StorageFixture {
  private values: Record<string, string>;
  constructor(values: Record<string, string>) { this.values = values; }
  getItem(key: string) { return this.values[key] ?? null; }
}
const at = '2026-07-10T00:00:00.000Z';
const author = { schema: 'hapa.entity-ref.v2' as const, sourceSystem: 'hapa-dev-proto', entityType: 'avatar' as const, entityId: 'local-operator', availability: 'available' as const };
const checksum = async (value: unknown) => JSON.stringify(value);

test('legacy Hand, overlay, menu slots, and highest-revision Formation survive canonical conversion', async () => {
  const storage = new StorageFixture({
    'hapa-card-hand': JSON.stringify([{ cardId: 'card-red', name: 'Red Card' }]),
    'hapa.overlayCards.v1': JSON.stringify({ items: [{ id: 'floating-red', type: 'HAND_CARD', data: { cardId: 'card-red', name: 'Red Card' }, tx: 42, ty: 84 }], zOffsets: { 'floating-red': 7 }, poses: {}, overlayLayout: { mode: 'fan' }, hudDock: { side: 'left' } }),
    'hapa.menuStacks.v1': JSON.stringify({ '/hell-week': [{ id: 'red-avatar', kind: 'avatar', name: 'Red' }] }),
    'hapa.formation-control-plane.v1': JSON.stringify({ schema: 'hapa.formation-control-plane.v1', handDeck: { collections: {} }, formations: { squad: { schema: 'hapa.formation.v1', id: 'squad', name: 'Squad', revision: 1, members: [{ entity: { schema: 'hapa.entity-ref.v1', kind: 'avatar', id: 'red-avatar', availability: 'available' }, pose: { x: 1, y: 2, z: 3 } }] } } }),
  });
  const electron = { schema: 'hapa.formation-control-plane.v1', handDeck: { collections: {} }, formations: { squad: { schema: 'hapa.formation.v1', id: 'squad', name: 'Squad new', revision: 2, members: [{ entity: { schema: 'hapa.entity-ref.v1', kind: 'avatar', id: 'red-avatar', availability: 'available' }, pose: { x: 9, y: 8, z: 7 } }] } } };
  const bundle = readDevProtoLegacyBundle(storage as never, electron);
  const source = { id: 'bundle', location: 'fixture', schema: bundle.schema, value: bundle as never };
  const input = { migrationId: 'devproto', version: 1, sources: [source], adapters: [createDevProtoLegacyAdapter(author, at)], checksum };
  const first = await planLegacyMigration(input);
  const second = await planLegacyMigration(input);
  assert.deepEqual(first, second);
  assert.equal(first.review.length, 0);
  const collection = first.writes.find((write) => write.kind === 'collection-ledger')!.value as any;
  const placement = first.writes.find((write) => write.kind === 'placement-ledger')!.value as any;
  const formation = first.writes.find((write) => write.kind === 'formation')!.value as any;
  assert.equal(collection.collections['operator:local-operator:personal-hand'].members[0].entityId, 'card-red');
  assert.equal(placement.placements['legacy-overlay:floating-red'].destination.pose.x, 42);
  assert.equal(Object.values(placement.attachments)[0].host.hostId, '/hell-week');
  assert.equal(formation.revision, 2);
  assert.equal(formation.members[0].pose.x, 9);
  assert.deepEqual((bundle['hapa.overlayCards.v1'] as any).overlayLayout, { mode: 'fan' });
});

test('existing divergent canonical state creates review instead of overwrite', async () => {
  const bundle = readDevProtoLegacyBundle(new StorageFixture({ 'hapa-card-hand': '[]' }) as never);
  const plan = await planLegacyMigration({ migrationId: 'devproto', version: 1, sources: [{ id: 'bundle', location: 'fixture', schema: bundle.schema, value: bundle as never }], adapters: [createDevProtoLegacyAdapter(author, at)], checksum, existing: { 'collection-ledger:canonical': { kind: 'collection-ledger', id: 'canonical', value: { different: true } } } });
  assert.equal(plan.review.some((item) => item.reason === 'target_conflict'), true);
  assert.equal(plan.writes.some((item) => item.key === 'collection-ledger:canonical'), false);
});

test('personal Hand bridge is canonical-first and writes local mutations through the shared store', async () => {
  const source = await readFile(new URL('../src/contexts/HandContext.tsx', import.meta.url), 'utf8');
  assert.match(source, /useOvercardSnapshot/);
  assert.match(source, /Canonical state wins on load\/import/);
  assert.match(source, /if \(!canonical \|\| localMutationRef\.current\) return/);
  assert.match(source, /overcardStore\.dispatch\('state\.upsert'/);
  assert.match(source, /legacy key remains a rollback mirror for one release/);
});
