import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createReview } from '@/app/api/v1/findings/[id]/reviews/route';
import { DELETE, GET as getReview, PATCH } from '@/app/api/v1/reviews/[id]/route';
import { type AppDatabase, getDatabase } from '@/db/connection';
import { saveIncomingMessage } from '@/db/ingest';
import { findingReviews, sources } from '@/db/schema';
import { analyzeSource, listFindings } from '@/db/snapshots';
import { deleteSource } from '@/db/sources';
import { createTestDatabase } from '@/db/test-database';
import { at, copyPasteFarm } from '@/detection/test-fixtures';
import { issueApiToken } from '@/lib/rest-api';

vi.mock('@/db/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/db/connection')>()),
  getDatabase: vi.fn(),
}));

const ADMIN_EMAIL = 'admin@example.com';

let accessToken: string;

function apiRequest(path: string, init: RequestInit = {}) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, ...init.headers },
  });
}

function jsonRequest(path: string, method: string, body: unknown) {
  return apiRequest(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function routeContext(id: string | number) {
  return { params: Promise.resolve({ id: String(id) }) };
}

function seedFindingFromCopyPasteFarm(database: AppDatabase) {
  const source = database
    .insert(sources)
    .values({ kind: 'upload', title: 'Ферма для оцінок', profileId: 1 })
    .returning({ id: sources.id })
    .get();

  for (const message of copyPasteFarm.messages) {
    saveIncomingMessage(database, {
      sourceId: source.id,
      externalId: message.participantId,
      displayName: message.participantId,
      sentAt: new Date(message.sentAt),
      text: message.text,
    });
  }

  analyzeSource(database, source.id, at(30));
  const [finding] = listFindings(database, source.id);
  return { sourceId: source.id, findingId: finding.id };
}

describe('REST API оцінок знахідок /api/v1/reviews', () => {
  let database: AppDatabase;
  let sourceId: number;
  let findingId: number;

  beforeEach(async () => {
    database = createTestDatabase({ withTestData: true });
    vi.mocked(getDatabase).mockReturnValue(database);
    vi.stubEnv('AUTH_SECRET', 'test-auth-secret');
    accessToken = await issueApiToken(ADMIN_EMAIL);
    const seeded = seedFindingFromCopyPasteFarm(database);
    sourceId = seeded.sourceId;
    findingId = seeded.findingId;
  });

  afterEach(() => {
    database.$client.close();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('відповідає 401 без токена для створення, читання, оновлення і видалення оцінки', async () => {
    const createWithoutToken = await createReview(
      new Request(`http://localhost/api/v1/findings/${findingId}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verdict: 'confirmed' }),
      }),
      routeContext(findingId),
    );
    const readWithoutToken = await getReview(
      new Request('http://localhost/api/v1/reviews/1'),
      routeContext(1),
    );
    const patchWithoutToken = await PATCH(
      new Request('http://localhost/api/v1/reviews/1', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verdict: 'false_positive' }),
      }),
      routeContext(1),
    );
    const deleteWithoutToken = await DELETE(
      new Request('http://localhost/api/v1/reviews/1', { method: 'DELETE' }),
      routeContext(1),
    );

    expect(createWithoutToken.status).toBe(401);
    expect(readWithoutToken.status).toBe(401);
    expect(patchWithoutToken.status).toBe(401);
    expect(deleteWithoutToken.status).toBe(401);
  });

  it('проходить повний життєвий цикл оцінки: створення, читання, оновлення, видалення', async () => {
    const createResponse = await createReview(
      jsonRequest(`/api/v1/findings/${findingId}/reviews`, 'POST', {
        verdict: 'confirmed',
      }),
      routeContext(findingId),
    );
    const created = await createResponse.json();

    expect(createResponse.status).toBe(201);
    expect(createResponse.headers.get('Location')).toBe(`/api/v1/reviews/${created.id}`);
    expect(created).toMatchObject({
      findingId,
      verdict: 'confirmed',
      comment: null,
      reviewerEmail: ADMIN_EMAIL,
    });

    const readResponse = await getReview(
      apiRequest(`/api/v1/reviews/${created.id}`),
      routeContext(created.id),
    );
    expect(readResponse.status).toBe(200);
    expect(await readResponse.json()).toEqual(created);

    const patchResponse = await PATCH(
      jsonRequest(`/api/v1/reviews/${created.id}`, 'PATCH', {
        verdict: 'false_positive',
        comment: 'Збіг пояснюється спільним флешмобом',
      }),
      routeContext(created.id),
    );
    const updated = await patchResponse.json();

    expect(patchResponse.status).toBe(200);
    expect(updated).toMatchObject({
      id: created.id,
      findingId,
      verdict: 'false_positive',
      comment: 'Збіг пояснюється спільним флешмобом',
      reviewerEmail: ADMIN_EMAIL,
    });

    const deleteResponse = await DELETE(
      apiRequest(`/api/v1/reviews/${created.id}`),
      routeContext(created.id),
    );
    expect(deleteResponse.status).toBe(204);
    expect(await deleteResponse.text()).toBe('');

    const readAfterDelete = await getReview(
      apiRequest(`/api/v1/reviews/${created.id}`),
      routeContext(created.id),
    );
    expect(readAfterDelete.status).toBe(404);
  });

  it('видаляє оцінки каскадно разом із джерелом', async () => {
    const createResponse = await createReview(
      jsonRequest(`/api/v1/findings/${findingId}/reviews`, 'POST', {
        verdict: 'confirmed',
        comment: 'Буде видалено каскадом',
      }),
      routeContext(findingId),
    );
    const created = await createResponse.json();

    expect(deleteSource(database, sourceId)).toBe(true);
    expect(
      database.select().from(findingReviews).where(eq(findingReviews.id, created.id)).all(),
    ).toEqual([]);
  });

  it.each([
    ['невідомий вердикт', { verdict: 'maybe' }],
    ['коментар довший за 500 символів', { verdict: 'confirmed', comment: 'а'.repeat(501) }],
    ['зайве поле', { verdict: 'confirmed', extra: true }],
  ])('POST повертає 400 для невалідних даних: %s', async (_case, body) => {
    const response = await createReview(
      jsonRequest(`/api/v1/findings/${findingId}/reviews`, 'POST', body),
      routeContext(findingId),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).errors.length).toBeGreaterThan(0);
  });

  it.each([
    ['порожнє тіло', {}],
    ['невідомий вердикт', { verdict: 'maybe' }],
    ['зайве поле', { reviewerEmail: 'other@example.com' }],
  ])('PATCH повертає 400 для невалідних даних: %s', async (_case, changes) => {
    const createResponse = await createReview(
      jsonRequest(`/api/v1/findings/${findingId}/reviews`, 'POST', { verdict: 'confirmed' }),
      routeContext(findingId),
    );
    const created = await createResponse.json();

    const response = await PATCH(
      jsonRequest(`/api/v1/reviews/${created.id}`, 'PATCH', changes),
      routeContext(created.id),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).errors.length).toBeGreaterThan(0);
  });

  it('повертає 404 для неіснуючої знахідки чи оцінки і 400 для некоректного id', async () => {
    const missingFinding = await createReview(
      jsonRequest('/api/v1/findings/999/reviews', 'POST', { verdict: 'confirmed' }),
      routeContext(999),
    );
    const invalidFindingId = await createReview(
      jsonRequest('/api/v1/findings/abc/reviews', 'POST', { verdict: 'confirmed' }),
      routeContext('abc'),
    );
    const missingRead = await getReview(apiRequest('/api/v1/reviews/999'), routeContext(999));
    const missingPatch = await PATCH(
      jsonRequest('/api/v1/reviews/999', 'PATCH', { verdict: 'false_positive' }),
      routeContext(999),
    );
    const missingDelete = await DELETE(apiRequest('/api/v1/reviews/999'), routeContext(999));
    const invalidReviewId = await getReview(apiRequest('/api/v1/reviews/0'), routeContext(0));

    expect(missingFinding.status).toBe(404);
    expect(invalidFindingId.status).toBe(400);
    expect(missingRead.status).toBe(404);
    expect(missingPatch.status).toBe(404);
    expect(missingDelete.status).toBe(404);
    expect(invalidReviewId.status).toBe(400);
  });
});
