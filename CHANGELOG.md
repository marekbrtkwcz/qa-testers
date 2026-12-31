# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `api-playwright-test-developer` gained a `resources/` set (it was the only 191-line source skill with none): `auth-token-caching.md`, `fixture-teardown.md`, `schema-validation.md`, `data-driven-tables.md`, `hybrid-api-ui-seeding.md`, linked from a new Resource Map in the SKILL.md.
- `evals/activation-collisions.cases.jsonl` grew from 6 to 10 collision cases: code-review vs code-review-advanced, writing-unit-tests vs writing-unit-tests-quick, test-driven-development vs test-driven-development-quick, testing-api-contracts vs api-playwright-test-developer.
- `scripts/validate.mjs` gained `checkSkillTriggerCollisions()`: an advisory (non-blocking) report listing model-invocable skill pairs whose descriptions share rare trigger vocabulary without naming each other — the automated version of the manual collision analysis (31 pairs currently reported, top 10 printed, counted in the summary line). Being a heuristic it reports instead of failing, so new overlaps surface in CI logs when skills are added or reworded; verified with a tamper test (identical rare sentence injected into two unrelated descriptions → the pair is reported first; restored → gone). The optional upstream-residue check was deliberately skipped: the `src/` references in authoring skills are intentional multi-host documentation (audit claim 1C was disproven), so an allowlist would only rot.

## [0.3.0] - 2026-12-31

Plugin versions in this release: `test-automation` 0.2.1, `authoring` 0.1.1 and `always-on-skills` 0.1.2 — all patch bumps (fixes and doc corrections since 0.2.0). The other ten plugins are unchanged: `non-functional-testing` 0.2.0; `qa-core`, `quality-gates`, `print-tool-info`, `plan-explore-review-commit` 0.1.1; `ai-quality`, `api-testing`, `orchestration-basics`, `ui-api-automation`, `ui-api-automation-minimal` 0.1.0. The minor project bump reflects new repo tooling (the validator knowledge-constraints check and the evals suite), not new plugin functionality.

### Added

- `scripts/validate.mjs` gained `checkKnowledgeHostConstraints()`: it mirrors the Vibe host's knowledge-loading rules (verified in the 3.2.10 host source) — the frontmatter `name` must match the folder name and the host pattern, `description` must be 5-300 chars, `display_name` at most 100, `icon` at most 16, at most 100 knowledge folders per plugin, each `KNOWLEDGE.md` at most 256 KiB, and every knowledge folder needs its entrypoint file. Previously an invalid knowledge file passed validation and only failed at plugin load time. Every sub-check was seen failing first against tampered inputs (wrong name, 301-char description, over-long display_name/icon, oversized file, 103 folders, missing entrypoint).
- `evals/activation-collisions.cases.jsonl` + `evals/README.md`: first skill-eval suite for this collection — 6 collision cases between near-neighbour skills, prepared from a static description-overlap analysis of all 56 model-invocable skills. Status: prepared, not yet executed (runs require fresh host sessions; protocol in `testing-agent-skills`).

### Fixed

- The k6 offline hint in `scripts/validate.mjs` claimed only "the first run may need network access"; empirically `k6 x mcp` needs network on **every** run (automatic extension resolution) and exits 107 offline even with a warm build cache. The hint now states this.
- `docs/vibe-compat.md` rewritten against the 3.2.10 host source and dead-proxy experiments: `knowledge/` folders are host-loaded and validated (exact limits listed), `rules/` is not loaded at all, guides are knowledge folders and are loaded, `plugin.json` descriptions have no host length limit, and `qa_k6` requires network on every start.
- `always-on-skills` hook `appliesTo`: the monorepo patterns `*tests/*`, `*test/*`, `*e2e/*` compiled (via `globToRegExp`, where `*` becomes `.*`) to unanchored regexes that matched any directory merely ending in "test"/"tests" — `src/latest/index.ts`, `src/contest/score.ts`, `src/attest/verify.ts`, `src/fastest/cache.ts` and `src/contests/foo.ts` all received the unslop-tests reminder (each seen failing in new validator smoke cases before the fix). Replaced with segment-anchored `*/tests/*`, `*/test/*`, `*/e2e/*`; the root-level `tests/*`, `test/*`, `e2e/*` patterns are kept. Hook smoke tests 25 → 32.
- `evals/activation-collisions.cases.jsonl` notes claimed `writing-unit-tests` is always-on in this workspace; only `unslop-tests` and `unslop-answers` are (the evals README stated it correctly). Notes corrected, and the unslop-answers collision case no longer lists the always-on `unslop-tests` under `expect_inactive`.
- `README.md`: Project Structure now lists `evals/`; the Validation section documents `--skip-k6-mcp` for offline runs.
- `README.md` k6 instructions: the Debian/Ubuntu row documented the apt-repo + keyserver install that fails on machines without dirmngr/keyserver access (it broke CI before the workflow switched to the pinned .deb); the row now uses the same pinned-.deb install as CI, the update table no longer assumes an apt repo, and the update paragraph calls out keeping the CI pin and the versions doc in sync.

### Changed

- Skill descriptions now name their nearest neighbour so activation routing is deterministic: `writing-unit-tests` points to `unslop-tests` for auditing existing tests (and vice versa for writing/backfilling), `creating-plugins` points to `creating-hooks` for authoring a hook (and vice versa for packaging). A static overlap analysis found both pairs claiming the same trigger vocabulary ("review test code", hooks inside plugins) without naming each other. The first sentence of each description is unchanged, so `docs/skills-index.md` needed no regeneration (validator-verified).

## [0.2.0] - 2026-12-31

Plugin versions in this release: `non-functional-testing` 0.2.0 and `test-automation` 0.2.0 (new functionality since 0.1.0); `qa-core`, `quality-gates`, `always-on-skills`, `print-tool-info`, `plan-explore-review-commit` 0.1.1 (fixes and doc corrections). The other six plugins (`ai-quality`, `api-testing`, `authoring`, `orchestration-basics`, `ui-api-automation`, `ui-api-automation-minimal`) are unchanged since 0.1.0 and remain at 0.1.0.

### Fixed

- Plugin agent `description` length: `scripts/validate.mjs` now enforces the host's 300-character limit on agent descriptions, so an over-long description fails validation (and CI) instead of only failing at plugin load time. The `performance-engineer` and `security-auditor` descriptions were shortened to 261 and 247 chars for the same reason.
- `docs/skills-index.md` was stale: the `static-code-analysis-typescript` row still described the pre-Biome ESLint/Prettier setup. Regenerated with the new `node scripts/validate.mjs --write-index`.
- `tests/perf/templates/load.ts` imported `https://jslib.k6.io/...`, which `tsc --noEmit` cannot resolve (TS2307). Added `tests/perf/templates/remote-modules.d.ts` declaring `https://jslib.k6.io/*` modules, so the documented CI type-check of the k6 templates actually passes.
- Stale path in `testing-performance-and-load/SKILL.md`: the TypeScript example ran k6 against `load.ts` directly in `tests/perf/`, but the template lives at `tests/perf/templates/load.ts`. Fixed the reference.
- CI `Validate` was red on `main`: the `Install k6` step failed on GitHub-hosted runners (`gpg: can't connect to the dirmngr` / `keyserver receive failed: No dirmngr`, exit 2). The step now downloads the pinned `k6-v2.4.0-linux-amd64.deb` straight from the `grafana/k6` GitHub releases instead of configuring the apt repo with a keyserver.
- `qa_playwright` in `.vibe/config.toml` started `npx @playwright/mcp@0.0.88` without `--yes` (unlike `qa_chrome_devtools`); added `--yes` so the server start is non-interactive and deterministic on fresh machines.
- `tests/perf/templates/spike.ts`: the `http_req_duration{phase:recovery}` threshold never saw a single sample (no request set the `phase` tag) and k6 passes submetric thresholds with zero samples silently — verified against a 700 ms server: exit 0 with `p(95)=0s`. The template now runs two scenarios (`spike` + `recovery` with `startTime`) tagged `phase:spike` / `phase:recovery`, so the recovery threshold is live (the same slow server now exits 99).
- The k6 example in `performance-engineer.toml` declared thresholds (`http_req_duration{name:checkout}`, `checkout_completed`) that its `default()` never produced; the example now POSTs to `/api/checkout` tagged `name: 'checkout'` and increments a `Counter('checkout_completed')`.
- `static-code-analysis-typescript`: `example-configs.md` mixed the removed Biome 1.x key `organizeImports` with the 2.x `assist` key — Biome 2.0.0 rejects the file (`unknown key 'organizeImports'`, verified by running `biome check`). Removed the legacy key and fixed `SKILL.md`: Biome 2.x `assist` syntax, the ncu CI gate now uses `--errorLevel 2` (the default exits 0 even when updates exist, verified), the `deps:upgrade` description no longer claims "within semver range" (default ncu proposes majors, verified: `chalk ^4.1.2 → ^6.0.1`), and the misleading "Biome handles transpilation" note was corrected.
- Stale `.js` references to the k6 TypeScript templates fixed: `README.md` (dashboard quickstart ran the load template with a `.js` extension) and `testing-performance-and-load/resources/k6-recipes.md` (CI example ran the CI-check template as `.js` directly in `tests/perf/`); both now point at the `.ts` templates under `tests/perf/templates/`, and the README type-check command now matches CI (`cd tests/perf && npm install --no-save typescript @types/k6 && npx tsc --noEmit -p tsconfig.json`).
- MCP docs aligned with `.vibe/config.toml` and the Vibe 3.2.9 subagent limitation: `tests/perf/templates/README.md` no longer sends the reader to the `performance-engineer` subagent via `qa_k6` (subagents do not inherit MCP — root conversation only) and documents the `tests/perf` working directory; `security-auditor.toml` Phase 5 states the same constraint; the `## MCP servers` sections of the `non-functional-testing` and `test-automation` plugin READMEs now match the pinned commands (`--preload`, `npx --yes`, `@1.17.0`, plus the previously missing `qa_k6` entry in `test-automation`), and `plan-explore-review-commit/README.md` gained the section for `perc-qa-strategist`'s `qa_k6` tools.
- Biome-first wording replaced ESLint/Prettier-era defaults: `qa-core/rules/quality-gate-workflows.md` (and its `KNOWLEDGE.md` copy) gained the Biome equivalent of the warnings-pass-silently anti-pattern, `deriving-a-quality-contract/resources/approach-catalog.md` lists Biome as the default lint/format tool (ESLint/Prettier as legacy), and the `generating-quality-gate-workflows` GitHub/GitLab job examples use `biome lint --error-on-warnings` / `biome format`.
- `docs/latest-versions.md` title date fixed („styczeń 2026" → „grudzień 2026", matching the 2026-12-30 update line); `.gitignore` gained the final newline required by `.editorconfig`; `quality-contract-architect.toml` now names both lint tools in its fake-gate example.
- `print-tool-info` hook leaked secrets in `PRINT_TOOL_INFO_INCLUDE_VALUES=1` mode when they were embedded in string values: `Authorization: Basic <base64>` left the base64 credential visible (only the word `Basic` was redacted) and a multi-cookie `Cookie: a=1; b=secret2` header leaked every cookie after the first. Redaction now covers the credential after any auth scheme (Bearer/Basic/Token/Digest) and the whole Cookie/Set-Cookie header value. New hook smoke tests lock this in (Basic auth, multi-cookie) — both seen failing before the fix.
- `always-on-skills` hook `appliesTo` patterns (`tests/*`, `test/*`, `e2e/*`) were anchored at the path start, so monorepo files like `packages/app/tests/foo.ts` never received the unslop-tests reminder; added `*tests/*`, `*test/*`, `*e2e/*` (anchoring verified in `always-on-skills.cjs` `globToRegExp`, plus a new monorepo smoke test seen failing before the fix).

### Added

- `scripts/validate.mjs` gained four checks: agent `description` length (max 300, matching the host), `docs/skills-index.md` freshness (regenerate with `node scripts/validate.mjs --write-index`), frontmatter validation of `rules/*.md` files, and stale repo-path detection in Markdown/agent docs — a reference to a repo file that moved (same basename exists elsewhere under the same top-level directory) fails validation and names the new location. The summary line now also reports the rule count.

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
- `scripts/validate.mjs` gained `checkKnowledgeSync()`: the derived `KNOWLEDGE.md` copies of `rules/*.md` are compared body-to-body (frontmatter and the trailing "## Vibe scope note" section excluded), so a future rule edit cannot silently desynchronize the copy. The summary line now reports the knowledge-sync count.
- `scripts/validate.mjs` hardening: stale-path detection now also matches by script stem, so a `.js` → `.ts` rename can no longer slip through (previously only identical basenames matched — verified with a red test); the `k6 x mcp` smoke test reads the `qa_k6` command/args from `.vibe/config.toml` instead of hardcoded values and supports `--skip-k6-mcp` for offline environments (the failure message says so); agent `description` parsing accepts TOML `"""…"""` and `'…'` strings, and MCP `args` arrays are parsed with a TOML-aware scanner (single quotes, `#` comments) instead of `JSON.parse`.
- `scripts/validate.mjs` gained `checkMcpReadmeDocs()`: every `## MCP servers` bullet in a plugin README must byte-match the command reconstructed from `.vibe/config.toml`, and a plugin whose agents use a `qa_*` server must document it in its own README. It immediately caught three more drifted READMEs (`qa-core`, `ui-api-automation`, `ui-api-automation-minimal` still showed `qa_playwright` without `--yes`).
- `scripts/validate.mjs` gained `checkVersionDocs()`: the „co mamy zpinowane" table in `docs/latest-versions.md` must match the real pins (MCP package versions from `.vibe/config.toml`, Node.js and k6 from `.github/workflows/validate.yml`), and the Status column must not contradict the numbers. It caught the stale `Node.js (CI) 26.15.0` row — CI has pinned 26.15.1 since the CI fix.

### Changed

- Normalized `disable-model-invocation` in skill frontmatter: 56 `SKILL.md` files now declare `disable-model-invocation: false` explicitly, so every one of the 98 skills states whether it is a model-invocable skill (56) or a user-only command (42, already `true`).
- Authoring plugin cleanup: the `authoring` plugin description, README, `skill-librarian` agent description, and authoring skills/resources now refer to this project's Vibe-only plugin format (hand-maintained files under `.vibe/plugins/`) instead of the removed upstream single-source/build format.
- `.vibe/plugins/README.md` now documents the imperative-command / gerund-skill naming convention.
- `.gitignore` also ignores `.qa/` and `.ai-outputs/`.
- `.github/workflows/validate.yml` now installs k6 from a pinned `.deb` downloaded from the `grafana/k6` GitHub releases (v2.4.0), so the validator's k6 minimum-version check and the `k6 x mcp` JSON-RPC smoke test run in CI instead of being silently skipped, and type-checks the k6 TypeScript templates (`npm install --no-save typescript @types/k6 && npx tsc --noEmit -p tests/perf/tsconfig.json`). Job timeout raised from 5 to 10 minutes for the install/npm steps. `setup-node` pinned to 26.15.1 (was 26.15.0) to match the local toolchain and `docs/latest-versions.md`.
- `CONTRIBUTING.md` clarifies the skill naming convention: a command with no gerund counterpart is standalone and should say so in its body.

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
