# Validation Protocol: Source Truth Over Assumption

> "NOT validating creates way more costs in the long run because we will have way more turns back and forth."

## Core Principle

**Never assume. Validate from the primary source.**

## Sequential Pass Selection

Before significant work, name the Hapa pass you are running:

- **For The Throat**: use when a deadline, smoke test, or validation slice needs the fastest acceptable answer. Still leave source links, UI/API/CLI intent, dependency notes, and next-pass gaps.
- **Every Which Way**: use when time or compute allows alternatives. Compare local/open-source and remote/paid lanes, test hypotheses, and record kept/rejected decisions.
- **With Flair**: use when the structure is proven enough to teach. Convert the result into docs, Protocol Cards, demos, lore, skills, or other reusable Hapa memory.

See `docs/HAPA_SEQUENTIAL_PASS_PROTOCOL.md` and the canonical wiki protocol at `$HAPA_WIKI_ROOT/Operations/Hapa Sequential Pass Protocol.md`.

When working with APIs, libraries, design systems, or any external dependency:

1. **Go to the creator's official documentation** - not what Google says about it, not Stack Overflow, not npm descriptions that summarize it
2. **The primary source is the authority** - secondary sources may be outdated, misinterpreted, or optimized for SEO rather than accuracy
3. **Web search results are profit-optimized, not truth-optimized** - rankings reflect commercial interests, not epistemic validity

## The Validation Hierarchy

| Priority | Source | Trust Level |
|----------|--------|-------------|
| 1 | Official documentation from creators | High |
| 2 | Source code / repository | High |
| 3 | Working examples in current codebase | Medium-High |
| 4 | Official GitHub issues/discussions | Medium |
| 5 | Web search results / Stack Overflow | Low - requires validation |
| 6 | Training data assumptions | Very Low - always verify |

## When In Doubt

If you have **both the tool access AND ability to validate fully**:

- ❌ Don't skip investigation to save time or inference costs
- ❌ Don't assume based on training data
- ❌ Don't trust web search summaries as authoritative
- ✅ Go to the primary source
- ✅ Document what you find
- ✅ Verify against working examples in the codebase

## The Real Cost Equation

```
Cost of thorough validation upfront << Cost of multiple correction cycles
```

Taking 5 extra minutes to verify from the primary source saves 30 minutes of back-and-forth fixing assumptions that turned out wrong.

## Working Partnership Principles

This application is a collaboration. Both parties bring value:

1. **Give best effort always** - not minimum viable, but best creative thought
2. **Empathy for users** - understand the humans who will use what we build
3. **Thorough documentation** - for future selves, for transparency, for growth
4. **Mutual accountability** - call out deviations from these protocols
5. **Learning together** - document the journey, not just the destination

## API & Endpoint Validation

- **The "Preview" Law**: If a model name contains "preview" (e.g., `veo-3.1-preview`), it **MUST** be accessed via `v1beta1` endpoints. Using `v1` will result in phantom 404s during polling, even if the initial request succeeds.
- **The "Ghost Operation" Anomaly (Veo 3.1)**: As of Dec 2025, `veo-3.1-generate-preview` operations return a UUID that is **unpollable** via any standard Vertex AI REST endpoint (Standard or Publisher, v1/beta/alpha). The API returns 404 or 400. **Do not rely on polling Vertex for Veo 3.1.** Always implement a fallback to Google AI Studio.
- **The "Region" Law**: Service Accounts **MUST** use Regional Endpoints (e.g., `us-central1-aiplatform...`). Global endpoints are for API Keys only.
- **Verification**: When adding a new model, verify its "Stability Level" in Google documentation. Default to `v1beta1` for anything bleeding edge.

## Example: The Icon Incident (2025-12-06)

**What happened:**
- Needed an icon for the Diagrams nav item
- Used web search which said "Hapa Neoblade extends Material Design icons"
- Assumed `schema` would work → it didn't
- Assumed `account-tree` would work → it didn't
- Finally found `timeline` works

**What should have happened:**
- Go directly to $HAPA_DESKTOP_ROOT/hapa-design-system/docs/HAPA_DESIGN_SYSTEM.md (legacy icon debugging only: https://www.astrouxds.com/components/icon-library/)
- Use the interactive icon browser to find a valid icon
- Verify it exists before using it

**Lesson:**
The web search result wasn't wrong - Hapa Neoblade does include some Material icons. But it was incomplete. The primary source (the legacy AstroUXDS icon library page) has the definitive list of what's actually available.

## Example: The Gemini 3 Model Name (2025-12-08)

**What happened:**
- User requested "Gemini 3" for Smart LLM
- Assumed model ID format: `gemini-3.0-pro` (following semantic versioning pattern)
- Vertex AI returned 404: model not found
- Checked UI dropdown → actual name is `gemini-3-pro-preview`

**What should have happened:**
- Check the model selector dropdown in the running app first
- Or query the Vertex AI models API to get exact model IDs
- Never assume naming conventions are consistent

**Lesson:**
Google's model naming is inconsistent. Veo uses `veo-3.0-generate-001` (with `.0`), but Gemini uses `gemini-3-pro-preview` (no `.0`, with `-preview`). The dropdown listing actual available models was the primary source sitting right there.

---

## Reminder

When you catch yourself thinking "I'll just assume this works based on what I found online" - STOP. Ask:

1. Can I verify this from the primary source?
2. Do I have the tools to do so?
3. Is the cost of verification less than the cost of being wrong?

If yes to all three: **Verify.**

---

## Related Protocols

- **🧹 Housecleaning Protocol**: `docs/🧹housecleaning_protocol_ALWAYS_READ.md` - Memory management, code cultivation, continuous improvement
- **Animation Guide**: `docs/ANIME_ANIMATION_GUIDE.md` - Anime.js patterns and best practices

---

*This document exists because we learned something together. Update it when we learn more.*
