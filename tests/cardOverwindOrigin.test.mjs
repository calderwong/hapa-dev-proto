import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DevProtoOverwindOrigin } from '../electron/card-overwind-origin.ts';

test('Dev Proto and Atlas spool canonical Card events and converge after offline restart', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dev-proto-overwind-'));
  const db = path.join(root, 'origin.sqlite3');
  const base = {
    masterCardId: 'mc-20aed1d511198d8b', stableKey: 'avatar-builder:avatar-26',
    stableKeyDigest: 'sha256:stable-key-fixture', cardId: 'dev-card-26', title: 'Atlas Card',
    productionLineage: { runId: 'run-26', promptId: 'prompt-26' }, createdAt: '2026-07-11T00:00:00Z',
  };
  const adapter = new DevProtoOverwindOrigin(db);
  const create = adapter.capture(base, { coreName:'card-library', coreLength:1, sourceKind:'hypercore' });
  const revise = adapter.capture({ ...base, title:'Atlas Card Revised', updatedAt:'2026-07-11T00:01:00Z' },
    { coreName:'card-library', coreLength:2, sourceKind:'hypercore' });
  const comment = adapter.capture({ ...base, updatedAt:'2026-07-11T00:02:00Z' }, { coreName:'card-library', coreLength:3,
    eventType:'card.comment.appended', payload:{ comment_id:'comment-26', body:'append only', reply_to_comment_id:null } });
  const target = 'hapa-card:v1:aGFwYS1kZXYtcHJvdG8:dGFyZ2V0';
  const relationship = adapter.capture({ ...base, updatedAt:'2026-07-11T00:03:00Z' }, { coreName:'card-library', coreLength:4,
    eventType:'card.relationship.appended', payload:{ relationship_id:'rel-26', relationship_type:'parent_of', operation:'add',
      source_card_id:create.event.card_id, target_card_id:target } });
  const tombstone = adapter.capture({ ...base, deleted:true, updatedAt:'2026-07-11T00:04:00Z' },
    { coreName:'card-library', coreLength:5, eventType:'card.tombstoned', payload:{ reason:'fixture' } });
  const atlas = adapter.capture({ id:'atlas-embedded-1', name:'Embedded Atlas Record', kind:'card', metadata:{ source:'atlas' } },
    { sourceKind:'atlas', coreLength:6 });
  assert.deepEqual([create,revise,comment,relationship,tombstone,atlas].map((x)=>x.outcome), Array(6).fill('committed_pending_ack'));
  assert.equal(create.event.payload.card.content.authoritative.masterCardId, base.masterCardId);
  assert.equal(create.event.payload.card.provenance.native.stableKeyDigest, base.stableKeyDigest);
  assert.deepEqual(create.event.payload.card.provenance.native.productionLineage, base.productionLineage);
  assert.equal(create.event.payload.card.provenance.native.coreKey, null, 'records lacking coreKey remain valid');
  assert.equal(atlas.event.payload.card.provenance.source_schema, 'hapa.atlas.entity.v2');
  const duplicate = adapter.capture(base, { coreName:'card-library', coreLength:1, sourceKind:'hypercore' });
  assert.equal(duplicate.outcome, 'idempotent_duplicate');
  const offline = await adapter.upload('http://127.0.0.1:1', 'fixture-token');
  assert.equal(offline.ok, false); assert.equal(adapter.health().sourceHead, 6); adapter.close();

  const restarted = new DevProtoOverwindOrigin(db);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    const events = JSON.parse(options.body).events;
    return new Response(JSON.stringify({ ok:true, results:events.map((event)=>({ event_id:event.event_id,
      outcome:'accepted', durable:true, origin_sequence:event.origin.sequence })) }), { status:200, headers:{'content-type':'application/json'} });
  };
  try {
    const uploaded = await restarted.upload('http://overwind.invalid', 'fixture-token');
    assert.equal(uploaded.acknowledged, 6);
    assert.deepEqual(restarted.health(), { ok:true, schema:'hapa.card.dev-proto-origin-health.v1', originNode:'hapa-dev-proto',
      sourceHead:6, acknowledgedHead:6, pending:[], failures:0, repairs:0 });
  } finally { globalThis.fetch = originalFetch; restarted.close(); await rm(root,{recursive:true,force:true}); }
});
