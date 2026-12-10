import { getDatabase } from '@/db/connection';
import {
  deleteDetectionProfile,
  findDetectionProfile,
  updateDetectionProfile,
} from '@/db/profiles';
import {
  INVALID_JSON_BODY_ERROR,
  profileChangesSchema,
  respondWithProfileConflict,
} from '@/lib/profile-api';
import {
  isApiRequestAuthorized,
  parsePositiveId,
  readJsonBody,
  respondUnauthorized,
  respondWithErrors,
} from '@/lib/rest-api';

type RouteContext = { params: Promise<{ id: string }> };

const PROFILE_NOT_FOUND_ERROR = 'Профілю з таким id немає.';
const INVALID_PROFILE_ID_ERROR = 'id профілю має бути додатним цілим числом.';

export async function GET(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const profileId = parsePositiveId((await context.params).id);
  if (profileId === null) {
    return respondWithErrors(400, [INVALID_PROFILE_ID_ERROR]);
  }

  const profile = findDetectionProfile(getDatabase(), profileId);
  if (!profile) {
    return respondWithErrors(404, [PROFILE_NOT_FOUND_ERROR]);
  }
  return Response.json(profile);
}

export async function PATCH(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const profileId = parsePositiveId((await context.params).id);
  if (profileId === null) {
    return respondWithErrors(400, [INVALID_PROFILE_ID_ERROR]);
  }

  const jsonBody = await readJsonBody(request);
  if (!jsonBody) {
    return respondWithErrors(400, [INVALID_JSON_BODY_ERROR]);
  }
  const parsedChanges = profileChangesSchema.safeParse(jsonBody.body);
  if (!parsedChanges.success) {
    return respondWithErrors(
      400,
      parsedChanges.error.issues.map((issue) => issue.message),
    );
  }

  const database = getDatabase();
  let isUpdated: boolean;
  try {
    isUpdated = updateDetectionProfile(database, profileId, parsedChanges.data);
  } catch (error) {
    return respondWithProfileConflict(error);
  }

  if (!isUpdated) {
    return respondWithErrors(404, [PROFILE_NOT_FOUND_ERROR]);
  }
  return Response.json(findDetectionProfile(database, profileId));
}

export async function DELETE(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const profileId = parsePositiveId((await context.params).id);
  if (profileId === null) {
    return respondWithErrors(400, [INVALID_PROFILE_ID_ERROR]);
  }

  let isDeleted: boolean;
  try {
    isDeleted = deleteDetectionProfile(getDatabase(), profileId);
  } catch (error) {
    return respondWithProfileConflict(error);
  }

  if (!isDeleted) {
    return respondWithErrors(404, [PROFILE_NOT_FOUND_ERROR]);
  }
  return new Response(null, { status: 204 });
}
