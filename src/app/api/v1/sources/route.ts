import { z } from 'zod';
import { getDatabase } from '@/db/connection';
import { DEFAULT_PROFILE_NAME, saveUploadedChatLog } from '@/db/ingest';
import { listDetectionProfiles } from '@/db/profiles';
import { loadSourceDetails } from '@/db/snapshots';
import { listSourcesWithCounts } from '@/db/sources';
import { analyzeSourceTimeline } from '@/db/timeline';
import {
  isApiRequestAuthorized,
  readJsonBody,
  respondUnauthorized,
  respondWithErrors,
} from '@/lib/rest-api';
import {
  MAX_CHAT_LOG_FILE_SIZE_BYTES,
  MAX_CHAT_LOG_FILE_SIZE_MB,
  validateChatLog,
} from '@/upload/chat-log';

const profileChoiceSchema = z.object({
  profileId: z
    .number({ error: 'Поле "profileId" має бути цілим числом.' })
    .int('Поле "profileId" має бути цілим числом.')
    .positive('Поле "profileId" має бути додатним.')
    .optional(),
});

export async function GET(request: Request) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const sourceList = listSourcesWithCounts(getDatabase()).map((source) => ({
    id: source.id,
    title: source.title,
    kind: source.kind,
    isActive: source.isActive,
    createdAt: source.createdAt.toISOString(),
    participantCount: source.participantCount,
    messageCount: source.messageCount,
  }));
  return Response.json(sourceList);
}

export async function POST(request: Request) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return respondWithErrors(415, ['Тіло запиту має бути JSON (Content-Type: application/json).']);
  }
  const contentLength = Number(request.headers.get('content-length') ?? 0);
  if (contentLength > MAX_CHAT_LOG_FILE_SIZE_BYTES) {
    return respondWithErrors(413, [`Лог чату більший за ${MAX_CHAT_LOG_FILE_SIZE_MB} МБ.`]);
  }

  const jsonBody = await readJsonBody(request);
  if (!jsonBody) {
    return respondWithErrors(400, ['Тіло запиту не є коректним JSON.']);
  }

  const chatLogResult = validateChatLog(jsonBody.body);
  const profileChoice = profileChoiceSchema.safeParse(jsonBody.body);
  if (!chatLogResult.success || !profileChoice.success) {
    return respondWithErrors(400, [
      ...(chatLogResult.success ? [] : chatLogResult.errors),
      ...(profileChoice.success ? [] : profileChoice.error.issues.map((issue) => issue.message)),
    ]);
  }

  const database = getDatabase();
  const profiles = listDetectionProfiles(database);
  const requestedProfileId = profileChoice.data.profileId;
  const profile =
    requestedProfileId === undefined
      ? profiles.find((knownProfile) => knownProfile.name === DEFAULT_PROFILE_NAME)
      : profiles.find((knownProfile) => knownProfile.id === requestedProfileId);
  if (!profile) {
    return respondWithErrors(400, [`Профілю аналізу з id ${requestedProfileId} немає.`]);
  }

  const sourceId = saveUploadedChatLog(database, chatLogResult.chatLog, profile.id);
  analyzeSourceTimeline(database, sourceId);
  return Response.json(loadSourceDetails(database, sourceId), {
    status: 201,
    headers: { Location: `/api/v1/sources/${sourceId}` },
  });
}
