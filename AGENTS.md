# Hapa Dev Proto Agent Guide

<!-- HAPA_ECOSYSTEM_AGENT_CONTEXT_START -->
## Ecosystem stage and claim discipline

- Treat this repository's Hapa-facing work as **First Pass / Prototype Stage** unless the owning docs explicitly declare a narrower, evidence-backed maturity for the capability in scope. Never imply a general stability, compatibility, availability, support, or production-readiness guarantee.
- `Core` means important to current ecosystem operation, not production-ready. Preserve explicit local states such as released, verified, MVP, scaffold, deprecated, or archive/reference, and keep each claim bounded to its evidence.
- Use Hapa as an artist kit: apps/nodes are work surfaces or specialized paints, Cards/Decks are reusable swatches and recipes, agents are paintbrushes, and protocols keep the canvas attributable and reversible. Begin from the nearest existing app, Card, agent pattern, or protocol as a jump-off point; inspect it, adapt it, verify it, and write useful evidence back.
- Preserve origin ownership, custody, authority, privacy, licenses, upstream attribution, and lineage. Hapa presence or integration never transfers upstream ownership.
- The open invite to for-profit and nonprofit teams is exploratory. Do not imply partnership, endorsement, acceptance, compatibility, decentralization, funding, nonprofit status, commerce capability, or commercial terms without separate evidence and explicit human approval.
- Canonical guidance: `$HAPA_FRONT_DOOR_ROOT/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md` ([public copy](https://github.com/calderwong/hapa/blob/main/docs/ECOSYSTEM_STAGE_AND_PARTICIPATION.md)).
<!-- HAPA_ECOSYSTEM_AGENT_CONTEXT_END -->

Universal Hapa Card Plane v1 is released. Preserve Dev Proto/Atlas authoring ownership and durable origin outboxes; normal subscriber reads use Overwind at `8788`, while Hypercore/SQLite fallback must remain bounded and visibly `local-stale`.

For Hand, Overcard, Formation, Attachment, Responsibility, runtime-context, or cross-app work, read `docs/UNIVERSAL_OVERCARD_CONSUMER.md` and `docs/OVERCARD_COMPATIBILITY_SHIMS.md`. Dev Proto is a reference consumer; add shared behavior only in `/Users/calderwong/Desktop/hapa-overcard`.

**Ecosystem orientation:** If this is a primary landing point, first orient via the Hapa front door for the full constellation, quickstart, and maps:

- `$HAPA_DESKTOP_ROOT/hapa/README.md`
- `docs/NEW_AGENT_QUICKSTART.md`
- `docs/ECOSYSTEM_ARCHITECTURE.md` + `docs/GLOSSARY.md`

## Node Role

`hapa-dev-proto` is the Hapa AG operator workbench: an Electron/React desktop app for chat, cards, Wormhole processing, wiki browsing, local AI, local media flows, P2P Hypercore experiments, debug automation, and the nested Forge Studio workbench.

## Source Of Truth

- `README.md` defines the current app scope, setup, build, debug API, and trust boundaries.
- `src/`, `electron/`, `public/`, `nodes/`, and `hapa-forge-studio/` hold active source surfaces.
- `docs/`, `.mind/`, and repo-local references preserve design and handoff context.
- `package.json` and nested package manifests define build/test scripts.
- `SECURITY.md` defines publication secret checks.

## Safe Edit Boundaries

- Do not commit provider keys, Firebase config values, `.env`, local settings stores, generated cards, Hypercore storage, local media, model downloads, packaged apps, `dist*` outputs, or source data exports.
- Keep the Debug API opt-in, loopback-bound, token-gated, and narrowly scoped. POST routes must be documented, validated, and append-only or confirmation-gated.
- Preserve card IDs, rates/provenance metadata, Wormhole lineage, and P2P log identity when moving data into vault manifests.
- Treat this repo as a workbench with many experiments; do not claim a subfeature is production-ready unless the current script/test proves it.
- Avoid broad cleanup of dirty generated build outputs without explicit review because the repo currently has substantial local changes.

## Hapa Connectivity

- Reads chat prompts, media attachments, card libraries, provider settings, local model paths, Hypercore core names, and wiki/card data.
- Produces card/wiki artifacts, Wormhole summaries, local settings, debug snapshots, Hypercore logs, generated media records, and operator UI state.
- Related nodes: `hapa`, `hapa_second_brain`, Hapa wiki, `hapa-anvil-node`, `hapa-lance-node`, `hapa-telemetry-node`, `hapa-keys-node`, `hapa-music-video-director` (timeline matching/director), and Overwatch operations.
- Durable app data and heavy generated media belong in `hapa-vault`; source and docs belong in the Git publication spine.

## Completion Commit Protocol

- A source or documentation task is not complete until its scoped changes have passed the required verification and are recorded in a focused commit.
- Before committing, inspect `git status` and the staged diff. Stage only intended source, documentation, tests, and approved fixtures; never sweep unrelated or pre-existing work into the commit.
- Never commit credentials, runtime state, local databases or logs, generated media or build outputs, private source payloads, or workstation-specific paths.
- Use a commit message that names the completed capability and verification. Preserve the repository's configured identity and never rewrite global Git identity.
- Push what you commit, at once. Code and documentation always sync to this repository's home on GitHub, public or private, and nobody asks Calder about it. Data that a running copy made follows `.hapa/sync.json`; without a rule it stays. Keys never go. Never force. The rule: [Code, documentation and data](https://github.com/calderwong/hapa/blob/main/docs/CODE_DOCS_AND_DATA.md).
- If verification fails or a safe focused commit cannot be created, the task is not done: leave the affected work uncommitted and report the blocker explicitly.

## Hermes Work Surface

- `/hermes` is the local Hermes Work Surface for human chat with Hermes Agent profiles.
- The Electron harness lives in `electron/hermes-harness.ts` and uses the non-Pinokio runtime under `/Users/calderwong/.hermes/hermes-agent`.
- Hermes profile calls run with the Hapa-dev-proto repo as cwd so `AGENTS.md`, README, docs, and `hapa-node.json` are boot context.
- Image/file attachments are persisted under Electron userData and passed to Hermes by absolute path; the first image is also sent through Hermes `chat --image`.
- See `docs/HERMES_WORK_SURFACE.md` before changing the harness contract.

## Verification

```bash
npm install
npm run build
npm run dev
```

For targeted work, prefer the narrowest available package/script check and record any dirty generated output before publication decisions.


## New Application Build Gate

Whenever an agent picks up, resumes, or receives a handoff for a new application build task, it MUST complete this gate before implementation:

1. Re-read `$HAPA_FRONT_DOOR_ROOT/docs/HAPA_PROTOCOL_STANDARDS.md` on every pickup, resume, or handoff; a prior task review does not carry forward.
2. Confirm the intended app root and repository boundary. Every new standalone app MUST be initialized as its own Git repository before implementation files are created. If the app intentionally belongs in a monorepo, verify that the app path is tracked by that repository before implementation; do not create an accidental nested repository.
3. Inspect `git status --short --branch`, then establish or update the app README and `AGENTS.md` so Hapa standards remain visible inside the repository.
4. Record the standards review and verified repository root in the task, handoff, session note, or append-only board evidence.

# Working on Hapa AG

Read the [project guide](README.md) and inspect the files in this checkout before making changes. The [Hapa front door](https://github.com/calderwong/hapa) describes shared conventions.

## Scope

This edition covers the public Electron and React Hapa AG workbench.


Inspect the renderer and Electron entry points together. Run `npm run typecheck` and `npm run lint` after installing dependencies. Use a throwaway profile for UI checks. Confirm that missing providers fail visibly.

## Data and ownership

Keep provider credentials, transcripts, user profiles and local databases outside this edition. Native work and screened releases may have different histories. Do not replace one with the other. Preserve unrelated edits. Keep credentials, private records and generated working data out of Git. Report what you checked, what changed and any steps you could not verify.
