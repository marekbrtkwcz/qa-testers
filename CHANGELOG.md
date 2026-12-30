# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `docs/latest-versions.md`: reference table of the newest stable versions of key JS/TS tools as of 2026-12-30 (Node.js 26.15.1, TypeScript 7.1.2, Biome 2.6.12, Playwright 1.65.2 / MCP 0.0.88, Vitest 5.1.2, k6 2.4.0, chrome-devtools-mcp 1.17.0, React 19.3.1, Next.js 16.5.3, zod 4.6.7, etc.) with a status check against versions pinned in this project. Also references `npm-check-updates` for automated dependency bumps.
- `npm-check-updates` (ncu 23.x) documented as the dependency-update tool for TS/JS projects: `static-code-analysis-typescript` skill gained a "Dependency updates" section with `package.json` scripts (`deps:check`, `deps:upgrade`, `deps:upgrade:patch`/`:minor`, `deps:upgrade:interactive`), `.ncurc.json` config, `--filter`/`--reject`/`--target` options, one-at-a-time major bump workflow, and a CI gate example. `example-configs.md` updated with the same scripts.
- Biome as the only linter/formatter for TS/JS projects: `static-code-analysis-typescript` skill rewritten to Biome-only — `biome.json` (linter + formatter + organizeImports in one file), `package.json` scripts (`check`/`check:ci`/`lint`/`format`/`tsc:check`), Husky + lint-staged wiring, VS Code settings, CI quality gate. `resources/example-configs.md` now Biome-only with a migration section (`biome migrate eslint/prettier`); `resources/import-sorting.md` removed (Biome's built-in `organizeImports` replaces all import-sort plugins); `resources/troubleshooting.md` rewritten for Biome. ESLint/Prettier remain only as migration references.
- k6 hardening across the project:
  - `qa_k6` MCP server now starts with `--preload` (`.vibe/config.toml`) so the k6 documentation bundles are available from the first query.
  - `scripts/validate.mjs` gained a live `k6 x mcp` smoke test: it sends a JSON-RPC `initialize` handshake and verifies the server responds (skipped when k6 is not on `PATH`, same as the version check).
  - `tests/perf/templates/` with five ready-to-use k6 scripts in **TypeScript**: `load.ts`, `stress.ts`, `spike.ts`, `soak.ts`, `ci-check.ts`, plus a README documenting `K6_WEB_DASHBOARD`, TypeScript setup (`@types/k6`, `tsconfig.json`), and common env vars. k6 v0.57+ runs `.ts` natively via esbuild.
  - `tests/perf/tsconfig.json` for IDE IntelliSense and CI type checking (`npx tsc --noEmit`).
  - `.k6/config.json` with project-local k6 defaults (extended summary trend stats, no color, ms time unit).
  - `perc-qa-strategist` subagent now has `qa_k6` tools enabled for planning performance coverage.
  - `testing-performance-and-load` skill gained an "Output and dashboards" section: built-in web dashboard (`K6_WEB_DASHBOARD`), `--summary-export`, k6 Cloud, InfluxDB+Grafana, StatsD, CSV, JSON streaming.
  - README.md: "Installing the tools" section with per-OS k6 install commands (Linux apt/dnf/apk/Arch, macOS brew/MacPorts, Windows winget/choco/scoop, Docker, binary), Node.js, and MCP servers; "Updating the tools" table; k6 built-in dashboard quickstart.
- Two new subagents in `non-functional-testing`: `performance-engineer` (k6-based load/stress/spike/soak testing via `qa_k6`) and `security-auditor` (OWASP-informed security testing via `qa_chrome_devtools` and `qa_playwright` — authorization gate, IDOR/access-control matrix, session behaviour, security headers, disclosure-path reporting). Agent count: 45 → 47.
- `CONTRIBUTING.md` with the contribution workflow and the naming convention for skills: an imperative name (e.g. `fix-tests`) is a user-invocable command (`disable-model-invocation: true`) that delegates to its gerund counterpart; a gerund name (e.g. `fixing-tests`) is the model-invocable source skill holding `resources/` and the actual instructions.
- `.editorconfig` enforcing UTF-8, LF line endings, 2-space indentation, and final newlines (Markdown keeps trailing double spaces as hard line breaks).
- `CHANGELOG.md` (this file) and `docs/skills-index.md`, a table of all 98 skills generated from their frontmatter.

### Changed

- Normalized `disable-model-invocation` in skill frontmatter: 56 `SKILL.md` files now declare `disable-model-invocation: false` explicitly, so every one of the 98 skills states whether it is a model-invocable skill (56) or a user-only command (42, already `true`).
- Authoring plugin cleanup: the `authoring` plugin description, README, `skill-librarian` agent description, and authoring skills/resources now refer to this project's Vibe-only plugin format (hand-maintained files under `.vibe/plugins/`) instead of the removed upstream single-source/build format.
- `.vibe/plugins/README.md` now documents the imperative-command / gerund-skill naming convention.
- `.gitignore` also ignores `.qa/` and `.ai-outputs/`.

## [0.1.0] - 2026-12-30

### Added

- 13 native Vibe plugins under `.vibe/plugins/` (`ai-quality`, `always-on-skills`, `api-testing`, `authoring`, `non-functional-testing`, `orchestration-basics`, `plan-explore-review-commit`, `print-tool-info`, `qa-core`, `quality-gates`, `test-automation`, `ui-api-automation`, `ui-api-automation-minimal`) with 98 skill entry points, 45 native subagents, hooks, rules, guides, and 15 knowledge entries (`8f66a5a`).
- MCP integrations: shared project MCP configuration in `.vibe/config.toml` with the aliases `qa_playwright`, `qa_k6`, and `qa_chrome_devtools`, using exact pinned package versions for the `npx`-based servers (`8f66a5a`, consolidated in `0d77677`).
- `scripts/validate.mjs`: validates plugin manifests, skill frontmatter, resource references, the shared MCP configuration, hook registration, and runs hook smoke tests (`0d77677`, extended in `5b99d75` and `4962f05`).
- `AGENTS.md` with the project rules for this Vibe-only repository (`0d77677`).
- CI validation: `.github/workflows/validate.yml` runs the validator on every push and pull request with pinned action and Node.js versions (`4962f05`).
- Always-on skills hardening: the non-blocking hook contract is documented, runtime invariants are synchronized with skill frontmatter (`always-on-invariant`), and the always-on configuration is validated with a safe fallback (`5b99d75`).
- Hook hardening: registered hook commands are exercised by the validator and tool argument values are hidden by default (`4962f05`).
- MIT `LICENSE` and the initial `README.md` (`d0e6d75`).

### Changed

- Made the project Vibe-only: removed the multi-host source tree (`src/` skills/commands/agents/hooks/rules, generated `.github`, Codex, and Claude configs) and per-plugin `mcp.json` files; `.vibe/plugins/` and `.vibe/config.toml` are now the hand-maintained sources with no build step (`adebfc4`, `0d77677`).

### Fixed

- Vibe-only plugin structure and MCP configuration: removed stale `.vibe-generated` markers, consolidated project MCP settings into root `.vibe/config.toml` to avoid duplicate servers and subagent failures, and fixed agent definitions and skill references (`0d77677`).
