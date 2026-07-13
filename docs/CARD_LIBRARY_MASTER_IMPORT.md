# Card Library Master-Ledger Import

The master-ledger import workflow brings the Hapa Master Card Library into `hapa-dev-proto` as a rebuildable read projection. It does not append to the `card-library` Hypercore by default.

## Dry-Run CLI

```bash
npm run card-library:master-import:dry-run -- --json
```

Optional flags:

- `--artifact /absolute/path/to/hapa-master-card-library.json`
- `--limit 1000`
- `--json`

Dry-run reports:

- artifact path, byte size, SHA-256 digest, schema version, and generated time
- total/scanned card counts
- source, grade, type, and validation-state counts
- media-bearing card count
- estimated projection bytes and projected row counts
- conflicts for duplicate `masterCardId`, duplicate source-local IDs, duplicate media paths, and similar title/type collisions

## Debug API

When the local Debug API is enabled:

```bash
GET /v1/ipc/card-library-master-ledger-import
```

Query params:

- `artifactPath=/absolute/path/to/hapa-master-card-library.json`
- `action=dry-run|import|clear`
- `limit=52350`
- `batchSize=250`
- `clearImportedFirst=true`
- `includeOverlays=true`

Dry-run is the safe/default action. `action=import` writes projection-only rows into the SQLite read model through the existing persistence adapter. `action=clear` removes previously imported projection-only rows for the same artifact digest.

## Write Boundaries

Imported rows are marked:

```json
{
  "masterLedgerImport": {
    "projectionOnly": true,
    "readOnly": true
  }
}
```

These rows are for browse/search/inspection. Promoting a master-ledger card into authoring or local card creation should be a separate explicit operator action.

## Rollback

Rollback is projection-local:

- `action=clear` deletes rows whose metadata marks them as `masterLedgerImport.projectionOnly`.
- Hypercore append logs, source artifacts, media files, Overwind stores, and the original master ledger are not mutated.
