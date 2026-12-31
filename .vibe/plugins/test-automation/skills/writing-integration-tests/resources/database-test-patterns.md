# Database test patterns

Use in Phases 2 and 4 of `writing-integration-tests`. The two decisions that make or break a database-backed suite: **container lifecycle** and **isolation strategy**. Choose both deliberately and record them.

## 1. Container lifecycle (Testcontainers)

| Pattern | Isolation | Speed | Use when |
| --- | --- | --- | --- |
| Per-test container | Strongest | Slowest (seconds per test) | Tests that migrate or reconfigure the engine itself |
| Per-class / per-file container | Strong | Medium | Cohesive groups with heavy setup |
| Per-suite shared container | Weakest alone | Fastest | Most suites — **only** with a rigorous isolation strategy below |

Rules regardless of pattern:

- **Pin the image tag to the production engine major version** (`postgres:16-alpine`, not `postgres:latest`); record the tag in the report as the parity statement.
- **Wait on readiness, never on sleep**: container healthcheck or a log line ("database system is ready to accept connections"), not `waitForTimeout`.
- **Start containers in fixtures** with teardown after `await use(...)`; name the owner of every container and every row.
- In CI, cache images and confirm Docker availability in the job (`automating-ci-test-pipelines`).

## 2. Isolation strategies — pick ONE per suite

| Strategy | Speed | Catches | Blind spots |
| --- | --- | --- | --- |
| Transaction rollback per test | Fastest | Most data assertions | Does not test real commit behavior; needs ORM/driver support; sequences may still advance |
| Truncate between tests | Fast | Most data assertions | Identity/sequence state leaks unless restarted; breaks tests that rely on IDs |
| Fresh schema per run (or per worker) | Medium | Nearly everything | Slower setup; migrations must be re-runnable |
| Per-test container | Strongest | Everything | Slowest; only for engine-level tests |

Record the choice and the condition that would reverse it (architecture decision record, per `designing-test-automation-architecture`). Mixing strategies within one suite is the most common source of order-dependent integration suites.

## 3. Migrations in tests

- Apply migrations through the project's **real migration path** at container start — never hand-create a schema that drifts from production.
- Test the migrations themselves where they carry risk: backfills preserve data, renames keep old readers working during deploy, down-migrations restore the prior shape.
- Assert schema shape where it carries behavior (constraints exist, indexes exist) — a migration that silently drops a constraint is a defect the suite should catch.

## 4. Idempotency patterns

- Same request twice → same effect, no duplicate rows: assert row counts and payload equality after the retry.
- Verify the enforcement mechanism, not just the outcome: unique constraint, idempotency key, or upsert — name which one the test relies on.
- Retry-safe consumers: deliver the same message twice, assert one side effect.

## 5. Race-condition patterns

- Concurrent writers against the same resource (parallel tasks / parallel workers): assert the invariant — no double booking, no lost update, no negative stock.
- Optimistic locking: two readers, one writer wins, the other gets a version conflict mapped to a domain error — assert the mapping, not just the exception type.
- Unique constraints as the last line of defense: verify the database rejects the duplicate and the app maps it to a readable error.

## 6. Seed data rules

- Factories with overrides; unique values per test (`crypto.randomUUID()`, worker index) so parallel workers never collide on unique constraints.
- Synthetic data only — containers and fixtures are committed infrastructure (`handling-sensitive-test-data`).
- Cleanup has a named owner per row (fixture teardown after `await use(...)`); the teardown patterns themselves are the same as the API skill's `fixture-teardown` resource.
- Log generated values or seeds when data is random, so a failure is reproducible.
