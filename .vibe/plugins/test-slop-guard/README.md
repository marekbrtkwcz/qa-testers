# test-slop-guard — Mistral Vibe

Deterministically scans edited test files after `write_file` / `edit` tool calls for unwaived test-slop markers (`.skip(`, `.only(`, `test.fixme(`, `waitForTimeout(`, `biome-ignore`, `eslint-disable`, `@ts-expect-error`, `@ts-ignore`, `retries:`) and expired inline waivers (`waiver: YYYY-MM-DD`).

When findings are detected, the hook returns exact `file:line` references in `hook_specific_output.additional_context` so the model can fix or properly waive them immediately. It never blocks tool execution.

## The one waiver format

An application defect is marked exactly one way — a waiver comment on the line above (or on the same line as) the marker, plus the issue id inside the marker text:

```ts
// waiver: 2027-06-30 @qa BUG-1234
test.fixme('BUG-1234: concurrent submits create two orders');
```

`// waiver: YYYY-MM-DD @owner ISSUE-ID` — this exact shape is what the hook's waiver regex accepts (same line or previous line), and what `scripts/audit-skips.mjs` scans for. A bare `test.fixme('BUG: …')` without the waiver comment is reported as unwaived; an expired date is reported as expired. Skills and agents in this repo are instructed to use this format only.

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `test-slop-guard:test-slop-guard` — native Vibe `post_tool` hook
