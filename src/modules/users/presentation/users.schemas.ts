import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

/**
 * Body of `PATCH /users/me/preferences` (users SPEC U6). `.strict()` is
 * deliberate: every field is optional, so an unknown key would otherwise be
 * silently dropped — a client bug (for example a smuggled `role`) must
 * surface as a 400, not as a successful no-op.
 *
 * An empty object is valid and means "no change" (200, current profile).
 */
export const updateUserPreferencesSchema = z
  .object({
    theme: z.enum(['light', 'dark']).optional(),
    language: z.enum(['en', 'ru']).optional(),
  })
  .strict();

export type UpdateUserPreferencesBody = z.infer<typeof updateUserPreferencesSchema>;

/** Problem tag of the users HTTP boundary (`urn:resume-api:users.validation`). */
export const USERS_VALIDATION_TAG = 'users.validation';

/**
 * Parses untrusted HTTP input with zod and turns a failure into the RFC 7807
 * 400 branch of `Rfc7807ExceptionFilter`, mirroring
 * `messages/presentation/message.schemas.ts`. Zod stays the validation
 * authority; this helper only maps its verdict onto the transport.
 */
export function parsePreferencesOrThrow(value: unknown): UpdateUserPreferencesBody {
  const result = updateUserPreferencesSchema.safeParse(value);
  if (!result.success) {
    // `error: 'Bad Request'` is what turns the RFC 7807 `title` into
    // "Bad Request" in `Rfc7807ExceptionFilter`; without it the title stays
    // "Internal Server Error" even though the status is 400.
    throw new BadRequestException({
      error: 'Bad Request',
      tag: USERS_VALIDATION_TAG,
      message: result.error.message,
    });
  }
  return result.data;
}
