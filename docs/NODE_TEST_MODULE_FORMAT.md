# Node Test Module Format Strategy

The repo intentionally keeps the root package without `"type": "module"` because Electron's compiled main/preload output is CommonJS under `dist-electron/*.js`. Flipping the root package to ESM would make that output ambiguous for Electron packaging and local launches.

Node 25 can run the direct TypeScript/ESM imports used by the `.mjs` tests, but without a package type it prints repeated `MODULE_TYPELESS_PACKAGE_JSON` warnings while reparsing each imported `.ts` module. The test script now uses:

```sh
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test "tests/**/*.test.mjs"
```

This keeps the current direct-import test ergonomics while silencing only the known module-typeless warning. Other warnings still surface. If the app later moves Electron output to ESM or `.cjs` wrappers, revisit the root package type instead of keeping this flag forever.

Electron packaging still compiles with `electron/tsconfig.json` using CommonJS, and renderer/app type checking remains owned by the existing TypeScript project references.
