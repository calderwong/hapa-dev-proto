# Hapa Sequential Pass Protocol

This repo should treat major Hapa work as one of three passes. The pass name tells future humans and agents what tradeoff was intentionally made.

Canonical wiki source: `$HAPA_WIKI_ROOT/Operations/Hapa Sequential Pass Protocol.md`

App/workspace sidecars:

- `$HAPA_FRONT_DOOR_ROOT/site/generated/protocol-flows/hapa-sequential-pass-triad.json`
- `$HAPA_FRONT_DOOR_ROOT/site/generated/protocol-cards/protocol-card-library.json`
- `$HAPA_WIKI_ROOT/Cards/Protocol Cards/Index.md`

## Pass 1: For The Throat

Use when speed, validation, or a deadline dominates the decision.

Contract:

- solve the narrowest acceptable problem;
- keep source truth and validation visible;
- leave UI/API/CLI intent or an explicit gap;
- document dependencies and node capability assumptions;
- register durable node, flow, card, avatar, asset, lore, song, or loop hooks when applicable;
- preserve turn/card lineage and next-pass gaps.

Do not let "fast" mean "memoryless."

## Pass 2: Every Which Way

Use when compute or time is available and the goal is improvement.

Contract:

- critique the first pass and its assumptions;
- compare alternative implementations;
- check local/open-source and remote/paid lanes;
- decide whether to append, replace, support both, or defer;
- record tried/kept/rejected evidence.

Do not explore without a decision record.

## Pass 3: With Flair

Use after the structure works and the goal is teaching, retention, and production value.

Contract:

- explain why the structure works;
- turn tribal knowledge into docs, demos, Protocol Cards, Skill Cards, Lore Cards, Song Cards, or loops;
- attach prompts, source paths, assets, and lineage;
- write the result back to wiki, Second Brain, app docs, and card memory.

Do not add production value before the structure is true enough to teach.

## Required Work Record

For significant changes, include this in the note, PR text, handoff, or protocol record:

```text
pass:
resource_stance:
minimum_acceptable_output:
next_pass_trigger:
record_owner:
lineage_targets:
```

## Hapa Dev Proto Application

In this repo:

- Use **For The Throat** for hot fixes, debugging, smoke-test slices, and minimum viable app flows.
- Use **Every Which Way** for provider comparisons, local/remote model lanes, renderer architecture alternatives, storage migrations, and performance hardening.
- Use **With Flair** for card library UX polish, operator docs, demos, generated thumbnails, wiki summaries, and teachable flow explainers.

When the work becomes reusable across agents, nodes, or production runs, promote it into a Protocol Card.
