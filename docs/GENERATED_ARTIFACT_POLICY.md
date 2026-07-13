# Generated Artifact And Cache Policy

Inventory from the June 28, 2026 board drain pass:

| Path | Size | Owner | Policy |
| --- | ---: | --- | --- |
| `artifacts/` | 1.0 MB | Nexus visual QA screenshots (`scripts/nexus-visual-qa.mjs`) | Ignored. Safe to regenerate; do not delete during board work unless the operator asks for cleanup. |
| `dist-renderer/` | 50 MB | Vite production build output | Ignored. Recreated by `npx vite build` / `npm run build`. |
| `dist-electron/` | 1.2 MB | Electron TypeScript compile output | Ignored. Recreated by `tsc -p electron/tsconfig.json`. |
| `node_modules/.vite/` | 86 MB | Vite dependency cache inside ignored dependencies | Ignored through `node_modules/`. Safe to regenerate with the dev server. |
| `data/atlas-sync/` | 28 KB | Hapa Atlas / Master Dashboard bridge fixtures | Source-visible. Do not ignore wholesale; `tests/hapaPalmierBridge.test.mjs` reads `hapa-palmier-pro-video-node.json`, and the avatar-agent export is Atlas relationship context rather than disposable cache. |

No user data, generated media, Hypercore storage, provider settings, packaged apps, or local model files were removed in this pass.

Use source-focused status filters when reviewing code changes:

```sh
git status --short -- ':!artifacts' ':!dist-renderer' ':!dist-electron' ':!node_modules/.vite' ':!node_modules'
```

The root `.gitignore` already covers `artifacts/`, `dist/`, `dist-electron/`, `dist-renderer/`, `node_modules/`, `graphify-out/`, runtime stores, JSONL recovery logs, and generated data buckets. Keep small bridge fixtures source-visible when tests or app startup load them by exact path.
