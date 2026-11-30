export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_DATABASE_PATH = './e2e/.data/e2e.db';

// Only signs session cookies of the local test server, never used anywhere else
export const E2E_AUTH_SECRET = 'e2e-local-test-secret-not-for-production';

// The admin from src/db/test-data.sql
export const E2E_ADMIN_EMAIL = 'admin@example.com';
