# k6 performance test templates

Ready-to-use starting points for each test shape. Copy the one you need into your
project's `tests/perf/` directory, set `BASE_URL`, and adjust the stages and
thresholds to your SLO.

| Template | Shape | Use when |
| --- | --- | --- |
| `load.js` | Ramp up → steady state → ramp down | Is it fast enough under normal peak load? |
| `stress.js` | Ramp arrival rate until failure | Where does it break? |
| `spike.js` | Baseline → sudden surge → recovery | Does it survive and recover from a campaign? |
| `soak.js` | Constant VUs for 4h+ | Does it degrade over hours (leak)? |
| `ci-check.js` | Short run, generous thresholds | CI regression gate on every PR |

## Running

```bash
# Local against a running app
k6 run --env BASE_URL=http://localhost:3000 tests/perf/templates/load.js

# With the built-in web dashboard (k6 v0.50+)
K6_WEB_DASHBOARD=true k6 run --env BASE_URL=https://staging.example.com tests/perf/templates/load.js
# Opens http://localhost:5665 — live graphs, no external service needed

# Export summary for CI artifacts
k6 run --summary-export=summary.json tests/perf/templates/ci-check.js

# Via the qa_k6 MCP server (in Vibe): ask the performance-engineer subagent
```

## Common env vars

| Variable | Purpose |
| --- | --- |
| `BASE_URL` | Target base URL |
| `K6_WEB_DASHBOARD` | `true` enables the built-in web dashboard on :5665 |
| `K6_WEB_DASHBOARD_PORT` | Change the dashboard port |
| `K6_SUMMARY_EXPORT` | Path to write the JSON summary |
| `K6_STATSD_ADDR` | Send metrics to StatsD |
| `K6_CLOUD_TOKEN` | k6 Cloud API token for cloud runs |

See the `testing-performance-and-load` skill for workload modelling and threshold derivation.
