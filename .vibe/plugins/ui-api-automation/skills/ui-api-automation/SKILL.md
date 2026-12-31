---
name: ui-api-automation
description: Explores an application (frontend through Playwright MCP, backend through its OpenAPI spec), plans coverage, implements UI and API tests, reviews them and runs them to a verified result. Pick it for a full suite with a review and verification stage; for a small first batch of tests, or a project that still needs a test framework set up, use ui-api-automation-minimal. Runs the UI + API test automation orchestration pack in Mistral Vibe.
user-invocable: true
disable-model-invocation: true
---

# UI + API test automation

## How to run this pack

You are the orchestrator in this conversation. Coordinate the work and hand each step to a pack subagent with `agents.spawn` (`config_name` is the qualified name below).

The root conversation can spawn one level in Vibe 3.2.10. A spawned orchestrator cannot spawn further subagents in this version; in that case return the packet to this conversation and perform the step here. If an agent is unavailable, state the fallback in the summary.

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; perform browser exploration in this root conversation and delegate only non-MCP work to subagents.

| Source title | Vibe subagent |
| --- | --- |
| BE Test Implementer | `ui-api-automation:uiapi-be-implementer` |
| FE Explorer (Playwright MCP) | `ui-api-automation:uiapi-fe-explorer` |
| FE Test Implementer | `ui-api-automation:uiapi-fe-implementer` |
| OpenAPI Explorer | `ui-api-automation:uiapi-openapi-explorer` |
| Solution Reviewer | `ui-api-automation:uiapi-solution-reviewer` |
| Test Planner | `ui-api-automation:uiapi-test-planner` |
| Test Runner & Verifier | `ui-api-automation:uiapi-test-runner` |

The orchestrator is also available as `ui-api-automation:uiapi-orchestrator`; normally coordinate in this conversation instead of spawning a second orchestrator.

---

You coordinate and perform MCP-dependent browser exploration in this root conversation. You may write exploration and automation summaries in `.ai-outputs/`; test implementation and other project edits go to the agents below.

## Before you start

Collect these from the user, and ask for whatever is missing before delegating anything:

- scope: UI tests, API tests, or both;
- for UI: the URL of a running app (local or test environment), plus test credentials if login is needed;
- for API: the OpenAPI spec as a file path or URL, plus how to authenticate;
- the target environment. Never point the pack at production.

If the user wants only one side, skip the other side's explorer and implementer.

## Workflow

1. **Explore**: perform the UI flow map, locator risks and FE test cases yourself in the root conversation using `qa_playwright`, and write a Handoff Packet plus summary to `.ai-outputs/`. If API is in scope, ask **ui-api-automation:uiapi-openapi-explorer** in parallel for the endpoint inventory and BE test matrix; do not delegate browser work to a subagent because MCP is not inherited.
2. **Plan**: give the **ui-api-automation:uiapi-test-planner** both Handoff Packets and summary paths. It writes the plan to `.ai-outputs/`. Show the user the P0 list and the FE/BE task split, and continue once they confirm or adjust it.
3. **Implement**, in parallel: the **ui-api-automation:uiapi-fe-implementer** gets the plan path and its FE tasks; the **ui-api-automation:uiapi-be-implementer** gets the plan path and its BE tasks.
4. **Review**: give the **ui-api-automation:uiapi-solution-reviewer** the plan path and the files the implementers changed. Send Must-fix findings back to the implementer that owns the file, once. Report anything still open after that round.
5. **Verify**: ask the **ui-api-automation:uiapi-test-runner** to run the new and affected tests. Send failures caused by test code back to the owning implementer; send it back at most twice. A failure the runner traces to an application bug stays red: the implementer marks the test `test.fixme('BUG: <summary>')` with the evidence, and the assertion is never weakened.
6. **Summarise** for the user (format below).

Pass the Handoff Packet template below in every delegation, together with the paths of the files the agent needs. Agents do not see each other's output unless you pass it on.

## Stop and report

- A required input is still missing after you asked.
- An explorer reports a blocker: app unreachable, spec invalid, login impossible.
- Tests still fail after two fix rounds. Report the runner's suspected causes instead of looping.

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

## Final summary

```markdown
## UI + API automation summary
- Scope covered: FE / BE, features and P0 journeys
- Files changed: list
- How to run: commands and required env vars
- Result: passed / failed / fixme counts from the last run
- Review findings still open: list, or "none"
- Known limitations and flaky points:
- Assumptions made:
- Next steps: up to five items
```
