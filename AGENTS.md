# qa-testers

- This is a Vibe-only project. `.vibe/plugins/` and `.vibe/config.toml` are the hand-maintained project sources; there is no build step.
- Do not change global Vibe configuration or global MCP servers.
- Authoring skills that refer to `src/`, `bundles.yaml`, `scripts/build.js`, or npm build describe the upstream multi-host collection and are not applicable here; edit project-local files directly.
- MCP-dependent browser work is performed in the root conversation; do not delegate it to subagents because they do not inherit MCP.
- Validate project changes with `node scripts/validate.mjs`.
