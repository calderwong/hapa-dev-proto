# Hapa Atlas

Hapa Atlas is the local searchable projection for Hapa Cards and the local record for media, assets, wiki entries, documents, artifacts, apps, and their relationships. Overwind—not Atlas—is the subscriber source of truth for acknowledged Universal Hapa Cards.

## Shape

- SQL layer: `atlas.db` tables for fast filters, sort, counts, joins, health, and ad-hoc read-only queries.
- NoSQL layer: every entity has `metadata_json` and `document_json`, preserving flexible source records without flattening them away.
- ARM layer: `atlas_relationships` stores asset/card/document relationships, and `atlas_context_attributes` stores append-only contextual attributes with supersession history.
- Analysis layer: `atlas_asset_analysis` stores image/video model descriptions, labels, and metadata for reuse.
- Avatar-agent layer: the Second Brain avatar-agent contract syncs into generic entities, relationships, context attributes, and events.

## Main Tables

- `atlas_entities`: canonical inventory rows for cards, assets, files, docs, wiki pages, apps, and artifacts.
- `atlas_entity_fts`: FTS5 index for fast local search.
- `atlas_relationships`: directed relationships like `HAS_ASSET`, `HAS_THUMBNAIL`, `PARENT_OF`, `DERIVED_FROM`, and `SOURCE_FILE`.
- `atlas_context_attributes`: context-specific attributes such as playtest HP, abilities, costs, or app-specific state.
- `atlas_asset_analysis`: model outputs for image/video/audio inspection.
- `atlas_analysis_jobs`: queued/running/succeeded/failed asset analysis work.
- `atlas_events`: audit stream for Atlas mutations.

Avatar-agent contract sync uses:

- `kind='agent_archetype'` for Hapa Avatar Genesis and Hapa Avatar Journal Maintenance.
- `kind='prompt_contract'`, `kind='schema'`, `kind='harness'`, and `kind='persistence_target'` for the records those archetypes depend on.
- `atlas_context_attributes` in context `hapa.avatar-agent.contract.v1` for required outputs, classification labels, harness bindings, persistence targets, and contract path.

## Context Attributes

Context attributes are append-only. To change a value, append a new row and point `supersedesId` at the prior row. The old row remains queryable, while active reads use rows where `superseded_at IS NULL`.

Example payload:

```json
{
  "entityId": "atlas-card-...",
  "contextId": "game.arena.prototype",
  "namespace": "hapa.context",
  "key": "hp",
  "value": 12,
  "source": "playtest-session"
}
```

## UI

Open `#/atlas` in the Electron app. The dashboard shows:

- database size, entity count, relationship count, active context attributes
- search and kind filters
- selected entity metadata
- append-only context attribute form
- orphan assets
- asset analysis records and queue status
- read-only SQL query runner
- heal trigger
- local analysis trigger

## API

Renderer IPC methods:

- `atlasGetStats()`
- `atlasSearch({ text, kind, limit, sort })`
- `atlasHeal({ roots, maxFiles, cardLimit })`
- `atlasGetOrphans({ limit })`
- `atlasQuery({ sql, limit })`
- `atlasAppendContextAttribute(payload)`
- `atlasGetContextAttributes({ entityId, contextId, activeOnly })`
- `atlasUpsertAssetAnalysis(payload)`
- `atlasGetAssetAnalysis({ entityId, limit })`
- `atlasGetAnalysisQueue({ status, entityId, limit })`
- `atlasAnalyzeAssets({ limit, force, entityIds, model, provider })`

## CLI

```bash
npm run atlas -- stats
npm run atlas -- search --text "dragon" --kind card
npm run atlas -- orphans --limit 50
npm run atlas -- analysis --limit 50
npm run atlas -- jobs --status failed
npm run atlas -- analyze-assets --provider local --limit 10
npm run atlas -- analyze-assets --provider gemini --entity atlas-asset-... --force
npm run atlas -- sync-avatar-agents --contract /Users/calderwong/Documents/Codex/2026-05-25/can-you-grab-my-1-amazon/hapa_second_brain/hapa_avatar_agents/avatar-agent-contract.json
npm run atlas -- search --text "Hapa Avatar Genesis" --kind agent_archetype
npm run atlas -- query --sql "SELECT kind, COUNT(*) count FROM atlas_entities GROUP BY kind"
```

Use `--db /path/to/atlas.db` or `HAPA_ATLAS_DB=/path/to/atlas.db` for non-default read locations. Write actions such as `analyze-assets` go through the running Electron debug API; override it with `--debug-api` / `--token` or `HAPA_DEBUG_API_URL` / `HAPA_DEBUG_API_TOKEN`.

## Healing

Atlas healing currently:

- replays `card-library` into Atlas entities and card-to-asset relationships
- rebuilds the Universal Card slice from a fixed Overwind snapshot, then resumes and acknowledges ordered deltas as subscriber `hapa-dev-proto-atlas`

Atlas stores compact searchable Card metadata and hydrates full authoritative content from Overwind on demand. Its `overwind_card_cursor`, truth state, and sync time make stale/offline state explicit; local Card entities are never presented as acknowledged truth when that cursor is behind.
- scans local roots such as app wormhole media, repo docs/public assets, the Hapa wiki, and `.Overwatch`
- hashes files up to the configured limit
- extracts text for small text-like documents
- queues assets that have not been analyzed by the local inspector
- reports assets that are not linked from any card/document relationship

## Vision/Video Recognition

`atlasAnalyzeAssets()` runs the local deterministic inspector (`hapa-local-media-inspector-v1`) over queued assets by default. It extracts file hashes, image dimensions, video/audio duration and codecs, document counts, labels, and a searchable description.

Pass `provider: "gemini"` to run a semantic image/video read through the configured Gemini key. Semantic analysis is intentionally explicit rather than part of normal healing, so routine inventory work stays cheap and predictable.

Richer recognition providers should write results into `atlas_asset_analysis` with their own model name, modality, labels, free-text description, and raw metadata. This keeps expensive image/video understanding reusable across cards and apps while allowing multiple model interpretations of the same asset to coexist.
