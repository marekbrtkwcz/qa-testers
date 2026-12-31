---
name: writing-integration-tests
description: 'Writes and reviews integration tests that verify behavior across real dependencies — databases, queues, filesystems, and service boundaries — using real infrastructure (Testcontainers, ephemeral environments) instead of mocks. Use when a behavior needs a real dependency to be proven, when a request mentions integration tests, database tests, Testcontainers, migrations, transactional isolation, idempotency, or race conditions, or when reviewing existing integration suites for shared state and order dependence. For pure logic use writing-unit-tests, for HTTP contracts use api-playwright-test-developer, for browser journeys use writing-e2e-tests, for suite layer placement use designing-test-automation-architecture, for stubbing third-party services use mocking-network-and-time, for intermittently failing suites use stabilizing-flaky-tests, and to audit existing tests for AI tells use unslop-tests.'
argument-hint: 'Behavior or module collaboration to verify, the real dependencies involved (database engine and version, queue, filesystem), existing test infrastructure (containers, compose), and how tests currently isolate data'
user-invocable: true
disable-model-invocation: false
---

# Writing Integration Tests

Use this skill when a behavior can only be proven against a **real dependency** — a database enforcing its constraints, a queue delivering a message, a filesystem persisting a file, two of your own modules collaborating across a real boundary. It sits between `writing-unit-tests` (no real I/O) and `writing-e2e-tests` (browser journeys); the layer table in `writing-unit-tests` calls this level "Integration".

The characteristic failure of this layer is tests that mock their own infrastructure: a "integration test" with a mocked repository proves the mock, not the database. The second failure is shared state — integration suites that pass alone and fail in parallel because nobody chose an isolation strategy.

## When to Use

Route by layer before writing anything:

| The behavior lives in | Use |
| --- | --- |
| Pure logic, no real I/O | `writing-unit-tests` |
| An HTTP contract, status codes, payloads | `api-playwright-test-developer` |
| Behavior across a real dependency (query, constraint, queue message, file, transaction) | **this skill** |
| A user journey across the UI | `writing-e2e-tests` |
| Which layer owns which behavior (suite-level decision) | `designing-test-automation-architecture` |
| Stubbing third-party services | `mocking-network-and-time` |
| An integration suite that fails intermittently | `stabilizing-flaky-tests` |
| Existing tests that may prove nothing | `unslop-tests` |

Trigger phrases: "integration tests", "database tests", "Testcontainers", "real database", "migrations", "race condition", "idempotency", "transactional", "this needs a real Postgres".

## Operating Principles

- **Real dependencies, not mocks of your own infrastructure.** Mock only what you do not own (third-party services) — see `mocking-network-and-time`. A mocked repository in an "integration test" proves the mock.
- **Isolation is a design property, not an per-test afterthought.** Choose ONE isolation strategy per suite and record the decision (principle from `designing-test-automation-architecture`); mixing strategies within a suite is how order dependence creeps in.
- **Record environment parity.** Container image tag vs production engine and version, extensions, config, data volume — the differences bound what the test can claim (same discipline as the backend skill's environment phase).
- **Unique data per test, cleanup with a named owner.** Parallel workers must never collide on unique constraints; every created row has a teardown owner.
- **Prove the test can fail.** Break the constraint, query, or migration on purpose and watch the test go red (Phase 5).
- **One reason to fail; assert behavior, not implementation.**

## Workflow

### Phase 0: Confirm the layer

Apply the routing table. If the behavior is pure logic, route to `writing-unit-tests`; if it is an HTTP contract, route to `api-playwright-test-developer`. State the layer in one sentence.

### Phase 1: Detect the infrastructure

Inspect before writing: Docker availability locally and in CI, existing `compose` files, existing container fixtures, the database engine and **version** in production vs what tests would run, migration tooling, and how CI provides Docker. Record parity differences up front — they bound what the tests can claim.

### Phase 2: Choose the isolation strategy

Work through `./resources/database-test-patterns.md` (isolation strategies table): transaction rollback per test, truncate between tests, fresh schema per run, or per-test containers. Pick ONE, write down the decision and the condition that would reverse it.

### Phase 3: Design the cases

Work through `./resources/integration-layer-design.md`: what this layer uniquely proves (constraint enforcement, transaction semantics, serialization compatibility, migration correctness, queue semantics), which cases belong lower, and which real dependencies are unavailable in CI (those need a documented exception, not a silent skip).

### Phase 4: Write the tests

- Container lifecycle in fixtures (start once per suite or per test per the chosen strategy; wait on readiness — a healthcheck or log line, never a sleep).
- Seed data through factories with overrides; unique values per test (`crypto.randomUUID()` / `test.info().workerIndex`); synthetic data only (`handling-sensitive-test-data`).
- Teardown in the fixture after `await use(...)`, with a named owner for every created row.
- Assertions on real outcomes: rows actually persisted, constraints actually enforced, messages actually delivered — not on mock call counts.
- Migrations: apply them through the project's real migration path; test the migrations themselves where they carry risk (backfills, renames).

### Phase 5: Run and prove

Work through `./resources/proving-integration-tests.md`: quote the run command and real counts; run the **deliberate-break check** (drop the constraint / break the migration / remove the index, watch the test fail for the right reason, restore, watch green); three consecutive greens including a parallel run; route flakes to `stabilizing-flaky-tests`.

### Phase 6: Review and report

For existing suites use `unslop-tests` as the audit pass. Report: infrastructure used (image tags), isolation strategy chosen, parity differences, run command and counts, deliberate-break evidence, and what the tests do not prove (production data volume, other engine versions).

## Resource Map

- `./resources/integration-layer-design.md` - Phase 0/3: what this layer uniquely proves, layer routing, real-vs-mock decision, wrong-layer signals, documented exceptions
- `./resources/database-test-patterns.md` - Phase 2/4: container lifecycle, migrations in tests, isolation strategies trade-off table, idempotency and race-condition patterns, seed data rules
- `./resources/proving-integration-tests.md` - Phase 5/6: run evidence, deliberate-break check for integration tests, environment parity, flake causes, report format

## Related Skills

- `writing-unit-tests` - the layer below; pure logic without real I/O
- `api-playwright-test-developer` - HTTP contracts and API workflows
- `writing-e2e-tests` - the layer above; browser journeys
- `designing-test-automation-architecture` - layer placement and isolation as architecture decisions
- `mocking-network-and-time` - the mocking boundary: third parties stubbed, own infrastructure real
- `stabilizing-flaky-tests` - intermittent integration suites triaged to root cause
- `unslop-tests` - auditing existing tests for proves-nothing patterns
- `designing-test-data` - the seed values and boundary cases
- `handling-sensitive-test-data` - containers must hold synthetic data only
- `automating-ci-test-pipelines` - Docker availability and container caching in CI

## Definition of Done

This skill is complete when:

- the layer is confirmed and stated; behavior belonging to unit or API layers is routed there
- the isolation strategy is chosen, recorded, and applied consistently across the suite
- environment parity is recorded (image tags vs production engine/version, extensions, data volume)
- every test creates unique data and has a named cleanup owner; no shared mutable state between tests
- the run command and real counts are quoted, including a parallel run
- the deliberate-break evidence is quoted: red on the broken constraint/query/migration for the right reason, green after restore
- unavailable real dependencies carry a documented exception, not a silent skip
- containers and fixtures hold synthetic data only

## References

- Testcontainers: https://testcontainers.com/
- Testcontainers module guides (Postgres, Kafka, etc.): https://testcontainers.com/modules/
- PostgreSQL documentation: https://www.postgresql.org/docs/
