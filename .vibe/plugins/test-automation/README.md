# test-automation — Mistral Vibe

Unit tests, TDD, Playwright, mocking, visual regression, migration and test code review.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `test-automation:writing-unit-tests`
- `test-automation:writing-unit-tests-quick`
- `test-automation:writing-integration-tests`
- `test-automation:writing-e2e-tests`
- `test-automation:test-driven-development`
- `test-automation:test-driven-development-quick`
- `test-automation:mocking-network-and-time`
- `test-automation:migrating-tests-to-playwright`
- `test-automation:running-visual-regression-tests`
- `test-automation:stabilizing-flaky-tests`
- `test-automation:diagnosing-test-failures`
- `test-automation:automating-ci-test-pipelines`
- `test-automation:designing-test-automation-architecture`
- `test-automation:unslop-tests`
- `test-automation:code-review`
- `test-automation:code-review-advanced`
- `test-automation:static-code-analysis-typescript`
- `test-automation:fix-tests`
- `test-automation:explain-test-failure`
- `test-automation:analyze-test-results`
- `test-automation:stabilize-flaky-tests`
- `test-automation:test-generator`
- `test-automation:playwright-generate-test`
- `test-automation:playwright-explore-website`
- `test-automation:playwright-explore-website-requests`
- `test-automation:refactor-to-page-objects`
- `test-automation:migrate-tests-to-playwright`
- `test-automation:tech-debt-audit`

## Subagents

- `test-automation:test-automation-expert` — Designs and improves test automation across layers and frameworks - which behaviour to test at which level, tool and pattern choices, suite structure, CI integration, and…
- `test-automation:playwright-automation-engineer-ts` — Writes, extends and debugs individual Playwright Test specs in TypeScript within an existing setup - explores the live app, picks user-facing locators, uses web-first assertions,…
- `test-automation:playwright-automation-engineer-ts-detailed` — Sets up and restructures Playwright Test suites in TypeScript - config and projects, authentication via a setup project and storageState, the fixture layer, page objects, test…
- `test-automation:ui-test-automation` — Implements Playwright UI tests from a test plan through a documented, plan-first workflow - writes an action plan to .ai-outputs/ before acting, explores the app, implements with…
- `test-automation:test-code-reviewer` — Reviews automated test code in a file, folder, diff or PR for anti-patterns - fragile locators, hard-coded waits, weak or missing assertions, test interdependence, leaked…

## Knowledge

- None.

## MCP servers

Shared project configuration: `.vibe/config.toml`.

- `qa_chrome_devtools` (source: `chrome-devtools-mcp`): `npx --yes chrome-devtools-mcp@1.17.0 --categoryExtensions --categoryExperimentalThirdParty --categoryExperimentalWebmcp --categoryPwa --experimentalVision --experimentalDevtools --experimentalStructuredContent --experimentalIncludeAllPages --memoryDebugging --redactNetworkHeaders --no-usageStatistics`
- `qa_k6` (source: `k6`): `k6 x mcp --quiet --preload`
- `qa_playwright` (source: `playwright`): `npx --yes @playwright/mcp@0.0.88 --caps vision,pdf,devtools,network,storage,config,testing --ignore-https-errors --timeout-action 30000 --timeout-navigation 180000 --timeout-settle 2000 --image-responses allow --snapshot-boxes --snapshot-mode full`

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; use the root conversation for MCP-dependent steps.

