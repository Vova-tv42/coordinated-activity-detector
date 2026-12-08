import { z } from 'zod';
import { getDatabase } from '@/db/connection';
import { createFindingReview, findFindingSourceId } from '@/db/finding-reviews';
import {
  findApiAdminEmail,
  parsePositiveId,
  readJsonBody,
  respondUnauthorized,
  respondWithErrors,
} from '@/lib/rest-api';

const MAX_COMMENT_LENGTH = 500;
const REVIEW_VERDICTS = ['confirmed', 'false_positive'] as const;

const createReviewSchema = z.strictObject(
  {
    verdict: z.enum(REVIEW_VERDICTS, {
      error: 'Поле "verdict" має бути "confirmed" або "false_positive".',
    }),
    comment: z
      .string({ error: 'Поле "comment" має бути рядком.' })
      .trim()
      .max(MAX_COMMENT_LENGTH, `Поле "comment" довше за ${MAX_COMMENT_LENGTH} символів.`)
      .nullable()
      .optional(),
  },
  { error: 'Дозволені лише поля "verdict" і "comment".' },
);

type RouteContext = { params: Promise<{ id: string }> };

const FINDING_NOT_FOUND_ERROR = 'Знахідки з таким id немає.';
const INVALID_FINDING_ID_ERROR = 'id знахідки має бути додатним цілим числом.';

export async function POST(request: Request, context: RouteContext) {
  const reviewerEmail = await findApiAdminEmail(request);
  if (!reviewerEmail) {
    return respondUnauthorized();
  }

  const findingId = parsePositiveId((await context.params).id);
  if (findingId === null) {
    return respondWithErrors(400, [INVALID_FINDING_ID_ERROR]);
  }

  const jsonBody = await readJsonBody(request);
  if (!jsonBody) {
    return respondWithErrors(400, ['Тіло запиту не є коректним JSON.']);
  }

  const parsedReview = createReviewSchema.safeParse(jsonBody.body);
  if (!parsedReview.success) {
    return respondWithErrors(
      400,
      parsedReview.error.issues.map((issue) => issue.message),
    );
  }

  const database = getDatabase();
  const sourceId = findFindingSourceId(database, findingId);
  if (sourceId === null) {
    return respondWithErrors(404, [FINDING_NOT_FOUND_ERROR]);
  }

  const normalizedComment = parsedReview.data.comment ? parsedReview.data.comment : null;
  const review = createFindingReview(database, {
    findingId,
    verdict: parsedReview.data.verdict,
    comment: normalizedComment,
    reviewerEmail,
  });

  return Response.json(review, {
    status: 201,
    headers: { Location: `/api/v1/reviews/${review.id}` },
  });
}
