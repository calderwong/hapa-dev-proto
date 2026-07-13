import assert from 'node:assert/strict';
import test from 'node:test';
import { rebuildAtlasFromOverwind, syncAtlasFromOverwind } from '../electron/atlas-overwind.ts';

const envelope = (id, title, revision = 1) => ({ card_id: id, card_type: 'fixture', title, summary: '', identity: { origin_node: 'fixture' }, revision: { number: revision }, timestamps: { origin_created_at: '2026-07-11T00:00:00Z', origin_updated_at: '2026-07-11T00:00:00Z' }, content: { authoritative: { title } } });
const snapshotRow = (id, title, watermark) => ({ card_id: id, revision: 1, event_id: `event-${id}`, event_digest: `digest-${id}`, state: 'active', origin_node: 'fixture', card: envelope(id, title), watermark });

test('Atlas rebuilds from fixed Overwind snapshot then resumes cursor deltas', async () => {
  const store = {
    records: new Map(), cursor: 0, syncedAt: null,
    replaceOverwindCardProjection(records, watermark) { this.records = new Map(records.map((row) => [row.card_id, row])); this.cursor = watermark; this.syncedAt = new Date().toISOString(); return { indexed: records.length, watermark }; },
    getOverwindCardProjectionStatus() { return { count: this.records.size, cursor: this.cursor, truthState: this.cursor ? 'overwind-acknowledged' : 'local-stale', syncedAt: this.syncedAt, source: 'overwind-card-plane' }; },
    applyOverwindCardDelta(item) { const card = item.event?.payload?.card; if (card) this.records.set(item.card_id, { card_id: item.card_id, card, revision: item.event.revision.resulting }); this.cursor = item.cursor; },
  };
  const calls = [];
  let phase = 'rebuild';
  const fetchImpl = async (input, init = {}) => {
    const url = new URL(String(input)); calls.push({ path: url.pathname, search: url.search, method: init.method || 'GET' });
    if (url.pathname.endsWith('/register')) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    if (url.pathname.endsWith('/snapshot')) {
      const cursor = url.searchParams.get('cursor');
      return new Response(JSON.stringify(cursor ? { ok: true, watermark: 3, items: [snapshotRow('card-c', 'Gamma', 3)], complete: true, next_cursor: null } : { ok: true, watermark: 3, items: [snapshotRow('card-a', 'Alpha', 3), snapshotRow('card-b', 'Beta', 3)], complete: false, next_cursor: 'page-2' }), { status: 200 });
    }
    if (url.pathname.endsWith('/deltas')) {
      const after = Number(url.searchParams.get('after'));
      if (phase === 'rebuild' && after === 2) return new Response(JSON.stringify({ ok: true, head: 3, items: [{ cursor: 3, event_id: 'event-card-c', card_id: 'card-c', event_type: 'card.created', event: {} }], has_more: false }), { status: 200 });
      if (after === 3) return new Response(JSON.stringify({ ok: true, head: 4, items: [{ cursor: 4, event_id: 'event-card-a-v2', card_id: 'card-a', event_type: 'card.revised', event: { event_id: 'event-card-a-v2', event_type: 'card.revised', card_id: 'card-a', origin: { node: 'fixture' }, revision: { resulting: 2 }, digests: { event: 'digest-card-a-v2' }, payload: { card: envelope('card-a', 'Alpha v2', 2) } } }], has_more: false }), { status: 200 });
      return new Response(JSON.stringify({ ok: true, head: after, items: [], has_more: false }), { status: 200 });
    }
    if (url.pathname.endsWith('/ack')) return new Response(JSON.stringify({ ok: true }), { status: 200 });
    return new Response(JSON.stringify({ ok: false }), { status: 404 });
  };
  const options = { env: { HAPA_OVERWIND_URL: 'http://overwind.test', HAPA_OVERWIND_TOKEN: 'secret' }, fetchImpl };
  const rebuilt = await rebuildAtlasFromOverwind(store, options);
  assert.equal(rebuilt.records, 3); assert.equal(rebuilt.watermark, 3); assert.deepEqual(store.getOverwindCardProjectionStatus(), { count: 3, cursor: 3, truthState: 'overwind-acknowledged', syncedAt: store.getOverwindCardProjectionStatus().syncedAt, source: 'overwind-card-plane' });
  phase = 'delta';
  const synced = await syncAtlasFromOverwind(store, options);
  assert.equal(synced.applied, 1); assert.equal(synced.cursor, 4); assert.equal(synced.lag, 0);
  const alpha = store.records.get('card-a');
  assert.equal(alpha.card.title, 'Alpha v2'); assert.equal(alpha.revision, 2);
  assert.ok(calls.some((call) => call.path.endsWith('/snapshot') && call.search.includes('cursor=page-2')));
  assert.ok(calls.filter((call) => call.path.endsWith('/ack')).length >= 2);
});
