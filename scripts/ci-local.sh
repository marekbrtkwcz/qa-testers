#!/usr/bin/env bash
# One local command equal to CI: .github/workflows/validate.yml runs exactly
# this script after setting up Node.js and k6. Requires node+npm, network
# access for npm/npx, and k6 on PATH.
# When k6 x mcp extension resolution is blocked by a proxy, append
# --skip-k6-mcp via VALIDATE_ARGS:
#   VALIDATE_ARGS="--skip-k6-mcp" bash scripts/ci-local.sh
# Fully offline (no npm/npx access): run `node scripts/validate.mjs --skip-k6-mcp`.
set -euo pipefail
cd "$(dirname "$0")/.."

# Exact versions for the template type-checks — no ranges, no @latest, so CI and
# local runs install the same bits. Bump together with docs/latest-versions.md.
TYPESCRIPT=7.1.2
TYPES_NODE=26.6.12
TYPES_K6=2.4.1
PLAYWRIGHT_TEST=1.66.1
AXE_PLAYWRIGHT=4.14.1
ZOD=4.6.7

# Type-check the k6 TypeScript templates (tsconfig has noEmit).
(
  cd tests/perf
  npm install --no-save "typescript@${TYPESCRIPT}" "@types/k6@${TYPES_K6}"
  npx tsc --noEmit -p tsconfig.json
)
# Type-check the Playwright a11y templates (tsconfig has noEmit).
(
  cd tests/a11y
  npm install --no-save "typescript@${TYPESCRIPT}" "@types/node@${TYPES_NODE}" "@playwright/test@${PLAYWRIGHT_TEST}" "@axe-core/playwright@${AXE_PLAYWRIGHT}"
  npx tsc --noEmit -p tsconfig.json
)
# Type-check the Playwright API + Zod v4 templates (tsconfig has noEmit).
(
  cd tests/api
  npm install --no-save "typescript@${TYPESCRIPT}" "@types/node@${TYPES_NODE}" "@playwright/test@${PLAYWRIGHT_TEST}" "zod@${ZOD}"
  npx tsc --noEmit -p tsconfig.json
)

node scripts/validate.mjs --smoke-all-mcp ${VALIDATE_ARGS:-}
