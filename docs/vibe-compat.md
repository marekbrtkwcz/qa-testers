# Vibe 3.2.9 compatibility notes

These notes describe how this project behaves on Mistral Vibe 3.2.9.

- Plugin agents are subagents only.
- Subagent sessions do not inherit MCP servers; run MCP-dependent work in the root conversation or root orchestrator skill.
- Child sessions cannot spawn nested subagents.
- Rules and guides are knowledge/documentation, not automatic path-scoped rules.
- Hook scripts require Node.js; see the *Tool versions* section in [README.md](../README.md) for MCP runtime prerequisites.
