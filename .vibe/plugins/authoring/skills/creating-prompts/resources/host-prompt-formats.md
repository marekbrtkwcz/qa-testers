# Commands and prompt files per host

Read this when a command goes into a user's own project. The same command is shown in each format: review a draft test plan and hand it to a planning agent.

## This project (Vibe-only): `.vibe/plugins/<plugin>/skills/<name>/SKILL.md`

```markdown
---
name: review-test-plan-gaps
description: Reviews a draft test plan for missing risks and untested integrations before implementation. Use when a plan is drafted but not yet challenged.
user-invocable: true
disable-model-invocation: true
argument-hint: "[draftPlan] [constraints]"
---

# Review test plan gaps

Take the plan and constraints from what the user typed after the command. Ask for the plan if it is missing.
Hand the review to the `test-planner` agent if it is installed; otherwise do it yourself.
...
```

- Allowed keys: the frontmatter keys `scripts/validate.mjs` accepts (`name`, `description`, `user-invocable`, `disable-model-invocation`, `argument-hint`).
- Vibe has no `{{placeholder}}` syntax: tell the agent to take inputs from the user's message and ask for missing ones.
- Edit the project-local file directly — there is no build step and no per-host generated copy.
- Keep the agent the command hands to in the same plugin under `.vibe/plugins/`.

## GitHub Copilot: `.github/prompts/<name>.prompt.md`

```markdown
---
description: 'Review a draft test plan for missing risks and untested integrations before implementation.'
name: 'review-test-plan-gaps'
agent: 'test-planner'
argument-hint: 'Draft plan and known constraints'
---

# Review test plan gaps

Review the draft plan `${input:draftPlan:Paste the plan or a path}` against `${input:constraints:Environments, deadlines, out-of-scope areas}`.
If the plan is missing, ask for it and stop.
...
```

| Key | Notes |
| --- | --- |
| `description` | Recommended; one actionable sentence. |
| `name` | Shown after `/`; defaults to the file name. |
| `agent` | `ask`, `edit`, `agent`, or a custom agent name. |
| `model` | Optional; defaults to the selected model. Leave it out unless it matters. |
| `tools` | Smallest set that works. Setting `tools` while the agent is `ask` or `edit` switches it to `agent`. |
| `argument-hint` | Hint shown in the chat input. |

Placeholders: `${input:name}` or `${input:name:placeholder}`, and context variables `${selection}`, `${file}`, `${workspaceFolder}`. Start the body with a `#` heading matching the intent.

## Claude Code

Preferred: a skill that only the user can start, `.claude/skills/<name>/SKILL.md`:

```markdown
---
name: review-test-plan-gaps
description: Reviews a draft test plan for missing risks and untested integrations before implementation.
argument-hint: "[draftPlan] [constraints]"
disable-model-invocation: true
---

# Review test plan gaps

Take the plan and constraints from what the user typed after the command. Ask for the plan if it is missing.
Hand the review to the `test-planner` agent if it is installed; otherwise do it yourself.
...
```

Also supported: a single file `.claude/commands/<name>.md`, where `$ARGUMENTS` holds what the user typed after the command and `argument-hint` and `allowed-tools` work as frontmatter. A skill folder has the advantage that it can carry `resources/` and that Copilot and Codex read the same folder format.

## OpenAI Codex: `.agents/skills/<name>/`

```
review-test-plan-gaps/
├── SKILL.md              same as the Claude Code skill, frontmatter limited to name + description
└── agents/
    └── openai.yaml
```

```yaml
interface:
  display_name: "Review test plan gaps"
policy:
  allow_implicit_invocation: false
```

- The user runs it as `$review-test-plan-gaps`.
- There is no input placeholder syntax; tell the agent to take inputs from the user's message and ask for missing ones.
- There is no per-command tool limit.
- To hand off, name the Codex agent to spawn (Codex agent names use underscores: `test_planner`).

## One command for every host

Write the body without host placeholders: "Take the plan from what the user typed after the command, or from the conversation; ask if it is missing." Then wrap it per host as above. In this project you write the one project-local file directly.
