# test-slop-guard — Mistral Vibe

Deterministically scans edited test files after `write_file` / `edit` tool calls for unwaived test-slop markers (`.skip(`, `.only(`, `test.fixme(`, `waitForTimeout(`, `biome-ignore`, `eslint-disable`, `@ts-expect-error`, `@ts-ignore`, `retries:`) and expired inline waivers (`waiver: YYYY-MM-DD`).

When findings are detected, the hook returns exact `file:line` references in `hook_specific_output.additional_context` so the model can fix or properly waive them immediately. It never blocks tool execution.

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `test-slop-guard:test-slop-guard` — native Vibe `post_tool` hook
