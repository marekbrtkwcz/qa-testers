# Proving integration tests

Use in Phases 5–6 of `writing-integration-tests`. All checks are **run, not imagined** — quote real output in the report.

## 1. Run evidence

- Quote the exact command and real counts (passed / failed / skipped), **including container startup time** in the runtime you report — a suite whose containers take 40 s to boot has a different CI cost than the test count suggests.
- Never present unexecuted tests as verified.

## 2. The deliberate-break check (integration edition)

A test written after the implementation has never been seen failing. Break the real dependency behavior and watch:

1. **Break it at the dependency level**: drop the unique constraint, remove the index, break the migration backfill, make the queue deliver duplicates.
2. Run the test and confirm it fails **for the right reason** — the assertion carrying the behavior under test fails, not an unrelated setup step.
3. Restore and confirm green. Quote both outputs.

Constraint enforcement is the classic provable behavior here: if the suite stays green with the constraint dropped, no test actually depends on the database enforcing it.

## 3. Environment parity

Record before interpreting results (same discipline as the backend skill's environment phase):

- container image tag vs production engine **and version** (Postgres 16 in a container vs 15 in prod is a different database for some behaviors);
- extensions and configuration differences;
- data volume: a container with 100 rows cannot prove query behavior at 10 M rows — say what the test cannot claim.

## 4. Consecutive greens, including parallel

Run new or repaired tests **three times consecutively**, and at least once with full parallel workers. Integration flakes almost always come from the isolation strategy meeting parallelism — a suite that passes sequentially and fails in parallel has an isolation bug, not a product bug.

## 5. Common integration flake causes

| Symptom | Usual cause |
| --- | --- |
| Passes alone, fails in parallel | Shared container state, missing per-test uniqueness, isolation strategy not applied |
| Fails on first run after clean, passes after | Leftover rows from a previous run; cleanup owner missing |
| Fails intermittently on startup | Migration race (two workers migrating at once), readiness wait too short |
| Connection errors under load | Pool exhaustion — pool size vs worker count |
| Time-dependent failures | Real clock in generated data or expiry logic — freeze or inject it |

Route anything beyond a single test to `stabilizing-flaky-tests`. Retries and raised timeouts are containment, not fixes.

## 6. Report format

1. Infrastructure used: image tags, container pattern, isolation strategy (with the decision record reference).
2. Parity differences vs production and what they bound.
3. Run command + real counts, including a parallel run and container startup time.
4. Deliberate-break evidence: what was broken, the red output, the restored green.
5. What the tests do not prove (production data volume, other engine versions, unavailable dependencies with their documented exceptions).
6. Cleanup verification: no leftover rows/containers after the run.
