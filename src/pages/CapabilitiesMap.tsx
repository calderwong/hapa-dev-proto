import React from 'react';
import './capabilities-map.css';
type Item = Record<string, any>;
const tabs = ['Map', 'Surfaces', 'Documentation', 'Protocols', 'Pipelines', 'Gaps'] as const;
const pretty = (value: unknown) => JSON.stringify(value, null, 2);
const Detail = ({value}: {value: unknown}) => <pre className="cm-json">{pretty(value)}</pre>;
export default function CapabilitiesMap() {
  const [map, setMap] = React.useState<Item | null>(null);
  const [error, setError] = React.useState('');
  const [tab, setTab] = React.useState<typeof tabs[number]>('Map');
  const [query, setQuery] = React.useState('');
  const [selected, setSelected] = React.useState<Item | null>(null);
  const [plans, setPlans] = React.useState<Record<string, Item>>({});
  const [pastePlan, setPastePlan] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const detail = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}capability-map.local.json`, {signal: controller.signal, cache: 'no-store'})
      .then(r => { if (!r.ok) throw new Error(`Projection fetch failed (${r.status}). Run the documented dry-run audit.`); return r.json(); })
      .then(data => { if (data.contract_version !== 'hapa.capabilities-map.v1') throw new Error('Unsupported map contract'); setMap(data); })
      .catch(e => { if (e.name !== 'AbortError') setError(e.message); });
    return () => controller.abort();
  }, []);
  const select = (item: Item) => { setSelected(item); setNotice(''); requestAnimationFrame(() => detail.current?.scrollIntoView({block: window.matchMedia('(max-width:760px)').matches ? 'start' : 'nearest', behavior: 'auto'})); };
  const nodes: Item[] = map?.nodes || [];
  const matches = (value: Item) => pretty(value).toLowerCase().includes(query.toLowerCase());
  const plan = selected && tab === 'Pipelines' ? plans[selected.id] || selected : null;
  const changeStep = (id: string, patch: Item) => {
    if (!plan) return;
    setPlans(previous => ({...previous, [plan.id]: {...plan, steps: plan.steps.map((step: Item) => step.id === id ? {...step, ...patch} : step)}}));
  };
  const exportPlan = () => {
    if (!plan) return;
    const record = {contract_version: 'hapa.capability-pipeline-plan.v1', pipeline_id: plan.id,
      source_revision: map?.source_revision, generated_at: new Date().toISOString(), record_owner: 'operator-local-plan',
      executable: false, approval: 'not-approved', steps: plan.steps.map((step: Item) => ({...step, status: 'not-run', approval: 'not-approved', outputs: []})),
      lineage: {...plan.lineage, run_id: null, step_receipts: [], output_artifact_ids: []}};
    const url = URL.createObjectURL(new Blob([pretty(record)], {type:'application/json'}));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'hapa-pipeline-plan.json'; anchor.click(); URL.revokeObjectURL(url);
    setNotice('Exported a replayable plan. All steps remain not run and not approved.');
  };
  const importPlan = async (file?: File, pasted?: string) => {
    if ((!file && !pasted) || !plan) return;
    try {
      if ((file?.size || pasted?.length || 0) > 1024 * 1024) throw new Error('Plan exceeds 1 MiB');
      const record = JSON.parse(pasted || await file!.text());
      if (record.contract_version !== 'hapa.capability-pipeline-plan.v1' || record.pipeline_id !== plan.id || record.source_revision !== map?.source_revision) throw new Error('Plan identity or source revision mismatch');
      if (!Array.isArray(record.steps) || record.steps.length !== selected?.steps.length || !record.steps.every((s: Item, i: number) => s.id === selected?.steps[i].id && typeof s.enabled === 'boolean' && s.parameters && typeof s.parameters === 'object' && !Array.isArray(s.parameters))) throw new Error('Plan step shape mismatch');
      setPlans(p => ({...p, [plan.id]: {...selected, steps: selected?.steps.map((s: Item, i: number) => ({...s, enabled: record.steps[i].enabled, parameters: record.steps[i].parameters}))}}));
      setNotice('Imported controls only. Authority and runtime evidence were not imported.');
    } catch(e) { setNotice(`Import rejected: ${(e as Error).message}`); }
  };
  if (error) return <main className="capability-map"><h1>Capabilities Map</h1><p role="alert">{error}</p><button onClick={() => location.reload()}>Retry</button></main>;
  if (!map) return <main className="capability-map" aria-busy="true"><h1>Capabilities Map</h1><p role="status">Inspecting local projection…</p></main>;
  let items: Item[] = nodes;
  if (tab === 'Surfaces') items = nodes.filter(n => n.surfaces).map(n => ({...n, audit: n.surfaces}));
  if (tab === 'Documentation') items = nodes.filter(n => n.documentation.length).map(n => ({...n, audit: n.documentation}));
  if (tab === 'Protocols') items = [...map.protocols.map((p: Item, i: number) => ({...p, id:`protocol:${i}`, name:p.label})), ...nodes.filter(n => n.protocols.length || n.schemas?.length).map(n => ({...n, audit: {declarations:n.protocols,schemas:n.schemas}}))];
  if (tab === 'Pipelines') items = map.pipelines.map((p: Item) => ({...p, name:p.label}));
  if (tab === 'Gaps') items = map.gaps.map((g: Item) => ({...g, name:g.title}));
  items = items.filter(matches);
  return <main className="capability-map">
    <header className="cm-head"><div><p className="cm-kicker">Silicon Nexus · Atlas projection · First Pass</p><h1>Hapa Capabilities Map</h1><p>Owning sources retain facts. Boards retain tasks. Every runtime remains unverified in this source audit.</p></div><a href="#/nexus">Return to Nexus</a></header>
    <section className="cm-stats" aria-label="Coverage">{[['Nodes', map.coverage.nodes], ['Manifests', map.coverage.source_manifests], ['Capability sets', map.coverage.capability_sets], ['Operations', map.coverage.operations], ['Runtime tested now', map.coverage.tested_now_runtime], ['Confirmed gaps', map.coverage.confirmed_gaps]].map(([label,value]) => <div className="cm-stat" key={label}><span>{label}</span><strong>{value}</strong></div>)}</section>
    <p className="cm-meta">Source snapshot {map.generated_at} · {map.coverage.nodes_without_manifest} nodes without manifests · {map.coverage.detailed_operations} operations with detailed controls · {map.pipelines.length} pipeline projections</p>
    <details className="cm-audit"><summary>Audit coverage: partial · evaluated rules and unknown checks</summary><Detail value={map.audit}/></details>
    <nav className="cm-tabs" aria-label="Audit views">{tabs.map(t => <button key={t} aria-pressed={tab === t} onClick={() => {setTab(t);setSelected(null);setNotice('');}}>{t}</button>)}</nav>
    <label className="cm-search">Search nodes, operations, models, surfaces, source paths and gaps<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Try H3, Card, lineage, agent…" /></label>
    <div className="cm-workspace"><section className="cm-list" aria-label={`${tab} records`}><p>{items.length} matching records</p>{items.map(item => <button className="cm-card" aria-pressed={selected?.id === item.id} key={item.id} onClick={() => select(item)}><strong>{item.name}</strong><span>{item.status || 'unknown'} · {item.id}</span>{item.sets && <span>{item.sets.length} sets · {item.sets.reduce((sum: number,s: Item)=>sum+s.operations.length,0)} operations</span>}</button>)}{!items.length && <p>No matching records. Unknown fields do not automatically become gap tasks.</p>}</section>
      <div className="cm-detail" ref={detail} tabIndex={-1} aria-label="Selected record">{!selected ? <p>Select a record to inspect its evidence and controls.</p> : <>
        <h2>{selected.name}</h2><p className="cm-badge">{selected.status || 'unknown'} · runtime {selected.runtime?.status || 'unknown'}</p>
        {selected.board_url && <a href={selected.board_url} target="_blank" rel="noreferrer">Open owning Kanban board</a>}
        {tab === 'Map' && <><p>Record owner: {selected.record_owner} · {selected.root || selected.intended_path}</p><p>{selected.unknowns?.join(' ')}</p>{selected.sets?.map((set: Item) => <section key={set.id} className="cm-set"><h3>{set.label}</h3><small>{set.classification}</small>{set.operations.map((op: Item) => <details key={op.id}><summary>{op.label} <span> · {op.status}</span></summary><Detail value={op}/></details>)}</section>)}<details><summary>Node identity, provenance and verification</summary><Detail value={{id:selected.id,discovery_id:selected.discovery_id,authority_states:selected.authority_states,audit_checks:selected.audit_checks,provenance:selected.provenance,last_verification:selected.last_verification}}/></details></>}
        {['Surfaces','Documentation','Protocols'].includes(tab) && <Detail value={selected.audit || selected}/>}
        {tab === 'Gaps' && <><p>{selected.description}</p><Detail value={selected}/></>}
        {plan && <><p>{plan.approval_boundary}</p><p>Plan controls only. Step receipts and outputs remain empty until an owning executor supplies verified evidence.</p><div className="cm-actions"><button onClick={exportPlan}>Export plan</button><label>Import plan<input type="file" accept="application/json" onChange={e => {void importPlan(e.target.files?.[0]);e.target.value='';}}/></label></div><details><summary>Replay plan from JSON</summary><label>Paste exported plan<textarea aria-label="Paste exported plan" value={pastePlan} onChange={e=>setPastePlan(e.target.value)}/></label><button onClick={()=>void importPlan(undefined,pastePlan)}>Replay controls</button></details>{plan.steps.map((step: Item) => <section className="cm-step" key={step.id}><h3>{step.label || step.id}</h3><label><input type="checkbox" checked={step.enabled} onChange={e => changeStep(step.id,{enabled:e.target.checked})}/> Include step</label><p>{step.source && `${step.source} → ${step.target} [${step.layer}]`} · {step.status} · {step.approval}</p><label>Parameters (JSON; no execution)<textarea aria-label={`Parameters ${step.id}`} defaultValue={pretty(step.parameters)} key={`${plan.id}:${step.id}:${notice}`} onBlur={e => {try {const parameters=JSON.parse(e.target.value);if(!parameters||typeof parameters!=='object'||Array.isArray(parameters)) throw new Error('Expected JSON object');changeStep(step.id,{parameters});setNotice('Controls updated. Validate against the owning schema before execution.');} catch(err) {setNotice(`Invalid parameters: ${(err as Error).message}`);}}}/></label><details><summary>Step inputs, outputs and source evidence</summary><Detail value={{operation_id:step.operation_id,inputs:step.inputs,outputs:step.outputs,evidence:step.evidence}}/></details></section>)}<details><summary>Compatibility and lineage</summary><Detail value={{compatibility:plan.compatibility,lineage:plan.lineage,canonical_flow:plan.canonical_flow}}/></details></>}
        {notice && <p role="status">{notice}</p>}
      </>}</div></div>
    <footer>Local private projection · no generation or board mutations from this UI · <code>node scripts/hapa-capabilities.mjs audit --dry-run --output public/capability-map.local.json</code></footer>
  </main>;
}
