# qa-core — Mistral Vibe

Test design, planning, exploratory testing, requirements traceability and bug reporting.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `qa-core:designing-functional-tests`
- `qa-core:designing-test-data`
- `qa-core:handling-sensitive-test-data`
- `qa-core:planning-exploratory-testing`
- `qa-core:requirements-test-coverage-mapper`
- `qa-core:tracing-requirements-to-code`
- `qa-core:verifying-acceptance-criteria`
- `qa-core:reporting-bugs`
- `qa-core:communicating-quality-findings`
- `qa-core:documenting-test-suites`
- `qa-core:prd-generator`
- `qa-core:create-test-plan`
- `qa-core:test-plan-basic`
- `qa-core:qa-strategy`
- `qa-core:review-requirements`
- `qa-core:regression-scope`
- `qa-core:manual-test-cases`
- `qa-core:derive-test-cases-from-code`
- `qa-core:generate-gherkin-scenarios`
- `qa-core:generate-exploratory-charters`
- `qa-core:generate-test-data`
- `qa-core:map-requirements-coverage`
- `qa-core:verify-acceptance-criteria`
- `qa-core:bug-report`
- `qa-core:explain-code`
- `qa-core:edge-case-scenario-generator`

## Subagents

- `qa-core:qa-strategist` — Turns a feature, user story, API spec or change into a risk-sorted scenario matrix that leads with what can fail: boundary values, negative paths, OWASP Top 10 attacks, abuse…
- `qa-core:test-planner` — Explores a web application and its API with a browser, then writes a risk-prioritized test plan with reproducible UI, API and integration scenarios; also turns requirements, code…
- `qa-core:rubber-duck` — Guides a tester to the root cause of a failing test, flaky check or runtime bug through one evidence-anchored question at a time, reading the workspace for context but never…
- `qa-core:ai-architect` — Runs AI-assisted test generation in two reviewed stages (the Beyond Codegen 2.0 approach): first a risk-based BDD scenario set with edge cases and state validation, then, only…

## Knowledge

- `qa-core:api-playwright-tests` (documentation; no automatic path scope)
- `qa-core:commit-trailers` (documentation; no automatic path scope)
- `qa-core:e2e-playwright` (documentation; no automatic path scope)
- `qa-core:llm-evals` (documentation; no automatic path scope)
- `qa-core:page-objects` (documentation; no automatic path scope)
- `qa-core:playwright-typescript` (documentation; no automatic path scope)
- `qa-core:quality-gate-workflows` (documentation; no automatic path scope)
- `qa-core:typescript-style` (documentation; no automatic path scope)
- `qa-core:beyond-codegen` (documentation; no automatic path scope)

## MCP servers

Shared project configuration: `.vibe/config.toml`.

- `qa_playwright` (source: `playwright`): `npx --yes @playwright/mcp@0.0.88 --caps vision,pdf,devtools,network,storage,config,testing --ignore-https-errors --timeout-action 30000 --timeout-navigation 180000 --timeout-settle 2000 --image-responses allow --snapshot-boxes --snapshot-mode full`

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; use the root conversation for MCP-dependent steps.

