# Measuring with `qa_chrome_devtools`

Use in Phases 1–2 of `testing-web-vitals`. Tool names and signatures below were verified against the configured server (`chrome-devtools-mcp@1.17.0`, `.vibe/config.toml`) — if the pinned version changes, re-check the tool schemas before relying on a parameter.

**Constraint:** MCP servers are not inherited by subagent sessions — run every step below in the **root conversation** (see `docs/vibe-compat.md`).

## The tool map

| Step | Tool | Key parameters (verified) |
| --- | --- | --- |
| Go to the page | `navigate_page` | Navigate **before** starting a trace when `reload`/`autoStop` will be used |
| Start recording | `performance_start_trace` | `pageId` (required); `reload` (reload the page once tracing starts); `autoStop` (stop automatically); `ignoreCache` (bypass HTTP cache on reload → **cold** load); `filePath` (save raw trace, e.g. `trace.json.gz`) |
| Stop recording | `performance_stop_trace` | `pageId`; `filePath` to save the raw trace |
| Read insights | `performance_analyze_insight` | `pageId`; `insightSetId` — only IDs from the trace result's "Available insight sets" list; `insightName` — e.g. `LCPBreakdown`, `DocumentLatency` |
| Non-performance audits | `lighthouse_audit` | `pageId`; `mode`: `"navigation"` (reloads & audits) or `"snapshot"` (current state); `device`: `"desktop"`/`"mobile"`; `outputDirPath` for reports |
| Emulate conditions | `emulate` | CPU throttling, network conditions, device metrics — consult the tool schema for current options |
| Attribute resources | `list_network_requests`, `get_network_request` | which requests were slow, large, or blocking |
| Custom tracks | `performance_analyze_custom_track` | deeper trace analysis when the standard insights are not enough |

## Critical nuances

- **`lighthouse_audit` excludes performance.** Its own description says so: for performance audits, run `performance_start_trace`. Use Lighthouse here for accessibility/SEO/best-practices context, and keep those numbers separate from CWV in the report.
- **`performance_start_trace` is the performance tool.** Its description names the purpose directly: frontend performance issues and Core Web Vitals (LCP, INP, CLS).
- **Navigate before tracing.** The `reload`/`autoStop` parameters assume the page is already at the right URL — navigate first, then start the trace.
- **Cold vs warm is a parameter, not a vagary.** `ignoreCache: true` (with `reload`) measures a cold load; `false` measures warm. State which one every number comes from — they differ by orders of magnitude on image-heavy pages.
- **Save traces as artifacts.** `filePath` on start/stop writes the raw trace (`.json` or `.json.gz`); attach it to the report or CI artifacts so a number can be re-examined later.

## A minimal cold-load measurement sequence

1. `navigate_page` → target URL.
2. `emulate` → mid-tier mobile conditions (state what you set).
3. `performance_start_trace` with `reload: true`, `ignoreCache: true`, `autoStop: true`, `filePath: ".qa/traces/<page>-cold-mobile.json.gz"`.
4. Read the returned insight sets; `performance_analyze_insight` on `LCPBreakdown` and any insight flagged as needing attention.
5. `list_network_requests` → identify the slowest/largest resources.
6. Record conditions + numbers + artifact path in the report.

## What this tooling does not give you

- **Field data.** DevTools traces are lab measurements of one run under your conditions. Real-user p75 comes from CrUX/RUM — see `budgets-and-thresholds.md`.
- **Cross-browser numbers.** This server drives Chrome; Safari/Firefox behavior needs other tooling — say so when it matters.
- **Backend causality.** A slow TTFB shows up here as a symptom; the cause lives server-side (`testing-performance-and-load` territory).
