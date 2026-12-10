import { z } from 'zod';
import { type DetectionProfileConflict, findDetectionProfileConflict } from '@/db/profiles';
import { respondWithErrors } from '@/lib/rest-api';

const MAX_PROFILE_NAME_LENGTH = 100;

export const INVALID_JSON_BODY_ERROR = 'Тіло запиту не є коректним JSON.';

function describeMissingOrWrongType(fieldName: string, expectedType: string) {
  return (issue: { input?: unknown }) =>
    issue.input === undefined
      ? `Поле "${fieldName}" обовʼязкове.`
      : `Поле "${fieldName}" має бути ${expectedType}.`;
}

function wholeNumberField(fieldName: string, minimum: number) {
  return z
    .number({ error: describeMissingOrWrongType(fieldName, 'числом') })
    .int(`Поле "${fieldName}" має бути цілим числом.`)
    .min(minimum, `Поле "${fieldName}" має бути не менше ${minimum}.`);
}

function shareField(fieldName: string) {
  const outOfRangeError = `Поле "${fieldName}" має бути від 0 до 1.`;
  return z
    .number({ error: describeMissingOrWrongType(fieldName, 'числом') })
    .min(0, outOfRangeError)
    .max(1, outOfRangeError);
}

const profileFields = {
  name: z
    .string({ error: describeMissingOrWrongType('name', 'рядком') })
    .trim()
    .min(1, 'Поле "name" не може бути порожнім.')
    .max(MAX_PROFILE_NAME_LENGTH, `Поле "name" довше за ${MAX_PROFILE_NAME_LENGTH} символів.`),
  syncGapSec: wholeNumberField('syncGapSec', 1),
  windowMinutes: wholeNumberField('windowMinutes', 1),
  windowMaxMessages: wholeNumberField('windowMaxMessages', 1),
  minTextLength: wholeNumberField('minTextLength', 0),
  simThreshold: shareField('simThreshold'),
  wText: shareField('wText'),
  wCoactivity: shareField('wCoactivity'),
  wCosharing: shareField('wCosharing'),
  edgeThreshold: shareField('edgeThreshold'),
  keepThreshold: shareField('keepThreshold'),
};

export const newProfileSchema = z.strictObject(profileFields, {
  error: (issue) =>
    issue.code === 'unrecognized_keys'
      ? `Невідомі поля профілю: ${issue.keys.join(', ')}.`
      : 'Тіло запиту має бути JSON-обʼєктом з полями профілю.',
});

export const profileChangesSchema = newProfileSchema
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, {
    error: 'Передайте хоча б одне поле профілю, яке треба змінити.',
  });

const PROFILE_CONFLICT_ERRORS: Record<DetectionProfileConflict, string> = {
  'default-profile': 'Профіль «Стандартний» не можна видалити чи перейменувати.',
  'profile-in-use': 'Профілем користуються джерела, тому його не можна видалити.',
  'duplicate-name': 'Профіль з такою назвою вже є.',
};

// Other database errors are not caused by the client, so they are rethrown and end as 500
export function respondWithProfileConflict(error: unknown) {
  const conflict = findDetectionProfileConflict(error);
  if (!conflict) {
    throw error;
  }
  return respondWithErrors(409, [PROFILE_CONFLICT_ERRORS[conflict]]);
}
