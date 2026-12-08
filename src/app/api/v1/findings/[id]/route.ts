import { getDatabase } from '@/db/connection';
import { findFindingSourceId, listFindingReviews } from '@/db/finding-reviews';
import { loadFindingEvidence } from '@/db/snapshots';
import {
  isApiRequestAuthorized,
  parsePositiveId,
  respondUnauthorized,
  respondWithErrors,
} from '@/lib/rest-api';

type RouteContext = { params: Promise<{ id: string }> };

const FINDING_NOT_FOUND_ERROR = 'Знахідки з таким id немає.';
const INVALID_FINDING_ID_ERROR = 'id знахідки має бути додатним цілим числом.';

export async function GET(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const findingId = parsePositiveId((await context.params).id);
  if (findingId === null) {
    return respondWithErrors(400, [INVALID_FINDING_ID_ERROR]);
  }

  const database = getDatabase();
  const sourceId = findFindingSourceId(database, findingId);
  if (sourceId === null) {
    return respondWithErrors(404, [FINDING_NOT_FOUND_ERROR]);
  }

  const evidenceData = loadFindingEvidence(database, sourceId, findingId);
  if (!evidenceData) {
    return respondWithErrors(404, [FINDING_NOT_FOUND_ERROR]);
  }

  const reviews = listFindingReviews(database, findingId);
  return Response.json({ ...evidenceData, reviews });
}
