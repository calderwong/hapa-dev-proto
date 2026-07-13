# Dependency Map Hygiene

This repo uses dynamic Electron/Vite tooling, PostCSS config objects, and JSONC TypeScript configs, so raw depcheck output needs a small interpretation layer.

## Decisions

- `google-auth-library` is a direct dependency. `electron/vertexai.ts` imports `GoogleAuth` directly, so relying on `@google-cloud/vertexai` to hoist it transitively was not a safe package contract.
- `@types/pngjs`, `concurrently`, and `wait-on` were removed from devDependencies after checking package scripts and source usage. `pngjs` itself remains because `scripts/nexus-visual-qa.mjs` imports it.
- `autoprefixer` and `postcss` stay. They are loaded by `postcss.config.js` through the PostCSS/Vite/Tailwind toolchain, which depcheck does not attribute from the object plugin form.
- `cross-env` stays because the `stress:memory` package script uses it.

## Useful Depcheck Command

Use this filtered command when checking the root app:

```sh
npm exec --yes depcheck -- --json --ignores="autoprefixer,cross-env,postcss" --ignore-patterns="tsconfig.*.json"
```

The ignore list covers known config/script false positives. The `tsconfig.*.json` ignore avoids depcheck's JSON parser choking on TypeScript JSONC comments/trailing commas; TypeScript itself still owns validation for those files through `npm run typecheck`.

Current result after the June 28, 2026 pass: no unused dependencies, no unused devDependencies, no missing dependencies, and no invalid files with the filtered command.

## Verification

- `npm test`: 77 total, 75 pass, 2 skipped for the known better-sqlite3 ABI mismatch in this runner.
- `npm run typecheck`: passed.
- `npx tsc -p electron/tsconfig.json --noEmit`: passed.
- `npm audit --omit=dev --json`: 0 production vulnerabilities.

The install command can still report dev-only audit findings; this board pass uses the production audit gate for release/security signal.
