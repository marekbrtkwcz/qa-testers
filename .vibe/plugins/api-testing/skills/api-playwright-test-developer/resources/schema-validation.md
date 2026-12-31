# Schema & contract validation patterns

Use when status + body-field assertions are not enough and responses must be validated against a schema. For spec-vs-spec breaking-change detection and consumer-driven contracts, use the `testing-api-contracts` skill — this file covers validating **runtime responses** inside Playwright API tests.

## 1. Validate the response body against a JSON Schema (ajv)

```ts
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { test, expect } from '@playwright/test';

const ajv = new Ajv({ allErrors: true });
addFormats(ajv); // format keywords (email, uri, …) are not built in since Ajv v7 — they live in ajv-formats

const userSchema = {
  type: 'object',
  required: ['id', 'email', 'role'],
  properties: {
    id: { type: 'string' },
    email: { type: 'string', format: 'email' },
    role: { type: 'string', enum: ['admin', 'editor', 'guest'] },
  },
  additionalProperties: true, // additive changes must not break consumers
};

test('GET /users/:id matches the user schema', async ({ request }) => {
  const response = await request.get('/api/users/123');
  await expect(response).toBeOK();

  const body = await response.json();
  const validate = ajv.compile(userSchema);
  const valid = validate(body);
  expect(validate.errors ?? []).toEqual([]); // prints every violation, not just the first
  expect(valid).toBe(true);
});
```

Install both packages: `npm i -D ajv ajv-formats`. Without `addFormats(ajv)` the schema above does not validate e-mail at all: Ajv 8 in its default strict mode throws at compile time (`unknown format "email" ignored in schema at path …`), and with strict mode relaxed it silently skips the format — a false pass. Verified on ajv 8.21.0 + ajv-formats 3.0.1.

Keep schemas in `helpers/schema-validators.ts` (see the folder layout in the SKILL.md) and compile them once at module level, not per test.

## 2. Validate against the OpenAPI operation schema

When the service publishes an OpenAPI spec, derive the expected schema from the spec for the exact operation under test instead of hand-writing a second schema that can drift:

1. Load the spec (file or URL) once in a setup step.
2. Resolve the operation (`paths['/users/{id}'].get.responses['200'].content['application/json'].schema`).
3. Dereference `$ref`s (use a loader such as `@apidevtools/swagger-parser` or `json-schema-ref-parser`).
4. Validate the runtime response against the resolved schema with ajv.

This makes the spec the single source of truth: if the implementation drifts from the spec, the test fails with the spec violation, not with a hand-maintained expectation.

## 3. What to assert beyond the schema

- `content-type` matches the negotiated media type.
- Required headers that carry behavior (`location` on 201, `cache-control`, `etag` when caching matters).
- Error bodies follow the same error schema as success bodies follow the success schema — assert the error shape on 4xx too, not only the status code.

## Good vs bad

```ts
// bad: exact full-body equality — breaks on any additive change and proves nothing about the contract
expect(await response.json()).toEqual({ id: '123', email: 'a@b.test', role: 'admin', createdAt: '...' });

// bad: field presence only — passes when the field has the wrong type or value
const body = await response.json();
expect(body.id).toBeDefined();

// good: schema validation for shape + targeted assertions for the behavior under test
const body = await response.json();
expect(ajv.validate(userSchema, body)).toBe(true);
expect(body.role).toBe('admin'); // the actual behavior this test exists for
```

## When NOT to validate schemas here

- Comparing two spec versions for breaking changes → `testing-api-contracts`.
- Checking that a consumer's expectations match the provider → consumer-driven contract tests (`testing-api-contracts`).
- Stubbing the API in a UI test → `mocking-network-and-time`, not schema validation.
