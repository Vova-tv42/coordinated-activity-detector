import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createSessionToken, SESSION_COOKIE_NAME } from './fixtures';
import { E2E_CODEGEN_SESSION_PATH } from './settings';

const MS_IN_SECOND = 1000;
const SESSION_LIFETIME_SEC = 60 * 60;

// Playwright storage state with the admin session, so Codegen opens the panel already signed in
const storageState = {
  cookies: [
    {
      name: SESSION_COOKIE_NAME,
      value: await createSessionToken(),
      domain: 'localhost',
      path: '/',
      expires: Math.floor(Date.now() / MS_IN_SECOND) + SESSION_LIFETIME_SEC,
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    },
  ],
  origins: [],
};

mkdirSync(dirname(E2E_CODEGEN_SESSION_PATH), { recursive: true });
writeFileSync(E2E_CODEGEN_SESSION_PATH, JSON.stringify(storageState, null, 2));
