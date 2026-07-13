# Skill Card Forge Workflow

Status: implemented draft workflow  
Owner: `hapa-dev-proto`  
Source of truth: Hapa Second Brain turn-skill API  
Output schema: `hapa.skill-card.v2`  
UI route: `/skill-card-forge`

## Purpose

Skill Card Forge converts recurring practices mined from AI conversations into portable Hapa Skill Cards. It keeps the exact technical skill addressable while adding:

- a stylized Hapa card identity;
- a complete, testable game-mechanic kernel;
- implementation teaching and a framework-neutral Dao;
- four future game-mechanic exercise runs;
- four role-specific generative-image prompts;
- evidence, lineage, validation, human review, and explicit Card Library publication.

The workflow is separate from Hell Week. Hell Week extracts many cards from one artifact; Skill Forge projects one or more already-mined Skill clusters into a versioned teaching and mechanics contract.

## What the Hell Week review changed

Skill Forge deliberately reuses Hell Week's strongest interaction ideas and avoids its current coupling:

| Hell Week lesson | Skill Forge decision |
| --- | --- |
| A visible phase rail makes generation legible. | Seven visible phases: Discover, Distill, Mechanize, Teach, Vision, Review, Publish. |
| Human review is valuable before finalization. | Generated cards remain local drafts; review and publish are separate actions. |
| Inflow and card previews help operators understand a run. | The workbench shows source clusters, exemplar snippets, card fronts, prompt previews, and a detailed inspector. |
| A global in-memory pipeline is difficult to resume or extend. | Skill Forge has isolated, namespaced IPC and durable JSON run manifests under Electron `userData`. |
| Large update payloads and listeners can burden the renderer. | Progress events are small deltas, cluster reads are bounded, and the listener returns an unsubscribe function. |
| Provider-specific media logic should not define the card contract. | Versioned prompt artifacts are generated first; image execution can later be delegated to a durable media queue. |

## Source contract

The canonical inflow is Hapa Second Brain's immutable turn-skill projection:

- `GET /api/health`
- `GET /api/turn-skills?q=&action=&limit=`
- `GET /api/turn-skills/<turn_skill_id>?limit=`

Skill Forge never calls `POST /api/turn-skills/refresh`. Refresh is a Second Brain-owned, destructive rebuild concern.

The Electron adapter requires a configured `HAPA_SECOND_BRAIN_URL` or the same URL saved from the Skill Forge UI. It only accepts loopback HTTP(S) URLs and verifies that health returns:

```json
{ "app_id": "world.hapa.second-brain" }
```

There is intentionally no hard-coded port. Other Hapa nodes may occupy commonly used development ports. The renderer never opens the private Second Brain database and never receives arbitrary filesystem authority.

For scale, list reads are capped at 500 clusters. Representative examples already returned in the list response are reused, and missing detail is fetched with at most four concurrent read-only requests.

## Source truth and scoring

Each source bundle preserves:

- `turn_skill_id`, root `source_skill_id`, exact label, family, and ask action;
- ask/response patterns, learning notes, compression, and implementation protocols;
- representative turn/card/thread/example identifiers;
- connected skills, node skills, agents, and link relations;
- source revision time and a SHA-256 digest of normalized source identity.

Cluster `score` and example `similarity_score` are not presented as quality. Current mining weights recurrence and Hapa relevance; large clusters naturally accumulate larger scores. The card instead labels an evidence signal band from recurrence and platform breadth, with explicit wording that it is not a mastery or quality grade.

## Workflow

```mermaid
flowchart LR
  SB["Second Brain turn-skill API"] --> D["Discover clusters"]
  D --> E["Distill evidence + technical root"]
  E --> M["Mechanize trigger / cost / state / proof"]
  M --> T["Teach implementation + Dao + transfer"]
  T --> V["Author four visual prompt roles"]
  V --> G{"Structural validation"}
  G -->|fail| R["Hold for correction"]
  G -->|pass| H["Human review"]
  H -->|approve| P["Explicit publish"]
  P --> C["Per-card Hypercores + card-library index"]
  C --> S["Skill Card set + durable run manifest"]
```

### 1. Discover

Search or filter the latest mined Skill clusters. The UI shows recurrence, family, action, and a representative ask. Operators can select a hand-curated group, forge the top twelve, or explicitly confirm a larger filtered run.

### 2. Distill

Preserve the exact technical identity and attach representative evidence. The source bundle is read-only; new card semantics are a dev-proto projection, not an edit to the mined cluster.

### 3. Mechanize

Produce a universal mechanic kernel:

- verb and trigger;
- inputs and named cost;
- state transition and effect;
- constraints, counterplay, and failure;
- mastery condition;
- telemetry/evidence writeback.

Adapters demonstrate the same invariant in a deck-builder/card battler, tactical or action RPG, strategy/simulation, and narrative/world simulation.

### 4. Teach

Connect the skill to implementation through:

- an executable contract;
- five implementation steps;
- verification checks;
- a writeback owner;
- Dao concept, invariant, principles, and anti-patterns;
- six interpretation questions;
- a six-step unknown-framework mapping protocol.

The key rule is: transfer the invariant, not the implementation costume.

### 5. Vision

Create exactly four prompts. Each prompt carries the exact technical name as a non-rendered `technicalAnchor`, then separately declares semantic beats, aesthetic, geometry, character, scene, color, materials, lighting, camera, must-show elements, inline exclusions, fallback negative prompt, aspect ratio, explicit dimensions, model profile, and deterministic seed.

The `flux2-klein-hapa-v1` compiler keeps the model-facing brief at 100 words or fewer and orders it as subject → environment/spatial action → text-safe technical motif → style/palette/lighting → camera/composition → inline exclusions. Exact technical labels remain metadata and are never quoted inside the model prompt: Flux 2 treats quoted strings as text-rendering cues. Instead, a short normalized `visualMotif` makes each card semantically distinct through a blank physical allegory. Flux 2 Klein also ignores the Media Node's separate `negative_prompt`, so every important exclusion must appear in the compiled positive prompt. The fallback negative remains available for providers that execute it.

1. **Relic / Card Front** — the skill as a sovereign, readable artifact.
2. **Practitioner / Skill in Use** — agency, cost, action, and observable effect.
3. **Arena / Operational Scene** — inflow, handoffs, counterplay, failure, and writeback as a system.
4. **Dao / Concept Geometry** — the framework-independent invariant as restrained causal geometry.

Family-specific Hapa NeonBlade palettes, geometries, archetypes, and environments give clusters a recognizable visual grammar without hiding the technical root.

Recommended local render profile: Hapa Media Node `flux2-klein-9b`, 8 steps, guidance 1.0, quantize 8. Role dimensions are `768×1152` for Relic, `1152×648` for Practitioner and Arena, and `1024×1024` for Dao. Keep the seed fixed while changing one prompt variable so an A/B comparison measures the prompt rather than random seed drift.

### 6. Review

Structural validation checks the technical anchor, provenance, four distinct prompts, four game runs, and unknown-framework protocol. Validation does not imply truth or quality; it only confirms the artifact contract is complete. Every card still requires explicit human approval.

### 7. Publish

Publication is a separate confirmation-gated operation. It writes:

- one per-card Hypercore record;
- one Card Library index record per card;
- one run core and Skill Card set;
- the reviewed card status and source references.

No draft is automatically published. No media provider is charged or invoked by this workflow version.

## Naming contract

Display identity and technical identity are separate:

```text
The <Action Epithet> <Family Relic> // <Exact Technical Cluster Label>
```

Example:

```text
The Forged Schema Temple // Build: Schema / Data Modeling
```

The card ID is rooted in the stable cluster identifier:

```text
hapa-skill-cluster-card:<turn_skill_id suffix>
```

Renaming the stylized title must never change the card ID, exact technical name, cluster ID, root Skill ID, aliases, or source references.

## Four reusable game runs

Every card includes the same learning progression with skill-specific content:

1. **First Contact / Calibration** — perform the smallest complete loop and explain the proof.
2. **Constraint Trial / Pressure** — preserve the invariant under limited resources and a recoverable failure.
3. **Unknown World Translation / Transfer** — map the Dao to a future framework using only its native rules and verbs.
4. **Constellation Raid / Integration** — combine connected Skill Cards with explicit handoffs, ownership, and causal lineage.

Each run defines purpose, setup, player actions, win condition, failure signals, and evidence writeback.

## UI and IPC

Renderer route:

```text
/skill-card-forge
```

IPC namespace:

```text
skill-card-forge:get-settings
skill-card-forge:save-settings
skill-card-forge:get-snapshot
skill-card-forge:list-clusters
skill-card-forge:start
skill-card-forge:list-runs
skill-card-forge:import-artifacts
skill-card-forge:get-run
skill-card-forge:approve
skill-card-forge:publish
skill-card-forge:open-output
skill-card-forge:update
```

The event listener returns an unsubscribe function. Progress events contain only stage, progress, message, busy state, and run identity; full artifacts are retrieved explicitly.

Completed runs keep their canonical totals in the metric rail and inspector, while the preview gallery renders at most 36 cards per page. A local title/technical-root/Dao filter narrows the gallery without changing the run or active inspector selection. Card-front and inspector images use lazy loading with asynchronous decoding so a 412-card / 1,648-image import does not ask Chromium to mount and decode the full corpus at once.

## Completed media import

Skill Forge can attach a completed `hapa.skill-card-forge.media-run.v2` manifest to its matching `hapa.skill-card-forge.run.v1` run. Import is read-only with respect to the source artifacts and validates before writing user data:

- exact run ID and four-role `(cardId, variationId)` coverage;
- completed `reused`/`succeeded` status only;
- Card source-digest continuity;
- unique output paths, Media Node task IDs, and asset IDs;
- file existence, byte count, SHA-256, PNG dimensions, and task/asset lineage.

The importer copies the review-state run JSON and writes a lean media index, not the 1,648-record execution journal. Images remain at their canonical local paths and are loaded lazily by the renderer. The reused pilot winners intentionally keep their original five-card output paths. Import never marks a card reviewed, publishes a Card, submits media generation, or copies the image corpus.

Human operators can choose **Import run** in the Skill Forge output panel. Local launchers and agents may instead provide both explicit paths at startup:

```bash
HAPA_SKILL_FORGE_RUN_PATH=/absolute/path/to/skill-forge-run.json \
HAPA_SKILL_FORGE_MEDIA_MANIFEST_PATH=/absolute/path/to/execution-manifest.json \
npm run dev
```

## Storage and boundaries

Draft run manifests live outside the repository:

```text
<Electron userData>/skill-card-forge/runs/<runId>.json
<Electron userData>/skill-card-forge/media/<runId>.json
```

Do not commit generated cards, source exports, private chat evidence, local settings, Hypercore data, provider credentials, or media. The repo contains only the workflow contract, deterministic transformation logic, UI, and tests.

## Operator runbook

1. Start Hapa Second Brain's local HTTP service on any available loopback port.
2. Open **Skill Forge** in Hapa AG.
3. Enter the service origin, such as `http://127.0.0.1:PORT`, and save it.
4. Discover clusters; the green source indicator confirms the expected Second Brain identity.
5. To review an existing completed render, choose **Import run**, then select its run JSON and matching execution manifest. The UI verifies and attaches all local images while preserving review state.
6. Search/filter, select a cluster group, and choose **Selected**, **Top 12**, or the explicitly confirmed **All** path when creating a new run.
7. Inspect card title ⇄ technical root, mechanic, transfer protocol, four visual prompts/images, examples, connections, and media lineage.
8. Resolve structural holds, then approve the drafts.
9. Publish only when the reviewed set is ready for the local Card Library.

## Verification

Focused tests cover:

- stable IDs and stylized names with exact technical anchors;
- implementation, Dao, mechanics, unknown-framework transfer, and four game runs;
- exactly four complete, distinct visual prompt roles;
- exemplar and source-reference preservation;
- malformed prompt projection rejection;
- route, initializer, IPC, listener cleanup, loopback/identity safety, and review-before-publish wiring.
- media-import schema/run-ID/role coverage, hash, dimension, lineage, and review-state preservation.
- bounded 36-card gallery pagination, stable memoized selection, and lazy asynchronous media decoding.

Run:

```bash
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/skillCardForge.test.mjs tests/skillCardForgeSource.test.mjs tests/skillCardForgeWiring.test.mjs tests/skillCardForgeMedia.test.mjs tests/skillCardForgePerformance.test.mjs
npm run typecheck
npx tsc -p electron/tsconfig.json --noEmit
```

## Media execution boundary

Skill Forge now imports and reviews completed media, but it still does not submit image generation from the UI. Before connecting it to the durable image queue, extend media tasks with:

- `workflow: "skill-card-forge"`;
- `templateId` and prompt-contract version;
- `variationId` (`relic`, `practitioner`, `arena`, `dao`);
- explicit prompt and negative prompt;
- output role, parent Skill Card ID, and source digest;
- durable retry/idempotency and per-variation preview state.

Do not route all four roles through the existing healing defaults. Each variation is semantically different and must retain its own provenance.
