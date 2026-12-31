# Data-driven test tables

Use when the same behavior must be verified across many inputs, roles, or environments. The SKILL.md shows the basic loop-over-cases pattern (Playwright Test has no `test.each`); this file extends it to full matrices, external case files, and negative tables.

## 1. Full matrices: roles × endpoints × expected outcomes

```ts
const roles = [
  { name: 'admin', token: process.env.ADMIN_TOKEN!, expected: 200 },
  { name: 'editor', token: process.env.EDITOR_TOKEN!, expected: 200 },
  { name: 'guest', token: '', expected: 401 },
];

const endpoints = ['/api/reports', '/api/reports/export', '/api/admin/users'];

for (const role of roles) {
  for (const endpoint of endpoints) {
    test(`GET ${endpoint} as ${role.name} returns ${role.expected}`, async ({ request }) => {
      const response = await request.get(endpoint, {
        headers: role.token ? { Authorization: `Bearer ${role.token}` } : {},
      });
      expect(response.status()).toBe(role.expected);
    });
  }
}
```

Each combination registers as its own test, so a failure names the exact role + endpoint instead of hiding inside one big test.

## 2. External case files

Keep the case table in a data file when it is long or owned by non-test-code reviewers:

```ts
import cases from '../../data/payloads/report-cases.json' assert { type: 'json' };

for (const c of cases) {
  test(`[${c.id}] ${c.title}`, async ({ request }) => {
    const response = await request.post(c.endpoint, { data: c.payload });
    expect(response.status()).toBe(c.expectedStatus);
    if (c.expectedBody) expect(await response.json()).toMatchObject(c.expectedBody);
  });
}
```

```json
[
  { "id": "RPT-001", "title": "valid report creates 201", "endpoint": "/api/reports",
    "payload": { "name": "weekly" }, "expectedStatus": 201 },
  { "id": "RPT-002", "title": "missing name returns 422", "endpoint": "/api/reports",
    "payload": {}, "expectedStatus": 422 }
]
```

Use stable case IDs (`RPT-001`) so failures can be traced to requirements and reported without re-running.

## 3. Negative tables

Authorization and validation behavior is mostly negative — capture it as a table, not as scattered one-off tests:

```ts
const negativeCases = [
  { name: 'no token', headers: {}, expected: 401 },
  { name: 'expired token', headers: { Authorization: 'Bearer expired' }, expected: 401 },
  { name: 'guest token on admin route', headers: { Authorization: 'Bearer guest' }, expected: 403 },
  { name: 'unknown id', path: '/api/reports/does-not-exist', expected: 404 },
  { name: 'wrong content type', headers: { 'Content-Type': 'text/plain' }, expected: 415 },
];
```

## 4. Generating cases from the OpenAPI spec

For broad coverage, derive the case list from the spec: every operation × every documented response code becomes at least one case, and every required request field becomes a negative case (omit it → expect 422/400). This turns spec coverage into a checklist the suite can be audited against — and pairs with `testing-api-contracts` when the spec itself changes between versions.

## Anti-patterns

- One test looping over cases with assertions inside the loop: the first failure hides all later cases and the test name says nothing about which case failed. Register one test per case instead.
- Random data without a seed: failures become unreproducible. Use deterministic case tables or log the seed.
- Case tables that assert only status codes for every row: add body/schema assertions for the rows where the body carries the behavior (see `schema-validation.md`).
