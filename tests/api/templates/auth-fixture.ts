import { test as base, request, type APIRequestContext } from '@playwright/test';

const API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:3000';

type AuthFixtures = {
  authedRequest: APIRequestContext;
};

type WorkerFixtures = {
  authToken: string;
};

export const test = base.extend<AuthFixtures, WorkerFixtures>({
  authToken: [
    async ({}, use) => {
      const email = process.env.API_TEST_EMAIL;
      const password = process.env.API_TEST_PASSWORD;
      if (!email || !password) {
        throw new Error('Set API_TEST_EMAIL and API_TEST_PASSWORD before running API tests.');
      }

      const authContext = await request.newContext({ baseURL: API_BASE_URL });
      try {
        const response = await authContext.post('/api/auth/login', {
          data: { email, password },
        });
        if (!response.ok()) {
          throw new Error(`Auth failed with HTTP ${response.status()}: ${await response.text()}`);
        }
        const body = (await response.json()) as { accessToken?: string };
        if (!body.accessToken) {
          throw new Error('Auth response did not include accessToken.');
        }
        await use(body.accessToken);
      } finally {
        await authContext.dispose();
      }
    },
    { scope: 'worker' },
  ],

  authedRequest: async ({ authToken }, use) => {
    const context = await request.newContext({
      baseURL: API_BASE_URL,
      extraHTTPHeaders: {
        Authorization: `Bearer ${authToken}`,
        Accept: 'application/json',
      },
    });
    try {
      await use(context);
    } finally {
      await context.dispose();
    }
  },
});

export { expect } from '@playwright/test';
