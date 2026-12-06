import { z } from 'zod';
import { getDatabase } from '@/db/connection';
import { loadSourceDetails } from '@/db/snapshots';
import { deleteSource, updateSource } from '@/db/sources';
import {
  isApiRequestAuthorized,
  parsePositiveId,
  readJsonBody,
  respondUnauthorized,
  respondWithErrors,
} from '@/lib/rest-api';

const MAX_TITLE_LENGTH = 200;

const sourceChangesSchema = z
  .strictObject(
    {
      title: z
        .string({ error: 'Поле "title" має бути рядком.' })
        .trim()
        .min(1, 'Поле "title" не може бути порожнім.')
        .max(MAX_TITLE_LENGTH, `Поле "title" довше за ${MAX_TITLE_LENGTH} символів.`)
        .optional(),
      isActive: z.boolean({ error: 'Поле "isActive" має бути true або false.' }).optional(),
    },
    { error: 'Можна змінити лише поля "title" і "isActive".' },
  )
  .refine((changes) => Object.keys(changes).length > 0, {
    error: 'Передайте хоча б одне поле: "title" або "isActive".',
  });

type RouteContext = { params: Promise<{ id: string }> };

const SOURCE_NOT_FOUND_ERROR = 'Джерела з таким id немає.';
const INVALID_ID_ERROR = 'id джерела має бути додатним цілим числом.';

export async function GET(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const sourceId = parsePositiveId((await context.params).id);
  if (sourceId === null) {
    return respondWithErrors(400, [INVALID_ID_ERROR]);
  }

  const sourceDetails = loadSourceDetails(getDatabase(), sourceId);
  if (!sourceDetails) {
    return respondWithErrors(404, [SOURCE_NOT_FOUND_ERROR]);
  }
  return Response.json(sourceDetails);
}

export async function PATCH(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const sourceId = parsePositiveId((await context.params).id);
  if (sourceId === null) {
    return respondWithErrors(400, [INVALID_ID_ERROR]);
  }

  const jsonBody = await readJsonBody(request);
  if (!jsonBody) {
    return respondWithErrors(400, ['Тіло запиту не є коректним JSON.']);
  }
  const parsedChanges = sourceChangesSchema.safeParse(jsonBody.body);
  if (!parsedChanges.success) {
    return respondWithErrors(
      400,
      parsedChanges.error.issues.map((issue) => issue.message),
    );
  }

  const database = getDatabase();
  const isUpdated = updateSource(database, sourceId, parsedChanges.data);
  if (!isUpdated) {
    return respondWithErrors(404, [SOURCE_NOT_FOUND_ERROR]);
  }
  return Response.json(loadSourceDetails(database, sourceId));
}

export async function DELETE(request: Request, context: RouteContext) {
  const isAuthorized = await isApiRequestAuthorized(request);
  if (!isAuthorized) {
    return respondUnauthorized();
  }

  const sourceId = parsePositiveId((await context.params).id);
  if (sourceId === null) {
    return respondWithErrors(400, [INVALID_ID_ERROR]);
  }

  const isDeleted = deleteSource(getDatabase(), sourceId);
  if (!isDeleted) {
    return respondWithErrors(404, [SOURCE_NOT_FOUND_ERROR]);
  }
  return new Response(null, { status: 204 });
}
