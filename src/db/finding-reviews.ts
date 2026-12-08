import { asc, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/connection';
import { findingReviews, findings } from '@/db/schema';

export type ReviewVerdict = 'confirmed' | 'false_positive';

export type FindingReviewView = {
  id: number;
  findingId: number;
  verdict: ReviewVerdict;
  comment: string | null;
  reviewerEmail: string;
  createdAt: string;
  updatedAt: string;
};

export type NewFindingReview = {
  findingId: number;
  verdict: ReviewVerdict;
  comment?: string | null;
  reviewerEmail: string;
};

export type FindingReviewChanges = Partial<{
  verdict: ReviewVerdict;
  comment: string | null;
}>;

type FindingReviewRow = typeof findingReviews.$inferSelect;

function serializeReview(row: FindingReviewRow): FindingReviewView {
  return {
    id: row.id,
    findingId: row.findingId,
    verdict: row.verdict,
    comment: row.comment,
    reviewerEmail: row.reviewerEmail,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function findFindingSourceId(database: AppDatabase, findingId: number): number | null {
  const row = database
    .select({ sourceId: findings.sourceId })
    .from(findings)
    .where(eq(findings.id, findingId))
    .get();
  return row ? row.sourceId : null;
}

export function listFindingReviews(database: AppDatabase, findingId: number): FindingReviewView[] {
  const rows = database
    .select()
    .from(findingReviews)
    .where(eq(findingReviews.findingId, findingId))
    .orderBy(asc(findingReviews.createdAt), asc(findingReviews.id))
    .all();
  return rows.map(serializeReview);
}

export function findFindingReview(
  database: AppDatabase,
  reviewId: number,
): FindingReviewView | null {
  const row = database.select().from(findingReviews).where(eq(findingReviews.id, reviewId)).get();
  return row ? serializeReview(row) : null;
}

export function createFindingReview(
  database: AppDatabase,
  input: NewFindingReview,
): FindingReviewView {
  const now = new Date();
  const row = database
    .insert(findingReviews)
    .values({
      findingId: input.findingId,
      verdict: input.verdict,
      comment: input.comment ?? null,
      reviewerEmail: input.reviewerEmail,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  return serializeReview(row);
}

export function updateFindingReview(
  database: AppDatabase,
  reviewId: number,
  changes: FindingReviewChanges,
): FindingReviewView | null {
  const row = database
    .update(findingReviews)
    .set({
      ...changes,
      updatedAt: new Date(),
    })
    .where(eq(findingReviews.id, reviewId))
    .returning()
    .get();
  return row ? serializeReview(row) : null;
}

export function deleteFindingReview(database: AppDatabase, reviewId: number): boolean {
  const deletedReview = database
    .delete(findingReviews)
    .where(eq(findingReviews.id, reviewId))
    .returning({ id: findingReviews.id })
    .get();
  return deletedReview !== undefined;
}
