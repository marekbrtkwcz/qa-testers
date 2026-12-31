# E2E case design

Use in Phase 3 of `writing-e2e-tests`: deciding which journeys deserve browser-level coverage and in what order. The goal is a thin, high-value E2E suite — every E2E test costs CI minutes forever, so scope is a design decision, not an afterthought.

## 1. Confirm the layer first

| The behavior lives in | Right level | Why not E2E |
| --- | --- | --- |
| A calculation, validation rule, mapping | Unit (`writing-unit-tests`) | E2E is slow and cannot exhaust edge cases |
| An HTTP contract, status codes, payloads | API (`api-playwright-test-developer`) | The UI adds nothing to a contract check |
| Permissions matrix per role | API | Driving every role through the UI multiplies runtime |
| A user journey across screens | **E2E (this skill)** | Only the browser proves the journey |
| Visual appearance, layout regressions | Visual regression (`running-visual-regression-tests`) | Functional assertions do not see pixels |
| Latency, throughput | Performance (`testing-performance-and-load`) | Functional specs measure correctness, not speed |

If a case appears in the E2E list but its real risk lives lower, move it down and say so.

## 2. Select journeys by risk × frequency × cost

Score each candidate journey on three axes and automate the high-risk, high-frequency ones first:

- **Risk**: what breaks the business if this journey fails (payments, auth, data loss) vs cosmetic inconvenience.
- **Frequency**: how often real users hit it; a rare admin flow may still rank high on risk alone.
- **Cost**: setup data, env stability, runtime. Expensive journeys need explicit justification.

Order the work: **thin slice first** (2–3 tests proving toolchain, auth, CI, reporting end to end), **highest risk second**, then the rest by cohesion. A thin first slice exposes config and auth problems while the suite is still small.

## 3. Stable case IDs and the case table

Give every case a stable ID and put it in the test title for traceability (`test('CHK-003 rejects an expired card', …)`), matching the `test-generator` convention. Record the list as a table:

| ID | Journey | Preconditions | Steps | Expected outcome | Priority | Automate? |
| --- | --- | --- | --- | --- | --- | --- |
| CHK-001 | Guest pays with a saved card | cart with one item, saved card | open cart → pay → confirmation | order created, confirmation shown | P1 | yes |
| CHK-002 | Expired card is rejected | cart, expired card | pay → error | no order, readable error | P1 | yes |
| CHK-003 | Admin exports report | admin role | open reports → export | file downloads | P2 | yes |

Every case maps to a spec or to a stated reason it stays manual (needs data you lack, unclear expected result, manual-only exploratory value). List the skipped ones — silent scope loss is how suites quietly stop covering risk.

## 4. What not to automate at E2E

- Field-level validation rules and boundary values — unit level exhausts them cheaper.
- Every permission cell — API level covers the matrix; keep one UI smoke per role.
- Every permutation of inputs — cover the pairs that matter, not the cross-product.
- Third-party behavior (payment provider, maps) — stub it (`mocking-network-and-time`); test your integration, not their uptime.
- Pure visual regressions — `running-visual-regression-tests`.

## 5. Suite budget

Name an owner for total E2E runtime and watch it. A suite that grows without a budget becomes the suite nobody runs, which is worse than a thin suite that runs on every PR. When adding a journey, say what it costs and what it replaces or justifies.
