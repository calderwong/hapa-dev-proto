#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { createFormationDeepLink, importFormation, validateFormation } from './index.mjs';
const [command,...args]=process.argv.slice(2); const flag=(name)=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined};
try{
  if(command==='validate'){const file=args[0];const value=importFormation(await readFile(file,'utf8'));const issues=validateFormation(value);console.log(JSON.stringify({ok:issues.length===0,issues,id:value.id,revision:value.revision},null,2));process.exitCode=issues.length?1:0;}
  else if(command==='deep-link'){console.log(createFormationDeepLink({nodeId:flag('--node')||'local',formationId:args[0],revision:flag('--revision')?Number(flag('--revision')):undefined}));}
  else if(command==='copy'){const input=importFormation(await readFile(args[0],'utf8'));await writeFile(args[1],JSON.stringify(input,null,2));console.log(JSON.stringify({ok:true,id:input.id,destination:args[1]}));}
  else{console.error('Usage: hapa-placement validate <formation.json> | deep-link <formationId> [--node id] [--revision n] | copy <input> <output>');process.exitCode=2;}
}catch(error){console.error(JSON.stringify({ok:false,error:error instanceof Error?error.message:String(error)}));process.exitCode=1;}
