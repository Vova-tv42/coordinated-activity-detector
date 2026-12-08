import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createReview } from '@/app/api/v1/findings/[id]/reviews/route';
import { GET as getFinding } from '@/app/api/v1/findings/[id]/route';
import { type AppDatabase, getDatabase } from '@/db/connection';
import { saveIncomingMessage } from '@/db/ingest';
import { admins, sources } from '@/db/schema';
import { analyzeSource, listFindings } from '@/db/snapshots';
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

describe('REST API знахідок /api/v1/findings/{id}', () => {
  let database: AppDatabase;
  let findingId: number;

  beforeEach(async () => {
    database = createTestDatabase({ withTestData: true });
    vi.mocked(getDatabase).mockReturnValue(database);
    vi.stubEnv('AUTH_SECRET', 'test-auth-secret');
    accessToken = await issueApiToken(ADMIN_EMAIL);
    findingId = seedFindingFromCopyPasteFarm(database).findingId;
  });

  afterEach(() => {
    database.$client.close();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('відповідає 401 без токена і для видаленого адміністратора', async () => {
    const withoutToken = await getFinding(
      new Request(`http://localhost/api/v1/findings/${findingId}`),
      routeContext(findingId),
    );
    database.delete(admins).where(eq(admins.email, ADMIN_EMAIL)).run();
    const afterAdminRemoved = await getFinding(
      apiRequest(`/api/v1/findings/${findingId}`),
      routeContext(findingId),
    );

    expect(withoutToken.status).toBe(401);
    expect(afterAdminRemoved.status).toBe(401);
  });

  it('повертає знахідку з доказами та оцінками аналітика', async () => {
    await createReview(
      jsonRequest(`/api/v1/findings/${findingId}/reviews`, 'POST', {
        verdict: 'confirmed',
        comment: 'Підтверджена копіпаст-ферма',
      }),
      routeContext(findingId),
    );

    const response = await getFinding(
      apiRequest(`/api/v1/findings/${findingId}`),
      routeContext(findingId),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.finding.id).toBe(findingId);
    expect(body.source.title).toBe('Ферма для оцінок');
    expect(body.evidencePairs.length).toBeGreaterThan(0);
    expect(body.reviews).toHaveLength(1);
    expect(body.reviews[0]).toMatchObject({
      findingId,
      verdict: 'confirmed',
      comment: 'Підтверджена копіпаст-ферма',
      reviewerEmail: ADMIN_EMAIL,
    });
  });

  it('повертає 400 для некоректного id і 404 для неіснуючої знахідки', async () => {
    const invalidIdResponse = await getFinding(
      apiRequest('/api/v1/findings/abc'),
      routeContext('abc'),
    );
    const missingResponse = await getFinding(apiRequest('/api/v1/findings/999'), routeContext(999));

    expect(invalidIdResponse.status).toBe(400);
    expect(missingResponse.status).toBe(404);
  });
});
