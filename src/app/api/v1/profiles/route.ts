import { getDatabase } from '@/db/connection';
import {
  createDetectionProfile,
  findDetectionProfile,
  listDetectionProfileDetails,
} from '@/db/profiles';
import {
  INVALID_JSON_BODY_ERROR,
  newProfileSchema,
  respondWithProfileConflict,
} from '@/lib/profile-api';
import {
  isApiRequestAuthorized,
  readJsonBody,
  respondUnauthorized,
  respondWithErrors,
} from '@/lib/rest-api';

export async function GET(request: Request) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  return Response.json(listDetectionProfileDetails(getDatabase()));
}

export async function POST(request: Request) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const jsonBody = await readJsonBody(request);
  if (!jsonBody) {
    return respondWithErrors(400, [INVALID_JSON_BODY_ERROR]);
  }
  const parsedProfile = newProfileSchema.safeParse(jsonBody.body);
  if (!parsedProfile.success) {
    return respondWithErrors(
      400,
      parsedProfile.error.issues.map((issue) => issue.message),
    );
  }

  const database = getDatabase();
  let profileId: number;
  try {
    profileId = createDetectionProfile(database, parsedProfile.data);
  } catch (error) {
    return respondWithProfileConflict(error);
  }

  return Response.json(findDetectionProfile(database, profileId), {
    status: 201,
    headers: { Location: `/api/v1/profiles/${profileId}` },
  });
}
