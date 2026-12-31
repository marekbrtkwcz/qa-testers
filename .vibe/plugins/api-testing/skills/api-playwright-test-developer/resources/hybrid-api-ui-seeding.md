# Hybrid API+UI flows & state seeding

Use when a scenario mixes API calls and UI interactions. The SKILL.md lists the four-step outline; this file gives the working patterns and the boundaries of when hybrid is the right tool.

## 1. Seed through the API, assert through the UI

The most common and most valuable hybrid shape: create prerequisite data via the API (fast, deterministic), then verify the UI renders and behaves correctly with it.

```ts
test('checkout page shows the API-created order', async ({ page, request }) => {
  // 1. seed via API (fixture teardown cleans this up — see fixture-teardown.md)
  const created = await request.post('/api/orders', { data: { item: 'book', qty: 2 } });
  expect(created.status()).toBe(201);
  const order = await created.json();

  // 2. act + assert via UI with web-first assertions
  await page.goto(`/orders/${order.id}`);
  await expect(page.getByRole('heading', { name: 'Order' })).toBeVisible();
  await expect(page.getByTestId('order-total')).toHaveText('40.00');
});
```

The UI assertions are the point of the test; the API call is only setup. If the test would pass with the UI removed, it is an API test wearing a UI costume.

## 2. Share authentication between API and UI

- **Setup project + `storageState`**: log in once in a Playwright setup project, save the storage state, and reuse it in both UI tests and API contexts (`request.newContext({ storageState })`). One login per worker instead of per test — see `auth-token-caching.md`.
- **`page.request`**: the APIRequestContext attached to the page shares the browser context's cookies, so a UI login is immediately visible to `page.request` calls and vice versa. Use it for "act in UI, verify via API" steps without juggling two auth states.

## 3. Act in the UI, verify via the API

When the behavior under test is a UI action with a server-side effect:

```ts
await page.getByRole('button', { name: 'Publish' }).click();
await expect(page.getByText('Published')).toBeVisible();

// verify the server-side effect through the API, not only through the UI banner
const response = await page.request.get(`/api/posts/${postId}`);
expect((await response.json()).status).toBe('published');
```

Verify the side effect at the layer where it lives; a UI banner alone can lie while the API state is wrong (or the reverse).

## 4. Cleanup after hybrid tests

Data seeded via API must be deleted via API in fixture teardown (see `fixture-teardown.md`) — UI-driven cleanup is slower and breaks when the UI flow under test fails midway. If the UI created data, delete it via API in teardown as well; do not leave hybrid tests without a cleanup owner.

## When hybrid is the wrong tool

- **Everything through the UI when the API would do**: slow, flaky setup that obscures the actual behavior under test. Seed via API instead.
- **Everything through the API when the UI behavior is the thing under test**: proves nothing about rendering, accessibility, or interaction. Keep at least one UI-side assertion per hybrid test.
- **Mocking the API in a hybrid test**: if the API is stubbed, use `mocking-network-and-time` patterns deliberately and say so in the test title — a stubbed hybrid test no longer proves API+UI integration.
