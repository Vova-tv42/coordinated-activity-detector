import { rmSync } from 'node:fs';
import { createTestDatabase } from '@/db/test-database';
import { E2E_DATABASE_PATH } from './settings';

// WAL mode leaves -wal and -shm files next to the database, they belong to the previous run too
for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${E2E_DATABASE_PATH}${suffix}`, { force: true });
}

const database = createTestDatabase({ databasePath: E2E_DATABASE_PATH, withTestData: true });
database.$client.close();
