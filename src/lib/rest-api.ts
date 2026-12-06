import { timingSafeEqual } from 'node:crypto';
import { decode, encode } from 'next-auth/jwt';
import { hasAdminAccess } from '@/db/admins';
import { getDatabase } from '@/db/connection';

export const API_TOKEN_LIFETIME_SEC = 60 * 60;
// A separate salt keeps API tokens from working as Auth.js session cookies and back
const API_TOKEN_SALT = 'coordination-detector-api-token';
const BEARER_PREFIX = 'Bearer ';

export type ApiErrorBody = { errors: string[] };

export function respondWithErrors(status: number, errors: string[]) {
  return Response.json({ errors } satisfies ApiErrorBody, { status });
}

function readAuthSecret() {
  const authSecret = process.env.AUTH_SECRET;
  if (!authSecret) {
    throw new Error('AUTH_SECRET is not set');
  }
  return authSecret;
}

// Constant-time comparison, so response timing does not reveal how much of the key matched
export function isValidApiKey(apiKey: string) {
  const expectedApiKey = process.env.API_KEY;
  if (!expectedApiKey) {
    return false;
  }

  const givenKeyBytes = Buffer.from(apiKey);
  const expectedKeyBytes = Buffer.from(expectedApiKey);
  const hasSameLength = givenKeyBytes.length === expectedKeyBytes.length;
  return hasSameLength && timingSafeEqual(givenKeyBytes, expectedKeyBytes);
}

export function issueApiToken(email: string) {
  return encode({
    token: { sub: email, email },
    secret: readAuthSecret(),
    salt: API_TOKEN_SALT,
    maxAge: API_TOKEN_LIFETIME_SEC,
  });
}

async function readTokenEmail(token: string) {
  try {
    const payload = await decode({ token, secret: readAuthSecret(), salt: API_TOKEN_SALT });
    return typeof payload?.email === 'string' ? payload.email : null;
  } catch {
    // A forged, damaged or expired token cannot be decrypted
    return null;
  }
}

// The admin is checked on every request, so removing an admin also cuts off their tokens
export async function findApiAdminEmail(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  if (!authorization.startsWith(BEARER_PREFIX)) {
    return null;
  }

  const email = await readTokenEmail(authorization.slice(BEARER_PREFIX.length).trim());
  const isCurrentAdmin = email !== null && hasAdminAccess(getDatabase(), email);
  return isCurrentAdmin ? email : null;
}

export async function isApiRequestAuthorized(request: Request) {
  return (await findApiAdminEmail(request)) !== null;
}

export function respondUnauthorized() {
  return respondWithErrors(401, [
    'Потрібен дійсний токен: заголовок Authorization: Bearer <токен> з POST /api/v1/token.',
  ]);
}

export function parsePositiveId(value: string) {
  const isPositiveInteger = /^[1-9]\d*$/.test(value);
  return isPositiveInteger ? Number(value) : null;
}

export async function readJsonBody(request: Request): Promise<{ body: unknown } | null> {
  try {
    return { body: await request.json() };
  } catch {
    return null;
  }
}
