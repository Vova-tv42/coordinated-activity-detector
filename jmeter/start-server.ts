import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createSessionToken } from '../e2e/fixtures';
import { E2E_DATABASE_PATH, E2E_PORT, E2E_SERVER_ENV } from '../e2e/settings';

const SESSION_PROPERTIES_PATH = './jmeter/.data/session.properties';
const VOLUME_CHAT_LOG_PATH = './jmeter/.data/volume-chat-log.json';
const VOLUME_MESSAGE_COUNT = 10_000;
const VOLUME_AUTHOR_COUNT = 50;
const VOLUME_MESSAGE_INTERVAL_MS = 15_000;
const VOLUME_LOG_START = Date.parse('2026-12-01T09:00:00Z');
const VOLUME_PHRASES = [
  'Привіт усім',
  'Хто йде на футбол?',
  'Голосуйте за Петренка!',
  'Дивіться новину',
  'Коли наступні збори?',
];

function createVolumeChatLog() {
  const messages = Array.from({ length: VOLUME_MESSAGE_COUNT }, (_, index) => ({
    author: `user${index % VOLUME_AUTHOR_COUNT}`,
    at: new Date(VOLUME_LOG_START + index * VOLUME_MESSAGE_INTERVAL_MS).toISOString(),
    text: `${VOLUME_PHRASES[index % VOLUME_PHRASES.length]} ${index}`,
  }));
  return { sourceName: `Великий чат (${VOLUME_MESSAGE_COUNT} повідомлень)`, messages };
}

mkdirSync(dirname(SESSION_PROPERTIES_PATH), { recursive: true });
// JMeter reads the admin session token with ${__P(sessionToken)}, the token is valid for one hour
writeFileSync(SESSION_PROPERTIES_PATH, `sessionToken=${await createSessionToken()}\n`);
writeFileSync(VOLUME_CHAT_LOG_PATH, JSON.stringify(createVolumeChatLog()));

const server = spawn('node', ['.next/standalone/server.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ...E2E_SERVER_ENV,
    // The standalone server changes its working directory, so the path must be absolute
    DATABASE_PATH: resolve(E2E_DATABASE_PATH),
    PORT: String(E2E_PORT),
  },
});

server.on('exit', (exitCode) => {
  process.exitCode = exitCode ?? 0;
});
