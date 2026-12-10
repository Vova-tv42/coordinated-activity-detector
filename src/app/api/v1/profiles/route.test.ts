import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET as getProfile, PATCH } from '@/app/api/v1/profiles/[id]/route';
import { GET as listProfiles, POST } from '@/app/api/v1/profiles/route';
import { type AppDatabase, getDatabase } from '@/db/connection';
import { findDetectionProfile } from '@/db/profiles';
import { detectionProfiles } from '@/db/schema';
import { deleteSource } from '@/db/sources';
import { createTestDatabase } from '@/db/test-database';
import { issueApiToken } from '@/lib/rest-api';

// Fake: the routes get an in-memory SQLite database instead of the file on disk
vi.mock('@/db/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/db/connection')>()),
  getDatabase: vi.fn(),
}));

// src/db/test-data.sql: «Стандартний» is used by "Тестова група", «Чутливий» by "Демо-чат"
const ADMIN_EMAIL = 'admin@example.com';
const DEFAULT_PROFILE_ID = 1;
const SENSITIVE_PROFILE_ID = 2;
const DEMO_CHAT_SOURCE_ID = 2;
const SEEDED_PROFILE_COUNT = 2;
const MISSING_PROFILE_ID = 999;

const strictProfile = {
  name: 'Суворий',
  syncGapSec: 45,
  windowMinutes: 20,
  windowMaxMessages: 300,
  minTextLength: 20,
  simThreshold: 0.8,
  wText: 0.6,
  wCoactivity: 0.3,
  wCosharing: 0.1,
  edgeThreshold: 0.6,
  keepThreshold: 0.3,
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

async function createProfile(body: unknown = strictProfile) {
  const response = await POST(jsonRequest('/api/v1/profiles', 'POST', body));
  return { response, body: await response.json() };
}

function readProfile(id: string | number) {
  return getProfile(apiRequest(`/api/v1/profiles/${id}`), routeContext(id));
}

function patchProfile(id: string | number, changes: unknown) {
  return PATCH(jsonRequest(`/api/v1/profiles/${id}`, 'PATCH', changes), routeContext(id));
}

function deleteProfile(id: string | number) {
  return DELETE(apiRequest(`/api/v1/profiles/${id}`, { method: 'DELETE' }), routeContext(id));
}

describe('REST API профілів аналізу /api/v1/profiles', () => {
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

  it('без токена відповідає 401 і не видаляє профіль', async () => {
    const { body: createdProfile } = await createProfile();

    const listWithoutToken = await listProfiles(new Request('http://localhost/api/v1/profiles'));
    const deleteWithoutToken = await DELETE(
      new Request(`http://localhost/api/v1/profiles/${createdProfile.id}`, { method: 'DELETE' }),
      routeContext(createdProfile.id),
    );

    expect(listWithoutToken.status).toBe(401);
    expect(deleteWithoutToken.status).toBe(401);
    expect(await deleteWithoutToken.json()).toEqual({ errors: [expect.any(String)] });
    expect(findDetectionProfile(database, createdProfile.id)).toBeDefined();
  });

  it('GET повертає всі профілі з параметрами і кількістю джерел за зростанням id', async () => {
    const response = await listProfiles(apiRequest('/api/v1/profiles'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      {
        id: DEFAULT_PROFILE_ID,
        name: 'Стандартний',
        syncGapSec: 60,
        windowMinutes: 30,
        windowMaxMessages: 500,
        minTextLength: 12,
        simThreshold: 0.6,
        wText: 0.5,
        wCoactivity: 0.3,
        wCosharing: 0.2,
        edgeThreshold: 0.5,
        keepThreshold: 0.2,
        sourceCount: 1,
      },
      {
        id: SENSITIVE_PROFILE_ID,
        name: 'Чутливий',
        syncGapSec: 30,
        windowMinutes: 15,
        windowMaxMessages: 200,
        minTextLength: 8,
        simThreshold: 0.5,
        wText: 0.5,
        wCoactivity: 0.3,
        wCosharing: 0.2,
        edgeThreshold: 0.4,
        keepThreshold: 0.1,
        sourceCount: 1,
      },
    ]);
  });

  describe('життєвий цикл профілю', () => {
    it('POST створює профіль, повертає 201 і адресу в Location, обрізає пробіли в назві', async () => {
      const { response, body } = await createProfile({ ...strictProfile, name: '  Суворий  ' });

      expect(response.status).toBe(201);
      expect(response.headers.get('Location')).toBe(`/api/v1/profiles/${body.id}`);
      expect(body).toEqual({ id: expect.any(Number), ...strictProfile, sourceCount: 0 });
    });

    it('проходить створення, отримання, оновлення, перевірку оновлення і видалення', async () => {
      const { body: createdProfile } = await createProfile();

      const readResponse = await readProfile(createdProfile.id);
      expect(readResponse.status).toBe(200);
      expect(await readResponse.json()).toEqual(createdProfile);

      const patchResponse = await patchProfile(createdProfile.id, { edgeThreshold: 0.7 });
      expect(patchResponse.status).toBe(200);
      expect(await patchResponse.json()).toEqual({ ...createdProfile, edgeThreshold: 0.7 });

      const readAfterPatch = await readProfile(createdProfile.id);
      expect(await readAfterPatch.json()).toEqual({ ...createdProfile, edgeThreshold: 0.7 });

      const deleteResponse = await deleteProfile(createdProfile.id);
      expect(deleteResponse.status).toBe(204);
      expect(await deleteResponse.text()).toBe('');

      const readAfterDelete = await readProfile(createdProfile.id);
      expect(readAfterDelete.status).toBe(404);
      expect(await readAfterDelete.json()).toEqual({ errors: ['Профілю з таким id немає.'] });
    });
  });

  describe('валідація: 400', () => {
    it('називає кожне поле зі значенням поза межами', async () => {
      const { response, body } = await createProfile({
        ...strictProfile,
        windowMinutes: 0,
        edgeThreshold: 1.5,
      });

      expect(response.status).toBe(400);
      expect(body.errors).toEqual([
        'Поле "windowMinutes" має бути не менше 1.',
        'Поле "edgeThreshold" має бути від 0 до 1.',
      ]);
    });

    it('вимагає назву і всі 10 параметрів при створенні', async () => {
      const { response, body } = await createProfile({ name: 'Без параметрів' });

      expect(response.status).toBe(400);
      expect(body.errors).toHaveLength(10);
      expect(body.errors).toContain('Поле "syncGapSec" обовʼязкове.');
    });

    it.each([
      ['невідоме поле', { ...strictProfile, edgeTreshold: 0.6 }],
      ['дробове значення цілого параметра', { ...strictProfile, windowMinutes: 12.5 }],
      ['число рядком', { ...strictProfile, simThreshold: '0.8' }],
      ['назва з пробілів', { ...strictProfile, name: '   ' }],
      ['масив замість обʼєкта', [strictProfile]],
    ])('POST не створює профіль: %s', async (_case, profile) => {
      const { response, body } = await createProfile(profile);

      expect(response.status).toBe(400);
      expect(body.errors.length).toBeGreaterThan(0);
      expect(database.select().from(detectionProfiles).all()).toHaveLength(SEEDED_PROFILE_COUNT);
    });

    it.each([
      ['порожні зміни', {}],
      ['невідоме поле', { id: 5 }],
      ['частка більша за 1', { keepThreshold: 2 }],
    ])('PATCH повертає 400 і не змінює профіль: %s', async (_case, changes) => {
      const response = await patchProfile(SENSITIVE_PROFILE_ID, changes);

      expect(response.status).toBe(400);
      expect(findDetectionProfile(database, SENSITIVE_PROFILE_ID)?.keepThreshold).toBe(0.1);
    });

    it('відповідає 400 на тіло не JSON і некоректний id', async () => {
      const notJsonBody = await POST(
        apiRequest('/api/v1/profiles', { method: 'POST', body: 'name=Суворий' }),
      );
      const invalidId = await readProfile('abc');

      expect(notJsonBody.status).toBe(400);
      expect(await notJsonBody.json()).toEqual({ errors: ['Тіло запиту не є коректним JSON.'] });
      expect(invalidId.status).toBe(400);
    });
  });

  it('відповідає 404 на GET, PATCH і DELETE неіснуючого профілю', async () => {
    const missingRead = await readProfile(MISSING_PROFILE_ID);
    const missingPatch = await patchProfile(MISSING_PROFILE_ID, { edgeThreshold: 0.7 });
    const missingDelete = await deleteProfile(MISSING_PROFILE_ID);

    expect(missingRead.status).toBe(404);
    expect(missingPatch.status).toBe(404);
    expect(missingDelete.status).toBe(404);
  });

  describe('конфлікти: 409', () => {
    it('не дає створити профіль або перейменувати інший на вже зайняту назву', async () => {
      const { response: duplicateCreate, body } = await createProfile({
        ...strictProfile,
        name: 'Чутливий',
      });
      const duplicateRename = await patchProfile(SENSITIVE_PROFILE_ID, { name: 'Стандартний' });

      expect(duplicateCreate.status).toBe(409);
      expect(body).toEqual({ errors: ['Профіль з такою назвою вже є.'] });
      expect(duplicateRename.status).toBe(409);
      expect(findDetectionProfile(database, SENSITIVE_PROFILE_ID)?.name).toBe('Чутливий');
    });

    it('захищає профіль «Стандартний» від видалення і перейменування', async () => {
      const deleteResponse = await deleteProfile(DEFAULT_PROFILE_ID);
      const renameResponse = await patchProfile(DEFAULT_PROFILE_ID, {
        name: 'Базовий',
        edgeThreshold: 0.9,
      });

      expect(deleteResponse.status).toBe(409);
      expect(await deleteResponse.json()).toEqual({
        errors: ['Профіль «Стандартний» не можна видалити чи перейменувати.'],
      });
      expect(renameResponse.status).toBe(409);
      expect(findDetectionProfile(database, DEFAULT_PROFILE_ID)).toMatchObject({
        name: 'Стандартний',
        edgeThreshold: 0.5,
      });
    });

    it('дозволяє змінювати параметри профілю «Стандартний» без зміни назви', async () => {
      const response = await patchProfile(DEFAULT_PROFILE_ID, {
        name: 'Стандартний',
        edgeThreshold: 0.55,
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ name: 'Стандартний', edgeThreshold: 0.55 });
    });

    it('не видаляє профіль, поки ним користується джерело', async () => {
      const deleteWhileInUse = await deleteProfile(SENSITIVE_PROFILE_ID);
      deleteSource(database, DEMO_CHAT_SOURCE_ID);
      const deleteAfterSourceRemoved = await deleteProfile(SENSITIVE_PROFILE_ID);

      expect(deleteWhileInUse.status).toBe(409);
      expect(await deleteWhileInUse.json()).toEqual({
        errors: ['Профілем користуються джерела, тому його не можна видалити.'],
      });
      expect(deleteAfterSourceRemoved.status).toBe(204);
      expect(findDetectionProfile(database, SENSITIVE_PROFILE_ID)).toBeUndefined();
    });
  });
});
