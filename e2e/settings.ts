export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_DATABASE_PATH = './e2e/.data/e2e.db';
export const E2E_CODEGEN_SESSION_PATH = './e2e/.data/codegen-session.json';

// Only signs session cookies of the local test server, never used anywhere else
export const E2E_AUTH_SECRET = 'e2e-local-test-secret-not-for-production';
// Key for the REST API token endpoint of the local test server, used by the Postman collection
export const E2E_API_KEY = 'e2e-local-api-key';

// The admin from src/db/test-data.sql
export const E2E_ADMIN_EMAIL = 'admin@example.com';

export const E2E_TELEGRAM_BOT_TOKEN = '123:e2e-test-token';
export const E2E_TELEGRAM_WEBHOOK_SECRET = 'e2e-webhook-secret';
const E2E_TELEGRAM_BOT_INFO = JSON.stringify({
  id: 123,
  is_bot: true,
  first_name: 'Coordination bot',
  username: 'coordination_e2e_bot',
  can_join_groups: true,
  can_read_all_group_messages: true,
  supports_inline_queries: false,
});

export const E2E_SERVER_ENV = {
  DATABASE_PATH: E2E_DATABASE_PATH,
  AUTH_SECRET: E2E_AUTH_SECRET,
  API_KEY: E2E_API_KEY,
  AUTH_TRUST_HOST: 'true',
  AUTH_URL: E2E_BASE_URL,
  AUTH_GOOGLE_ID: 'e2e-google-client-id',
  AUTH_GOOGLE_SECRET: 'e2e-google-client-secret',
  ADMIN_EMAILS: '',
  TELEGRAM_BOT_TOKEN: E2E_TELEGRAM_BOT_TOKEN,
  TELEGRAM_WEBHOOK_SECRET: E2E_TELEGRAM_WEBHOOK_SECRET,
  TELEGRAM_BOT_INFO: E2E_TELEGRAM_BOT_INFO,
};
