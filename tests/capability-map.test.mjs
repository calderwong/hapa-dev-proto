import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildMap,inspectNode,localReference,publishGaps,graphFragment} from '../scripts/capability-map-core.mjs';
test('stable source projection and graph v1 claim discipline',()=>{
 const a=buildMap({now:'2026-10-01T00:00:00Z'}),b=buildMap({now:'2026-10-01T00:00:00Z'});
 assert.deepEqual(a,b);assert(a.coverage.nodes>=50);assert.equal(a.coverage.tested_now_runtime,0);
 assert.equal(new Set(a.nodes.map(n=>n.id)).size,a.nodes.length);
 for(const node of a.nodes) assert.equal(node.runtime.status,'unknown');
 const graph=graphFragment(a);assert.equal(graph.schema,'hapa.graph.fragment.v1');
 assert(graph.nodes.every(n=>['hapa_node','capability'].includes(n.type)));assert(graph.nodes.every(n=>n.truth_status!=='verified_runtime'));
});
test('bounded current-source gaps, writer dedupe and stale evidence rejection',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'hapa-capability-fixture-'));
 try {
  fs.writeFileSync(path.join(root,'hapa-node.json'),JSON.stringify({id:'fixture',capabilities:['card-export'],docs:{api:'docs/API.md'}}));
  const node=inspectNode({resolvedPath:root,discoveryId:'fixture',name:'fixture',resolution:'resolved'},{id:'fixture-board'},'2026-10-01');
  assert.equal(node.gaps.length,1);assert.equal(node.sets[0].operations[0].states.implemented,'unknown');
  const events=[];const writer={readEvents:async()=>events,appendEvent:async(board,event)=>{assert.equal(board,'fixture-board');events.push(event);}};
  const map={gaps:node.gaps};assert.equal((await publishGaps(map,writer))[0].status,'proposed');assert.equal(events.length,0);
  assert.equal((await publishGaps(map,writer,{dryRun:false}))[0].status,'appended');
  assert.equal((await publishGaps(map,writer,{dryRun:false}))[0].status,'existing');assert.equal(events.length,1);
  assert.equal(events[0].payload.column,'backlog');assert.equal(events[0].type,'task_created');
  const durable=path.join(root,'events.ndjson');fs.writeFileSync(durable,events.map(e=>JSON.stringify(e)).join('\n')+'\n');
  const replay=fs.readFileSync(durable,'utf8').trim().split('\n').map(JSON.parse);
  assert.equal((await publishGaps(map,{...writer,readEvents:async()=>replay},{dryRun:false}))[0].status,'existing');
  fs.mkdirSync(path.join(root,'docs'));fs.writeFileSync(path.join(root,'docs/API.md'),'restored');
  assert.equal((await publishGaps(map,writer,{dryRun:false}))[0].status,'stale-evidence');assert.equal(events.length,1);
 } finally {fs.rmSync(root,{recursive:true,force:true});}
});
test('unknown and external documentation references never become false-positive tasks',()=>{
 assert.equal(localReference('/tmp/node','../outside.md'),null);assert.equal(localReference('/tmp/node','https://example.com/API.md'),null);
 assert.equal(localReference('/tmp/node','$ROOT/API.md'),null);
 const node=inspectNode({discoveryId:'missing',name:'missing',resolvedPath:null,resolution:'unresolved_root'},null,'2026-10-01');
 assert.equal(node.status,'unknown');assert.equal(node.gaps.length,0);
});
test('established Overwatch writer and projection persist without changing existing tasks',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'hapa-board-fixture-'));
 const nodeRoot=path.join(root,'node');fs.mkdirSync(nodeRoot);
 try {
  const {defaults}=await import('../scripts/capability-map-core.mjs');
  fs.mkdirSync(path.join(root,'config/projects'),{recursive:true});fs.mkdirSync(path.join(root,'seed'));
  const original=JSON.parse(fs.readFileSync(path.join(defaults().kanban,'config/projects/hapa-app-hapa-dev-proto.json'),'utf8'));
  original.id='fixture-board';original.seedEventsPath='seed/fixture-board.events.ndjson';
  fs.writeFileSync(path.join(root,'config/projects/fixture-board.json'),JSON.stringify(original));
  fs.writeFileSync(path.join(root,'seed/fixture-board.events.ndjson'),JSON.stringify({id:'existing-event',project_id:'fixture-board',ts:'2026-01-01T00:00:00Z',type:'task_created',actor:'Human',task_id:'preserve-me',payload:{title:'Human task',column:'backlog',owner:'Human'}})+'\n');
  fs.writeFileSync(path.join(nodeRoot,'hapa-node.json'),JSON.stringify({id:'fixture',docs:{api:'docs/API.md'}}));
  process.env.HAPA_KANBAN_DATA_ROOT=root;
  const writer=await import(`file://${defaults().kanban}/src/overwatch-core.mjs?capability-test=${Date.now()}`);
  delete process.env.HAPA_KANBAN_DATA_ROOT;
  const map={gaps:inspectNode({resolvedPath:nodeRoot,discoveryId:'fixture',name:'fixture',resolution:'resolved'},{id:'fixture-board'},'2026-10-01').gaps};
  await publishGaps(map,writer,{dryRun:false});const first=await writer.getProjectState('fixture-board');
  assert.equal(first.tasks.length,2);assert.equal(first.tasks.find(t=>t.id==='preserve-me').owner,'Human');
  const raw=fs.readFileSync(path.join(root,'data/fixture-board/events.ndjson'),'utf8');
  await publishGaps(map,writer,{dryRun:false});assert.equal(fs.readFileSync(path.join(root,'data/fixture-board/events.ndjson'),'utf8'),raw);
  fs.writeFileSync(path.join(nodeRoot,'hapa-node.json'),JSON.stringify({id:'fixture',docs:{api:'docs/API.md',cli:'docs/CLI.md'}}));
  const changed={gaps:inspectNode({resolvedPath:nodeRoot,discoveryId:'fixture',name:'fixture',resolution:'resolved'},{id:'fixture-board'},'2026-10-01').gaps};
  assert.equal((await publishGaps(changed,writer,{dryRun:false}))[0].status,'evidence-appended');
  assert.equal((await publishGaps(changed,writer,{dryRun:false}))[0].status,'existing');
  const replay=await writer.getProjectState('fixture-board');assert.equal(replay.tasks.length,2);assert.equal(replay.tasks.find(t=>t.id==='preserve-me').title,'Human task');
 } finally {delete process.env.HAPA_KANBAN_DATA_ROOT;fs.rmSync(root,{recursive:true,force:true});}
});
