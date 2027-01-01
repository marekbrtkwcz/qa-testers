import { z } from 'zod';
import { expect, test } from './auth-fixture';

// Strict contract schemas (Zod v4 top-level formats + .strict() to catch undocumented fields)
const ItemSchema = z
  .object({
    id: z.uuid(),
    name: z.string().min(1).max(120),
    status: z.enum(['draft', 'active', 'archived']),
    createdAt: z.iso.datetime(),
  })
  .strict();

const ErrorSchema = z
  .object({
    error: z.string().min(1),
    message: z.string().min(1),
  })
  .strict();

test.describe('Items API CRUD & strict contract', () => {
  test('creates, reads, updates, and deletes an item matching the schema', async ({
    authedRequest,
  }) => {
    let createdId: string | undefined;

    try {
      // Create
      const createRes = await authedRequest.post('/api/items', {
        data: { name: `Synthetic item ${Date.now()}`, status: 'draft' },
      });
      const createBody: unknown = await createRes.json().catch(() => undefined);
      if (
        typeof createBody === 'object'
        && createBody !== null
        && 'id' in createBody
        && typeof createBody.id === 'string'
      ) {
        createdId = createBody.id;
      }
      expect(createRes.status()).toBe(201);
      const created = ItemSchema.parse(createBody);

      // Read
      const getRes = await authedRequest.get(`/api/items/${createdId}`);
      expect(getRes.status()).toBe(200);
      const fetched = ItemSchema.parse(await getRes.json());
      expect(fetched.id).toBe(createdId);

      // Update
      const patchRes = await authedRequest.patch(`/api/items/${createdId}`, {
        data: { status: 'active' },
      });
      expect(patchRes.status()).toBe(200);
      const updated = ItemSchema.parse(await patchRes.json());
      expect(updated.status).toBe('active');
    } finally {
      if (createdId) {
        const delRes = await authedRequest.delete(`/api/items/${createdId}`);
        expect([200, 204, 404]).toContain(delRes.status());
      }
    }
  });

  test('returns a documented 404 error contract for a missing item', async ({ authedRequest }) => {
    const missingId = '00000000-0000-4000-8000-000000000000';
    const res = await authedRequest.get(`/api/items/${missingId}`);
    expect(res.status()).toBe(404);
    const body = ErrorSchema.parse(await res.json());
    expect(body.error.length).toBeGreaterThan(0);
  });
});
