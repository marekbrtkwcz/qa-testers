# Vibe 3.2.10 compatibility notes

These notes describe how this project behaves on Mistral Vibe 3.2.10 (installed
2026-12-30; all 3.2.9-era citations in `.vibe/` were re-verified on 3.2.10 on
2026-12-31 and unified to 3.2.10).
Newer facts carry their verification method: *(host source)* = read in the 3.2.10
plugin loader (`vibe/core/plugins/_native.py` of the installed `mistral-vibe` package),
*(empirical)* = reproduced by running the command, or by spawning probe subagents
and observing their tool namespaces directly.

- Plugin agents are subagents only. *(host source: every plugin `agents/*.toml` declares `agent_type = "subagent"`; re-checked on 3.2.10, 2026-12-31)*
- Subagents spawned from a **named configuration** (plugin agents, built-in profiles such as `explore`) do **not** inherit MCP servers; run MCP-dependent work in the root conversation or root orchestrator skill. *(empirical, 2026-12-31, on 3.2.10: probe subagents spawned with `config_name` — `explore` and `orchestration-basics:basics-analyst` — saw only the `file_system`, `self`, `process` connector groups and `tools.mcp_k6` was undefined. Nuance verified the same day: a **generic** child spawned without `config_name` inherits the parent's full tool configuration including MCP — it listed all six `mcp_*` connector groups and successfully called `tools.mcp_k6.info()` and `tools.mcp_playwright.browser_snapshot()`.)*
- Child sessions cannot spawn nested subagents. *(empirical, 2026-12-31, on 3.2.10: `tools.agents` is undefined inside both generic and named-configuration children — `TypeError: Cannot read properties of undefined (reading 'spawn')`.)*
- Plugin agent `description` is capped at 300 chars; the host refuses to load a longer agent *(host source: `_native.py`, `description: str = Field(min_length=1, max_length=300)`, load issues `plugin.agent.invalid` / `plugin.agent.limit_exceeded`; mirrored by `AGENT_DESCRIPTION_MAX = 300` in `scripts/validate.mjs`)*.
- `rules/` directories are not loaded by the host at all — pure documentation *(host source: the plugin loader has no rules handling)*. Guides are different: a guide is a `knowledge/` folder and **is** loaded (next bullet).
- `knowledge/` folders **are** loaded and validated by the host *(host source: `_load_knowledge`)*: the frontmatter `name` must equal the folder name and match `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$` (max 64 chars), `description` must be 5-300 chars, `display_name` at most 100 chars, `icon` at most 16 chars, at most 100 folders per plugin, and each `KNOWLEDGE.md` at most 256 KiB. An invalid folder is skipped with a `plugin.knowledge.invalid` load issue — the same channel that rejects over-long agent descriptions. `scripts/validate.mjs` mirrors these limits in `checkKnowledgeHostConstraints()`.
- A plugin's `plugin.json` `description` has **no** host length limit *(host source: `_PluginManifest`)*; the 300-char limit applies to agent and knowledge descriptions only.
- `qa_k6` (`k6 x mcp`) needs network access on **every** start: automatic extension resolution queries the k6 catalog online, and with network forced to fail the command exits 107 before the MCP handshake — even with a warm build cache *(empirical: dead-proxy runs, warm and cold cache, k6 v2.4.0)*. Offline validation therefore requires `node scripts/validate.mjs --skip-k6-mcp`, and the `qa_k6` MCP server itself is unavailable offline.
- Hook scripts require Node.js; see the *Tool versions* section in [README.md](../README.md) for MCP runtime prerequisites.
