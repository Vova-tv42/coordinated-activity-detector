import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '@/db/connection';
import { detectionProfiles, evidence, messages, participants, sources } from '@/db/schema';
import { TEST_DATA_PATH } from '@/db/test-database';

const FINDING_EVIDENCE_MIGRATION_TAG = '0003_finding_evidence';

type MigrationJournal = { entries: Array<{ tag: string }> };

describe('openDatabase', () => {
  let temporaryDirectory: string;
  let database: ReturnType<typeof openDatabase>;

  beforeEach(() => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'coordination-db-'));
    database = openDatabase(join(temporaryDirectory, 'nested', 'test.db'));
    migrate(database, { migrationsFolder: './drizzle' });
  });

  afterEach(() => {
    database.$client.close();
    rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  it('вмикає зовнішні ключі та режим WAL', () => {
    expect(database.$client.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(database.$client.pragma('journal_mode', { simple: true })).toBe('wal');
  });

  it('після міграції на чистій БД є профіль зі значеннями за замовчуванням', () => {
    const profiles = database.select().from(detectionProfiles).all();

    expect(profiles).toEqual([
      {
        id: 1,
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
      },
    ]);
  });

  it('видалення джерела каскадно видаляє його учасників і повідомлення', () => {
    const [source] = database
      .insert(sources)
      .values({ kind: 'upload', title: 'Демо-чат', profileId: 1 })
      .returning()
      .all();
    const [participant] = database
      .insert(participants)
      .values({
        sourceId: source.id,
        externalId: 'alice',
        displayName: 'alice',
        firstSeenAt: new Date(),
      })
      .returning()
      .all();
    database
      .insert(messages)
      .values({
        sourceId: source.id,
        participantId: participant.id,
        sentAt: new Date(),
        text: 'Привіт',
        normalizedText: 'привіт',
      })
      .run();

    database.delete(sources).where(eq(sources.id, source.id)).run();

    expect(database.select().from(participants).all()).toEqual([]);
    expect(database.select().from(messages).all()).toEqual([]);
  });

  it('не дозволяє джерело з неіснуючим профілем', () => {
    const insertSourceWithMissingProfile = () =>
      database.insert(sources).values({ kind: 'upload', title: 'Демо-чат', profileId: 999 }).run();

    expect(insertSourceWithMissingProfile).toThrow(/FOREIGN KEY/);
  });
});

describe('міграція доказів зі снапшота до знахідки', () => {
  let temporaryDirectory: string;
  let database: ReturnType<typeof openDatabase>;

  function copyMigrationsBefore(tag: string) {
    const migrationsFolder = join(temporaryDirectory, 'drizzle');
    cpSync('./drizzle', migrationsFolder, { recursive: true });
    const journalPath = join(migrationsFolder, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as MigrationJournal;
    const tagIndex = journal.entries.findIndex((entry) => entry.tag === tag);
    journal.entries = journal.entries.slice(0, tagIndex);
    writeFileSync(journalPath, JSON.stringify(journal));
    return migrationsFolder;
  }

  beforeEach(() => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'coordination-db-'));
    database = openDatabase(join(temporaryDirectory, 'test.db'));
    migrate(database, { migrationsFolder: copyMigrationsBefore(FINDING_EVIDENCE_MIGRATION_TAG) });

    const testDataWithoutEvidence = readFileSync(TEST_DATA_PATH, 'utf8')
      .split('\n')
      .filter((line) => !line.startsWith('INSERT INTO `evidence`'))
      .join('\n');
    database.$client.exec(testDataWithoutEvidence);
    // Before the migration evidence pointed to the text signal of the pair Alice - Bob in snapshot 1
    database.$client
      .prepare(
        'INSERT INTO evidence (id, pair_signal_id, message_a_id, message_b_id) VALUES (1, 1, 1, 2)',
      )
      .run();
  });

  afterEach(() => {
    database.$client.close();
    rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  it('переносить наявні докази до знахідки групи, що містить обох учасників пари', () => {
    migrate(database, { migrationsFolder: './drizzle' });

    expect(database.select().from(evidence).all()).toEqual([
      { id: 1, findingId: 1, messageAId: 1, messageBId: 2 },
    ]);
  });

  it('після міграції докази лишаються, коли снапшот замінюється новим', () => {
    migrate(database, { migrationsFolder: './drizzle' });

    database.$client.prepare('DELETE FROM snapshots WHERE id = 1').run();

    expect(database.select().from(evidence).all()).toHaveLength(1);
  });
});
