# Browser Data Refresh

The stale browser-data warnings were cleared with the Browserslist update path:

```sh
npx browserslist@latest --update-db
```

That command updated the lockfile browser-data packages without adding direct app dependencies:

- `caniuse-lite`: `1.0.30001799`
- `baseline-browser-mapping`: `2.10.40`
- `browserslist`: `4.28.0`

Verification after the refresh:

- `npm test` no longer emits `MODULE_TYPELESS_PACKAGE_JSON` warnings because the test runner now uses the documented targeted warning strategy.
- `npx eslint electron/persistence-append-projection.ts tests/persistenceAppendProjection.test.mjs -f json` no longer emits the stale `baseline-browser-mapping` warning.
- `npx vite build` no longer emits stale Browserslist/caniuse-lite or baseline-browser-mapping warnings.

Lockfile churn in this working tree is intentional and should be reviewed separately from app source behavior changes. The refresh did not add `caniuse-lite` or `baseline-browser-mapping` to `package.json`; they remain transitive through Browserslist/Autoprefixer.
