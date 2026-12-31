# k6 performance test templates (TypeScript)

Ready-to-use starting points for each test shape, written in **TypeScript**.
k6 v0.57+ runs `.ts` files natively via esbuild — no build step needed.

| Template | Shape | Use when |
| --- | --- | --- |
| `load.ts` | Ramp up → steady state → ramp down | Is it fast enough under normal peak load? |
| `stress.ts` | Ramp arrival rate until failure | Where does it break? |
| `spike.ts` | Baseline → sudden surge → recovery | Does it survive and recover from a campaign? |
| `soak.ts` | Constant VUs for 4h+ | Does it degrade over hours (leak)? |
| `ci-check.ts` | Short run, generous thresholds | CI regression gate on every PR |

## TypeScript setup

k6 transpiles `.ts` on the fly — just run:

```bash
k6 run --env BASE_URL=http://localhost:3000 tests/perf/templates/load.ts
```

For IDE IntelliSense and type checking, install the k6 type definitions once — from `tests/perf/`, which holds the `tsconfig.json` (there is no `package.json` here, so `--no-save` keeps the repo clean; same as CI):

```bash
cd tests/perf
npm install --no-save typescript @types/k6
npx tsc --noEmit -p tsconfig.json   # type-check without emitting (tsconfig.json has noEmit: true)
```

## Running

```bash
# Local against a running app
k6 run --env BASE_URL=http://localhost:3000 tests/perf/templates/load.ts

# With the built-in web dashboard (k6 v0.50+)
K6_WEB_DASHBOARD=true k6 run --env BASE_URL=https://staging.example.com tests/perf/templates/load.ts
# Opens http://localhost:5665 — live graphs, no external service needed

# Export summary for CI artifacts
k6 run --summary-export=summary.json tests/perf/templates/ci-check.ts

# Via the qa_k6 MCP server (Vibe: run in the root conversation — on 3.2.10 named-configuration subagents like performance-engineer do not inherit MCP, see docs/vibe-compat.md)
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
