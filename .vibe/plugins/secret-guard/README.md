# secret-guard — Mistral Vibe

Prevents accidental writes or commits of high-confidence secrets (PEM private keys, AWS access keys, GitHub/Stripe/Slack tokens, credentialed connection URLs) before `write_file`, `edit`, `file_system.*`, `bash`, or `process.start` executes.

- Default mode: `deny` (blocks the tool call with `decision: "deny"` and a redacted reason).
- Opt-in warn mode: set `SECRET_GUARD_MODE=warn` to notify the **user** via `system_message` without blocking. The host ignores `additional_context` in `pre_tool`, so `system_message` is the only warn channel that actually surfaces.
- Only the **new** content of a call is scanned: `write_file` content, the `edit` `new_string`, and the `bash`/`process.start` command plus the staged diff for `git commit` (`git diff HEAD` additionally for `commit -a`, which stages nothing at pre-tool time). The `old_string` of an edit is never scanned, so removing a secret is not blocked.
- Synthetic/placeholder values (`synthetic`, `example`, `dummy`, `placeholder`, `redacted`, `changeme`) are ignored to avoid false positives in test fixtures.
- Fail-open: if Node.js is missing, the host lets the call through (setting `strict = true` would block **every** write and bash call in that situation, so it is deliberately not set). The enforcement layer for commits is therefore gitleaks — `.githooks/pre-commit` (`git config core.hooksPath .githooks`) and the CI `gitleaks detect` step — while this hook is the in-session early warning.

`scripts/validate.mjs` smoke-tests the hook with real host tool names (`process.start`, `write_file`, `edit`, `bash`) and asserts the `match` regex covers them.

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `secret-guard:secret-guard` — native Vibe `pre_tool` hook
