# QA Testers — Mistral Vibe

Native Mistral VibeCLI project plugins for QA, test automation, and quality engineering.

## Use

1. Open this folder in VibeCLI and trust the project folder when prompted.
2. Run `/reload-plugins`.
3. Inspect `/plugins`, `/skills`, `/mcp`, and `/hooks`.

All required plugin files are in `.vibe/plugins/`; no separate host output is needed.

## Included

- 13 native Vibe plugins.
- 98 skill entry points, 45 native subagents, and 15 knowledge entries.
- Playwright, k6, and Chrome DevTools MCP configurations where relevant.

## Vibe 3.2.9 notes

- Plugin agents are subagents only.
- Subagent sessions do not inherit MCP servers; run MCP-dependent work in the root conversation or root orchestrator skill.
- Child sessions cannot spawn nested subagents.
- Rules and guides are knowledge/documentation, not automatic path-scoped rules.
- Hook scripts require Node.js; Playwright requires `npx` and network access on first use.
