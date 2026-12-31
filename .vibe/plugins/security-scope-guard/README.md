# security-scope-guard — Mistral Vibe

Opt-in `pre_tool` hook (`defaultEnabled: false` in `plugin.json`) that enforces the Phase 0 authorization gate from `testing-application-security` and `testing-llm-guardrails`.

## Enabling

The plugin is disabled by default. Enable it for the project by adding it to `enabled_plugins` in `.vibe/config.toml`:

```toml
enabled_plugins = ["security-scope-guard"]
```

(or enable it interactively with `/plugins`), then `/reload-plugins`.

## What it checks

Before `bash`, `process.start`, or browser/k6/DevTools MCP tool calls contact a non-local URL, the hook verifies that the target host is listed and not expired in `<project>/.qa/authorized-targets.json`:

```json
{
  "targets": [
    { "host": "staging.acme.test", "expires": "2027-01-31", "owner": "@qa-lead" }
  ]
}
```

Localhost (`localhost`, `127.0.0.1`, `::1`, `0.0.0.0`, `*.local`, `*.internal`, `*.localhost`) is always allowed. Unlisted or expired external hosts are blocked with `decision: "deny"`.

`.qa/authorized-targets.json` is **user-maintained**: the hook denies any agent `write_file`/`edit` of that file and any shell write to it (`>`, `tee`, `cp`, `mv`, `sed -i`, … in a `bash`/`process.start` command), and the deny message asks the user to add the entry. An agent must never self-authorize a target.

## Known limits

A `pre_tool` hook only sees the tool payload, not the network:

- URLs **without a scheme** (`curl prod.acme.test`) are not recognized as hosts.
- URLs **inside files** passed to a tool (`k6 run load.ts` where the script contains the URL) are invisible to the hook.
- File contents of ordinary writes are not host-checked on purpose (a doc mentioning an external URL is fine).

For those cases, hard-block at the network level (egress proxy/firewall allowlist); this hook is the payload-level first line. `scripts/validate.mjs` asserts the `match` regex covers the real host tool names (`bash`, `process.start`, `mcp_qa_playwright.browser_navigate`, `mcp_playwright.browser_evaluate`, `mcp_qa_chrome_devtools.evaluate_script`, `mcp_qa_k6.run_script`, …).

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `security-scope-guard:security-scope-guard` — native Vibe `pre_tool` hook
