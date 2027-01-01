# orchestration-basics — Mistral Vibe

Three read-mostly helpers (planner, explorer, analyst) that show how to split analysis and planning across subagents to save context, with stop gates for the user. The skill runs in the root conversation and acts as the orchestrator — on Vibe 3.2.10 a spawned subagent cannot spawn further subagents, so no orchestrator agent is shipped. Start here to learn the pattern; it does not implement code. For a pipeline that also implements, reviews and commits, use plan-explore-review-commit.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- `orchestration-basics:orchestration-basics`

## Subagents

- `orchestration-basics:basics-analyst` — Analyzes code patterns, risks, technical debt and improvement opportunities with file-level evidence, and writes an analysis document. Use when the Orchestrator needs a grounded…
- `orchestration-basics:basics-explorer` — Maps a codebase read-only and breadth-first (structure, entry points, conventions, usages) and returns file paths with key findings. Use when the Orchestrator needs fast…
- `orchestration-basics:basics-planner` — Writes a research-driven, test-first phased plan with risks and success criteria from the findings it is given, and lists any research it still needs. Use when the Orchestrator…

## Guides

- [Orchestration basics guide](GUIDE.md) — planner/explorer/analyst workflow and stop gates.

## Knowledge

- `orchestration-basics:orchestration-basics-guide` (documentation; no automatic path scope)

