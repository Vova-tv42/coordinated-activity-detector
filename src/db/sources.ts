import { countDistinct, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/connection';
import { messages, participants, sources } from '@/db/schema';

function selectSourcesWithCounts(database: AppDatabase) {
  return database
    .select({
      id: sources.id,
      title: sources.title,
      kind: sources.kind,
      isActive: sources.isActive,
      profileId: sources.profileId,
      createdAt: sources.createdAt,
      participantCount: countDistinct(participants.id),
      messageCount: countDistinct(messages.id),
    })
    .from(sources)
    .leftJoin(participants, eq(participants.sourceId, sources.id))
    .leftJoin(messages, eq(messages.participantId, participants.id))
    .groupBy(sources.id)
    .$dynamic();
}

export function listSourcesWithCounts(database: AppDatabase) {
  return selectSourcesWithCounts(database).orderBy(desc(sources.createdAt), desc(sources.id)).all();
}

export function findSourceWithCounts(database: AppDatabase, sourceId: number) {
  return selectSourcesWithCounts(database).where(eq(sources.id, sourceId)).get();
}

export type SourceChanges = Partial<{ title: string; isActive: boolean }>;

export function updateSource(database: AppDatabase, sourceId: number, changes: SourceChanges) {
  const updatedSource = database
    .update(sources)
    .set(changes)
    .where(eq(sources.id, sourceId))
    .returning({ id: sources.id })
    .get();
  return updatedSource !== undefined;
}

// Participants, messages, snapshots and findings go with the source through ON DELETE CASCADE
export function deleteSource(database: AppDatabase, sourceId: number) {
  const deletedSource = database
    .delete(sources)
    .where(eq(sources.id, sourceId))
    .returning({ id: sources.id })
    .get();
  return deletedSource !== undefined;
}

export function findSource(database: AppDatabase, sourceId: number) {
  return database
    .select({
      id: sources.id,
      title: sources.title,
      kind: sources.kind,
      isActive: sources.isActive,
    })
    .from(sources)
    .where(eq(sources.id, sourceId))
    .get();
}

export function listRecentMessages(database: AppDatabase, sourceId: number, limit: number) {
  return database
    .select({
      id: messages.id,
      sentAt: messages.sentAt,
      text: messages.text,
      authorName: participants.displayName,
    })
    .from(messages)
    .innerJoin(participants, eq(messages.participantId, participants.id))
    .where(eq(messages.sourceId, sourceId))
    .orderBy(desc(messages.sentAt), desc(messages.id))
    .limit(limit)
    .all();
}
