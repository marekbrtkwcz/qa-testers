# Proving E2E specs

Use in Phase 5 of `writing-e2e-tests`: the evidence that separates "spec exists" from "spec proves something". All checks here are **run, not imagined** — quote real output in the report.

## 1. Run evidence

- Run the exact command (`npx playwright test <file>` or the project's script) and quote the real counts: passed, failed, skipped, flaky.
- Never present unexecuted specs as verified; label them unverified until they run.
- Record runtime per spec file — it feeds the suite budget (`e2e-case-design.md`).

## 2. The deliberate-break check (UI edition)

A spec written after the implementation has never been seen failing. Prove it can fail:

1. **Break the behavior under test** — change the app (wrong total, missing confirmation, broken redirect), or fulfill a stubbed response wrongly (`page.route` returning an error state the test claims to handle).
2. Run the spec and confirm it fails **for the right reason**: the assertion that carries the behavior under test is the one that fails — not an unrelated setup step.
3. Restore the behavior and confirm green.
4. Quote both outputs (the red failure message and the restored green) in the report.

If the spec stays green while the behavior is broken, the assertion is too weak — strengthen it before continuing. For the highest-risk journeys this check is mandatory, not optional; it is the E2E equivalent of the mutation check in `writing-unit-tests`.

## 3. Consecutive greens

Run a new or repaired spec **three times consecutively** (and once with full parallel workers if the suite runs parallel) before calling it stable. Record the runs. One green run is one observation, not a result.

## 4. Flake handling

- Reproduce before editing: the spec in isolation, repeated runs, random order, parallel on/off, CI vs local — each configuration accuses a different cause.
- Classify before fixing: shared state, order dependence, real clock/delay, unawaited async, nondeterministic data, environment differences.
- Fix the cause, not the symptom. A raised timeout, an added retry, or a `skip` is containment, not a fix; `retries` in CI surface flaky tests in the report — they are not a fix (rule: `playwright-typescript`).
- For anything beyond a single spec, route to `stabilizing-flaky-tests` (root-cause classification, quarantine with owner and expiry).

## 5. CI vs local diagnostics

- Rely on `trace: 'on-first-retry'`, `screenshot: 'only-on-failure'` (rule: `playwright-typescript`); quote the trace path when diagnosing a CI-only failure.
- A failure that happens only in CI is usually environment (baseURL, auth state, timezone, worker count) — check those before touching the spec.
- Video only when it helps; it is heavy in CI (rule: `e2e-playwright`, Diagnostics).

## 6. Report format

Quote, in the final report:

- files created/changed with paths;
- the run command and real counts (passed/failed/skipped/flaky);
- the deliberate-break evidence: what was broken, the red output, the restored green;
- the consecutive-green runs and runtime;
- assumptions and inferred locators;
- journeys deliberately not covered, with reasons.
