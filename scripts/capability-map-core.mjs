import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { createRequire } from 'node:module';
export const CONTRACT = 'hapa.capabilities-map.v1';
export const hash = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const bounded = file => { if (fs.statSync(file).size > 1024 * 1024) throw new Error('inspection_bound'); return fs.readFileSync(file, 'utf8'); };
const json = file => JSON.parse(bounded(file));
const exists = file => { try { return fs.statSync(file).isFile(); } catch { return false; } };
const evidence = (file, locator = '') => ({ source_id: `sha256:${hash(bounded(file))}`, path: file, locator, truth_status: 'verified_source', privacy: 'local_private' });
const list = value => Array.isArray(value) ? value : value && typeof value === 'object' ? Object.keys(value) : typeof value === 'string' ? [value] : [];
export function localReference(root, reference) {
  if (typeof reference !== 'string' || !/^[\w./ -]+\.md$/.test(reference) || path.isAbsolute(reference)) return null;
  const target = path.resolve(root, reference);
  return target.startsWith(root + path.sep) ? target : null;
}
export function category(label) {
  if (/image|photo|pose|variant/i.test(label)) return 'Generate and edit images';
  if (/video|comic|media|animation/i.test(label)) return 'Media pipelines';
  if (/card|deck|hand|formation|placement/i.test(label)) return 'Create and compose Hapa Cards';
  if (/agent|harness|skill|hermes/i.test(label)) return 'Agents and skills';
  if (/lineage|provenance|origin|custody|outbox/i.test(label)) return 'Provenance and custody';
  return 'Node operations';
}
function controlsUnknown() { return { status: 'unknown', fields: [], reason: 'No operation-specific schema inspected' }; }
export function inspectNode(row, board, now) {
  const root = row.resolvedPath;
  const manifestPath = root && path.join(root, 'hapa-node.json');
  let manifest = null, error = null;
  try { if (manifestPath && exists(manifestPath)) manifest = json(manifestPath); } catch (e) { error = e.message; }
  const id = String(manifest?.canonical_id || manifest?.id || manifest?.node_type || board?.protocol?.questKeeper?.nodeId || row.discoveryId);
  const node = { id, discovery_id: row.discoveryId, source_id: row.discoveryId, record_owner: id,
    name: manifest?.display_name || manifest?.displayName || manifest?.name || row.name, root,
    intended_path: row.path, resolution: row.resolution, status: manifest ? 'documented' : error ? 'unavailable' : 'unknown',
    maturity: manifest?.maturity || manifest?.status || row.group, ownership: manifest?.owner || 'unknown',
    board_id: board?.id || null, board_url: board ? `http://127.0.0.1:5181/?project=${encodeURIComponent(board.id)}` : null,
    runtime: { status: 'unknown', last_verified: null, reason: 'No workload or runtime probe performed' },
    last_verification: { at: now, scope: 'bounded source inspection', status: 'tested-now', runtime: false },
    provenance: manifest ? [evidence(manifestPath)] : [], sets: [], documentation: [], protocols: [], gaps: [], unknowns: [] };
  if (!manifest) {
    node.unknowns.push(error ? `Manifest unreadable: ${error}` : 'No current owning manifest inspected');
    return node;
  }
  const surfaces = { api: manifest.endpoints || manifest.interfaces || null, cli: manifest.cli || manifest.runtime?.entrypoints || null,
    ui: manifest.ui || Object.fromEntries(Object.entries(manifest.interfaces || {}).filter(([,v]) => v?.rendererRoute || v?.renderer)) };
  node.surfaces = Object.fromEntries(Object.entries(surfaces).map(([key, value]) => [key, { status: value && Object.keys(value).length ? 'documented' : 'unknown', declarations: value || null, scope: 'node-level; operation parity not inferred', evidence: evidence(manifestPath, key) }]));
  // Only source-owned explicit current docs declarations are checked. No prose TODOs or absent generic surfaces create tasks.
  for (const [key, value] of Object.entries(manifest.docs || {})) {
    const target = root && localReference(root, value);
    const state = target ? exists(target) ? 'implemented' : 'unavailable' : 'unknown';
    node.documentation.push({ id: `${id}:doc:${key}`, label: key, reference: typeof value === 'string' ? value : null, path: target, status: state,
      evidence: evidence(manifestPath, `docs.${key}`), ...(state === 'implemented' ? { content_evidence: evidence(target) } : {}) });
  }
  node.audit_checks=[];
  const missingSources=[];
  let sourceChecked=0;
  for(const [name,entry] of Object.entries(manifest.interfaces||{})) {
    if(!entry || typeof entry!=='object') continue;
    for(const field of ['main','renderer','preload']) {
      const value=entry[field];
      if(typeof value!=='string' || !/^(src|electron)\/[\w./-]+\.(ts|tsx|js|jsx|mjs|py)$/.test(value)) continue;
      const target=path.resolve(root,value);if(!target.startsWith(root+path.sep)) continue;
      sourceChecked++;
      if(!exists(target)) missingSources.push({source_id:evidence(manifestPath).source_id,path:manifestPath,locator:`interfaces.${name}.${field}`,missing_path:target});
    }
  }
  node.audit_checks.push({rule:'manifest-doc-targets',status:node.documentation.some(d=>d.status==='unavailable')?'gap':node.documentation.some(d=>d.status==='unknown')?'partial':node.documentation.length?'pass':'not-applicable',checked:node.documentation.filter(d=>d.status!=='unknown').length,unknown:node.documentation.filter(d=>d.status==='unknown').length});
  node.audit_checks.push({rule:'manifest-source-entrypoints',status:missingSources.length?'gap':sourceChecked?'pass':'not-applicable',checked:sourceChecked,unknown:0});
  if(missingSources.length) node.gaps.push({id:`${id}:missing-source-entrypoints`,code:'missing-source-entrypoints',node_id:id,board_id:node.board_id,title:`Repair current manifest source entrypoints for ${node.name}`,description:'The current owning manifest names src/ or electron/ implementation files that are absent. Resolve the source route or declaration; this does not establish runtime unavailability.',evidence:missingSources,status:'source-confirmed',approval:'task-proposal-only',task_id:`cap-audit-${hash(`${id}:missing-source-entrypoints`).slice(0,16)}`});
  const broken = node.documentation.filter(doc => doc.status === 'unavailable');
  if (broken.length) node.gaps.push({ id: `${id}:missing-manifest-docs`, code: 'missing-manifest-docs', node_id: id, board_id: node.board_id,
    title: `Repair current capability manifest documentation targets for ${node.name}`,
    description: 'Current owning hapa-node.json names local Markdown files that do not exist at the declared paths. Verify intended targets, repair declarations or add the missing docs; do not infer unavailable runtime functionality.',
    evidence: broken.map(doc => ({ ...doc.evidence, missing_path: doc.path })), references: broken.map(doc => doc.path),
    status: 'source-confirmed', approval: 'task-proposal-only', task_id: `cap-audit-${hash(`${id}:missing-manifest-docs`).slice(0, 16)}` });
  for (const [key, value] of Object.entries(manifest).filter(([key]) => /contract|protocol|schema/i.test(key))) node.protocols.push({ label: key, declaration: value, status: 'documented', evidence: evidence(manifestPath, key) });
  const labels = list(manifest.capabilities).map(v => typeof v === 'string' ? v : v.id || v.name).filter(Boolean);
  // Interfaces are declarations of operations when no explicit capability list exists.
  if (!labels.length) labels.push(...Object.keys(manifest.interfaces || {}));
  for (const label of labels) {
    const setLabel = category(label), setId = `${id}:set:${hash(setLabel).slice(0,12)}`;
    let set = node.sets.find(set => set.id === setId);
    if (!set) { set = { id: setId, node_id: id, label: setLabel, classification: 'derived_or_inferred', operations: [] }; node.sets.push(set); }
    set.operations.push({ id: `${id}:capability:${encodeURIComponent(label)}`, node_id: id, set_id: setId, label,
      record_owner: id, status: 'documented', states: { intended: true, documented: true, implemented: 'unknown', tested_now: false, tested_historically: 'unknown', unavailable: 'unknown' },
      evidence: [evidence(manifestPath, 'capabilities/interfaces')], inputs: { status: 'unknown', schema: null }, outputs: { status: 'unknown', schema: null },
      surfaces: { api: { status: 'unknown', routes: [] }, cli: { status: 'unknown', commands: [] }, ui: { status: 'unknown', locations: [] } },
      variants: { status: 'unknown', providers: [], models: [] }, controls: controlsUnknown(), dependencies: { status: 'unknown', records: [] },
      composition: { status: 'unknown', accepts: [], emits: [], compatibility: 'requires explicit schema and custody validation' },
      approval_boundary: 'Owning node authority required; discovery grants no execution authority', last_verified: { at: now, scope: 'manifest declaration only', runtime: false } });
  }
  node.unknowns.push('Operation-level API/CLI/UI parity, model availability, dependencies and runtime execution remain unverified unless a curated source adapter supplies evidence.');
  return node;
}
export function defaults() {
  const desktop = process.env.HAPA_DESKTOP_ROOT || path.join(os.homedir(), 'Desktop');
  return { frontDoor: process.env.HAPA_FRONT_DOOR_ROOT || path.join(desktop, 'hapa'), registry: process.env.HAPA_NODE_REGISTRY || path.join(os.homedir(), '.hapa_node_registry.json'),
    kanban: process.env.HAPA_OVERWATCH_KANBAN_ROOT || path.join(os.homedir(), 'Documents/Codex/2026-05-27/can-you-generate-me-some-concept/hapa-overwatch-kanban'), desktop };
}
export function buildMap(options = {}) {
  const config = { ...defaults(), ...options }, now = options.now || new Date().toISOString();
  const require = createRequire(import.meta.url);
  const { discover } = require(path.join(config.frontDoor, 'electron/node-discovery.js'));
  const boards = fs.readdirSync(path.join(config.kanban, 'config/projects')).filter(f => f.endsWith('.json')).map(f => json(path.join(config.kanban, 'config/projects', f)));
  const registry = exists(config.registry) ? json(config.registry).nodes || {} : {};
  const registeredRoots = new Map();
  for (const entry of Object.values(registry)) {
    const value = entry.implementation_root || entry.launch_config?.cwd;
    if (typeof value === 'string' && path.isAbsolute(value)) registeredRoots.set(entry.canonical_id || entry.node_type, value);
  }
  const roots = { HAPA_DESKTOP_ROOT: config.desktop, HAPA_CODEX_ROOT: path.join(os.homedir(),'Documents/Codex'), HAPA_MLX_STATION_ROOT: path.join(os.homedir(),'hapa-mlx-station'), HAPA_SPACE_ROOT: path.join(os.homedir(),'hapa-space') };
  const expand = raw => raw.replace(/\$([A-Z0-9_]+)/g, (all,key) => process.env[key] || roots[key] || all);
  const inventory = discover(path.join(config.frontDoor,'docs/NODE_MAP.md'), expand);
  if (inventory.status !== 'observed') throw new Error(`Front-door discovery unavailable: ${inventory.errorCode}`);
  const rows = inventory.rows;
  for (const row of rows) {
    if (row.resolution !== 'resolved') {
      const match = boards.find(b => row.name.includes(b.protocol?.questKeeper?.nodeId) && b.protocol?.questKeeper?.nodePath && fs.existsSync(b.protocol.questKeeper.nodePath));
      const registered = [...registeredRoots].find(([id]) => row.name.includes(id));
      const root = match?.protocol.questKeeper.nodePath || registered?.[1];
      if (root && fs.existsSync(root)) { row.resolvedPath = root; row.resolution = 'resolved'; row.resolution_source = match ? 'QuestKeeper owning-board metadata' : 'local registry'; }
    }
  }
  // Registry adds only explicit Hapa nodes not already represented; no recursive filesystem scan.
  for (const [id, root] of registeredRoots) if (!rows.some(r => r.resolvedPath === root) && /hapa|media-node|consul-node|crypto-node/i.test(id)) rows.push({ discoveryId: `registry:${id}`, name: id, path: root, resolvedPath: root, resolution: fs.existsSync(root) ? 'resolved' : 'missing', group: 'registry' });
  const nodes = [], seen = new Set();
  for (const row of rows.slice(0,512)) {
    if (row.resolvedPath && seen.has(row.resolvedPath)) continue;
    if (row.resolvedPath) seen.add(row.resolvedPath);
    const board = boards.find(b => b.protocol?.questKeeper?.nodePath === row.resolvedPath);
    nodes.push(inspectNode(row, board, now));
  }
  nodes.sort((a,b) => Number(/media|avatar|card|provenance|agent|dev-proto/i.test(b.id)) - Number(/media|avatar|card|provenance|agent|dev-proto/i.test(a.id)) || a.id.localeCompare(b.id));
  const map = { contract_version: CONTRACT, source_id: 'hapa-dev-proto:capabilities-audit', record_owner: 'hapa-dev-proto', privacy: 'local_private', generated_at: now,
    source_revision: inventory.sourceRevision, ownership: { inventory: 'hapa front door', facts: 'owning node sources', tasks: 'owning Overwatch boards', consolidated_tasks: 'hapa-quest-keeper', projection: 'Atlas / Silicon Nexus', graph: 'hapa-graphify' },
    nodes, pipelines: [], protocols: [{ label: 'Hapa Protocol Standards', path: path.join(config.frontDoor,'docs/HAPA_PROTOCOL_STANDARDS.md'), status: 'documented' }, { label: 'Overwatch Kanban 0.1.0 + local gates', path: path.join(config.kanban,'docs/OVERWATCH_KANBAN_PROTOCOL.md'), status: 'documented' }], gaps: nodes.flatMap(n => n.gaps), coverage: {} };
  applyDetailedAdapters(map, now);
  applyImageSourceAdapter(map, now);
  attachSourceDetails(map, config, now);
  evaluateRuleCoverage(map, config);
  const revisions=new Set([inventory.sourceRevision]);
  const collect=value=>{if(!value||typeof value!=='object')return;for(const [key,item] of Object.entries(value)){if(key==='source_id'&&typeof item==='string'&&item.startsWith('sha256:'))revisions.add(item);else collect(item);}};
  collect(map.nodes);collect(map.pipelines);map.source_revision=`sha256:${hash([...revisions].sort().join('\n'))}`;
  const operations = nodes.flatMap(n => n.sets.flatMap(s => s.operations));
  map.coverage = { nodes: nodes.length, source_manifests: nodes.filter(n => n.provenance.length).length, unresolved_nodes: nodes.filter(n => n.resolution !== 'resolved').length,
    nodes_without_manifest: nodes.filter(n => !n.provenance.length).length, capability_sets: nodes.reduce((s,n) => s+n.sets.length,0), operations: operations.length,
    detailed_operations: operations.filter(o => o.controls.status !== 'unknown').length, tested_now_runtime: 0, tested_historically_runtime: 0,
    unknown_runtime: nodes.length, documented_surfaces: nodes.filter(n => n.surfaces).length, confirmed_gaps: map.gaps.length, gaps_without_board: map.gaps.filter(g => !g.board_id).length };
  return map;
}
function applyDetailedAdapters(map, now) {
  const media = map.nodes.find(n => n.id === 'media-node');
  if (!media?.root) return;
  const file = path.join(media.root,'hapa_media_node/h3/contract.py');
  if (!exists(file)) return;
  const text = bounded(file);
  // Version and markers fail closed on changed contracts. Bounds below are sourced from this exact contract.
  if (!text.includes('hapa.media.h3.job.v1') || !text.includes('1920 * 1088') || !text.includes('5 + 17*n')) return;
  const setId = `${media.id}:set:h3`, opId = `${media.id}:capability:h3-generation`;
  const op = { id: opId, node_id: media.id, set_id: setId, label: 'Generate H3 video/audio from text, keyframes or references', record_owner: media.id,
    status: 'implemented', states: { intended: true, documented: true, implemented: true, tested_now: false, tested_historically: 'unknown', unavailable: 'unknown' },
    evidence: [evidence(file,'H3Job'), evidence(path.join(media.root,'hapa-node.json'),'media_h3')],
    inputs: { status: 'implemented', schema: 'hapa.media.h3.job.v1', source: file, assets: 'immutable local UUID + kind image/video/audio' },
    outputs: { status: 'documented', schema: 'hapa.media.artifact.v1', custody: 'station-local-artifact' },
    surfaces: { api: { status: 'documented', routes: ['/v1/media/h3/jobs','/v1/media/h3/schema','/v1/media/h3/doctor'] }, cli: { status: 'documented', commands: ['hapa media h3'] }, ui: { status: 'documented', locations: ['http://127.0.0.1:8723/media/h3'] } },
    variants: { status: 'unknown', providers: [], models: [], note: 'backend defaults to vpipe; live doctor required for backend/model availability' },
    controls: { status: 'implemented', fields: [{ name:'prompt',type:'string',min:1,max:16000 },{ name:'backend',type:'string',default:'vpipe' },{ name:'preset',type:'enum',values:['draft','balanced','quality'] },{ name:'width',type:'integer',min:256,max:1920 },{ name:'height',type:'integer',min:256,max:1920 },{ name:'frames',type:'integer',min:5,max:345 },{ name:'steps',type:'integer',min:1,max:50 },{ name:'seed',type:'integer',min:0,max:2147483647 },{ name:'fps',type:'constant',value:24 },{ name:'audio',type:'boolean',default:true },{ name:'first_frame',type:'asset-id' },{ name:'last_frame',type:'asset-id' },{ name:'references',type:'asset-id[]',max:12 },{ name:'parent_job_id',type:'UUID' }], constraints: ['Width and height multiples of 32; at most 2,088,960 pixels','Frames = 5 + 17*n','Keyframes and reference conditioning mutually exclusive','At most 9 image, 3 video, 3 audio references, 12 total; image or video required'] },
    dependencies: { status: 'documented', records: ['authenticated station','immutable local input assets','live backend doctor','operator budget and job admission'] },
    composition: { status: 'documented', accepts: ['hapa.media.h3.job.v1'], emits: ['hapa.media.artifact.v1'], compatibility: 'Explicit imported asset IDs required; no inferred inter-node custody transfer' },
    approval_boundary: 'Plan only; generation, downloads and paid inference require separate authorization', last_verified: { at: now, scope: 'contract source inspection', runtime:false } };
  media.sets.push({ id:setId,node_id:media.id,label:'Generate video → H3 modes',classification:'verified_source',operations:[op] });
  map.pipelines.push({ id:'pipeline:h3-artifact-to-card',label:'H3 media → review → Hapa Card (intended recipe)',status:'intended',record_owner:'hapa-dev-proto',
    executable:false,approval_boundary:'Every mutating step requires owning-node authority; recipe is never an execution grant',
    steps:[{ id:'generate',operation_id:opId,enabled:true,parameters:{prompt:'',preset:'draft',backend:'vpipe',seed:0,audio:true},inputs:[],outputs:[],status:'not-run',approval:'not-approved',evidence:op.evidence },
      { id:'review',operation_id:null,enabled:true,parameters:{reviewer:null},inputs:['generate.outputs'],outputs:[],status:'unknown',approval:'human-required',evidence:[] },
      { id:'card',operation_id:null,enabled:true,parameters:{origin_node:null,card_schema:null},inputs:['review.outputs'],outputs:[],status:'unknown',approval:'owner-required',evidence:[] }],
    compatibility:[{ from:'generate',to:'review',status:'unknown',reason:'Review and asset custody contract must be selected' },{ from:'review',to:'card',status:'unknown',reason:'Card origin Hypercore/outbox adapter not verified' }],
    lineage:{run_id:null,parent_run_id:null,source_artifact_ids:[],output_artifact_ids:[],step_receipts:[],record_digest:null,events:[]} });
}
export function graphFragment(map) {
  const nodes = [], edges = [];
  for (const node of map.nodes) {
    const nodeId = `hapa-capabilities:node:${node.id}`;
    nodes.push({ id:nodeId,label:node.name,type:'hapa_node',truth_status:node.provenance.length?'verified_source':'needs_review',source_id:map.source_id,record_owner:node.id,privacy:map.privacy,external_id:node.id,discovery_id:node.discovery_id });
    for (const set of node.sets) for (const op of set.operations) {
      nodes.push({ id:op.id,label:op.label,type:'capability',truth_status:'verified_source',source_id:map.source_id,record_owner:node.id,privacy:map.privacy,capability_set_id:set.id,verification:op.states });
      edges.push({source:nodeId,target:op.id,type:'implements',truth_status:'verified_source',source_id:map.source_id,record_owner:node.id,privacy:map.privacy});
    }
  }
  return {schema:'hapa.graph.fragment.v1',source_id:map.source_id,nodes,edges,metadata:{projection:true,canonical_node_join:'external_id / discovery_id; graph IDs are projection namespaces',runtime_verified:false}};
}
export async function publishGaps(map, writer, {dryRun=true} = {}) {
  const results=[];
  for (const gap of map.gaps) {
    if (!gap.board_id) {results.push({gap_id:gap.id,status:'unmapped-owner'});continue;}
    // Recheck source digest AND absent targets immediately before proposing or writing; stale snapshots never mutate boards.
    if (!gap.evidence.every(e => exists(e.path) && `sha256:${hash(bounded(e.path))}`===e.source_id && !exists(e.missing_path))) {results.push({gap_id:gap.id,status:'stale-evidence'});continue;}
    const events=await writer.readEvents(gap.board_id);
    const prior=events.find(e => e.task_id===gap.task_id || e.payload?.tags?.includes(`capability-gap:${gap.id}`));
    const fingerprint=`evidence:${hash(JSON.stringify(gap.evidence))}`;
    if(prior){
      const recorded=events.some(e=>e.task_id===prior.task_id && e.payload?.tags?.includes(fingerprint));
      if(!recorded && prior.payload?.tags?.some(tag=>tag.startsWith('evidence:'))) {
        if(!dryRun) await writer.appendEvent(gap.board_id,{id:`cap-update-${hash(`${gap.id}:${fingerprint}`).slice(0,24)}`,type:'task_comment',actor:'QuestKeeper',task_id:prior.task_id,payload:{body:`Capability audit evidence changed. Preserve the current human task status.\n${JSON.stringify(gap.evidence)}`,tags:[`capability-gap:${gap.id}`,fingerprint]}});
        results.push({gap_id:gap.id,board_id:gap.board_id,task_id:prior.task_id,status:dryRun?'evidence-update-proposed':'evidence-appended'});
      } else results.push({gap_id:gap.id,board_id:gap.board_id,task_id:prior.task_id,status:'existing'});
      continue;
    }
    const input={id:`cap-event-${hash(gap.id).slice(0,24)}`,type:'task_created',actor:'QuestKeeper',task_id:gap.task_id,
      payload:{title:gap.title,description:`${gap.description}\nSource evidence:\n${gap.evidence.map(e=>`${e.path} [${e.source_id}] → absent ${e.missing_path}`).join('\n')}`,
        column:'backlog',owner:'Overwatch',priority:'P2',node:gap.node_id,lane:'Protocol',tags:['capabilities-audit',`capability-gap:${gap.id}`,fingerprint],dependsOn:[],
        acceptance:['Verify current owning manifest references against source','Repair only with separately authorized node work','Provide source/test evidence; leave human review to the owner'],evidenceRequirements:['Current source digest','Bounded docs target verification']},
      links:[{label:'Owning manifest',path:gap.evidence[0].path}]};
    if(!dryRun) await writer.appendEvent(gap.board_id,input);
    results.push({gap_id:gap.id,board_id:gap.board_id,task_id:gap.task_id,status:dryRun?'proposed':'appended'});
  }
  return results;
}

function attachSourceDetails(map, config, now) {
  for (const node of map.nodes) {
    if (!node.root || !node.provenance.length) continue;
    const manifestFile=path.join(node.root,'hapa-node.json'), manifest=json(manifestFile);
    node.authority_states={installed:'unknown',running:'unknown',trusted:'unknown',compatible:'unknown',authorized:'unknown'};
    node.schemas=[];
    const directory=path.join(node.root,'schemas');
    if(fs.existsSync(directory)) for(const name of fs.readdirSync(directory).filter(f=>f.endsWith('.json')).slice(0,64)) {
      const file=path.join(directory,name);
      try {const schema=json(file);node.schemas.push({id:schema.$id||schema.title||name,path:file,status:'implemented',fields:Object.keys(schema.properties||{}),required:schema.required||[],evidence:evidence(file)});} catch {}
    }
    for(const op of node.sets.flatMap(s=>s.operations)) {
      const declaration=manifest.interfaces?.[op.label];
      if(!declaration || typeof declaration!=='object') continue;
      op.interface_contract={...declaration};
      op.outputs={status:declaration.outputSchema?'documented':'unknown',schema:declaration.outputSchema||null,related_schemas:Object.entries(declaration).filter(([k])=>/schema/i.test(k))};
      if(declaration.rendererRoute) op.surfaces.ui={status:'documented',locations:[declaration.rendererRoute]};
      if(declaration.route) op.surfaces.api={status:'documented',routes:[declaration.route]};
      if(declaration.command) op.surfaces.cli={status:'documented',commands:[declaration.command]};
      if(declaration.main && exists(path.join(node.root,declaration.main))) {
        op.states.implemented=true;op.status='implemented';op.evidence.push(evidence(path.join(node.root,declaration.main),'Declared implementation entrypoint exists; behavior untested'));
      }
      op.approval_boundary=declaration.auth || declaration.truthBoundary || op.approval_boundary;
    }
  }
  const dir=path.join(config.frontDoor,'site/generated/protocol-flows');
  if(fs.existsSync(dir)) for(const name of fs.readdirSync(dir).filter(f=>f.endsWith('.json')).sort().slice(0,128)) {
    const file=path.join(dir,name);
    try {
      const flow=json(file);if(!flow.id || !Array.isArray(flow.steps)) continue;
      map.pipelines.push({id:flow.id,label:flow.name||flow.id,status:'documented',declared_status:flow.status||'unknown',record_owner:'hapa front door (generated projection); wiki canonical prose',source_id:evidence(file).source_id,
        canonical_flow:file,executable:false,approval_boundary:'Recipe projection only. Owning executable source/tests and step authority required.',
        steps:flow.steps.map((step,i)=>({id:`${flow.id}:step:${i+1}`,source:step.source,target:step.target,layer:step.layer,label:step.label,operation_id:null,enabled:true,parameters:{},inputs:[],outputs:[],status:'unknown',approval:'not-approved',evidence:[evidence(file,`steps[${i}]`)]})),
        compatibility:flow.steps.slice(1).map((_,i)=>({from:`${flow.id}:step:${i+1}`,to:`${flow.id}:step:${i+2}`,status:'unknown',reason:'No runtime composition or custody proof inspected'})),
        lineage:{run_id:null,parent_run_id:null,source_artifact_ids:[],output_artifact_ids:[],step_receipts:[],record_digest:null,events:[]},last_verified:{at:now,scope:'flow projection source only',runtime:false}});
    } catch {}
  }
}

function evaluateRuleCoverage(map, config) {
  const rules=[
    {id:'manifest-doc-targets',scope:'Current owning manifest explicit local Markdown targets; absent files are concrete gaps'},
    {id:'manifest-source-entrypoints',scope:'Current interfaces source paths under src/ or electron/; absent files are concrete gaps'},
    {id:'declared-surface-bindings',scope:'API/CLI/UI node-level declarations inventoried; operation parity remains unknown without explicit contract'},
    {id:'owning-board-ingress',scope:'Exact Quest Keeper nodePath joins; config and append-only log presence inspected, no guessed owner'},
    {id:'verification-freshness',scope:'Source hashes/time recorded; runtime and historical evidence unavailable unless an owning proof is inspected'},
    {id:'protocol-schema-inventory',scope:'Bounded local schemas catalog plus declared contracts; conformance and runtime custody remain unknown'}
  ];
  for(const node of map.nodes) {
    node.audit_checks ||= [];
    if(!node.provenance.length) for(const rule of ['manifest-doc-targets','manifest-source-entrypoints']) node.audit_checks.push({rule,status:'unknown',checked:0,unknown:1,reason:'No owning manifest inspected'});
    node.audit_checks.push({rule:'declared-surface-bindings',status:node.surfaces?'partial':'unknown',checked:node.surfaces?Object.values(node.surfaces).filter(s=>s.status==='documented').length:0,unknown:node.sets.flatMap(s=>s.operations).length,reason:'Node declarations do not prove operation parity'});
    const log=node.board_id && path.join(config.kanban,'data',node.board_id,'events.ndjson');
    node.audit_checks.push({rule:'owning-board-ingress',status:log && exists(log)?'pass':'unknown',checked:log&&exists(log)?1:0,unknown:log&&exists(log)?0:1,board_id:node.board_id,event_log:log||null,reason:log&&exists(log)?'Exact owner config plus event-log presence; board state not replaced':'No exact owner/log verified; no task routing guessed'});
    node.audit_checks.push({rule:'verification-freshness',status:'unknown',checked:node.provenance.length,unknown:node.sets.flatMap(s=>s.operations).length,reason:'Source snapshot current; no current or historical runtime proofs consumed. A date in prose is not verification.'});
    node.audit_checks.push({rule:'protocol-schema-inventory',status:node.schemas?.length?'partial':'unknown',checked:node.schemas?.length||0,unknown:1,reason:'Schema source presence does not prove runtime conformance or cross-node compatibility'});
  }
  map.audit={status:'partial',scope:'Bounded source audit; no live services or inference',rules:rules.map(rule=>({...rule,results:Object.fromEntries(['pass','partial','gap','unknown','not-applicable'].map(state=>[state,map.nodes.filter(n=>n.audit_checks.some(c=>c.rule===rule.id&&c.status===state)).length])),checked:map.nodes.flatMap(n=>n.audit_checks).filter(c=>c.rule===rule.id).reduce((s,c)=>s+c.checked,0),unknown:map.nodes.flatMap(n=>n.audit_checks).filter(c=>c.rule===rule.id).reduce((s,c)=>s+c.unknown,0)})),skipped:['Runtime execution','Paid/provider inference','Model downloads','Security scans','Historical proof validation','Automatic repairs','Full operation parity/conformance'],runtime_claims:false};
  map.gaps=map.nodes.flatMap(n=>n.gaps);
}

function applyImageSourceAdapter(map, now) {
  const node=map.nodes.find(n=>n.id==='media-node');if(!node?.root) return;
  const file=path.join(node.root,'hapa_media_node/app.py'), cli=path.join(node.root,'hapa_media_node/cli.py');
  if(!exists(file)||!exists(cli)) return;
  const text=bounded(file),cliText=bounded(cli),block=text.match(/class ImageGenerationRequest\(BaseModel\):([\s\S]*?)\n\nclass /)?.[1];
  const disclosure=text.slice(text.indexOf('"image": {'));
  const parseArray=key=>{const raw=disclosure.match(new RegExp(`"${key}": \\[([^\\]]*)\\]`))?.[1];return raw?[...raw.matchAll(/"([^"\n]+)"/g)].map(m=>m[1]):[];};
  const models=parseArray('models'),modes=parseArray('modes');
  if(!block || !text.includes('/v1/images/generations') || !models.length || !modes.length) return;
  const fields=[...block.matchAll(/^    (\w+): ([^=\n]+)(?:=([^\n]+))?$/gm)].map(m=>({name:m[1],type:m[2].trim(),source_declaration:m[0].trim()}));
  for(const mode of modes) {
    const setLabel=mode==='txt2img'?'Generate Images → text-to-image':'Edit images → conditioning and transforms';
    const setId=`${node.id}:set:${mode==='txt2img'?'text-to-image':'edit-images'}`;
    let set=node.sets.find(s=>s.id===setId);if(!set){set={id:setId,node_id:node.id,label:setLabel,classification:'verified_source',operations:[]};node.sets.push(set);}
    set.operations.push({id:`${node.id}:capability:image:${mode}`,node_id:node.id,set_id:setId,label:`Image ${mode}`,record_owner:node.id,status:'implemented',
      states:{intended:true,documented:true,implemented:true,tested_now:false,tested_historically:'unknown',unavailable:'unknown'},evidence:[evidence(file,`ImageGenerationRequest and capabilities.image modes: ${mode}`),evidence(cli,'build_parser generate')],
      inputs:{status:'implemented',schema:null,source_contract:'ImageGenerationRequest (Python Pydantic)',fields:fields.map(f=>f.name)},
      outputs:{status:'implemented',schema:null,source_contract:'202 task acceptance; /v1/tasks/{task_id} and /v1/assets/{asset_id}; exact versioned artifact schema not inspected'},
      surfaces:{api:{status:'implemented',routes:['POST /v1/images/generations','GET /v1/tasks/{task_id}','GET /v1/assets/{asset_id}']},cli:{status:cliText.includes('sub.add_parser("generate")')?'implemented':'unknown',commands:[`python3 -m hapa_media_node generate --mode ${mode} --prompt <text> --model <model>`]},ui:{status:'documented',locations:['http://127.0.0.1:8723/'],scope:'Station UI present; mode-specific controls not browser-tested'}},
      variants:{status:'documented',providers:['mflux'],models,note:'Source-declared model catalog. Per-mode compatibility, installed weights and runtime availability remain unknown.'},
      controls:{status:'implemented',fields,constraints:['Validation declarations preserved from owning source; no translated bounds inferred','Model/mode compatibility is validated by owning station, not by this projection']},
      dependencies:{status:'documented',records:['authenticated media station','mflux toolchain','installed model weights (unknown)','budget/admission','input assets for conditioned modes']},
      composition:{status:'unknown',accepts:[],emits:[],compatibility:'Unversioned source request; validate asset import and custody before composing'},
      approval_boundary:'Source inspection grants no generation, model download, spend or filesystem authority',last_verified:{at:now,scope:'Python request and route source inspection',runtime:false}});
  }
}
