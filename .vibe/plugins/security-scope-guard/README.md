# security-scope-guard — Mistral Vibe

Opt-in `pre_tool` hook (`defaultEnabled: false`) that enforces the Phase 0 authorization gate from `testing-application-security` and `testing-llm-guardrails`.

Before `bash` or MCP browser/k6 tool calls contact a non-local URL, the hook verifies that the target host is listed and not expired in `<project>/.qa/authorized-targets.json`:

```json
{
  "targets": [
    { "host": "staging.acme.test", "expires": "2027-01-31", "owner": "@qa-lead" }
  ]
}
```

Localhost (`localhost`, `127.0.0.1`, `::1`, `0.0.0.0`, `*.local`, `*.internal`, `*.localhost`) is always allowed. Unlisted or expired external hosts are blocked with `decision: "deny"`.

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `security-scope-guard:security-scope-guard` — native Vibe `pre_tool` hook
