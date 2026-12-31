# ui-api-automation — Mistral Vibe

Explores an application (frontend through Playwright MCP, backend through its OpenAPI spec), plans coverage, implements UI and API tests, reviews them and runs them to a verified result. Pick it for a full suite with a review and verification stage; for a small first batch of tests, or a project that still needs a test framework set up, use ui-api-automation-minimal.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `ui-api-automation:ui-api-automation`

## Subagents

- `ui-api-automation:uiapi-be-implementer` — Implements API tests for the BE tasks of a test plan using the project's API test stack, and runs them before handing back. Use as the backend implementation step of the UI + API…
- `ui-api-automation:uiapi-fe-explorer` — Explores the running frontend through Playwright MCP, maps pages and user journeys, and records locator and flakiness risks plus prioritized FE test cases in .ai-outputs/. Use as…
- `ui-api-automation:uiapi-fe-implementer` — Implements Playwright UI tests for the FE tasks of a test plan, following the repository's conventions, and runs them before handing back. Use as the frontend implementation step…
- `ui-api-automation:uiapi-openapi-explorer` — Analyzes an OpenAPI/Swagger spec and the related code into an endpoint inventory and a prioritized BE test matrix, written to .ai-outputs/. Use as the backend exploration step of…
- `ui-api-automation:uiapi-orchestrator` — Coordinates exploration, planning, implementation, review and verification of UI and API tests across the pack's subagents, and returns one summary. Use when a web application…
- `ui-api-automation:uiapi-solution-reviewer` — Reviews the UI and API tests the pack implemented for assertion quality, locator robustness, flakiness, data isolation, secrets and fit with the plan, and returns tiered findings…
- `ui-api-automation:uiapi-test-planner` — Combines the OpenAPI and frontend exploration summaries into one prioritized, implementation-ready test plan with an FE/BE task split, written to .ai-outputs/. Use as the…
- `ui-api-automation:uiapi-test-runner` — Runs the new and affected test suites, diagnoses each failure from its output and trace, and reports pass/fail with suspected causes without editing code. Use as the final…

## Knowledge

- `ui-api-automation:ui-api-automation-guide` (documentation; no automatic path scope)

## MCP servers

Shared project configuration: `.vibe/config.toml`.

- `qa_playwright` (source: `playwright`): `npx --yes @playwright/mcp@0.0.88 --caps vision,pdf,devtools,network,storage,config,testing --ignore-https-errors --timeout-action 30000 --timeout-navigation 180000 --timeout-settle 2000 --image-responses allow --snapshot-boxes --snapshot-mode full`

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; use the root conversation for MCP-dependent steps.

