# ui-api-automation-minimal — Mistral Vibe

A compact UI + API pack with four helpers: explore (OpenAPI spec and/or the UI via Playwright MCP in the root conversation or the Playwright CLI in subagents), plan, set up a test framework if none exists, and implement tests, each returning the same handoff packet. Pick it for a small first batch of tests or a project without a test framework; for a full suite with review and verification stages, use ui-api-automation.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `ui-api-automation-minimal:ui-api-automation-minimal`

## Subagents

- `ui-api-automation-minimal:uiapi-min-coder` — Implements the UI or API test tasks it is assigned from a test plan, following the repository's conventions, and runs them before handing back. Use as the implementation step of…
- `ui-api-automation-minimal:uiapi-min-explorer` — Explores an OpenAPI spec or the running UI (through the Playwright CLI) and writes a short summary of structure, P0 journeys and flakiness risks to .ai-outputs/. Use as the…
- `ui-api-automation-minimal:uiapi-min-framework-starter` — Sets up a minimal Playwright test project (config, folders, one smoke run) when the repository has no usable test framework, and reports the existing setup otherwise. Use in the…
- `ui-api-automation-minimal:uiapi-min-planner` — Turns the exploration summaries into a short, prioritized test plan (P0 first) written to .ai-outputs/. Use as the planning step of the minimal UI + API pack.

## Guides

- [Minimal UI + API automation guide](GUIDE.md) — compact exploration, planning and implementation workflow.

## Knowledge

- `ui-api-automation-minimal:ui-api-automation-minimal-guide` (documentation; no automatic path scope)

## MCP servers

Shared project configuration: `.vibe/config.toml`.

- `qa_playwright` (source: `playwright`): `npx --yes @playwright/mcp@0.0.88 --caps vision,pdf,devtools,network,storage,config,testing --timeout-action 30000 --timeout-navigation 180000 --timeout-settle 2000 --image-responses allow --snapshot-boxes --snapshot-mode full`

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; use the root conversation for MCP-dependent steps.

