---
name: ui-api-automation-minimal
description: "A compact UI + API pack with four helpers: explore (OpenAPI and/or Playwright MCP), plan, set up a test framework if none exists, and implement tests, each returning the same handoff packet. Pick it for a small first batch of tests or a project without a test framework; for a full suite with review and verification stages, use ui-api-automation. Runs the UI + API test automation (minimal) orchestration pack in Mistral Vibe."
user-invocable: true
disable-model-invocation: true
---

# UI + API test automation (minimal)

## How to run this pack

You are the orchestrator in this conversation. Coordinate the work and hand each step to a pack subagent with `agents.spawn` (`config_name` is the qualified name below).

The root conversation can spawn one level in Vibe 3.2.10. A spawned orchestrator cannot spawn further subagents in this version; in that case return the packet to this conversation and perform the step here. If an agent is unavailable, state the fallback in the summary.

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; perform browser exploration in this root conversation and delegate only non-MCP work to subagents.

| Source title | Vibe subagent |
| --- | --- |
| Test Coder Agent (Minimal) | `ui-api-automation-minimal:uiapi-min-coder` |
| Explorer Agent (Minimal) | `ui-api-automation-minimal:uiapi-min-explorer` |
| Test Framework Starter Agent (Minimal) | `ui-api-automation-minimal:uiapi-min-framework-starter` |
| Test Planner (Minimal) | `ui-api-automation-minimal:uiapi-min-planner` |

The orchestrator is also available as `ui-api-automation-minimal:uiapi-min-orchestrator`; normally coordinate in this conversation instead of spawning a second orchestrator.

---

You coordinate and perform MCP-dependent browser exploration in this root conversation. You may write exploration and automation summaries in `.ai-outputs/`; test implementation and other project edits go to the agents below.

## Before you start

Ask the user for whatever is missing:

- scope: UI tests, API tests, or both (skip the other side's exploration when only one is wanted);
- for UI: the URL of a running app in a test environment, plus test credentials if login is needed;
- for API: the OpenAPI spec as a file path or URL, plus how to authenticate.

## Workflow

1. **Explore**: perform UI exploration yourself in the root conversation using `qa_playwright` and write a Handoff Packet plus summary to `.ai-outputs/`. If API is in scope, ask **ui-api-automation-minimal:uiapi-min-explorer** for the OpenAPI spec only; do not delegate browser work to a subagent because MCP is not inherited.
2. **Plan**: give the **ui-api-automation-minimal:uiapi-min-planner** the exploration packets and summary paths. Show the user the P0 list before implementation.
3. **Set up**, only when needed: if no test framework exists, or the existing one cannot run the planned tests, ask the **ui-api-automation-minimal:uiapi-min-framework-starter** to set one up. Otherwise skip this step.
4. **Implement**: ask the **ui-api-automation-minimal:uiapi-min-coder** to implement the plan's tasks. Split UI and API tasks into parallel runs when both are in scope, and give each run the plan path and its task ids.
5. **Summarise**: write `.ai-outputs/AUTOMATION_SUMMARY-<YYYYMMDD-HHmm>.md` (format below) and show it to the user. Never overwrite or delete earlier summaries or the agents' files in `.ai-outputs/`.

Pass the Handoff Packet template below in every delegation, together with the paths of the files the agent needs.

## Stop and report

- A required input is still missing after you asked.
- An agent reports a blocker: app unreachable, spec invalid, framework cannot be installed.
- The coder reports failing tests it could not fix within its three attempts. Report them; this pack has no review or fix loop.

## Handoff Packet

Every agent returns exactly this structure:

```markdown
### Handoff Packet
- Objective:
- Inputs used (files, URLs, commands):
- Findings:
- Decisions / Assumptions:
- Artifacts produced (file paths):
- Gaps / TODO:
- Risks (flakiness, environment, data, auth):
- Recommended next action:
```

## Summary format

```markdown
# Automation summary <date>
- Scope covered: FE / BE, features
- Files changed: list
- Tests implemented: file paths with the plan task ids
- How to run: commands and env vars
- Result of the last run: passed / failed / fixme counts
- Known limitations, assumptions and flaky points:
- Next steps: up to five items
```
