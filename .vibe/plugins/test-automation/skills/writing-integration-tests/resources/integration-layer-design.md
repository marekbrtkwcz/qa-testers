# Integration layer design

Use in Phases 0 and 3 of `writing-integration-tests`: deciding what belongs at this layer and what does not.

## 1. What this layer uniquely proves

Only a real dependency can prove these — which is exactly why they belong here and nowhere else:

| Behavior | Why lower layers cannot prove it |
| --- | --- |
| Constraint enforcement (unique, foreign key, check) | A mocked repository never violates a constraint |
| Transaction semantics (atomicity, isolation level, rollback) | Requires a real transaction manager |
| Query correctness at data volume (joins, indexes, plans) | Mocked data has no planner and no volume |
| Schema and serialization compatibility across versions | Requires the real schema and real readers/writers |
| Migration correctness (backfills, renames, up/down) | Requires the real migration path and real data shape |
| Queue semantics (ordering, retries, dead letters, idempotent consumers) | Requires a real broker |
| Filesystem behavior (permissions, atomic writes, cleanup) | Requires a real filesystem |

## 2. Layer routing table

| The behavior lives in | Right level |
| --- | --- |
| Pure logic, no real I/O | `writing-unit-tests` |
| HTTP contract, status codes, payload shape | `api-playwright-test-developer` |
| Behavior across a real dependency (table above) | **this skill** |
| A user journey across the UI | `writing-e2e-tests` |
| Which layer owns which behavior, suite-wide | `designing-test-automation-architecture` (`resources/layer-placement.md`) |

## 3. Real vs mock — the boundary rule

- **Your own infrastructure stays real at this layer.** A mocked repository, a mocked queue, or an in-memory fake of your own database turns the integration test into a unit test with extra steps.
- **Third parties get stubbed** — payment providers, email, maps, analytics: `mocking-network-and-time`. The boundary is ownership, not convenience.
- **When a real dependency is unavailable in CI** (no Docker, licensed engine, external service): that is a **documented exception**, not a silent skip — name the uncovered behavior and the ticket that would unblock it (the same rule `verifying-change-coverage` applies to untested integration code).

## 4. Wrong-layer signals

- An E2E spec asserting validation messages or permission matrices → push down to unit/API.
- A unit test with a wall of mocks around a database → it belongs here, with a real database.
- An integration test asserting UI text or click paths → that is `writing-e2e-tests` territory.
- An integration test whose assertions are all mock call verifications → it proves the mocks; rewrite against the real dependency or move it to unit level.

## 5. Case selection

Pick cases where the real dependency changes the answer: constraint violations, concurrent writers, migration backfills, retry/idempotency behavior, serialization round-trips across versions. If the same case passes identically with the dependency mocked, it did not need this layer.
