# Interpreting & reporting Web Vitals

Use in Phases 5–6 of `testing-web-vitals`. The rule: **attribute before naming a cause.** A metric value is an observation; a cause needs trace evidence.

## 1. Attribution workflow per metric

### LCP (Largest Contentful Paint)

1. Identify the LCP **element** (from the trace insights).
2. Break it down with the `LCPBreakdown` insight (`performance_analyze_insight`): the subparts are **TTFB**, **resource load delay**, **resource load time**, **element render delay**.
3. Match the dominant subpart to its typical cause (table below) and verify with `list_network_requests` / `get_network_request` where relevant.

### INP (Interaction to Next Paint)

1. Identify the **interaction** that produced the worst INP (the trace insights name the target).
2. Split it into phases: **input delay**, **processing time**, **presentation delay**.
3. Long processing usually means long tasks on the main thread (heavy JS handlers, big re-renders); input delay usually means the main thread was already busy; presentation delay means the next frame was late.

### CLS (Cumulative Layout Shift)

1. Identify the **shift sources** — the elements that moved and what moved them (trace insights / Lighthouse layout-shift audits).
2. Typical causes: images/embeds without dimensions, late-loading content injected above existing content, web fonts swapping, banners/consent dialogs.

## 2. Common causes table

| Symptom | Typical causes | What to check |
| --- | --- | --- |
| High LCP, dominant TTFB | slow backend, no caching, redirects | server timing; `testing-performance-and-load` territory |
| High LCP, dominant load delay | hero image discovered late (CSS/JS-injected), no preload | resource discovery; preload hints |
| High LCP, dominant load time | huge unoptimized images, slow network | image formats/sizes (`list_network_requests`), compression |
| High LCP, render delay | render-blocking JS/CSS, client-side rendering | bundle size, blocking scripts |
| High INP, processing time | long tasks in event handlers, heavy re-renders | main-thread trace, long-task attribution |
| High INP, input delay | main thread busy from other work (hydration, third parties) | what runs before the interaction |
| High CLS | images without dimensions, late injected banners, font swap | shift sources in the trace |

A hypothesis without a correlating trace insight or network request is a guess — say "hypothesis" explicitly if you cannot verify it with the tools.

## 3. Report format

1. **Question** — one sentence (Phase 0).
2. **Conditions** — device, network/CPU emulation, cold/warm cache, lab vs field, date.
3. **Numbers** — each metric with value, percentile, lab/field label, and budget comparison.
4. **Attribution** — the dominant subpart/phase/shift source, with the insight or request that evidences it; trace artifact path.
5. **What this does not tell you** — e.g. "lab only, no field data", "Chrome only", "one page, not the flow".
6. **Recommendation** — what to change, and what to re-measure to confirm.

## 4. Good vs bad reporting

```text
// bad: "Lighthouse performance score dropped from 92 to 71, site is slower"
// no metric, no conditions, no attribution, no lab/field label — and note the score
// itself is a lab composite, not a user metric

// good: "Question: did release 2.4 regress checkout LCP on mobile?
//        Conditions: mid-tier mobile emulation, cold cache, lab trace (root conversation,
//        qa_chrome_devtools), artifact .qa/traces/checkout-cold-mobile.json.gz.
//        LCP 3.9s lab vs 2.6s on the previous release under identical conditions (+1.3s).
//        LCPBreakdown attributes +1.1s to resource load time of the summary image
//        (4.2 MB PNG, was 900 KB before — see get_network_request).
//        Does not tell us: field p75 impact (no CrUX data wired), Safari behavior.
//        Recommendation: re-encode the image to AVIF/WebP with explicit dimensions,
//        re-run the same trace, expect LCP back under 2.8s lab."
```

## 5. Routing after the report

- Backend-looking cause (TTFB) → `testing-performance-and-load`.
- Metric should be trended, not re-measured ad hoc → `analyzing-quality-metrics`.
- Gate in CI → `automating-ci-test-pipelines` (with the caution in `budgets-and-thresholds.md`).
- Release decision riding on the number → `assessing-release-readiness`.
