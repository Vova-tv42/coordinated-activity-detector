import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET as getSource, PATCH } from '@/app/api/v1/sources/[id]/route';
import { GET as listSources, POST } from '@/app/api/v1/sources/route';
import { type AppDatabase, getDatabase } from '@/db/connection';
import { admins, messages } from '@/db/schema';
import { createTestDatabase } from '@/db/test-database';
import { issueApiToken } from '@/lib/rest-api';

// Fake: the routes get an in-memory SQLite database instead of the file on disk
vi.mock('@/db/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/db/connection')>()),
  getDatabase: vi.fn(),
}));

// The admin and the Telegram group "Тестова група" (id 1) from src/db/test-data.sql
const ADMIN_EMAIL = 'admin@example.com';
const SEEDED_SOURCE_ID = 1;

const copyPasteFarmLog = {
  sourceName: 'Ферма API',
  messages: ['bot1', 'bot2', 'bot3'].flatMap((author, botIndex) =>
    ['Голосуйте за Петренка на виборах у неділю', 'Петренко - єдиний чесний кандидат'].map(
      (text, postIndex) => ({
        author,
        at: `2026-09-10T12:${String(postIndex * 10 + botIndex).padStart(2, '0')}:00Z`,
        text,
      }),
    ),
  ),
};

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

async function createSource(body: unknown = copyPasteFarmLog) {
  const response = await POST(jsonRequest('/api/v1/sources', 'POST', body));
  return { response, body: await response.json() };
}

describe('REST API джерел /api/v1/sources', () => {
  let database: AppDatabase;

  beforeEach(async () => {
    database = createTestDatabase({ withTestData: true });
    vi.mocked(getDatabase).mockReturnValue(database);
    vi.stubEnv('AUTH_SECRET', 'test-auth-secret');
    accessToken = await issueApiToken(ADMIN_EMAIL);
  });

  afterEach(() => {
    database.$client.close();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  describe('автентифікація', () => {
    it('відповідає 401 без токена, з підробленим токеном і для видаленого адміністратора', async () => {
      const withoutToken = await listSources(new Request('http://localhost/api/v1/sources'));
      accessToken = 'forged-token';
      const withForgedToken = await listSources(apiRequest('/api/v1/sources'));
      accessToken = await issueApiToken(ADMIN_EMAIL);
      database.delete(admins).where(eq(admins.email, ADMIN_EMAIL)).run();
      const afterAdminRemoved = await listSources(apiRequest('/api/v1/sources'));

      expect(withoutToken.status).toBe(401);
      expect(withForgedToken.status).toBe(401);
      expect(afterAdminRemoved.status).toBe(401);
      expect(await afterAdminRemoved.json()).toEqual({ errors: [expect.any(String)] });
    });
  });

  describe('GET /api/v1/sources', () => {
    it('повертає джерела з кількістю учасників і повідомлень', async () => {
      const response = await listSources(apiRequest('/api/v1/sources'));

      expect(response.status).toBe(200);
      expect(await response.json()).toContainEqual({
        id: SEEDED_SOURCE_ID,
        title: 'Тестова група',
        kind: 'telegram',
        isActive: true,
        createdAt: expect.any(String),
        participantCount: 2,
        messageCount: 3,
      });
    });
  });

  describe('POST /api/v1/sources', () => {
    it('створює джерело з логу, аналізує його і повертає адресу нового ресурсу', async () => {
      const { response, body } = await createSource();

      expect(response.status).toBe(201);
      expect(response.headers.get('Location')).toBe(`/api/v1/sources/${body.id}`);
      expect(body).toMatchObject({
        title: 'Ферма API',
        kind: 'upload',
        isActive: true,
        profile: { id: 1, name: 'Стандартний' },
        participantCount: 3,
        messageCount: 6,
      });
      expect(body.findings).toContainEqual(
        expect.objectContaining({ memberNames: ['bot1', 'bot2', 'bot3'] }),
      );
    });

    it('використовує профіль з полем profileId', async () => {
      const { body } = await createSource({ ...copyPasteFarmLog, profileId: 2 });

      expect(body.profile).toEqual({ id: 2, name: 'Чутливий' });
    });

    it.each([
      ['лог без повідомлень', { sourceName: 'Порожній', messages: [] }],
      ['неіснуючий профіль', { ...copyPasteFarmLog, profileId: 999 }],
      ['profileId не число', { ...copyPasteFarmLog, profileId: 'перший' }],
    ])('повертає 400 і нічого не зберігає: %s', async (_case, body) => {
      const messageCountBefore = database.select().from(messages).all().length;

      const { response, body: responseBody } = await createSource(body);

      expect(response.status).toBe(400);
      expect(responseBody.errors.length).toBeGreaterThan(0);
      expect(database.select().from(messages).all()).toHaveLength(messageCountBefore);
    });

    it('повертає 415, якщо тіло не JSON', async () => {
      const response = await POST(
        apiRequest('/api/v1/sources', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: 'привіт',
        }),
      );

      expect(response.status).toBe(415);
    });
  });

  describe('GET, PATCH і DELETE /api/v1/sources/{id}', () => {
    it('проходить життєвий цикл: створення, читання, оновлення, видалення', async () => {
      const { body: created } = await createSource();

      const readResponse = await getSource(
        apiRequest(`/api/v1/sources/${created.id}`),
        routeContext(created.id),
      );
      expect(readResponse.status).toBe(200);
      expect(await readResponse.json()).toEqual(created);

      const patchResponse = await PATCH(
        jsonRequest(`/api/v1/sources/${created.id}`, 'PATCH', {
          title: 'Ферма API (перевірено)',
          isActive: false,
        }),
        routeContext(created.id),
      );
      expect(patchResponse.status).toBe(200);
      expect(await patchResponse.json()).toMatchObject({
        id: created.id,
        title: 'Ферма API (перевірено)',
        isActive: false,
        messageCount: 6,
      });

      const deleteResponse = await DELETE(
        apiRequest(`/api/v1/sources/${created.id}`),
        routeContext(created.id),
      );
      expect(deleteResponse.status).toBe(204);
      expect(await deleteResponse.text()).toBe('');

      const readAfterDelete = await getSource(
        apiRequest(`/api/v1/sources/${created.id}`),
        routeContext(created.id),
      );
      expect(readAfterDelete.status).toBe(404);
      expect(
        database.select().from(messages).where(eq(messages.sourceId, created.id)).all(),
      ).toEqual([]);
    });

    it.each([
      ['порожнє тіло', {}],
      ['невідоме поле', { profileId: 2 }],
      ['порожня назва', { title: '   ' }],
      ['isActive не булеве', { isActive: 'так' }],
    ])('PATCH повертає 400: %s', async (_case, changes) => {
      const response = await PATCH(
        jsonRequest(`/api/v1/sources/${SEEDED_SOURCE_ID}`, 'PATCH', changes),
        routeContext(SEEDED_SOURCE_ID),
      );

      expect(response.status).toBe(400);
      expect((await response.json()).errors.length).toBeGreaterThan(0);
    });

    it('повертає 404 для неіснуючого джерела і 400 для некоректного id', async () => {
      const missingSource = await getSource(apiRequest('/api/v1/sources/999'), routeContext(999));
      const missingPatch = await PATCH(
        jsonRequest('/api/v1/sources/999', 'PATCH', { title: 'Нова назва' }),
        routeContext(999),
      );
      const missingDelete = await DELETE(apiRequest('/api/v1/sources/999'), routeContext(999));
      const invalidId = await getSource(apiRequest('/api/v1/sources/abc'), routeContext('abc'));

      expect(missingSource.status).toBe(404);
      expect(missingPatch.status).toBe(404);
      expect(missingDelete.status).toBe(404);
      expect(invalidId.status).toBe(400);
    });
  });
});
