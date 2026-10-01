# Hapa Capabilities Map

Status: First Pass / Prototype; partial bounded source audit. Canonical implementation: Dev Proto Atlas / Silicon Nexus, `#/nexus/capabilities`.

This extension projects existing truth. Front-door `electron/node-discovery.js` and `docs/NODE_MAP.md` supply discovery identities; current owning `hapa-node.json` files supply declarations; exact Quest Keeper board metadata supplies board joins. Owning repos retain capability facts and artifacts. Overwatch node-owned logs retain task truth; Quest Keeper owns consolidated task projections. Atlas remains the searchable local projection, Overwind retains acknowledged Card truth, and Graphify retains the graph compiler. No live Atlas database or owning source store is rewritten by this auditor.

The initial contract is `hapa.capabilities-map.v1`. Node IDs prefer canonical manifest IDs and preserve front-door discovery IDs. Capability and set IDs are scoped to node IDs. Sets are inferred classifications unless a source adapter explicitly supplies the grouping. Records preserve inputs/outputs, schemas, API/CLI/UI declarations, provider/model variants, controls, dependencies, composition, approval boundaries, source hashes/locators, verification scope and gaps. Missing detail is `unknown`, never availability or incompatibility. Installed/running/trusted/compatible/authorized remain separate unknown states.

`documented` means a declaration was read. `implemented` means bounded corresponding source was inspected; it does not mean runtime execution passed. `tested-now` source checks are explicitly `runtime:false`. Runtime-tested-now and historical runtime proof counts are zero until scoped owning proof adapters are added. Existing flow status text is retained as `declared_status`, never promoted to current verification.

## Surfaces and maintenance

From this repo:

```sh
npm run capabilities:audit
node scripts/hapa-capabilities.mjs audit --dry-run --output public/capability-map.local.json
node scripts/hapa-capabilities.mjs search --text lineage
node scripts/hapa-capabilities.mjs graph --output artifacts/capabilities/graph-fragment.local.json
node --test tests/capability-map.test.mjs
```

The read surface is the generated local JSON artifact (the UI reads `capability-map.local.json` from its same origin). This is not a newly authenticated service API. Local CLI clients read the same JSON or use search. The map fails visibly when the artifact is missing. Generating it is an explicit operator action, not app startup behavior.

Snapshots and graph exports are private local projections, ignored by Git. Do not publish/package a build containing the local snapshot. No secrets, node credentials, health payloads, databases, model weights or source corpus are ingested. The registry reader selects only identity and explicit root fields. Root environment overrides support existing Hapa roots; no recursive scan beyond explicit Hapa inventory occurs. Files are bounded at 1 MiB, nodes at 512, schemas at 64 per node and flow sidecars at 128.

## Evaluated rules and limits

The UI exposes rule results and unknown/skipped counts:

1. Current manifest documentation targets: verify explicit repo-relative Markdown files. Concrete absence yields one stable gap per owning node.
2. Current manifest source entrypoints: verify explicit `src/` or `electron/` implementation paths. Concrete absence yields one stable gap per node.
3. Declared surface bindings: inventory node API/CLI/UI declarations. Operation-level parity remains unknown without explicit contracts; absence of a declaration alone never creates a defect card.
4. Owning-board ingress: verify exact Quest Keeper source-root joins and event-log presence. Unknown ownership never routes a guessed board write; log presence is not full protocol compliance.
5. Verification freshness: record source hashes and observation time. Runtime and historical proof freshness remain unknown; prose dates are not execution evidence.
6. Protocol/schema inventory: catalog bounded local JSON schemas and explicit contracts. Source presence is not protocol conformance or custody proof.

Runtime execution, historical evidence verification, full operation parity/conformance, generation, security scanning, auto-repairs and inference are skipped. This is the first extensible audit slice, not an ecosystem compliance certification. Source adapters add detailed H3 job controls and source-declared image modes/model variants. No model catalog implies installed weights or mode/model compatibility.

## Safe board proposals

The default is dry run. The authorized write mode is:

```sh
node scripts/hapa-capabilities.mjs audit --apply --output public/capability-map.local.json
```

Only source-confirmed gaps with exact board ownership are proposed. Immediately before each proposal/write the current source hash and target absence are rechecked. Writes use the established Overwatch `appendEvent` function; task IDs derive from stable node+rule gap keys. Existing task/event history is read first. Repeat evidence creates no event. Materially changed evidence adds a deduplicated task comment without changing task status, human edits, priority or approval. Closed tasks are not reopened. New tasks enter `backlog` with acceptance and evidence requirements. No tasks are marked done or human-approved.

A bounded cross-process temporary lock serializes this auditor's apply runs. Lock contention fails visibly; a stale lock needs operator inspection rather than automatic removal. Other tools writing the same stable task ID remain an external concurrency boundary because plain Overwatch boards do not enforce universal server idempotency. Partial writes are recoverable by rerun; the event log wins over the report. No persistent daemon, schedule or recurring job is installed.

## Pipelines and replay

Existing Node Space `site/generated/protocol-flows/*.json` identities and ordered route beats are preserved as projections of wiki-owned Process Flow Cards. The additional H3→review→Card recipe is explicitly intended and non-executable. Each step exposes inclusion, parameter JSON, source evidence, inputs/outputs, approval state and operation binding; compatibility and lineage are visible.

Exported `hapa.capability-pipeline-plan.v1` records persist operator-local controls. File import or JSON paste replay validates pipeline ID, source revision and ordered step shape, and imports only inclusion/parameters. Approval, source evidence, outputs and runtime receipts are taken from current source, never trusted from an imported plan. Export always resets runtime results and approvals. Parameters remain drafts and require the owning executor's schema validation before any execution. There is no execution button.

Graph export emits valid `hapa.graph.fragment.v1` node/edge types, with capability sets in metadata. It preserves `source_id`, `record_owner`, `privacy` and `verified_source`; never `verified_runtime`. Projection IDs are namespaced and include canonical external/discovery join identities. Export validation does not install/import a graph into Graphify automatically.
