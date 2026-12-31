# Budgets & thresholds for Web Vitals

Use in Phases 3–4 of `testing-web-vitals`. Same principle as the backend skill: **a threshold without a target is a guess** — derive every number from a user need, a documented SLO, a competitor, or a baseline you intend to hold, and say which.

## 1. The "good" thresholds (field, p75)

| Metric | Good | Needs improvement | Poor |
| --- | --- | --- | --- |
| LCP (Largest Contentful Paint) | ≤ 2.5 s | 2.5–4 s | > 4 s |
| INP (Interaction to Next Paint) | ≤ 200 ms | 200–500 ms | > 500 ms |
| CLS (Cumulative Layout Shift) | ≤ 0.1 | 0.1–0.25 | > 0.25 |

These are the industry "good" boundaries, evaluated at the **75th percentile of real-user (field) data**, segmented by device class. They are a starting point for a budget, not a law: a content site and a checkout flow may justify different targets.

## 2. Lab vs field — never mix them in one comparison

- **Lab** (DevTools trace, Lighthouse): one run, your conditions, fully reproducible. Good for attribution and before/after comparisons **under identical conditions**. A single lab run is not a user experience.
- **Field** (CrUX, RUM): real users, real devices, reported at **p75** per metric. This is what "our users experience" means. Segment by device class — mobile and desktop p75 can differ wildly.
- Rules: never compare a lab run to a field p75 as if they were the same measurement; never report a lab single run as "our users see X"; when only lab data exists, say "lab, conditions stated" next to every number.

## 3. Deriving a project budget

Pick the source and say which one you used:

1. **User need / SLO** — "90% of checkouts must paint the confirmation under 2 s on mid-tier mobile" → derive LCP/INP targets from the flow.
2. **Competitor benchmark** — measure a comparable page under identical lab conditions.
3. **Current baseline** — "no worse than last release" is a valid regression budget when conditions are identical.

Write the budget as: metric, target value, percentile, device class, and data source (lab/field). "LCP < 2.5s" without the percentile and source is not a budget.

## 4. Regression budgets

- Compare **identical conditions**: same device emulation, same network/CPU profile, same cache state, same page state (data volume, auth). One variable per comparison — code changes only.
- Set the regression budget from the baseline's variance: if repeated baseline runs swing ±15%, a gate at +5% will flake. Either reduce variance (fix conditions) or set the gate outside the noise and say so.
- A regression budget is about **catching order-of-magnitude regressions early**, not measuring capacity — same role as the backend CI perf check.

## 5. CI gate caution

- Lab-based gates are noisy by nature. Set thresholds generously, run a fixed number of repetitions, and report the median — or gate on trend instead of a single run.
- A gate that flakes gets disabled and stays disabled. Prefer a trending check (`analyzing-quality-metrics`) over a hard single-run gate when the metric is noisy.
- Wire the job and artifacts via `automating-ci-test-pipelines`; save traces (`filePath`) as artifacts so a red gate is diagnosable after the fact.

## Good vs bad

```text
// bad: "LCP is 3.1s, we fail"
// no percentile, no device, no lab/field label, no target source — unactionable and uncomparable

// good: "LCP 3.1s at p75, mobile field (CrUX, last 28 days) vs budget 2.5s p75 mobile;
//        lab trace (mid-tier mobile emulation, cold cache) attributes 1.8s of it to the
//        unpreloaded hero image — see .qa/traces/home-cold-mobile.json.gz"
// conditions + percentile + source + budget + attributed cause + artifact
```
