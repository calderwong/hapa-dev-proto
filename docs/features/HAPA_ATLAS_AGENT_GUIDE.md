# Hapa Atlas Agent Guide

Use Hapa Atlas when an agent needs a local answer about cards, assets, wiki files, generated media, document provenance, or context-specific card attributes.

## Read First

1. Call `atlasGetStats()` to confirm the store is ready.
2. Use `atlasSearch()` for normal lookup.
3. Use `atlasQuery()` only for read-only SQL inspection.
4. Use `atlasHeal()` when inventory looks incomplete.
5. Use `atlasAnalyzeAssets()` when assets exist but lack reusable media metadata.

## Common Queries

Find a card:

```js
await window.electronAPI.atlasSearch({ text: "solari", kind: "card", limit: 20 });
```

Find orphan images or videos:

```js
await window.electronAPI.atlasGetOrphans({ limit: 100 });
```

Queue and run local media inspection:

```js
await window.electronAPI.atlasAnalyzeAssets({ limit: 25 });
```

Run semantic image/video analysis when richer descriptions are worth the model call:

```js
await window.electronAPI.atlasAnalyzeAssets({
  entityIds: ["atlas-asset-..."],
  provider: "gemini",
  force: true,
  limit: 1
});
```

Inspect saved media analysis:

```js
await window.electronAPI.atlasGetAssetAnalysis({
  entityId: "atlas-asset-...",
  limit: 20
});
```

Inspect context attributes:

```js
await window.electronAPI.atlasGetContextAttributes({
  entityId: "atlas-card-...",
  contextId: "game.arena.prototype",
  activeOnly: false
});
```

Append playtest data:

```js
await window.electronAPI.atlasAppendContextAttribute({
  entityId: "atlas-card-...",
  contextId: "game.arena.prototype",
  namespace: "hapa.context",
  key: "hp",
  value: 14,
  source: "agent-playtest"
});
```

Supersede a value while preserving history:

```js
await window.electronAPI.atlasAppendContextAttribute({
  entityId: "atlas-card-...",
  contextId: "game.arena.prototype",
  namespace: "hapa.context",
  key: "hp",
  value: 16,
  source: "agent-playtest",
  supersedesId: "atlas-ctx-..."
});
```

## Write Policy

- Do not mutate canonical card records directly through Atlas.
- Use context attributes for app/game-specific data.
- Use `atlasUpsertAssetAnalysis()` for model-generated image/video metadata.
- Prefer local `atlasAnalyzeAssets()` before external semantic analysis; it stores cheap metadata that can help route expensive work.
- Use healing instead of manual bulk inserts when records may already exist elsewhere.

## Source Of Truth

Hypercore and node-owned files remain their own source records. Atlas is the local master inventory and relationship index. It keeps source documents in JSON columns and records its own history so the store can be rebuilt without losing the audit trail of Atlas-specific annotations.
