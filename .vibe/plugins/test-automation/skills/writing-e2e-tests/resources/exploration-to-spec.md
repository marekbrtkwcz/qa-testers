# From exploration to spec

Use in Phase 2 of `writing-e2e-tests`: grounding specs in the real app instead of guessed locators. Inputs come from the exploration commands or a live Playwright MCP session.

## 1. Inputs and where they come from

| Input | Produced by | What it gives you |
| --- | --- | --- |
| `.qa/website-exploration-summary.md` | `playwright-explore-website` | 3–5 core flows, steps, observed user-facing locators, surprises |
| `.qa/proposed-test-cases.md` | `playwright-explore-website` | case table with stable IDs (`LOGIN-01`), priorities, automate? flags |
| `.qa/website-requests-exploration-summary.md` | `playwright-explore-website-requests` | the network behind each action: method, URL, status, auth scheme, first-party vs third-party |
| Live MCP session | Playwright MCP tools (`qa_playwright` server) | direct observation when no exploration files exist |

Read the exploration files before writing anything; if they are missing or stale, re-run the exploration command or walk the flow live.

## 2. Live walkthrough pattern

When walking the flow yourself (MCP session or `playwright-generate-test` style):

1. Execute each user step in order and **confirm its outcome before moving on** — observe the page state, not just that the click returned.
2. Record the user-facing locator for every element you touch (`getByRole` with name first; `getByTestId` where accessible names are ambiguous).
3. If a step cannot be completed, **stop and report where and why**. Never write code for a flow you could not run — an unexecuted spec is unverified by definition.
4. Note any step that needed a wait, a scroll, or a retry: those are flake candidates to design out (assert on the state you waited for).

## 3. Locator grounding

- Observed locators beat guessed ones. Copy the locator that actually resolved during the walkthrough.
- Mark every locator or behavior you inferred rather than observed as an **assumption** in the final report.
- If the app has no accessible name for an element you need, that is a finding worth raising (accessibility and testability share the same root) — `getByTestId` is the fallback, CSS/XPath the last resort with a comment why (rule: `e2e-playwright`).

## 4. Network insights → design decisions

From the requests exploration (or MCP network tools):

- **Third-party traffic** (analytics, ads, CDNs, payment providers): candidates for `page.route()` stubs or aborts — see `mocking-network-and-time`. Register routes before the action that triggers the request.
- **First-party endpoints**: candidates for API-level tests (`api-playwright-test-developer`) and for API seeding in the UI specs (seed preconditions through the API, drive only the flow under test through the UI).
- **Auth scheme observed** (cookie vs bearer): drives the `storageState` setup in `playwright.config.ts` (rule: `playwright-typescript`).

## 5. Redaction before writing files

Captured traffic can contain live secrets. Before saving any exploration output or spec:

- replace tokens, cookies, `Authorization` and `Set-Cookie` values, API keys, and personal data with `<redacted>`;
- never commit real credentials — auth comes from env vars or gitignored `storageState` files (rule: `playwright-typescript`);
- keep test data obviously synthetic.
