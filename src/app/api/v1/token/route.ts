import { z } from 'zod';
import { hasAdminAccess } from '@/db/admins';
import { getDatabase } from '@/db/connection';
import {
  API_TOKEN_LIFETIME_SEC,
  issueApiToken,
  isValidApiKey,
  readJsonBody,
  respondWithErrors,
} from '@/lib/rest-api';

export type TokenResponseBody = {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
};

const tokenRequestSchema = z.object({
  email: z.email({ error: 'Поле "email" має бути адресою електронної пошти.' }),
  apiKey: z
    .string({ error: 'Поле "apiKey" має бути рядком з ключем API.' })
    .min(1, 'Поле "apiKey" не може бути порожнім.'),
});

export async function POST(request: Request) {
  const jsonBody = await readJsonBody(request);
  if (!jsonBody) {
    return respondWithErrors(400, [
      'Тіло запиту має бути JSON-об\'єктом з полями "email" і "apiKey".',
    ]);
  }

  const parsedRequest = tokenRequestSchema.safeParse(jsonBody.body);
  if (!parsedRequest.success) {
    return respondWithErrors(
      400,
      parsedRequest.error.issues.map((issue) => issue.message),
    );
  }

  const { email, apiKey } = parsedRequest.data;
  const canGetToken = isValidApiKey(apiKey) && hasAdminAccess(getDatabase(), email);
  if (!canGetToken) {
    return respondWithErrors(401, ['Невірний ключ API або адреса не належить адміністратору.']);
  }

  return Response.json({
    accessToken: await issueApiToken(email),
    tokenType: 'Bearer',
    expiresIn: API_TOKEN_LIFETIME_SEC,
  } satisfies TokenResponseBody);
}
