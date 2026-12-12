# Working on Hapa AG

Read the [project guide](README.md) and inspect the files in this checkout before making changes. The [Hapa front door](https://github.com/calderwong/hapa) describes shared conventions.

## Scope

This edition covers the public Electron and React Hapa AG workbench.

## Verification

Inspect the renderer and Electron entry points together. Run `npm run typecheck` and `npm run lint` after installing dependencies. Use a throwaway profile for UI checks. Confirm that missing providers fail visibly.

## Data and ownership

Keep provider credentials, transcripts, user profiles and local databases outside this edition. Native work and screened releases may have different histories. Do not replace one with the other. Preserve unrelated edits. Keep credentials, private records and generated working data out of Git. Report what you checked, what changed and any steps you could not verify.
