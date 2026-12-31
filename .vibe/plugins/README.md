# Mistral Vibe project plugins

16 hand-maintained plugins: 103 skill entry points (61 source skills, 38 commands, 4 pack orchestrators), 42 native subagents, 15 knowledge entries, and 6 native hooks.

## Source of truth

This repository is Vibe-only. Edit plugin files under `.vibe/plugins/` and shared MCP configuration in `.vibe/config.toml` directly; there is no build step. Global Vibe and MCP configuration is outside this repository and must not be changed by project tooling.

## Use

1. Trust this project folder in Vibe, then run `/reload-plugins`.
2. Inspect `/plugins`, `/skills`, `/mcp` and `/hooks` as applicable.
3. Start a new session after changing hooks. Plugin agents are subagents only; they are not primary `--agent` profiles.
4. Run `node scripts/validate.mjs` to check the hand-maintained structure, hook registration and hook smoke tests.

## Compatibility notes

- Commands are explicit, user-invocable skills with model invocation disabled; there is no separate native Vibe command component.
- Naming convention: an imperative skill name (e.g. `fix-tests`) is a user-invocable command (`disable-model-invocation: true`) that delegates to its gerund counterpart; a gerund name (e.g. `fixing-tests`) is the model-invocable source skill that holds `resources/` and the actual instructions.
- Rules and guides are knowledge/documentation. Their source `applyTo` globs are retained as documentation, not automatic path-scoped injection.
- Pack orchestrators are orchestrator skills that run in the root conversation — no orchestrator subagents are shipped. Tested on Vibe 3.2.10: the root can spawn one level, but child sessions have nested subagents disabled, so an orchestrator subagent could not spawn the children it exists to coordinate.
- MCP uses the shared project configuration in `.vibe/config.toml` with aliases `qa_playwright`, `qa_k6`, and `qa_chrome_devtools`, avoiding collisions with a configured user server. Playwright and Chrome DevTools MCP use exact `npx` pins from that file; the root README records the local k6 baseline.
- Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP servers; MCP-dependent agent steps must run in the root conversation or root orchestrator skill.
- Hook scripts require Node.js and use `PLUGIN_DATA` for persistent logs.

## Plugins

- `.vibe/plugins/qa-core/`
- `.vibe/plugins/test-automation/`
- `.vibe/plugins/api-testing/`
- `.vibe/plugins/non-functional-testing/`
- `.vibe/plugins/ai-quality/`
- `.vibe/plugins/quality-gates/`
- `.vibe/plugins/authoring/`
- `.vibe/plugins/orchestration-basics/`
- `.vibe/plugins/plan-explore-review-commit/`
- `.vibe/plugins/ui-api-automation/`
- `.vibe/plugins/ui-api-automation-minimal/`
- `.vibe/plugins/always-on-skills/`
- `.vibe/plugins/print-tool-info/`
- `.vibe/plugins/test-slop-guard/`
- `.vibe/plugins/secret-guard/`
- `.vibe/plugins/security-scope-guard/`
