# Fixture setup & teardown patterns

Use when tests create data through the API and must clean it up reliably. The SKILL.md states the principle (explicit setup/teardown, cleanup even on failure); this file gives the working patterns.

## 1. Custom fixture that tracks what it created

```ts
import { test as base } from '@playwright/test';

type CreatedUser = { id: string; email: string };

export const test = base.extend<{ createdUser: CreatedUser }>({
  createdUser: async ({ request }, use) => {
    const email = `u-${Date.now()}-${test.info().workerIndex}@example.test`;
    const response = await request.post('/api/users', { data: { email, name: 'Fixture User' } });
    if (response.status() !== 201) throw new Error(`setup failed: ${response.status()}`);
    const user = (await response.json()) as CreatedUser;

    await use(user); // the test runs here

    // teardown: runs even when the test body threw
    const cleanup = await request.delete(`/api/users/${user.id}`);
    if (!cleanup.ok() && cleanup.status() !== 404) {
      console.warn(`teardown: could not delete user ${user.id} (${cleanup.status()})`);
    }
  },
});
```

Key properties:

- Teardown lives **after** `await use(...)` inside the fixture, so it runs on failure too — unlike cleanup at the end of the test body, which is skipped when an assertion throws.
- Only tests that declare the fixture pay for the setup.
- A failing teardown should warn loudly, not fail silently — leftover data is a suite-level defect.

## 2. Cleaning up several resources

Track every ID the test created and delete them in reverse order in one teardown:

```ts
const created: string[] = [];
// after each create call:
created.push((await response.json()).id);
// teardown:
for (const id of created.reverse()) {
  await request.delete(`/api/orders/${id}`);
}
```

Reverse order matters when resources reference each other (delete children before parents).

## 3. Worker-scoped vs test-scoped fixtures

- **Test-scoped** (default): fresh data per test — the safe default, isolates failures.
- **Worker-scoped** (`{ scope: 'worker' }`): one expensive setup per worker (e.g., a dedicated test tenant). Use only when the data is read-only or reset between tests; shared mutable worker data recreates order dependence.

## 4. Parallel-safe unique data

Include `test.info().workerIndex`, a timestamp, or a UUID in every unique field (email, slug, external ID). Two workers must never collide on a unique constraint — a collision looks like a product bug but is a test-data bug.

## 5. Cleanup strategies beyond delete-what-you-created

- **Dedicated tenant/project per run** for owned environments: create it in a global setup project, delete it at the end of the run.
- **Database reset in a setup project** when the suite owns the environment end-to-end.
- **Never** rely on "the environment gets reset eventually" — order-dependent suites are the result.

## Anti-patterns

```ts
// bad: module-level mutable state shared by all tests in the file
let sharedToken: string;
test.beforeAll(async () => { sharedToken = await login(); }); // tests mutate it → order dependence

// bad: cleanup at the end of the test body — skipped when an assertion throws
test('create order', async ({ request }) => {
  const order = await createOrder(request);
  expect(order.status).toBe(201);
  await request.delete(`/api/orders/${order.id}`); // never runs on failure
});

// bad: "temporarily" disabled cleanup committed to the suite
// test.skip cleanup — leftover records make the next run order-dependent
```
