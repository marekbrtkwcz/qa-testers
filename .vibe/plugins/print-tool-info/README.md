# print-tool-info — Mistral Vibe

Shows the tool name, argument keys, time and working directory before each tool call when explicitly enabled. Argument values are hidden by default. Set `PRINT_TOOL_INFO_INCLUDE_VALUES=1` to opt in to value output with best-effort redaction for common secret shapes. Even with redaction, do not use this plugin with untrusted credentials.

This directory is a native project plugin discovered from `.vibe/plugins/` when the project folder is trusted.

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `print-tool-info:print-tool-info` — native Vibe hook

