#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { buildMap, defaults, graphFragment, publishGaps, hash } from './capability-map-core.mjs';
const args=process.argv.slice(2), command=args[0]||'audit';
const flag=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const out=path.resolve(flag('--output','artifacts/capabilities/latest.local.json'));
let lock=null;
try {
  if(!['audit','graph','search'].includes(command)) throw new Error('Expected audit, graph or search');
  const map=buildMap();
  let tasks=[];
  if(command==='audit') {
    const config=defaults();
    // Cross-process single writer for this auditor. The established board writer remains sole event mutation implementation.
    if(args.includes('--apply')) {
      if(args.includes('--dry-run')) throw new Error('--apply and --dry-run conflict');
      const candidateLock=path.join(os.tmpdir(),`hapa-capability-audit-${hash(config.kanban).slice(0,20)}.lock`);
      try {fs.mkdirSync(candidateLock);lock=candidateLock;} catch {throw new Error('Audit writer lock held; retry after active auditor ends. Stale lock needs operator inspection.');}
    }
    const writer=await import(pathToFileURL(path.join(config.kanban,'src/overwatch-core.mjs')).href);
    tasks=await publishGaps(map,writer,{dryRun:!args.includes('--apply')});
    for(const gap of map.gaps) gap.board_result=tasks.find(t=>t.gap_id===gap.id);
    fs.mkdirSync(path.dirname(out),{recursive:true});
    const temporary=out+`.${process.pid}.tmp`;
    fs.writeFileSync(temporary,JSON.stringify(map,null,2)+'\n');fs.renameSync(temporary,out);
  } else if(command==='graph') {
    fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(graphFragment(map),null,2)+'\n');
  } else {
    const query=String(flag('--text','')).toLowerCase();
    console.log(JSON.stringify(map.nodes.filter(n=>JSON.stringify(n).toLowerCase().includes(query)),null,2));
    process.exit(0);
  }
  console.log(JSON.stringify({ok:true,run_id:`capability-audit:${map.generated_at}`,steps_results:[{name:'source-inspection',ok:true,runtime:false},{name:'gap-proposals',ok:true,dry_run:!args.includes('--apply')}],coverage:map.coverage,tasks,output:out},null,2));
} catch(error) {console.error(JSON.stringify({ok:false,error:error.message}));process.exitCode=1;}
finally {if(lock) fs.rmdirSync(lock);}
