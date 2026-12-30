# quality-gates — Mistral Vibe

Quality contracts, change gates, waivers, release readiness, metrics and debt.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `quality-gates:deriving-a-quality-contract`
- `quality-gates:governing-quality-waivers`
- `quality-gates:scoping-change-relevance`
- `quality-gates:recording-change-intent`
- `quality-gates:verifying-change-coverage`
- `quality-gates:analyzing-regression-scope`
- `quality-gates:generating-quality-gate-workflows`
- `quality-gates:assessing-release-readiness`
- `quality-gates:assessing-comprehension-debt`
- `quality-gates:attesting-manual-verification`
- `quality-gates:analyzing-quality-metrics`
- `quality-gates:tracking-quality-trends`
- `quality-gates:tech-debt-analysis`
- `quality-gates:derive-quality-contract`
- `quality-gates:scope-change-gate`
- `quality-gates:record-change-intent`
- `quality-gates:audit-quality-debt`

## Subagents

- `quality-gates:change-gate-reviewer` — Reviews a single diff against the project quality contract: tags the change, scopes only the practices the change makes relevant, verifies diff coverage, checks that high-risk…
- `quality-gates:quality-contract-architect` — Derives and maintains a project quality contract - which testing practices are mandatory for this risk profile, maturity level and product surface - then reports the gap between…
- `quality-gates:quality-debt-auditor` — Audits the governance layer of a repository for three debts: technical (practices the quality contract requires but the repo lacks, or gates that cannot fail), intent (high-risk…
- `quality-gates:tech-debt-auditor` — Audits technical debt across a repository or a whole test suite - architecture, code, test-suite health, build and CI, dependencies, operations, documentation - and produces an…

## Knowledge

- `quality-gates:quality-governance` (documentation; no automatic path scope)

