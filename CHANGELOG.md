# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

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
