# API & contract test templates (Playwright Test + Zod v4)

Ready-to-use TypeScript starting points for API functional and schema-contract testing with Playwright `APIRequestContext` and `zod` v4.

| Template | Purpose | Use when |
| --- | --- | --- |
| `auth-fixture.ts` | Worker-scoped token cache + typed `authedRequest` fixture | Avoiding repeated login calls across API specs |
| `crud-contract.spec.ts` | CRUD lifecycle + strict Zod v4 contract validation + teardown | Testing REST endpoints with strict shape assertions and error-body checks |

## TypeScript check

```bash
cd tests/api
npm install --no-save typescript @types/node @playwright/test zod
npx tsc --noEmit -p tsconfig.json
```

## Running

Copy both files into your target project's Playwright suite and pass environment variables:

```bash
API_BASE_URL=http://localhost:3000 API_TEST_EMAIL=qa@example.test API_TEST_PASSWORD=synthetic-pass \
  npx playwright test crud-contract.spec.ts
```

See the `api-playwright-test-developer` and `testing-api-contracts` skills for full patterns.
