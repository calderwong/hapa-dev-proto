# Hermes Work Surface

Last updated: 2026-06-29.

## Purpose

The Hermes Work Surface makes Hapa-dev-proto a local front end for Hermes Agent profiles and human chat. It uses the non-Pinokio Hermes runtime at `/Users/calderwong/.hermes/hermes-agent` and launches profile-scoped Hermes calls from the Hapa-dev-proto Electron main process.

## Surfaces

- Renderer route: `/hermes`
- React page: `src/pages/HermesWorkSurface.tsx`
- Electron harness: `electron/hermes-harness.ts`
- IPC bridge: `hermes:list-profiles`, `hermes:status`, `hermes:boot-context`, `hermes:chat`
- Preload methods: `hermesListProfiles`, `hermesStatus`, `hermesBootContext`, `hermesChat`
- Hermes boot skill: `/Users/calderwong/.hermes/skills/hapa/hapa-dev-proto-work-surface/SKILL.md`

## Profile Scope

The harness lists Hermes profiles from `/Users/calderwong/.hermes/profiles` plus the default root profile. For a named profile, it runs Hermes with:

```text
HERMES_HOME=/Users/calderwong/.hermes/profiles/<profile>
cwd=/Users/calderwong/Desktop/hapa-dev-proto
```

The default profile uses `HERMES_HOME=/Users/calderwong/.hermes`.

## Chat And Image Flow

The renderer accepts text plus local file attachments. Attachments are converted to base64 in the renderer, then persisted by Electron under the app userData directory:

```text
<Electron userData>/hermes-harness/attachments/<timestamp>/
```

All saved paths are included in the prompt attachment manifest. The first image attachment is also passed to Hermes through:

```text
hermes chat --query <bootstrapped prompt> --quiet --source hapa-dev-proto --image <path>
```

Hermes responses are rendered as markdown, so a profile can pass images back by returning absolute paths or markdown image links.

## Boot Context

Each Hermes chat call includes a compact Hapa-dev-proto boot context unless the caller disables it. The context identifies:

- Hapa-dev-proto as the Hapa AG operator workbench.
- The local non-Pinokio Hermes runtime.
- The canonical 74-card Avatar Builder checkout at `/Users/calderwong/Desktop/hapa-avatar-builder`.
- The `hapa-app-hapa-dev-proto` Overwatch board event log.
- Safe boundaries for secrets, generated media, app data, and unrelated dirty worktree changes.

Hermes also receives the repo working directory, so `AGENTS.md` and local docs remain the first source of truth.

## Board Slice

The initial Hermes Work Surface board slice was seeded on the `hapa-app-hapa-dev-proto` board with six cards:

- requirements and boot context
- Hermes IPC bridge
- React work-surface UI
- Hermes agent boot skill/profile access
- docs and manifest contract
- validation and board drain evidence

Board events are append-only under:

```text
/Users/calderwong/Documents/Codex/2026-05-27/can-you-generate-me-some-concept/hapa-overwatch-kanban/data/hapa-app-hapa-dev-proto/events.ndjson
```

## Follow-Up Candidates

- Add streaming token updates from Hermes if the CLI exposes a stable machine-readable stream.
- Add session resume controls once Hermes chat session ids are returned in a structured format.
- Add rendered local-file previews for markdown image paths returned by Hermes.
