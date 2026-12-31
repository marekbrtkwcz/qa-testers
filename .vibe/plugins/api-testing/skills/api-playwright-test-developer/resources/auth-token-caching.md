# Auth & token caching patterns

Use when several tests or roles need an authenticated `APIRequestContext` and logging in per test would be slow, flaky, or rate-limited. The SKILL.md body covers config-level `extraHTTPHeaders`; this file goes deeper.

## 1. Per-role request contexts (fixture)

Build one authenticated context per role and dispose it in teardown:

```ts
import { test as base, APIRequestContext } from '@playwright/test';

async function loginContext(baseURL: string, email: string, password: string): Promise<APIRequestContext> {
  const context = await base.request.newContext({ baseURL });
  const response = await context.post('/api/auth/login', { data: { email, password } });
  if (!response.ok()) throw new Error(`login failed for ${email}: ${response.status()}`);
  const { token } = await response.json();
  return base.request.newContext({
    baseURL,
    extraHTTPHeaders: { Authorization: `Bearer ${token}` },
  });
}

export const test = base.extend<{ adminApi: APIRequestContext; guestApi: APIRequestContext }>({
  adminApi: async ({}, use) => {
    const context = await loginContext(process.env.API_BASE_URL!, process.env.ADMIN_EMAIL!, process.env.ADMIN_PASSWORD!);
    await use(context);
    await context.dispose(); // always runs, even when the test fails
  },
  guestApi: async ({}, use) => {
    const context = await base.request.newContext({ baseURL: process.env.API_BASE_URL! });
    await use(context);
    await context.dispose();
  },
});
```

## 2. Token cache within a worker

When many tests in the same worker need the same role, cache the token at module level, keyed by role + environment, with an expiry margin:

```ts
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

export async function tokenFor(role: 'admin' | 'editor', request: APIRequestContext): Promise<string> {
  const key = `${role}@${process.env.API_BASE_URL}`;
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token; // 60 s safety margin

  const response = await request.post('/api/auth/token', { data: { role } });
  const { token, expiresIn } = await response.json();
  tokenCache.set(key, { token, expiresAt: Date.now() + expiresIn * 1000 });
  return token;
}
```

Do not cache across workers or runs: each worker authenticates once, which also keeps rate limits predictable.

## 3. Refresh-once on 401 (not a retry loop)

A 401 means the token expired or was revoked — refresh once and repeat the call once. This is different from the SKILL.md rule about 5xx: never retry a 5xx inside a test, but a single 401 refresh is legitimate auth handling:

```ts
async function authorizedGet(request: APIRequestContext, url: string, role: 'admin' | 'editor') {
  let response = await request.get(url, { headers: { Authorization: `Bearer ${await tokenFor(role, request)}` } });
  if (response.status() === 401) {
    tokenCache.delete(`${role}@${process.env.API_BASE_URL}`); // force re-auth
    response = await request.get(url, { headers: { Authorization: `Bearer ${await tokenFor(role, request)}` } });
  }
  return response; // a second 401 is a real failure — assert on it
}
```

## 4. Secrets hygiene

- Tokens and passwords come from environment variables or a secrets manager, never from committed files; keep `.env.example` with placeholder names only.
- Never log `Authorization` headers or response bodies that may echo tokens; attach them to failure messages only in redacted form.
- Give each role the minimum scope it needs — an admin token in a guest test hides authorization bugs.

## Good vs bad

```ts
// bad: login inside every test — slow, rate-limited, and the login endpoint becomes a hidden dependency of every test
test('list reports', async ({ request }) => {
  await request.post('/api/auth/login', { data: { email: 'admin@x.test', password: 'hardcoded' } });
  // ...
});

// good: one authenticated fixture per role, disposed in teardown, token cached per worker
test('list reports', async ({ adminApi }) => {
  const response = await adminApi.get('/api/reports');
  await expect(response).toBeOK();
});
```
