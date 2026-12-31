# plan-explore-review-commit — Mistral Vibe

A full delivery pipeline: a planner and an orchestrator drive architect, researcher, explorer, implementer, QA strategy, security, code review and docs subagents through small test-first phases, with a review and a user-approved commit after each. Pick it for multi-phase feature or refactoring work; for analysis and planning only, use orchestration-basics.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `plan-explore-review-commit:plan-explore-review-commit`

## Subagents

- `plan-explore-review-commit:perc-architect` — Evaluates architecture options for a decision, with trade-offs, NFR impact, a light threat model and test implications, in ADR-ready form. Use when the Orchestrator Agent or…
- `plan-explore-review-commit:perc-code-reviewer` — Reviews a phase's changed files for correctness, regressions, security, and test quality, and returns APPROVED, NEEDS_REVISION or FAILED with tiered issues; never edits. Use…
- `plan-explore-review-commit:perc-docs-writer` — Writes README sections, usage examples, API docs and release notes from the shipped change set. Use at closeout of a plan, or whenever user-facing behaviour or an API changed.
- `plan-explore-review-commit:perc-explorer` — Maps files, usages, patterns and entry points read-only and breadth-first, and returns a structured file list with findings. Use as the first discovery step before research,…
- `plan-explore-review-commit:perc-implementer` — Implements exactly one plan phase test-first with a minimal diff, runs the project's tests, linter and type-checker, and reports back with a proposed commit message; never…
- `plan-explore-review-commit:perc-orchestrator` — Drives a plan, implement, review and commit lifecycle across specialist subagents, one small test-first phase at a time, with stop gates before each commit. Use for multi-phase…
- `plan-explore-review-commit:perc-planner` — Writes a research-driven, test-first phased plan with NFRs, risks and acceptance criteria into the plan directory, ready for the Orchestrator Agent to execute. Use when a feature…
- `plan-explore-review-commit:perc-qa-strategist` — Designs a risk-based test strategy for a change: test levels, coverage map, quality gates and flakiness mitigation. Use when the test approach for a phase or plan is non-trivial.
- `plan-explore-review-commit:perc-researcher` — Researches a subsystem in depth and returns its conventions, key files, patterns, prior art and risks as structured findings, without planning or coding. Use after exploration…
- `plan-explore-review-commit:perc-security-auditor` — Reviews a change for security risk with a light threat model, OWASP mapping and concrete mitigations; never edits. Use as a quality gate when a phase touches auth, input…

## Knowledge

- `plan-explore-review-commit:plan-explore-review-commit-guide` (documentation; no automatic path scope)

## MCP servers

Shared project configuration: `.vibe/config.toml`.

- `qa_k6` (source: `k6`): `k6 x mcp --quiet --preload` — enabled for `perc-qa-strategist` (performance coverage planning).

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; use the root conversation for MCP-dependent steps.

