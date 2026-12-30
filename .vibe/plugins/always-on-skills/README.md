# always-on-skills — Mistral Vibe

Injects always-apply skill invariants, such as unslop-tests, into session context and restates path-scoped reminders after supported file edits (`write_file`, `edit`, and their `file_system` equivalents). The hook never blocks tool calls or guarantees model compliance.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Invariants

The canonical invariant is the `always-on-invariant` frontmatter field in each referenced `SKILL.md`. `hooks/always-on-skills.json` is the runtime copy; validation checks names and exact text in both directions, including disabled entries. Validation also exercises exact session context, post-tool patterns, project overrides, and malformed project JSON.

A project override must contain a `skills` array. Every entry needs non-empty `name` and `invariant` strings, an optional boolean `enabled`, and an optional `appliesTo` array of non-empty patterns. Invalid project JSON or config shape warns and falls back to the plugin default; a valid `skills: []` intentionally disables all invariants.

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `always-on-skills:always-on-skills-session` — native Vibe hook
- `always-on-skills:always-on-skills-post-tool` — native Vibe hook

