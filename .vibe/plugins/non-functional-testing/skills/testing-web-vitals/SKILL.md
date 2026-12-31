---
name: testing-web-vitals
description: 'Measures and interprets browser-side performance with Core Web Vitals (LCP, INP, CLS) using Chrome DevTools performance traces and Lighthouse, sets budgets tied to user-facing targets, and reports regressions with evidence. Use when a page feels slow, when a release may have regressed frontend speed, when LCP/INP/CLS or Lighthouse scores need measuring or interpreting, or when a frontend performance budget needs defining. Runs in the root conversation via the qa_chrome_devtools MCP server (named-config subagents lack MCP — docs/vibe-compat.md). For backend load, capacity, and latency testing use testing-performance-and-load; for trending metrics across releases use analyzing-quality-metrics or tracking-quality-trends; for CI job wiring use automating-ci-test-pipelines.'
argument-hint: 'URL or user flow, device class (mobile/desktop), lab vs field data available, and the target budget or SLO if one exists'
user-invocable: true
disable-model-invocation: false
---

# Testing Web Vitals (browser-side performance)

Use this skill when the question is **how fast the page is for a user in a browser** — not how much load the backend survives. It complements `testing-performance-and-load`, which owns backend load, capacity, and latency; the two answer different questions and are routinely confused.

Most frontend performance work produces a Lighthouse score nobody acts on. The two causes are always the same: **conditions that were never stated** (device, network, cache state — a lab number without them is not comparable to anything), and **a metric reported without its attribution** ("LCP is 4 seconds" is an observation; "LCP is 4 seconds because the hero image is render-blocking and unpreloaded" is a finding).

## When to Use

Route by question before measuring:

| The question | Use |
| --- | --- |
| Can the backend survive the load? | `testing-performance-and-load` (k6/Artillery) |
| How fast does the page load / respond / stay stable for a user? | **this skill** |
| Did this release regress frontend speed? | **this skill** (regression comparison) |
| What should our frontend performance budget be? | **this skill** |
| Is the UI visually regressing? | `running-visual-regression-tests` |
| Is the page accessible? | `auditing-accessibility` (Lighthouse a11y audits overlap) |
| Are E2E journeys functionally correct? | `writing-e2e-tests` |
| Should frontend metrics be trended across releases? | `analyzing-quality-metrics` |

Trigger phrases: "the page feels slow", "LCP / INP / CLS", "Lighthouse score dropped", "Core Web Vitals", "frontend performance budget", "the new release made the site slower".

## Operating Principles

- **State the conditions before the number.** Device class, network and CPU emulation, cold vs warm cache, lab vs field — a lab number without them is not comparable to anything (see `./resources/measure-with-devtools.md`).
- **Percentiles, never averages — and field p75, not a single lab run, for user experience.** Lab traces are directional; field data (CrUX/RUM) at p75 is what users actually get (see `./resources/budgets-and-thresholds.md`).
- **A budget without a target is a guess.** Derive thresholds from a user need, a documented SLO, a competitor, or a baseline you intend to hold — same principle as the backend skill.
- **One variable per comparison.** Two runs that differ in device, network, cache state, and code tell you nothing about any of them.
- **Attribute before naming a cause.** Correlate the metric with trace evidence (LCP breakdown, INP phases, CLS shift sources) before naming a bottleneck.
- **MCP work happens in the root conversation.** On Vibe 3.2.10, subagents spawned from a named configuration do not inherit MCP servers (see `docs/vibe-compat.md`); run `qa_chrome_devtools` steps here, not in a delegated subagent.

## Workflow

### Phase 0: Name the question

One question per measurement: "is this page fast enough on mid-tier mobile?", "did release X regress LCP on the checkout page?", "what budget should we hold?". A measurement that tries to answer all three answers none.

### Phase 1: Set the conditions

Decide and record: device class (mobile vs desktop — mobile is the default assumption for user-facing pages), network and CPU emulation (the `emulate` tool of `qa_chrome_devtools`; consult its schema for current options), cold vs warm cache, and lab vs field. Then keep them fixed for every run in the comparison.

### Phase 2: Measure with `qa_chrome_devtools`

In the **root conversation** (on Vibe 3.2.10, named-configuration subagents do not inherit MCP). The tool map, with real signatures, is in `./resources/measure-with-devtools.md`. The shape:

1. `navigate_page` to the URL **before** starting a trace (required when `reload`/`autoStop` are set).
2. `performance_start_trace` with `reload: true` and `ignoreCache: true` for a cold-load measurement (or `ignoreCache: false` for warm); optionally `filePath` to save the raw trace as an artifact.
3. `performance_stop_trace` (or `autoStop`) and read the insight sets in the result.
4. `performance_analyze_insight` for the insights that matter — e.g. `LCPBreakdown`, `DocumentLatency` — using the `insightSetId` from the trace result's "Available insight sets" list.
5. `lighthouse_audit` for **non-performance** audits (accessibility, SEO, best practices; `mode: "navigation"` reloads, `"snapshot"` analyzes current state, `device` selects emulation). Note: Lighthouse here **excludes performance** — performance numbers come from the trace, not from this tool.
6. `list_network_requests` / `get_network_request` to attribute slow resources.

### Phase 3: Separate lab from field

Lab (DevTools trace, Lighthouse) is one run under stated conditions — directional, reproducible, good for attribution. Field (CrUX, RUM) is real users at p75 — what the business actually experiences. Report which one each number comes from, and never compare a lab run to a field p75 as if they were the same measurement (details in `./resources/budgets-and-thresholds.md`).

### Phase 4: Set or check the budget

Work through `./resources/budgets-and-thresholds.md`: the "good" thresholds (LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1, at p75), how to derive a project budget from a target, and how to set a regression budget against the last release under identical conditions.

### Phase 5: Interpret and attribute

Work through `./resources/interpret-and-report.md`: attribute LCP to its element and subparts, INP to the interaction and its phases, CLS to the shifting elements; use the common-causes table; correlate before naming a cause.

### Phase 6: Report and wire CI

Report format is in `./resources/interpret-and-report.md`: conditions up front, values with their percentile and lab/field label, the attributed cause with evidence, what the measurement does **not** tell you, and a recommendation. For CI, wire the job via `automating-ci-test-pipelines` and trend the metric via `analyzing-quality-metrics` — a lab-based gate needs generous thresholds or it flakes and gets disabled.

## Resource Map

- `./resources/measure-with-devtools.md` - Phase 1–2: the real `qa_chrome_devtools` tool signatures (trace start/stop, insight analysis, Lighthouse, emulation, network requests), cold vs warm, artifact saving, root-conversation constraint
- `./resources/budgets-and-thresholds.md` - Phase 3–4: "good" CWV thresholds and their ranges, lab vs field (p75), deriving budgets from targets, regression budgets, CI gate caution
- `./resources/interpret-and-report.md` - Phase 5–6: LCP/INP/CLS attribution workflow, common-causes table, report format, good vs bad reporting

## Related Skills

- `testing-performance-and-load` - backend load, capacity, latency (k6/Artillery); the other half of performance work
- `analyzing-quality-metrics` / `tracking-quality-trends` - trending frontend metrics across releases instead of one-off measurement
- `automating-ci-test-pipelines` - wiring the measurement into CI jobs and artifacts
- `assessing-release-readiness` - when a frontend performance result feeds a go/no-go decision
- `auditing-accessibility` - Lighthouse also audits accessibility/SEO; keep the concerns separate in the report
- `writing-e2e-tests` - functional browser journeys; performance measurement is a different question
- `running-visual-regression-tests` - visual regressions, not speed

MCP server: `qa_chrome_devtools` (`.vibe/config.toml`) — root conversation only.

## Definition of Done

This skill is complete when:

- the question is named (one per measurement) and the layer is confirmed as browser-side, not backend
- conditions are stated before the numbers: device, network/CPU emulation, cold vs warm cache, lab vs field
- measurements use the real `qa_chrome_devtools` tools in the root conversation, with traces saved as artifacts when useful
- every number carries its percentile and its lab/field label; no averages presented as user experience
- budgets trace to a target, SLO, competitor, or stated baseline; regression comparisons use identical conditions
- every named cause is correlated with trace evidence (insight, network request, shift source)
- the report states what the measurement does not tell you
- any CI gate has generous, deliberately-chosen thresholds and a trending plan

## References

- Core Web Vitals: https://web.dev/articles/vitals
- LCP: https://web.dev/articles/lcp · INP: https://web.dev/articles/inp · CLS: https://web.dev/articles/cls
- Lighthouse: https://developer.chrome.com/docs/lighthouse/overview
- Chrome DevTools performance panel: https://developer.chrome.com/docs/devtools/performance
