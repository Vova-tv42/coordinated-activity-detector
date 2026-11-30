import { spawn } from 'node:child_process';
import { E2E_PORT, E2E_SERVER_ENV } from './settings';

// The same server the tests use, started by hand so Codegen can record against it
const server = spawn('bun', ['run', 'dev', '--port', String(E2E_PORT)], {
  stdio: 'inherit',
  env: { ...process.env, ...E2E_SERVER_ENV },
});

server.on('exit', (exitCode) => {
  process.exitCode = exitCode ?? 0;
});
