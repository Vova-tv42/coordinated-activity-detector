import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/token/route';
import { type AppDatabase, getDatabase } from '@/db/connection';
import { createTestDatabase } from '@/db/test-database';
import { API_TOKEN_LIFETIME_SEC, findApiAdminEmail } from '@/lib/rest-api';

// Fake: the route gets an in-memory SQLite database instead of the file on disk
vi.mock('@/db/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/db/connection')>()),
  getDatabase: vi.fn(),
}));

// The admin from src/db/test-data.sql
const ADMIN_EMAIL = 'admin@example.com';
const API_KEY = 'test-api-key';

function requestToken(body: unknown) {
  return POST(
    new Request('http://localhost/api/v1/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

describe('POST /api/v1/token', () => {
  let database: AppDatabase;

  beforeEach(() => {
    database = createTestDatabase({ withTestData: true });
    vi.mocked(getDatabase).mockReturnValue(database);
    vi.stubEnv('AUTH_SECRET', 'test-auth-secret');
    vi.stubEnv('API_KEY', API_KEY);
  });

  afterEach(() => {
    database.$client.close();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('видає адміністратору Bearer-токен, з яким API впізнає його email', async () => {
    const response = await requestToken({ email: ADMIN_EMAIL, apiKey: API_KEY });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      accessToken: expect.any(String),
      tokenType: 'Bearer',
      expiresIn: API_TOKEN_LIFETIME_SEC,
    });
    const authorizedRequest = new Request('http://localhost/api/v1/sources', {
      headers: { Authorization: `Bearer ${body.accessToken}` },
    });
    expect(await findApiAdminEmail(authorizedRequest)).toBe(ADMIN_EMAIL);
  });

  it.each([
    ['невірний ключ', { email: ADMIN_EMAIL, apiKey: 'wrong-key' }],
    ['email не адміністратора', { email: 'stranger@example.com', apiKey: API_KEY }],
  ])('відмовляє з кодом 401, коли %s', async (_case, credentials) => {
    const response = await requestToken(credentials);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ errors: [expect.any(String)] });
  });

  it('відмовляє всім, якщо ключ API не налаштовано на сервері', async () => {
    vi.stubEnv('API_KEY', '');

    const response = await requestToken({ email: ADMIN_EMAIL, apiKey: '' });

    expect(response.status).toBe(400);
    expect((await requestToken({ email: ADMIN_EMAIL, apiKey: 'any-key' })).status).toBe(401);
  });

  it('повертає 400 з описом помилок для невалідного тіла', async () => {
    const response = await requestToken({ email: 'not-an-email' });

    expect(response.status).toBe(400);
    const { errors } = await response.json();
    expect(errors).toHaveLength(2);
    expect((await requestToken('{broken json')).status).toBe(400);
  });

  it('не впізнає підроблений токен і запит без заголовка Authorization', async () => {
    const forgedRequest = new Request('http://localhost/api/v1/sources', {
      headers: { Authorization: 'Bearer not-a-real-token' },
    });

    expect(await findApiAdminEmail(forgedRequest)).toBeNull();
    expect(await findApiAdminEmail(new Request('http://localhost/api/v1/sources'))).toBeNull();
  });
});
