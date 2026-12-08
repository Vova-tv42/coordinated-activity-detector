import { z } from 'zod';
import { getDatabase } from '@/db/connection';
import {
  deleteFindingReview,
  type FindingReviewChanges,
  findFindingReview,
  updateFindingReview,
} from '@/db/finding-reviews';
import {
  isApiRequestAuthorized,
  parsePositiveId,
  readJsonBody,
  respondUnauthorized,
  respondWithErrors,
} from '@/lib/rest-api';

const MAX_COMMENT_LENGTH = 500;
const REVIEW_VERDICTS = ['confirmed', 'false_positive'] as const;

const reviewChangesSchema = z
  .strictObject(
    {
      verdict: z
        .enum(REVIEW_VERDICTS, {
          error: 'Поле "verdict" має бути "confirmed" або "false_positive".',
        })
        .optional(),
      comment: z
        .string({ error: 'Поле "comment" має бути рядком.' })
        .trim()
        .max(MAX_COMMENT_LENGTH, `Поле "comment" довше за ${MAX_COMMENT_LENGTH} символів.`)
        .nullable()
        .optional(),
    },
    { error: 'Можна змінити лише поля "verdict" і "comment".' },
  )
  .refine((changes) => Object.keys(changes).length > 0, {
    error: 'Передайте хоча б одне поле: "verdict" або "comment".',
  });

type RouteContext = { params: Promise<{ id: string }> };

const REVIEW_NOT_FOUND_ERROR = 'Оцінки з таким id немає.';
const INVALID_REVIEW_ID_ERROR = 'id оцінки має бути додатним цілим числом.';

export async function GET(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const reviewId = parsePositiveId((await context.params).id);
  if (reviewId === null) {
    return respondWithErrors(400, [INVALID_REVIEW_ID_ERROR]);
  }

  const review = findFindingReview(getDatabase(), reviewId);
  if (!review) {
    return respondWithErrors(404, [REVIEW_NOT_FOUND_ERROR]);
  }
  return Response.json(review);
}

export async function PATCH(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const reviewId = parsePositiveId((await context.params).id);
  if (reviewId === null) {
    return respondWithErrors(400, [INVALID_REVIEW_ID_ERROR]);
  }

  const jsonBody = await readJsonBody(request);
  if (!jsonBody) {
    return respondWithErrors(400, ['Тіло запиту не є коректним JSON.']);
  }

  const parsedChanges = reviewChangesSchema.safeParse(jsonBody.body);
  if (!parsedChanges.success) {
    return respondWithErrors(
      400,
      parsedChanges.error.issues.map((issue) => issue.message),
    );
  }

  const changes: FindingReviewChanges = {};
  if (parsedChanges.data.verdict !== undefined) {
    changes.verdict = parsedChanges.data.verdict;
  }
  if (parsedChanges.data.comment !== undefined) {
    changes.comment = parsedChanges.data.comment ? parsedChanges.data.comment : null;
  }

  const updatedReview = updateFindingReview(getDatabase(), reviewId, changes);
  if (!updatedReview) {
    return respondWithErrors(404, [REVIEW_NOT_FOUND_ERROR]);
  }
  return Response.json(updatedReview);
}

export async function DELETE(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const reviewId = parsePositiveId((await context.params).id);
  if (reviewId === null) {
    return respondWithErrors(400, [INVALID_REVIEW_ID_ERROR]);
  }

  const isDeleted = deleteFindingReview(getDatabase(), reviewId);
  if (!isDeleted) {
    return respondWithErrors(404, [REVIEW_NOT_FOUND_ERROR]);
  }
  return new Response(null, { status: 204 });
}
