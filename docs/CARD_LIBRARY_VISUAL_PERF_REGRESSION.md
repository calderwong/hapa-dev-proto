# Card Library Visual And Performance Regression

The Card Library visual QA harness verifies the master-ledger UI workflow without depending on live Overwind, local Hypercore data, webcam permissions, or production card records.

## Command

```bash
npm run card-library:visual-qa
```

The run writes artifacts to:

```text
artifacts/card-library-visual-qa/
```

Important outputs:

- `report.json`: timings, row counts, focus order, layout checks, pixel checks, and screenshot paths.
- `card-library-visual-fixture.html`: deterministic fixture page generated for the browser run.
- `card-library-first-load.png`
- `card-library-search-facet-group.png`
- `card-library-inspector-provenance.png`
- `card-library-fallback-empty.png`
- `card-library-large-list-scroll.png`
- `card-library-mobile-first-load.png`

## Coverage

The harness drives a deterministic 1,200-card master-ledger fixture through:

- first load under the `1000ms` usable-load budget
- search
- facet toggle
- group mode
- inspector open and provenance tab
- backend fallback banner
- empty results
- large-list virtual scroll
- keyboard focus order across search, filters, results, and inspector tabs

It also checks:

- major layout zones do not overlap
- filter/control/card text is not clipped
- visible thumbnails are not blank by DOM and screenshot pixel checks
- a narrow mobile viewport keeps controls readable

## Why This Is Deterministic

Live Overwind services remain covered by backend health and performance harnesses. This browser harness intentionally uses a local fixture so CI and local operators can reproduce visual regressions even when Elasticsearch, Redis, Postgres, or the master ledger artifact are unavailable.

Use `npm run card-library:perf` for 52k/100k synthetic backend timing and `npm run card-library:visual-qa` for browser UX timing and screenshot evidence.
