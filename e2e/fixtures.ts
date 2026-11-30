import { test as base } from '@playwright/test';
import { encode } from 'next-auth/jwt';
import { E2E_ADMIN_EMAIL, E2E_AUTH_SECRET, E2E_BASE_URL } from './settings';

// Auth.js names the session cookie this way on plain http, and uses the name as the JWT salt
export const SESSION_COOKIE_NAME = 'authjs.session-token';
const SESSION_MAX_AGE_SEC = 60 * 60;

export async function createSessionToken() {
  return encode({
    token: { sub: 'e2e-admin', name: 'E2E Admin', email: E2E_ADMIN_EMAIL },
    secret: E2E_AUTH_SECRET,
    salt: SESSION_COOKIE_NAME,
    maxAge: SESSION_MAX_AGE_SEC,
  });
}

// Google sign-in cannot be automated, so every test starts with a session signed by the test server's secret
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.addCookies([
      {
        name: SESSION_COOKIE_NAME,
        value: await createSessionToken(),
        url: E2E_BASE_URL,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    await use(context);
  },
});

export { expect } from '@playwright/test';
