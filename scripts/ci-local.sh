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

# Type-check the k6 TypeScript templates (tsconfig has noEmit).
(
  cd tests/perf
  npm ci --ignore-scripts --no-audit --no-fund
  npx --no-install tsc --noEmit -p tsconfig.json
)
# Type-check the Playwright a11y templates (tsconfig has noEmit).
(
  cd tests/a11y
  npm ci --ignore-scripts --no-audit --no-fund
  npx --no-install tsc --noEmit -p tsconfig.json
)
# Type-check the Playwright API + Zod v4 templates (tsconfig has noEmit).
(
  cd tests/api
  npm ci --ignore-scripts --no-audit --no-fund
  npx --no-install tsc --noEmit -p tsconfig.json
)

node scripts/validate.mjs --smoke-all-mcp ${VALIDATE_ARGS:-}
