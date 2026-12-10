import Database from 'better-sqlite3';
import { and, count, eq, getTableColumns, ne } from 'drizzle-orm';
import type { AppDatabase } from '@/db/connection';
import { detectionProfiles, sources } from '@/db/schema';

export type DetectionProfileValues = Omit<typeof detectionProfiles.$inferInsert, 'id' | 'name'>;
export type NewDetectionProfile = Omit<typeof detectionProfiles.$inferInsert, 'id'>;
export type DetectionProfileConflict = 'default-profile' | 'profile-in-use' | 'duplicate-name';

export function listDetectionProfiles(database: AppDatabase) {
  return database
    .select({ id: detectionProfiles.id, name: detectionProfiles.name })
    .from(detectionProfiles)
    .orderBy(detectionProfiles.id)
    .all();
}

export function findSourceProfile(database: AppDatabase, sourceId: number) {
  return database
    .select({ profile: detectionProfiles })
    .from(sources)
    .innerJoin(detectionProfiles, eq(sources.profileId, detectionProfiles.id))
    .where(eq(sources.id, sourceId))
    .get()?.profile;
}

export function saveSourceProfile(
  database: AppDatabase,
  sourceId: number,
  values: DetectionProfileValues,
) {
  database.transaction((transaction) => {
    const source = transaction
      .select({ title: sources.title, profileId: sources.profileId })
      .from(sources)
      .where(eq(sources.id, sourceId))
      .get();
    if (!source) {
      throw new Error(`Source ${sourceId} does not exist`);
    }

    const otherSourceWithSameProfile = transaction
      .select({ id: sources.id })
      .from(sources)
      .where(and(eq(sources.profileId, source.profileId), ne(sources.id, sourceId)))
      .get();

    if (!otherSourceWithSameProfile) {
      transaction
        .update(detectionProfiles)
        .set(values)
        .where(eq(detectionProfiles.id, source.profileId))
        .run();
      return;
    }

    // A shared profile is copied so the change does not affect other sources
    const ownProfile = transaction
      .insert(detectionProfiles)
      .values({ ...values, name: `${source.title} #${sourceId}` })
      .returning({ id: detectionProfiles.id })
      .get();
    transaction
      .update(sources)
      .set({ profileId: ownProfile.id })
      .where(eq(sources.id, sourceId))
      .run();
  });
}

function selectProfileDetails(database: AppDatabase, profileId?: number) {
  return database
    .select({ ...getTableColumns(detectionProfiles), sourceCount: count(sources.id) })
    .from(detectionProfiles)
    .leftJoin(sources, eq(sources.profileId, detectionProfiles.id))
    .where(profileId === undefined ? undefined : eq(detectionProfiles.id, profileId))
    .groupBy(detectionProfiles.id)
    .orderBy(detectionProfiles.id);
}

export function listDetectionProfileDetails(database: AppDatabase) {
  return selectProfileDetails(database).all();
}

export function findDetectionProfile(database: AppDatabase, profileId: number) {
  return selectProfileDetails(database, profileId).get();
}

export function createDetectionProfile(database: AppDatabase, profile: NewDetectionProfile) {
  const createdProfile = database
    .insert(detectionProfiles)
    .values(profile)
    .returning({ id: detectionProfiles.id })
    .get();
  return createdProfile.id;
}

export function updateDetectionProfile(
  database: AppDatabase,
  profileId: number,
  changes: Partial<NewDetectionProfile>,
) {
  const updatedProfile = database
    .update(detectionProfiles)
    .set(changes)
    .where(eq(detectionProfiles.id, profileId))
    .returning({ id: detectionProfiles.id })
    .get();
  return updatedProfile !== undefined;
}

export function deleteDetectionProfile(database: AppDatabase, profileId: number) {
  const deletedProfile = database
    .delete(detectionProfiles)
    .where(eq(detectionProfiles.id, profileId))
    .returning({ id: detectionProfiles.id })
    .get();
  return deletedProfile !== undefined;
}

// Profile rules live in the database: triggers, FOREIGN KEY from sources and the UNIQUE name
export function findDetectionProfileConflict(error: unknown): DetectionProfileConflict | null {
  if (!(error instanceof Database.SqliteError)) {
    return null;
  }

  const isDefaultProfileGuard =
    error.code === 'SQLITE_CONSTRAINT_TRIGGER' &&
    error.message.startsWith('default detection profile');
  if (isDefaultProfileGuard) {
    return 'default-profile';
  }
  if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return 'profile-in-use';
  }
  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return 'duplicate-name';
  }
  return null;
}
