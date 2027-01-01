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
│   └── plugins/                        # 16 native Vibe plugins (hand-maintained)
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
│       ├── secret-guard                # Pre-tool hook blocking/warning on high-confidence secrets before write/commit
│       ├── security-scope-guard        # Opt-in pre-tool hook enforcing .qa/authorized-targets.json (Phase 0 gate)
│       ├── test-automation             # Unit tests, TDD, Playwright, mocking, visual regression, test review
│       ├── test-slop-guard             # Post-tool hook flagging unwaived skips, waits, suppressions, expired waivers
│       ├── ui-api-automation           # Full UI + API suite: explore, plan, implement, review, verify
│       └── ui-api-automation-minimal   # Compact UI + API pack for a small first batch of tests
├── docs/
│   └── skills-index.md                 # Table of all 103 skills, generated from skill frontmatter
├── evals/
│   ├── activation-collisions.cases.jsonl  # Skill-eval collision cases (JSONL; 1 of 14 executed)
│   ├── pilot.py                          # Pilot runner: offline check by default, paid sessions with --real
│   ├── runs/                             # Records of executed eval runs
│   └── README.md                         # Suite convention and run protocol
├── scripts/
│   ├── audit-skips.mjs                 # Deterministic silent-skip & waiver-expiry scanner (markdown/JSON)
│   ├── check-versions.mjs              # Checks pinned & tracked tool versions against npm/GitHub releases
│   ├── ci-local.sh                     # One local command equal to CI: pinned tsc type-checks + validator
│   ├── validate.mjs                  # Project validator entry point (checks live in validate/lib/)
│   └── validate/lib/                 # Validator modules: util, plugins, skills, agents, evals, hooks, repo-scripts
├── tests/
│   ├── a11y/templates/                 # Playwright + @axe-core/playwright WCAG 2.2 AA templates
│   ├── api/templates/                  # Playwright APIRequestContext + Zod v4 contract templates
│   └── perf/
│       └── templates/                  # k6 script templates: load, stress, spike, soak, ci-check
├── .k6/
│   └── config.json                     # Project-local k6 defaults (summary stats, no color)
├── .githooks/
│   └── pre-commit                      # gitleaks git --staged (git config core.hooksPath .githooks)
├── .gitleaks.toml                      # gitleaks allowlist: only synthetic test fixtures
├── AGENTS.md                           # Project rules for agents
├── CHANGELOG.md                        # Keep a Changelog format, SemVer
├── CONTRIBUTING.md                     # Contribution workflow and skill naming convention
└── README.md
```

## Included

- 16 native Vibe plugins (including 5 hook plugins: `always-on-skills`, `print-tool-info`, `test-slop-guard`, `secret-guard`, and opt-in `security-scope-guard`).
- 103 skill entry points, 42 native subagents, 15 knowledge entries, and 6 native hooks.
- Shared Playwright, k6, and Chrome DevTools MCP configuration in `.vibe/config.toml`.
- Ready-to-use TypeScript starter templates under `tests/perf/templates/` (k6), `tests/a11y/templates/` (Playwright + axe-core), and `tests/api/templates/` (Playwright + Zod v4).

## Validation

Run `bash scripts/ci-local.sh` — the one local command that is exactly CI (`.github/workflows/validate.yml` runs the same script after setting up Node.js and k6). It type-checks the k6/a11y/API templates with pinned npm versions (the validator itself does not run `tsc`) and then runs the validator with `--smoke-all-mcp`. Behind a proxy that blocks `k6 x mcp` automatic extension resolution, run `VALIDATE_ARGS="--skip-k6-mcp" bash scripts/ci-local.sh`: `k6 x mcp` needs network access on every run and exits 107 before the handshake otherwise (see [docs/vibe-compat.md](docs/vibe-compat.md)). Fully offline (without npm/npx access), run `node scripts/validate.mjs --skip-k6-mcp` directly.

Run `node scripts/validate.mjs` alone for just the structural checks. It checks project structure, references, shared MCP configuration, the local k6 version (minimum `v0.50.0` for `k6 x mcp`, skipped when k6 is not installed), a live `k6 x mcp` JSON-RPC initialize smoke test (skipped when k6 is not installed), hook registration and hook smoke tests; it does not replace `/reload-plugins` or live MCP tests. Pass `--smoke-all-mcp` to also run the JSON-RPC initialize handshake for `qa_playwright` and `qa_chrome_devtools` (used in CI).

Additional repo scripts:
- `node scripts/check-versions.mjs [--pinned-only] [--json] [--fail-on-outdated]` — checks pinned and tracked tool versions against npm registry and GitHub Releases.
- `node scripts/audit-skips.mjs [dir] [--format markdown|json] [--fail-on-expired] [--fail-on-unwaived]` — deterministic silent-skip and waiver-expiry scanner supporting `audit-quality-debt` and `governing-quality-waivers`.

GitHub Actions runs a pinned [gitleaks](https://github.com/gitleaks/gitleaks) secret scan and then `bash scripts/ci-local.sh` on every push and pull request (`.github/workflows/validate.yml`) and fails on a non-zero exit. `Validate / validate` is configured as a required check on `main` in branch protection, so a red run blocks the merge.

## Secret scanning

Three layers, earliest first: the `secret-guard` Vibe pre-tool hook warns/blocks in-session (fail-open if Node.js is missing — see its README), `.githooks/pre-commit` runs `gitleaks git --staged` on every commit (enable once per clone with `git config core.hooksPath .githooks`; install gitleaks v8.30.1 from GitHub releases), and CI runs `gitleaks git` over the full history. `.gitleaks.toml` extends the default rules and allowlists only exact synthetic values in `scripts/validate/lib/hooks.mjs` and the historical `scripts/validate.mjs`; when gitleaks is on `PATH`, the validator verifies the current and historical allowlisted paths and detection outside them.

## Tool versions

- Node.js: the exact version is pinned in `.github/workflows/validate.yml`.
- Playwright MCP and Chrome DevTools MCP: exact package versions are pinned in `.vibe/config.toml`; both use `npx` and may need network access on first use. Validation rejects ranges and `@latest`.
- k6: the local baseline is `v2.4.0` from `k6 version`; install the binary separately. The validator asserts a minimum of `v0.50.0` when k6 is installed, because `k6 x mcp` (the `qa_k6` server in `.vibe/config.toml`) requires k6 v0.50.0 or newer; if `k6` is not on `PATH` the check is skipped with a note and does not fail. The validator also runs a `k6 x mcp` smoke test (JSON-RPC initialize handshake).

These are configuration and local baselines, not live MCP interoperability results; the validator only runs JSON-RPC `initialize` smoke handshakes, not full agent MCP sessions.

## Installing the tools

### k6

| OS | Command |
| --- | --- |
| Linux (Debian/Ubuntu) | `curl -fsSL -o /tmp/k6.deb https://github.com/grafana/k6/releases/download/vX.Y.Z/k6-vX.Y.Z-linux-amd64.deb && sudo apt-get install -y /tmp/k6.deb` — set `vX.Y.Z` to the version pinned in `.github/workflows/validate.yml` (`linux-arm64.deb` on ARM). No apt repo or keyserver needed; that method fails on machines without dirmngr/keyserver access (it broke CI before the workflow switched to the .deb). |
| Linux (Fedora/RHEL/CentOS) | `sudo dnf install https://dl.k6.io/rpm/repo.rpm && sudo dnf install k6` |
| Linux (Alpine) | `apk add k6` |
| Linux (Arch) | `pacman -S k6` |
| macOS (Homebrew) | `brew install k6` |
| macOS (MacPorts) | `sudo port install k6` |
| Windows (winget) | `winget install k6 --source winget` |
| Windows (Chocolatey) | `choco install k6` |
| Windows (Scoop) | `scoop install k6` |
| Any (Docker) | `docker run --rm -i grafana/k6 run - <script.js` |
| Any (binary) | Download from https://github.com/grafana/k6/releases |

Verify: `k6 version` — must print `v0.50.0` or newer for `k6 x mcp`.

### Node.js

Required for hook scripts and the validator. Install via [nvm](https://github.com/nvm-sh/nvm) or your package manager. The CI pins an exact version in `.github/workflows/validate.yml`.

### Playwright MCP and Chrome DevTools MCP

No separate install needed — both run via `npx` with pinned versions in `.vibe/config.toml`. First use downloads the package automatically.

## Updating the tools

| Tool | How to update |
| --- | --- |
| k6 | Debian/Ubuntu: download the newer pinned `.deb` from the k6 releases page and reinstall with `sudo apt-get install -y /tmp/k6.deb` · `brew upgrade k6` (macOS) · `winget upgrade k6` (Windows) |
| Playwright MCP | Bump the pinned version in `.vibe/config.toml` (`@playwright/mcp@X.Y.Z`) |
| Chrome DevTools MCP | Bump the pinned version in `.vibe/config.toml` (`chrome-devtools-mcp@X.Y.Z`) |
| Node.js | `nvm install <version>` and update `.github/workflows/validate.yml` |

After updating any pinned version, run `node scripts/validate.mjs` to confirm the new version passes all checks. Keep `.github/workflows/validate.yml` and `docs/latest-versions.md` in sync with any k6 or Node.js bump (the validator checks the doc side). Update `.vibe/config.toml` versions deliberately in their own commit so the diff is reviewable.

## k6 built-in dashboard

k6 ships a web dashboard — no external service required:

```bash
K6_WEB_DASHBOARD=true k6 run tests/perf/templates/load.ts
# Opens http://localhost:5665 — live VUs, RPS, p95/p99, error rate
```

Ready-made k6 script templates in **TypeScript** live in [`tests/perf/templates/`](tests/perf/templates/) (load, stress, spike, soak, CI check). k6 v0.57+ runs `.ts` natively via esbuild — no build step. Type-check (CI and locally) with `bash scripts/ci-local.sh`, which pins the npm versions and runs `tsc --noEmit` in `tests/perf`, `tests/a11y` and `tests/api` (see `.github/workflows/validate.yml`).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the contribution workflow and the skill naming convention, and [AGENTS.md](AGENTS.md) for the project rules. Run `node scripts/validate.mjs` from the project root before committing.

## Vibe compatibility

Notes on how this project behaves on Vibe 3.2.10 (subagent MCP limits, hook runtime requirements) live in [docs/vibe-compat.md](docs/vibe-compat.md).

## Latest library versions

A reference table of the newest stable versions of key JS/TS tools and libraries (Node.js, TypeScript, Biome, Playwright, Vitest, k6, etc.) as of 2026-12-31 lives in [docs/latest-versions.md](docs/latest-versions.md). Use it when bumping pinned versions in `.vibe/config.toml` or CI.
