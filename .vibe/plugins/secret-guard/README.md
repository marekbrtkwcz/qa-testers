# secret-guard — Mistral Vibe

Prevents accidental writes or commits of high-confidence secrets (PEM private keys, AWS access keys, GitHub/Stripe/Slack tokens, credentialed connection URLs) before `write_file`, `edit`, or `git commit` executes.

- Default mode: `deny` (blocks the tool call with `decision: "deny"` and a redacted reason).
- Opt-in warn mode: set `SECRET_GUARD_MODE=warn` to emit `additional_context` without blocking.
- Synthetic/placeholder values (`synthetic`, `example`, `dummy`, `placeholder`, `redacted`, `changeme`) are ignored to avoid false positives in test fixtures.

## Skills

- None.

## Subagents

- None.

## Knowledge

- None.

## Hooks

- `secret-guard:secret-guard` — native Vibe `pre_tool` hook
