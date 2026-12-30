# QA Testers — Mistral Vibe

Native Mistral VibeCLI project plugins for QA, test automation, and quality engineering.

## Use

1. Open this folder in VibeCLI and trust the project folder when prompted.
2. Run `/reload-plugins`.
3. Inspect `/plugins`, `/skills`, `/mcp`, and `/hooks`.

Plugin files are in `.vibe/plugins/`; shared MCP configuration is in `.vibe/config.toml`. Both are hand-maintained sources for this Vibe-only project; no separate host output is needed.

## Included

- 13 native Vibe plugins.
- 98 skill entry points, 45 native subagents, and 15 knowledge entries.
- Shared Playwright, k6, and Chrome DevTools MCP configuration in `.vibe/config.toml`.

## Validation

Run `node scripts/validate.mjs`. It checks project structure, references, shared MCP configuration and hook smoke tests; it does not replace `/reload-plugins` or live MCP tests.

## Vibe 3.2.9 notes

- Plugin agents are subagents only.
- Subagent sessions do not inherit MCP servers; run MCP-dependent work in the root conversation or root orchestrator skill.
- Child sessions cannot spawn nested subagents.
- Rules and guides are knowledge/documentation, not automatic path-scoped rules.
- Hook scripts require Node.js; Playwright requires `npx` and network access on first use.
