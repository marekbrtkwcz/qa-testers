# Plugin Packaging Checklist

## Before packaging

- [ ] Each skill passes the `creating-skills` checklist and has been used on a real task.
- [ ] The skills are stable enough that an edit is not a release every week.
- [ ] The plugin is one capability or a group used together; grouping by topic was rejected.
- [ ] No two skills in the plugin compete for the same requests.
- [ ] Every command's `agent:` target ships in the same plugin.

## This project (Vibe-only)

- [ ] Only project-local files under `.vibe/plugins/` were edited; nothing there is generated, so there is no regeneration step.
- [ ] Every skill, command and agent lives in exactly one plugin folder.
- [ ] The plugin `description` in `plugin.json` says what is inside and when to install it.
- [ ] Every `resources/` file linked from a `SKILL.md` exists and every Resource Map link resolves (the validator checks this).
- [ ] `node scripts/validate.mjs` passes.

## A user's repository

- [ ] A manifest for each target host: `.github/plugin/plugin.json`, `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json` (or the location your Codex version reads).
- [ ] A marketplace entry for each target host, with the same `name`, `description` and `version` as the manifest.
- [ ] Codex marketplace entries have `policy.installation`, `policy.authentication` and `category`.
- [ ] Copilot `skills` and `agents` paths are relative to the plugin root and resolve.
- [ ] Skill folders are real copies of one source, not symlinks and not hand-edited copies.
- [ ] Codex agents ship as TOML files with copy instructions; MCP servers for Copilot are documented for manual setup.
- [ ] The README lists every skill with its resources, every command and agent, install commands per host, and prerequisites.

## Install test

- [ ] Added the marketplace and installed the plugin in each target host.
- [ ] In a new session, one skill triggered on a matching request and one command ran by name.
- [ ] The plugin's skills are not also installed by hand (they would load twice).

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `node scripts/validate.mjs` reports an unresolved resource or missing frontmatter | A file under `.vibe/plugins/` was moved, renamed or edited without updating references | Fix the project-local file and re-run `node scripts/validate.mjs` |
| Skill or agent not discovered | `name` / `display_name` does not match the folder, or a required frontmatter/TOML key is missing | Fix the frontmatter in the project-local file and re-run `node scripts/validate.mjs` |
| Command runs but the hand-off fails | The target agent lives in another plugin | Move the command or the agent so they share one plugin under `.vibe/plugins/` |
| Skill missing in Codex after install | Symlinked folder, or no new session | Use real files; start a new session |
| Agents missing in Codex | Codex does not load agents from plugins | Copy `codex/agents/*.toml` into `.codex/agents/` |
| MCP tools missing in Copilot | Copilot does not start MCP servers from the plugin | Add the server to the Copilot MCP configuration |
| A skill triggers twice or contradicts itself | Installed by hand and as a plugin | Keep one route |
