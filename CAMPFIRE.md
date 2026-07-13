# CAMPFIRE — Hapa Dev Proto / Hapa AG Mac

Context date: 2026-05-21
Repository: `$HAPA_DEV_PROTO_ROOT`
Global wiki node: `[[Nodes/Existing/hapa-dev-proto|hapa-dev-proto]]`

**Ecosystem note:** This is the main operator workbench. Pair it with the **Hapa front door** for the node constellation, quickstart, architecture, and glossary: `$HAPA_DESKTOP_ROOT/hapa/README.md` (new `NEW_AGENT_QUICKSTART.md`, `ECOSYSTEM_ARCHITECTURE.md`, `GLOSSARY.md`, `BLACK_HORIZON_FLEET_OPERATOR_GUIDE.md`).

## Useful

- This repository is the Mac-side Hapa AG / Hapa Dev Proto Electron workbench.
- Verified stack from `package.json` and docs: Electron 39, React 19, Vite 7, TypeScript 5.9, Tailwind, Hypercore/Hyperswarm, Google Gemini/Vertex, OpenAI, local llama.cpp, and Hapa Neoblade components.
- Verified run/check commands: `npm run dev`, `npm run electron`, `npm run build`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:openai`, `npm run test:gemini`, `npm run stress:memory`, `npm run rebuild:native`.
- The repo contains local node-service prototypes under `nodes/`, plus reference docs for debug API and node topology under `docs/reference/`.
- The Debug API is opt-in, loopback-bound, GET-only, bearer-token protected except public health, and intended for local developer automation.

## Reject

- Do not describe this repo as a production network service without running that service and verifying runtime state.
- Do not treat P2P Hypercore replication as secure storage; current docs call it an experimental sandbox without auth/encryption.
- Do not overwrite existing multi-agent/user code changes casually. This repo often carries active work in many source files.
- Do not make Bananas a license condition. Bananas are attribution/tracking, not a restriction on MIT rights.

## Add

- README now names the repo as Hapa Dev Proto / Hapa AG Mac and distinguishes verified local facts from inferred ecosystem role.
- README now records data inputs/outputs and links back to the Hapa global wiki.
- Project-level license is MIT under Hapa.ai / Calder Wong.
- Contributors may opt into Bananas work-contribution tracking for attribution in Hapa logs such as `APPLES/BANANAS.md`.

## Route

- Local app/runtime implementation: route to code workers after checking `docs/.mind/Comms/PROTOCOL.md`.
- Node ecosystem topology and current status: route through `.Overwatch` and `NODES.md`.
- Worldbuilding/canon alignment: route through `$HAPA_WIKI_ROOT/Nodes/Existing/hapa-dev-proto.md`.
- License or attribution changes: preserve third-party notices and update both root docs and wiki provenance.

## Residue

This repo is the Hapa operator workbench: a local-first desktop shell where chat, cards, provider credentials, local inference, media generation, Hypercore logs, diagnostics, and node prototypes meet. Treat it as a living Hapa node surface, not a static app snapshot.
