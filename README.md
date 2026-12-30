# QA Testers — Mistral Vibe

Native Mistral VibeCLI project plugins for QA, test automation, and quality engineering.

## Use

1. Open this folder in VibeCLI and trust the project folder when prompted.
2. Run `/reload-plugins`.
3. Inspect `/plugins`, `/skills`, `/mcp`, and `/hooks`.

Plugin files are in `.vibe/plugins/`; shared MCP configuration is in `.vibe/config.toml`. Both are hand-maintained sources for this Vibe-only project; no separate host output is needed.

## Project Structure

```
qa-testers/
├── .vibe/
│   ├── config.toml                     # Shared MCP servers: qa_playwright, qa_k6, qa_chrome_devtools (pinned versions)
│   └── plugins/                        # 13 native Vibe plugins (hand-maintained)
│       ├── ai-quality                  # Testing LLM features, guardrails, groundedness, agent skills
│       ├── always-on-skills            # Keeps always-apply skill invariants in force for the whole session
│       ├── api-testing                 # API test automation with Playwright and contract testing
│       ├── authoring                   # Creating skills, agents, prompts, instructions, hooks, plugins, packs
│       ├── non-functional-testing     # Accessibility, performance/load, and application security testing
│       ├── orchestration-basics        # Minimal orchestrator with planner/explorer/analyst helpers
│       ├── plan-explore-review-commit  # Full pipeline: plan, implement, review, commit phase by phase
│       ├── print-tool-info             # Logs tool name, argument keys, time, and cwd before each tool call
│       ├── qa-core                     # Test design, planning, exploratory testing, traceability, bug reports
│       ├── quality-gates               # Quality contracts, change gates, waivers, release readiness, metrics
│       ├── test-automation             # Unit tests, TDD, Playwright, mocking, visual regression, test review
│       ├── ui-api-automation           # Full UI + API suite: explore, plan, implement, review, verify
│       └── ui-api-automation-minimal   # Compact UI + API pack for a small first batch of tests
├── docs/
│   └── skills-index.md                 # Table of all 98 skills, generated from skill frontmatter
├── scripts/
│   └── validate.mjs                    # Project validator: structure, references, MCP config, hooks
├── AGENTS.md                           # Project rules for agents
├── CHANGELOG.md                        # Keep a Changelog format, SemVer
├── CONTRIBUTING.md                     # Contribution workflow and skill naming convention
└── README.md
```

## Included

- 13 native Vibe plugins.
- 98 skill entry points, 47 native subagents, and 15 knowledge entries.
- Shared Playwright, k6, and Chrome DevTools MCP configuration in `.vibe/config.toml`.

## Validation

Run `node scripts/validate.mjs`. It checks project structure, references, shared MCP configuration, the local k6 version (minimum `v0.50.0` for `k6 x mcp`, skipped when k6 is not installed), hook registration and hook smoke tests; it does not replace `/reload-plugins` or live MCP tests.

GitHub Actions runs the same command on every push and pull request (`.github/workflows/validate.yml`) and fails on a non-zero exit. The check is advisory until `Validate / validate` is configured as a required check in branch protection.

## Tool versions

- Node.js: the exact version is pinned in `.github/workflows/validate.yml`.
- Playwright MCP and Chrome DevTools MCP: exact package versions are pinned in `.vibe/config.toml`; both use `npx` and may need network access on first use. Validation rejects ranges and `@latest`.
- k6: the local baseline is `v2.4.0` from `k6 version`; install the binary separately. The validator asserts a minimum of `v0.50.0` when k6 is installed, because `k6 x mcp` (the `qa_k6` server in `.vibe/config.toml`) requires k6 v0.50.0 or newer; if `k6` is not on `PATH` the check is skipped with a note and does not fail.

These are configuration and local baselines, not live MCP interoperability results; the validator does not start MCP sessions.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow and the skill naming convention, and [AGENTS.md](AGENTS.md) for the project rules. Run `node scripts/validate.mjs` from the project root before committing.

## Vibe compatibility

Notes on how this project behaves on Vibe 3.2.9 (subagent MCP limits, hook runtime requirements) live in [docs/vibe-compat.md](docs/vibe-compat.md).
