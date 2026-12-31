# Vibe 3.2.9 / 3.2.10 compatibility notes

These notes describe how this project behaves on Mistral Vibe 3.2.9 and 3.2.10.
Newer facts carry their verification method: *(host source)* = read in the 3.2.10
plugin loader (`vibe/core/plugins/_native.py` of the installed `mistral-vibe` package),
*(empirical)* = reproduced by running the command with network access forced to fail.

- Plugin agents are subagents only. (verified on 3.2.9)
- Subagent sessions do not inherit MCP servers; run MCP-dependent work in the root conversation or root orchestrator skill. (verified on 3.2.9)
- Child sessions cannot spawn nested subagents. (verified on 3.2.9)
- `rules/` directories are not loaded by the host at all — pure documentation *(host source: the plugin loader has no rules handling)*. Guides are different: a guide is a `knowledge/` folder and **is** loaded (next bullet).
- `knowledge/` folders **are** loaded and validated by the host *(host source: `_load_knowledge`)*: the frontmatter `name` must equal the folder name and match `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$` (max 64 chars), `description` must be 5-300 chars, `display_name` at most 100 chars, `icon` at most 16 chars, at most 100 folders per plugin, and each `KNOWLEDGE.md` at most 256 KiB. An invalid folder is skipped with a `plugin.knowledge.invalid` load issue — the same channel that rejects over-long agent descriptions. `scripts/validate.mjs` mirrors these limits in `checkKnowledgeHostConstraints()`.
- A plugin's `plugin.json` `description` has **no** host length limit *(host source: `_PluginManifest`)*; the 300-char limit applies to agent and knowledge descriptions only.
- `qa_k6` (`k6 x mcp`) needs network access on **every** start: automatic extension resolution queries the k6 catalog online, and with network forced to fail the command exits 107 before the MCP handshake — even with a warm build cache *(empirical: dead-proxy runs, warm and cold cache, k6 v2.4.0)*. Offline validation therefore requires `node scripts/validate.mjs --skip-k6-mcp`, and the `qa_k6` MCP server itself is unavailable offline.
- Hook scripts require Node.js; see the *Tool versions* section in [README.md](../README.md) for MCP runtime prerequisites.
