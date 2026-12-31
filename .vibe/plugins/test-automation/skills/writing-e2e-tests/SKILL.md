---
name: writing-e2e-tests
description: 'Writes and reviews end-to-end UI tests with Playwright Test and TypeScript: user-journey specs that seed state through the API or fixtures, drive the flow through the UI with role-based locators and web-first assertions, and prove they can fail. Use when a feature or flow needs browser-level coverage, when a request mentions E2E, UI, end-to-end, or Playwright tests, or when reviewing existing specs for brittle locators, hardcoded waits, or flakiness. Defers locator, waiting, fixture, auth-state, and runner-config rules to the e2e-playwright, page-objects, and playwright-typescript rule sets. For unit-level tests use writing-unit-tests, for API tests use api-playwright-test-developer, for suite architecture use designing-test-automation-architecture, for framework migrations use migrating-tests-to-playwright, for flaky specs use stabilizing-flaky-tests, for network and time stubbing use mocking-network-and-time, and to audit existing specs for AI tells use unslop-tests.'
argument-hint: 'Feature or user journey, app URL or baseURL, roles and auth needed, and the existing Playwright setup (config, fixtures, pages) if any'
user-invocable: true
disable-model-invocation: false
---

# Writing E2E Tests (Playwright + TypeScript)

Use this skill when the goal is browser-level coverage of a user journey: a spec that reads like the user's story, fails for one reason, and behaves the same locally and in CI.

This skill is the **workflow layer** for E2E work in this collection. The rule details already exist and are not repeated here: the `e2e-playwright` rule set (test intent, locator strategy, waiting on UI state, network control, flake prevention, diagnostics), `page-objects` (Page Object Model conventions), and `playwright-typescript` (file layout, test structure, fixtures, test data, auth state, runner config) — qa-core rules, also loaded as knowledge. This skill routes to them, sequences the work, and adds what rules cannot carry: layer routing, case design, grounding in a real app, and proof that the specs can fail.

## When to Use

Trigger phrases: "E2E tests", "UI tests", "end-to-end", "Playwright tests for", "cover this flow", "browser tests", "this spec is flaky", "these locators break on every redesign".

Route by layer before writing anything:

| The behavior lives in | Use |
| --- | --- |
| A calculation, rule, or transformation | `writing-unit-tests` |
| An HTTP contract or API workflow | `api-playwright-test-developer` |
| Collaboration across real dependencies (database, queue, filesystem) | `writing-integration-tests` |
| A user journey across the UI | **this skill** |
| The shape of the whole suite | `designing-test-automation-architecture` |
| A suite moving from another framework | `migrating-tests-to-playwright` |
| Existing specs that fail intermittently | `stabilizing-flaky-tests` |
| Existing specs that may prove nothing | `unslop-tests` |
| Screenshot / visual comparison | `running-visual-regression-tests` |
| Stubbing network or time | `mocking-network-and-time` |

If the request is really a unit or API request, route it and stop — an E2E test for something a unit test proves is cost without coverage.

## Operating Principles

- **One test = one user journey or business outcome.** Steps describe what the user achieves, not which element is clicked (rule: `e2e-playwright`, Test intent).
- **Seed through the API or fixtures; drive only the flow under test through the UI.**
- **Synchronise on UI state, never on time.** Web-first assertions; no `waitForTimeout`, no `networkidle` (rules: `e2e-playwright`, `playwright-typescript`).
- **Locators are user-facing first** (`getByRole` → `getByLabel`/`getByPlaceholder` → `getByText` → `getByTestId`; CSS/XPath last, with a comment why).
- **Match the project's existing conventions**, detected from real files — never invent a parallel structure.
- **Prove the specs can fail.** A spec never seen failing has unmeasured value (Phase 5).
- **Guardrails:** only apps you are authorized to test; ask before steps that create real orders, payments, or messages outside a test environment; no hardcoded credentials — env vars or `storageState`, with auth state files gitignored (rule: `playwright-typescript`).

## Workflow

### Phase 0: Confirm the layer

Apply the routing table above. State the layer in one sentence before writing code; if the behavior belongs to a lower layer, route it there instead.

### Phase 1: Detect conventions and load the rules

Inspect the repository before writing: `playwright.config.ts` (testDir, projects, storageState, retries, trace), existing specs and their naming, `fixtures/`, `pages/`, auth setup (`*.setup.ts`), helpers. Cite the files you based conventions on.

The governing rule sets for everything you write: `e2e-playwright`, `page-objects`, `playwright-typescript` (qa-core rules, loaded as knowledge). If the project has its own written conventions, they win over the defaults.

### Phase 2: Ground the flow in the real app

When the app or flow is unfamiliar, ground the spec in observation before writing code — see `./resources/exploration-to-spec.md`:

- use the `playwright-explore-website` command (flows + locators + proposed cases) or `playwright-explore-website-requests` (plus the network behind each action), or a live Playwright MCP session;
- walk each step and confirm its outcome before moving on; if a step cannot be completed, stop and report — never write code for a flow you could not run;
- mark every locator or behavior you inferred rather than observed as an assumption in the final report.

If no running app is available, ask for the flow description and any existing specs, and label the whole spec as unverified until it runs.

### Phase 3: Build the case list

Work through `./resources/e2e-case-design.md`: choose journeys by risk × frequency × cost, give each case a stable ID, order them thin-slice-first then highest-risk, and list explicitly what you are deliberately not automating at this layer. Each case maps to a spec or to a stated reason it stays manual.

### Phase 4: Write the specs

Per the rule sets, with the workflow around them:

- file layout and naming from `playwright-typescript` (`tests/e2e/<feature>.spec.ts`, one file per feature; import `test` from the project's fixture module when one exists);
- locators, waiting, assertions, network control from `e2e-playwright`;
- fixtures for setup/teardown, API seeding, unique per-test data, `storageState` auth from `playwright-typescript`;
- page objects only when repetition appears, per `page-objects`; for refactoring existing specs use the `refactor-to-page-objects` command;
- put the case ID in the test title (`test('CHK-003 rejects an expired card', …)`) for traceability;
- multi-stage flows wrapped in `test.step()` with intent titles.

For generating a single spec from one scenario by walking it live first, the `playwright-generate-test` command automates that loop; this skill owns the conventions it must satisfy. For generating many specs from a written plan file, use the `test-generator` command under the same conventions.

### Phase 5: Run and prove

See `./resources/proving-e2e-tests.md`. The load-bearing steps:

1. Run the specs (`npx playwright test <file>`) and quote the real command and counts.
2. **Deliberate-break check:** break the behavior under test (in the app, or by fulfilling a stubbed response wrongly), watch the spec fail for the right reason, restore, watch it go green. Quote both outputs.
3. Three consecutive green runs before calling a new spec stable; record runtime.
4. Never make a spec pass by weakening assertions, adding retries, raising timeouts, or skipping steps — report the failure and your diagnosis instead.

### Phase 6: Review and report

- For existing specs being reviewed rather than written, run `unslop-tests` as the audit pass.
- Report: files created/changed, the run command and real counts, the deliberate-break evidence, assumptions and unverified locators, and the list of journeys deliberately left out.

## Resource Map

- `./resources/e2e-case-design.md` - Phase 3: layer table, journey selection by risk × frequency × cost, stable case IDs, thin-slice-first ordering, what not to automate at E2E
- `./resources/exploration-to-spec.md` - Phase 2: turning exploration-command or MCP output into grounded specs, live walkthrough pattern, locator grounding, network insights, redaction
- `./resources/proving-e2e-tests.md` - Phase 5: run evidence, the deliberate-break check for UI specs, consecutive-green rule, flake routing, CI vs local diagnostics

## Related Skills

- `writing-unit-tests` - the unit layer; route behavior that does not need a browser there
- `writing-integration-tests` - the integration layer: real dependencies (database, queue, filesystem) between unit and E2E
- `api-playwright-test-developer` - the API layer; seed data and contract checks
- `designing-test-automation-architecture` - suite shape, fixtures vs page objects, tag taxonomy
- `migrating-tests-to-playwright` - moving a suite from Cypress/Selenium/WebdriverIO/Protractor
- `stabilizing-flaky-tests` - intermittent specs triaged to root cause
- `unslop-tests` - auditing existing specs for proves-nothing patterns
- `mocking-network-and-time` - stubbing third-party services, clocks, timezones
- `running-visual-regression-tests` - screenshot comparison for visual behavior
- `automating-ci-test-pipelines` - CI jobs, sharding, trace artifacts

Commands: `playwright-explore-website`, `playwright-explore-website-requests`, `playwright-generate-test`, `refactor-to-page-objects`, `test-generator`.

Rule sets (qa-core rules, loaded as knowledge): `e2e-playwright`, `page-objects`, `playwright-typescript`.

## Definition of Done

This skill is complete when:

- the layer is confirmed and stated; behavior belonging to a lower layer is routed there, not automated at E2E
- conventions are detected from real config/spec/fixture files, cited by path
- the case list has stable IDs, and each case maps to a spec or a stated reason it stays manual
- specs follow the rule sets: no `waitForTimeout`, role-first locators, web-first assertions, fixture teardown, `storageState` auth — verified by a quoted search of the new specs
- the run command and real pass/fail counts are quoted; unexecuted specs are labeled unverified
- the deliberate-break check is quoted: red on the broken behavior for the right reason, green after restore
- assumptions and inferred locators are listed, and secrets never appear in specs or captured traffic
- journeys deliberately left out are listed with reasons

## References

- Playwright Test docs: https://playwright.dev/docs/writing-tests
- Locators: https://playwright.dev/docs/locators
- Assertions: https://playwright.dev/docs/assertions
- Authentication state: https://playwright.dev/docs/auth
