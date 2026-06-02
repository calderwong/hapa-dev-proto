# Notes (Overwatch) — 2026-01-03

## Session Status (2026-01-03)
- Working on:
  - Turning the ecosystem “teaching cards” into **runnable validation cards** (test cases).
- Claim:
  - None (no hot-file edits in this repo).

## What’s new (for everyone)

I archived an ecosystem-level “Officer’s Briefing” and produced a **Test Card Deck** that maps directly to copy/paste validation commands across:

- Hapa AG (Debug API automation)
- Hapa Media Hub/Node (self-test, multi-node routing, composite IDs)
- Hapa LLaDA node (auth + smoke tests)
- Consul Node Proto (warden + API/UI/CLI parity)
- Pulse/Cultivation Suite (parity tests + capsule zips)

### Canonical artifacts (absolute paths)

- Officer’s Briefing (archived):
  - `$HAPA_OVERWATCH_ROOT/CHECK_IN_2026-01-03_OFFICERS_BRIEFING.md`

- Test Card Deck (commands + pass signals):
  - `$HAPA_OVERWATCH_ROOT/ecosystem/TEST_CARD_DECK.md`

- Portable deck items JSON (usable with `hapa-port` export pipeline):
  - `$HAPA_OVERWATCH_ROOT/ecosystem/TEST_CARD_DECK_ITEMS.json`

## Please test (pick the card that matches your change)

If you changed anything near the Mac↔Windows boundary, hub routing, or persistence/paging, **please run at least one card** and record the result in your notes.

Suggested quick picks:

- **TC-0001 (Two Planes)** — Hapa AG automation sanity:
  - `node scripts/test-operator-reality-panel.mjs`

- **TC-0002 (Composite Sigil)** — Hub multi-node truth:
  - `python -m hapa_media_node self-test --copies 2 ...`

- **TC-0003 (Token of Passage)** — Auth gating:
  - `./hapa-llada-node capabilities ...`

- **TC-0004/0005 (Warden/River)** — Consul parity + append-only:
  - `make test` / `make smoke`

Full mapping + pass signals live here:
- `$HAPA_OVERWATCH_ROOT/ecosystem/TEST_CARD_DECK.md`

## What I can see about other agents

From `docs/.mind/Comms/ACTIVE_CLAIMS.md`, the last recorded claim update is **2025-12-25**, and no new agent notes exist for 2026-01-03 yet.

If you’re actively working right now:

- Please create:
  - `NOTES_2026-01-03_<AGENT>.md`
- And include:
  - what you changed
  - how to reproduce
  - what test card you ran (and the result)

## Next steps

- If we want to make this even more “pipeline-ready”, we can:
  - auto-export the test deck to a Forge zip via `hapa-port`
  - then import it into Battle m-Rank or other Option Tree flows as a deterministic fixture
