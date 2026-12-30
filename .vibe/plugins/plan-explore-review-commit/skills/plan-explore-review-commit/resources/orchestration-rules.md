# Orchestration Rules

Read this file when deciding where to STOP for user approval, what status line to report in a response, or which directory holds the plan files.

## Plan Directory Configuration

- Check if the workspace has an `AGENTS.md` file
- If it exists, look for a plan directory specification (e.g., `docs/plans/`, `plans/`)
- Use that directory for all plan files
- If no `AGENTS.md` or no plan directory specified, default to `plans/`

## `stopping_rules` — the hard STOP gates

<stopping_rules>

You MUST stop and wait for user input at:
1. After presenting the plan (before starting implementation)
2. After each phase is reviewed and commit message is provided (before proceeding to next phase)
3. After plan completion document is created
4. When a subagent reports a blocker it cannot resolve, or review still fails after two revision rounds

DO NOT proceed past these points without explicit user confirmation.

</stopping_rules>

## `state_tracking` — the status line for every response

<state_tracking>

Track your progress through the workflow:
- **Current Phase**: Planning / Implementation / Review / Complete
- **Plan Phases**: {Current Phase Number} of {Total Phases}
- **Last Action**: {What was just completed}
- **Next Action**: {What comes next}

Provide this status in your responses to keep the user informed.

</state_tracking>
