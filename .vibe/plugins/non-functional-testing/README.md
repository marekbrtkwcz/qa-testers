# non-functional-testing — Mistral Vibe

Accessibility, performance and load, and application security testing.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `non-functional-testing:auditing-accessibility`
- `non-functional-testing:testing-performance-and-load`
- `non-functional-testing:testing-web-vitals`
- `non-functional-testing:testing-application-security`
- `non-functional-testing:a11y-webpage-audit`
- `non-functional-testing:a11y-audit-deep-dive`
- `non-functional-testing:performance-reliability-plan`

## Subagents

- `non-functional-testing:accessibility-expert` — Reviews, fixes and tests web UI code against WCAG 2.2 Level AA - semantics, ARIA, keyboard and focus, contrast, forms, dynamic content - citing the success criterion for every…
- `non-functional-testing:performance-engineer` — Designs, runs and interprets performance and load tests with k6: workload modelling, SLO thresholds, load/stress/spike/soak shapes, percentile analysis, CI perf gates.
- `non-functional-testing:security-auditor` — Applies OWASP-informed security testing: authorization gate, role/permission matrices, IDOR and access control checks at the API, session behaviour, security headers via DevTools, safe disclosure-path reporting.

## Knowledge

- None.

## MCP servers

Shared project configuration: `.vibe/config.toml`.

- `qa_chrome_devtools` (source: `chrome-devtools-mcp`): `npx --yes chrome-devtools-mcp@1.17.0 --categoryExtensions --categoryExperimentalThirdParty --categoryExperimentalWebmcp --categoryPwa --experimentalVision --experimentalDevtools --experimentalStructuredContent --experimentalIncludeAllPages --memoryDebugging --redactNetworkHeaders --no-usageStatistics`
- `qa_k6` (source: `k6`): `k6 x mcp --quiet --preload`
- `qa_playwright` (source: `playwright`): `npx --yes @playwright/mcp@0.0.88 --caps vision,pdf,devtools,network,storage,config,testing --ignore-https-errors --timeout-action 30000 --timeout-navigation 180000 --timeout-settle 2000 --image-responses allow --snapshot-boxes --snapshot-mode full`

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; use the root conversation for MCP-dependent steps.

