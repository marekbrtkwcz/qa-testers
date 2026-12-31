---
name: creating-plugins
description: "Packages skills, commands, agents, hooks and MCP servers as installable plugins with a marketplace for GitHub Copilot, Claude Code and OpenAI Codex: choosing what to bundle, writing each host's manifest and marketplace entry, and checking the result installs. In this Vibe-only project, plugins are the hand-maintained folders under `.vibe/plugins/`; there is no build step. Use when a skill or group of assets should live in one plugin here, when adding or reshaping a plugin in this project, or when publishing a plugin from your own repository. For the skill being packaged, use `creating-skills` first. To author a lifecycle hook itself, use `creating-hooks`."
argument-hint: "What to package, the plugin name and description, the target tools, and whether this is this project or your own repository"
user-invocable: true
disable-model-invocation: false
---

# Creating Plugins

A plugin is a folder of agent assets with a manifest; a marketplace is a file that lists plugins so users can add the source once and install by name. All three hosts have both, with different manifest locations and fields. A skill folder is the part that ports unchanged; agents, commands, hooks and MCP config need host-specific files.

## Where you are writing

**This project (Vibe-only).** Plugins are the folders under `.vibe/plugins/`, and they are hand-maintained: edit `plugin.json`, `skills/`, `ai.mistral.vibe/`, `hooks/` and `README.md` directly. Nothing is generated; there are no marketplace files and no build step.

| You change | Effect |
| --- | --- |
| `.vibe/plugins/<name>/plugin.json` (`name`, `version`, `description`) | The plugin manifest Vibe reads; `name` must equal the folder |
| `.vibe/plugins/<name>/skills/<skill>/` | A skill the plugin ships |
| `.vibe/plugins/<name>/ai.mistral.vibe/agents/<agent>.toml` | A subagent the plugin ships (`creating-custom-agents`) |
| `.vibe/plugins/<name>/ai.mistral.vibe/hooks.toml` + `hooks/` | Hooks the plugin registers (`creating-hooks`) |
| `.vibe/plugins/<name>/ai.mistral.vibe/knowledge/<topic>/` | Knowledge the plugin ships |
| `.vibe/plugins/<name>/rules/<rule>.md` | Documentation only — the Vibe host does not load `rules/` |

**Host limits (Vibe 3.2.10).** The host loads and validates each `ai.mistral.vibe/knowledge/<topic>/KNOWLEDGE.md`: frontmatter `name` must equal the folder name and match `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$` (max 64 chars), `description` 5–300 chars, `display_name` ≤ 100 chars, `icon` ≤ 16 chars, at most 100 knowledge folders per plugin, and each `KNOWLEDGE.md` at most 256 KiB; an invalid folder is skipped at load with `plugin.knowledge.invalid` / `plugin.knowledge.limit_exceeded`. The `plugin.json` `description` has no host length limit. `rules/` directories are not loaded by the host at all — pure documentation. `node scripts/validate.mjs` mirrors every one of these limits, so CI fails before the host does.

Every skill, command and agent belongs to exactly one plugin. Then run `node scripts/validate.mjs` from the project root and fix every error. What a plugin folder contains is described in [`resources/plugin-manifest.template.md`](resources/plugin-manifest.template.md).

**A user's own repository.** Write the manifests and marketplace files yourself, per target host, from [`resources/plugin-manifest.template.md`](resources/plugin-manifest.template.md). Keep one source for each skill and copy it into the plugin with a script, so the copies cannot drift.

## Decide the plugin

A plugin ships one capability or a small group a user reaches for together.

| Shape | Justified when |
| --- | --- |
| One skill | It stands alone |
| A skill and its quick variant | The pair covers routine and deep use of the same capability |
| Several cooperating assets | A user reaching for one reliably needs the others in the same session (a skill, the command that starts it, the agent it hands to) |

Grouping by topic is not a reason. "All the testing skills" installs fifteen descriptions that compete for the same requests, and the agent picks worse than it would from three. Before grouping, check that the skills' descriptions do not overlap; inside one plugin they collide harder, because the user installed both on purpose.

Keep a command and the agent it names in the same plugin; otherwise the command's hand-off fails when only one plugin is installed.

## Write the description

The plugin description is what a user reads before installing, often the only thing. Say what is inside and when to install it, in a sentence or two: "Unit tests, TDD, Playwright, mocking, visual regression, migration and test code review." beats "Testing tools". In this project it is the `description` in the plugin's `plugin.json`.

## Per-host summary

| | GitHub Copilot | Claude Code | OpenAI Codex |
| --- | --- | --- | --- |
| Plugin manifest | `.github/plugin/plugin.json` | `.claude-plugin/plugin.json` | `.codex-plugin/plugin.json` (OpenAI's plugin-creator); this project's plugins keep `plugin.json` at the plugin root |
| Marketplace file | `.github/plugin/marketplace.json` | `.claude-plugin/marketplace.json` | `.agents/plugins/marketplace.json` (this project ships none) |
| Skills | listed in `skills: ["./skills/<name>/"]` | `skills/` folder | `skills` path in the manifest |
| Agents | listed in `agents: ["./.github/agents/"]` | `agents/` folder | Not loaded from plugins: ship TOML files for users to copy into `.codex/agents/` |
| Hooks | Copy-in folder for a user's project | `hooks/hooks.json` | `hooks` path in the manifest |
| MCP servers | Users add them to their own MCP config | `.mcp.json` | `mcpServers` path (this project's MCP servers live in `.vibe/config.toml`) |
| Add marketplace | `copilot plugin marketplace add <owner>/<repo>` | `/plugin marketplace add <owner>/<repo>` | `codex plugin marketplace add <owner>/<repo>` |
| Install | `copilot plugin install <plugin>@<marketplace>` | `/plugin install <plugin>@<marketplace>` | `codex plugin add <plugin>@<marketplace>`, or pick it from the plugin list |

Plugin files must be real files, not symlinks: Codex drops symlinks when it caches a plugin. Manifest fields, marketplace entry shapes and sources: [`resources/plugin-manifest.template.md`](resources/plugin-manifest.template.md).

## Workflow

### 1. Check the assets are ready

Each skill passes its own checklist (`creating-skills`) and has been used on a real task at least once. A skill still changing weekly makes every edit a release.

### 2. Shape the plugin

Apply the table above. Done when every asset has one home and no two skills in the plugin compete for the same request.

### 3. Write the manifests

- This project: edit the project-local files under `.vibe/plugins/<name>/` directly (`plugin.json` plus the asset folders), then run `node scripts/validate.mjs`.
- A user's repository: write the manifest and marketplace entry for each target host from the template. The plugin `name` equals its folder name and its marketplace entry name.

### 4. Write the README

In this project the plugin `README.md` under `.vibe/plugins/<name>/` is hand-maintained — edit it like any other project-local file. In a user's repository, use [`resources/plugin-readme.template.md`](resources/plugin-readme.template.md): the problem in one paragraph, what is inside (each skill and its resources, each command, each agent), install commands per host, prerequisites (MCP servers, Node.js), and related plugins.

### 5. Verify

- This project: `node scripts/validate.mjs` passes.
- Any repository: add the marketplace from a local path or the repository in each target host, install the plugin, start a new session, and confirm that one skill triggers and one command runs.

## Common failure modes

- treating a file under `.vibe/plugins/` as generated — in this project every file there is a hand-maintained source; there is no build that could overwrite it
- grouping by topic, so one plugin ships a dozen competing descriptions
- a command whose target agent lives in another plugin
- a description that names the topic but not what is inside or when to install
- expecting Codex to load agents, or Copilot to start MCP servers, from a plugin
- symlinked skill folders that vanish in Codex
- one skill installed both by hand and as a plugin, so it loads twice
- different versions in a manifest and its marketplace entry (in a hand-written setup)

## Resource map

- [`resources/plugin-manifest.template.md`](resources/plugin-manifest.template.md): manifests and marketplace entries for each host, and what a plugin folder in this project contains. Read when writing or checking manifests.
- [`resources/plugin-readme.template.md`](resources/plugin-readme.template.md): README structure for a hand-written plugin. Read when publishing from your own repository.
- [`resources/plugin-packaging-checklist.md`](resources/plugin-packaging-checklist.md): pre-ship checks and a troubleshooting table. Read before publishing.

## Related Skills

- `creating-skills`: the skill has to be good before packaging matters
- `creating-custom-agents`: for agents shipped in the plugin
- `creating-prompts`: for commands shipped in the plugin
- `creating-hooks`: for hooks, registered per plugin in `ai.mistral.vibe/hooks.toml`
- `creating-orchestration-packs`: when the thing being packaged is a set of cooperating agents
- `generating-quality-gate-workflows`: for the CI job that runs `node scripts/validate.mjs`

## Definition of Done

- The plugin is one capability or a group used together; grouping by topic was rejected.
- Every command's target agent is in the same plugin.
- The description says what is inside and when to install it.
- This project: only project-local files under `.vibe/plugins/` were edited, every asset is in exactly one plugin, and `node scripts/validate.mjs` passes.
- A user's repository: each target host has a manifest and marketplace entry with matching name and version, skill folders are real files, and the plugin installed in a fresh session with one skill triggering and one command running.
