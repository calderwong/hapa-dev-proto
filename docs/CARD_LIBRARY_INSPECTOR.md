# Card Library Inspector

The Card Library inspector now builds a normalized management model before rendering card details. This keeps master-ledger provenance, legacy dev-proto cards, and promoted/imported cards visible through the same UI without dumping raw JSON by default.

## Source Modes

- `Dev Proto Live Card`: local authoring surface with editable local actions.
- `External Master Ledger Card`: projection-only master-ledger row; read-only until promoted or overlaid locally.
- `Promoted / Imported Card`: master identity is preserved, but the card has a dev-proto source surface.

## Inspector Tabs

- `Overview`: existing visual, generation, wormhole, scroll, and media management panels.
- `Provenance`: master identity, source refs, overlays, quality evidence, validation warnings, media rollups, and relationship samples.
- `Raw JSON`: explicit opt-in raw view, using the existing redaction pass for payload-like fields.

## Management Actions

- `Copy IDs`: copies card, master, stable key, core, and source-mode identifiers.
- `Copy Source`: copies the first source path or URI when present.
- `Open Source`: opens a source URL with Electron `openExternal` or a local/file path with `openPath`.
- `Rebuild Projection`: reuses the Card Library rebuild/reload path.
- `Edit Tags / Notes`: source-aware placeholder until the local overlay write policy is completed.
- `Promote / Import`: visible only for read-only external ledger cards; write behavior is governed by the overlay/promotion policy task.
- `Queue Follow-up`: copies a follow-up summary for now; board write-through remains a later policy integration.

Raw source files, master-ledger artifacts, and Overwind canonical records are not mutated by the inspector.
