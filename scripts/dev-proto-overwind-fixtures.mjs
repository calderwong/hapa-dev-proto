import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DevProtoOverwindOrigin } from '../electron/card-overwind-origin.ts';

const root = await mkdtemp(path.join(os.tmpdir(), 'dev-proto-overwind-fixtures-'));
const adapter = new DevProtoOverwindOrigin(path.join(root, 'origin.sqlite3'));
try {
  const base={masterCardId:'mc-roundtrip-1',stableKey:'atlas:roundtrip-1',stableKeyDigest:'sha256:roundtrip-stable-key',
    cardId:'dev-roundtrip-1',title:'Dev Proto Round Trip',productionLineage:{runId:'run-roundtrip',promptId:'prompt-roundtrip'},
    createdAt:'2026-07-11T00:00:00Z'};
  const created=adapter.capture(base,{coreName:'card-library',coreLength:1,sourceKind:'hypercore',occurredAt:'2026-07-11T00:00:00Z'});
  adapter.capture({...base,title:'Dev Proto Round Trip v2',updatedAt:'2026-07-11T00:01:00Z'},
    {coreName:'card-library',coreLength:2,sourceKind:'hypercore',occurredAt:'2026-07-11T00:01:00Z'});
  adapter.capture({...base,updatedAt:'2026-07-11T00:02:00Z'},{coreName:'card-library',coreLength:3,eventType:'card.comment.appended',
    occurredAt:'2026-07-11T00:02:00Z',payload:{comment_id:'roundtrip-comment',body:'append-only comment',reply_to_comment_id:null}});
  const targetCreated=adapter.capture({masterCardId:'target',cardId:'target',title:'Round Trip Target',createdAt:'2026-07-11T00:02:30Z'},
    {coreName:'card-library',coreLength:4,sourceKind:'hypercore',occurredAt:'2026-07-11T00:02:30Z'});
  const target=targetCreated.event.card_id;
  adapter.capture({...base,updatedAt:'2026-07-11T00:03:00Z'},{coreName:'card-library',coreLength:5,eventType:'card.relationship.appended',
    occurredAt:'2026-07-11T00:03:00Z',payload:{relationship_id:'roundtrip-rel',relationship_type:'related_to',operation:'add',source_card_id:created.event.card_id,target_card_id:target}});
  adapter.capture({...base,deleted:true,updatedAt:'2026-07-11T00:04:00Z'},{coreName:'card-library',coreLength:6,eventType:'card.tombstoned',
    occurredAt:'2026-07-11T00:04:00Z',payload:{reason:'roundtrip tombstone'}});
  adapter.capture({id:'atlas-roundtrip-entity',name:'Atlas Embedded Round Trip',kind:'card',metadata:{native:'atlas'}},
    {sourceKind:'atlas',coreLength:7,occurredAt:'2026-07-11T00:05:00Z'});
  console.log(JSON.stringify({ok:true,events:adapter.pending(100),health:adapter.health()}));
} finally { adapter.close(); await rm(root,{recursive:true,force:true}); }
