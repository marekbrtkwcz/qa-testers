# secret-guard — Mistral Vibe

Prevents accidental writes or commits of high-confidence secrets (PEM private keys, AWS access keys, GitHub/Stripe/Slack tokens, credentialed connection URLs) before `write_file`, `edit`, `file_system.*`, `bash`, or `process.start` executes.

- Default mode: `deny` (blocks the tool call with `decision: "deny"` and a redacted reason).
- Opt-in warn mode: set `SECRET_GUARD_MODE=warn` to notify the **user** via `system_message` without blocking. The host ignores `additional_context` in `pre_tool`, so `system_message` is the only warn channel that actually surfaces.
- Only the **new** content of a call is scanned: `write_file` content, the `edit` `new_string`, and the `bash`/`process.start` command plus the staged diff for `git commit` (`git diff HEAD` additionally for `commit -a`, which stages nothing at pre-tool time). The `old_string` of an edit is never scanned, so removing a secret is not blocked.
- `git -C <dir> commit` scans diffs in the selected repository. A combined `git add … && git commit …` also scans untracked files (up to 100 files, 1 MiB each). Unsupported shell syntax or Git global options in `add`/`commit` segments, unreadable files and failed diffs are denied as unverifiable; run `git add` and `git commit` separately when the hook cannot verify a combined command.
- Only exact allowlisted values explicitly marked `synthetic` are ignored. Generic words such as `example`, `dummy`, `mock` or `localhost` do not suppress detection, and other secrets on the same line are still scanned.
- Fail-open: if Node.js is missing, the host lets the call through (setting `strict = true` would block **every** write and bash call in that situation, so it is deliberately not set). The enforcement layer for commits is therefore gitleaks — `.githooks/pre-commit` (`git config core.hooksPath .githooks`) and the CI `gitleaks git` step — while this hook is the in-session early warning.

`scripts/validate.mjs` smoke-tests the hook with real host tool names (`process.start`, `write_file`, `edit`, `bash`) and asserts the `match` regex covers them.

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `secret-guard:secret-guard` — native Vibe `pre_tool` hook
