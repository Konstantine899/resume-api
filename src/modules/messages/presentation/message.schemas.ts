import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

/** Shared primitive: a trimmed, non-empty string with a hard length cap. */
const nonEmptyTrimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

/**
 * Public contact-form body. `.strict()` is deliberate: the public form has a
 * fixed contract, and an unexpected field is a client bug, not extra data.
 *
 * `website` is a honeypot: a real browser leaves it empty, a naive bot fills
 * it in. Validation stays permissive (≤200 chars) so a filled honeypot still
 * reaches the decoy branch instead of answering 400.
 */
export const submitContactMessageSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    subject: nonEmptyTrimmed(1, 150).optional(),
    body: z.string().trim().min(10).max(5000),
    source: nonEmptyTrimmed(1, 64).optional(),
    locale: z.enum(['en', 'ru']).optional(),
    website: z.string().max(200).optional(),
  })
  .strict();

export type SubmitContactMessageBody = z.infer<typeof submitContactMessageSchema>;

export const messageStatusSchema = z.enum(['NEW', 'READ', 'REPLIED']);
export type MessageStatusValue = z.infer<typeof messageStatusSchema>;

/**
 * Admin list query. It is not `.strict()`: query strings routinely carry
 * unrelated parameters (cache busters, analytics) and rejecting those would
 * make the endpoint brittle without protecting anything.
 */
export const listContactMessagesQuerySchema = z.object({
  status: messageStatusSchema.optional(),
  skip: z.coerce.number().int().min(0).max(10_000).default(0),
  take: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListContactMessagesQueryParams = z.infer<typeof listContactMessagesQuerySchema>;

/** `NEW` is the starting state, never a patch target. */
export const updateMessageStatusSchema = z
  .object({
    status: z.enum(['READ', 'REPLIED']),
  })
  .strict();

export type UpdateMessageStatusBody = z.infer<typeof updateMessageStatusSchema>;

export const messageIdSchema = z.uuid();

/**
 * Parses untrusted HTTP input with zod and turns a failure into the RFC 7807
 * 400 branch of `Rfc7807ExceptionFilter`. Zod stays the validation authority;
 * this helper only maps its verdict onto the transport.
 */
export function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown, tag: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new BadRequestException({ tag, message: result.error.message });
  }
  return result.data;
}
