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

Loopback targets (`localhost`, `127.0.0.1`, `::1`, `0.0.0.0`, `*.localhost`) are always allowed. Names ending in `.local` or `.internal` can resolve to other machines and therefore require an authorization entry just like any other external host. Unlisted or expired external hosts are blocked with `decision: "deny"`.

`.qa/authorized-targets.json` is **user-maintained**: the hook denies any agent `write_file`/`edit` of that file and common shell writes to it (`>`, `>>`, `tee`, `cp`, `install`, `mv`, `sed -i` in a `bash`/`process.start` command), and the deny message asks the user to add the entry. Reading the file is allowed, including with a redirect elsewhere (`cat .qa/authorized-targets.json 2>/dev/null`). An agent must never self-authorize a target. Write protection covers normalized path aliases, symlinks (including links to a not-yet-created target) and hardlinks; unrelated ordinary files remain allowed.

## Known limits

A `pre_tool` hook only sees the tool payload, not the network:

- URLs **without a scheme** (`curl prod.acme.test`) are not recognized as hosts.
- URLs **inside files** passed to a tool (`k6 run load.ts` where the script contains the URL) are invisible to the hook.
- File contents of ordinary writes are not host-checked on purpose (a doc mentioning an external URL is fine).
- Shell-write detection for `.qa/authorized-targets.json` is **best effort**: a relative path after `cd .qa`, an interpreter (`python3 -c …`), a path held in a variable or a script file all get past it. If you need a guarantee, make the file read-only for the account the agent runs as (e.g. owned by another user, in a directory the agent cannot write to).

For network targets the hook cannot see, hard-block at the network level (egress proxy/firewall allowlist); this hook is the payload-level first line. `scripts/validate.mjs` asserts the `match` regex covers the real host tool names (`bash`, `process.start`, `mcp_qa_playwright.browser_navigate`, `mcp_playwright.browser_evaluate`, `mcp_qa_chrome_devtools.evaluate_script`, `mcp_qa_k6.run_script`, …).

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `security-scope-guard:security-scope-guard` — native Vibe `pre_tool` hook
