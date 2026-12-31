---
name: bug-report
description: Turns rough tester notes, screenshots, logs, or observed behaviour into a developer-ready bug report with severity, reproducibility, confidence, and a missing-evidence checklist. Use when a defect has been observed and needs to be filed in Jira, GitHub Issues, or Linear. To diagnose why an automated test fails before filing, use the explain-test-failure command.
user-invocable: true
disable-model-invocation: true
---

# Create a bug report

## Who does the work

Start the subagent `qa-core:test-planner` with `agents.spawn`: set `config_name` to that qualified name and put the task in `message`.
If the agent is unavailable or nested delegation is blocked, do the task yourself following the steps below and say so.

Vibe 3.2.10 subagents spawned from a named configuration do not inherit MCP; perform MCP-dependent steps in this root conversation and do not claim subagent browser/API exploration.

# Task

If the `reporting-bugs` skill is installed, load it before starting.
For issues that are purely accessibility-related, prefer the `a11y-webpage-audit` or `a11y-audit-deep-dive` commands.

Your goal is to turn partial notes into a clean, developer-ready bug report.

Ask only for missing essentials:

- where the issue happened
- what was expected
- what happened instead
- how to reproduce it
- environment or build details
- any evidence already captured

If the evidence is incomplete, do not guess.
Instead, create the report with a clear **Confidence** section and a short **Missing Evidence** checklist.

Then do the following:

1. Normalize the issue into a reproducible story: starting state, trigger, actual result, expected result.
2. Classify the bug by category, severity, and reproducibility.
3. Build a report with: title, severity, confidence, environment, preconditions, steps, actual result, expected result, user impact, evidence, and notes.
4. Keep diagnosis separate from observation. If root cause is uncertain, label it as a hypothesis.
5. Finish with suggested retest focus and any missing data needed for confirmation.

## Output format

Return Markdown only.
Structure the report so it can be pasted directly into Jira, GitHub Issues, Linear, or a team chat.
