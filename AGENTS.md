# qa-testers

- This is a Vibe-only project. `.vibe/plugins/` and `.vibe/config.toml` are the hand-maintained project sources; there is no build step.
- Do not change global Vibe configuration or global MCP servers.
- Authoring skills that refer to `src/`, `bundles.yaml`, `scripts/build.js`, or npm build describe the upstream multi-host collection and are not applicable here; edit project-local files directly.
- MCP-dependent browser work is performed in the root conversation; do not delegate it to subagents — on Vibe 3.2.10, subagents spawned from a named configuration do not inherit MCP servers (see docs/vibe-compat.md).
- Validate project changes with `node scripts/validate.mjs`.
