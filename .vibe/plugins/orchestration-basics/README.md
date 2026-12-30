# orchestration-basics — Mistral Vibe

A minimal orchestrator with three read-mostly helpers (planner, explorer, analyst) that shows how to split analysis and planning across subagents to save context, with stop gates for the user. Start here to learn the pattern; it does not implement code. For a pipeline that also implements, reviews and commits, use plan-explore-review-commit.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `orchestration-basics:orchestration-basics`

## Subagents

- `orchestration-basics:basics-analyst` — Analyzes code patterns, risks, technical debt and improvement opportunities with file-level evidence, and writes an analysis document. Use when the Orchestrator needs a grounded…
- `orchestration-basics:basics-explorer` — Maps a codebase read-only and breadth-first (structure, entry points, conventions, usages) and returns file paths with key findings. Use when the Orchestrator needs fast…
- `orchestration-basics:basics-orchestrator` — Coordinates analysis and planning work across the Planner, Explorer and Analyst subagents, synthesizes their findings, and pauses at explicit stop gates for the user. Use for…
- `orchestration-basics:basics-planner` — Writes a research-driven, test-first phased plan with risks and success criteria from the findings it is given, and lists any research it still needs. Use when the Orchestrator…

## Knowledge

- `orchestration-basics:orchestration-basics-guide` (documentation; no automatic path scope)

