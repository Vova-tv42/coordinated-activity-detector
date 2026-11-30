export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_DATABASE_PATH = './e2e/.data/e2e.db';
export const E2E_CODEGEN_SESSION_PATH = './e2e/.data/codegen-session.json';

// Only signs session cookies of the local test server, never used anywhere else
export const E2E_AUTH_SECRET = 'e2e-local-test-secret-not-for-production';

// The admin from src/db/test-data.sql
export const E2E_ADMIN_EMAIL = 'admin@example.com';

export const E2E_SERVER_ENV = {
  DATABASE_PATH: E2E_DATABASE_PATH,
  AUTH_SECRET: E2E_AUTH_SECRET,
  AUTH_TRUST_HOST: 'true',
  AUTH_URL: E2E_BASE_URL,
  AUTH_GOOGLE_ID: 'e2e-google-client-id',
  AUTH_GOOGLE_SECRET: 'e2e-google-client-secret',
  ADMIN_EMAILS: '',
};
