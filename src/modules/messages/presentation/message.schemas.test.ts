import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import {
  listContactMessagesQuerySchema,
  messageIdSchema,
  parseOrThrow,
  submitContactMessageSchema,
  updateMessageStatusSchema,
} from './message.schemas';

const VALID_SUBMISSION = {
  email: 'jane@example.com',
  body: 'This is a message body.',
};

function parseSubmission(overrides: Record<string, unknown>) {
  return submitContactMessageSchema.safeParse({ ...VALID_SUBMISSION, ...overrides });
}

describe('submitContactMessageSchema: email', () => {
  it('trims and lowercases the email', () => {
    const parsed = submitContactMessageSchema.parse({
      ...VALID_SUBMISSION,
      email: '  Jane@Example.COM  ',
    });
    expect(parsed.email).toBe('jane@example.com');
  });

  it.each([
    ['no at-sign', 'not-an-email'],
    ['empty', ''],
    ['only whitespace', '   '],
    ['no host', 'jane@'],
  ])('rejects an email with %s', (_label, email) => {
    expect(parseSubmission({ email }).success).toBe(false);
  });

  it('rejects an email longer than 254 characters', () => {
    const email = `${'a'.repeat(243)}@example.com`;
    expect(email.length).toBeGreaterThan(254);
    expect(parseSubmission({ email }).success).toBe(false);
  });
});

describe('submitContactMessageSchema: body bounds', () => {
  it('accepts 10 and 5000 characters', () => {
    expect(parseSubmission({ body: 'a'.repeat(10) }).success).toBe(true);
    expect(parseSubmission({ body: 'a'.repeat(5000) }).success).toBe(true);
  });

  it('rejects 9 and 5001 characters', () => {
    expect(parseSubmission({ body: 'a'.repeat(9) }).success).toBe(false);
    expect(parseSubmission({ body: 'a'.repeat(5001) }).success).toBe(false);
  });

  it('measures the length after trimming', () => {
    expect(parseSubmission({ body: '   short   ' }).success).toBe(false);
    expect(parseSubmission({ body: '  0123456789  ' }).success).toBe(true);
  });
});

describe('submitContactMessageSchema: shape', () => {
  it('accepts the minimal submission', () => {
    expect(parseSubmission({}).success).toBe(true);
  });

  it('rejects unknown keys via .strict()', () => {
    expect(parseSubmission({ status: 'REPLIED' }).success).toBe(false);
    expect(parseSubmission({ createdAt: '2026-01-01T00:00:00.000Z' }).success).toBe(false);
  });

  it('accepts the honeypot field so a filled decoy still reaches the decoy branch', () => {
    const empty = parseSubmission({ website: '' });
    expect(empty.success).toBe(true);
    const filled = parseSubmission({ website: 'https://spam.example' });
    expect(filled.success).toBe(true);
    if (filled.success) {
      expect(filled.data.website).toBe('https://spam.example');
    }
  });

  it('rejects a honeypot longer than 200 characters', () => {
    expect(parseSubmission({ website: 'a'.repeat(201) }).success).toBe(false);
  });

  it('trims and bounds the optional subject and source', () => {
    const parsed = submitContactMessageSchema.parse({
      ...VALID_SUBMISSION,
      subject: '  Hello  ',
      source: '  contact-form  ',
    });
    expect(parsed.subject).toBe('Hello');
    expect(parsed.source).toBe('contact-form');
    expect(parseSubmission({ subject: '' }).success).toBe(false);
    expect(parseSubmission({ subject: 'a'.repeat(151) }).success).toBe(false);
    expect(parseSubmission({ source: 'a'.repeat(65) }).success).toBe(false);
  });
});

describe('submitContactMessageSchema: locale', () => {
  it.each(['en', 'ru'])('accepts the locale %s', (locale) => {
    expect(parseSubmission({ locale }).success).toBe(true);
  });

  it.each(['de', 'EN', 'fr-FR', ''])('rejects the locale %s', (locale) => {
    expect(parseSubmission({ locale }).success).toBe(false);
  });

  it('accepts an absent locale', () => {
    expect(parseSubmission({}).success).toBe(true);
  });
});

describe('listContactMessagesQuerySchema', () => {
  it('defaults take to 20 and skip to 0', () => {
    const parsed = listContactMessagesQuerySchema.parse({});
    expect(parsed).toEqual({ skip: 0, take: 20 });
  });

  it('coerces numeric query strings', () => {
    const parsed = listContactMessagesQuerySchema.parse({ skip: '40', take: '50' });
    expect(parsed.skip).toBe(40);
    expect(parsed.take).toBe(50);
  });

  it('accepts the boundaries skip 0/10000 and take 1/100', () => {
    expect(listContactMessagesQuerySchema.parse({ skip: '0', take: '1' })).toEqual({
      skip: 0,
      take: 1,
    });
    expect(listContactMessagesQuerySchema.parse({ skip: '10000', take: '100' })).toEqual({
      skip: 10000,
      take: 100,
    });
  });

  it.each([
    ['take 0', { take: '0' }],
    ['take 101', { take: '101' }],
    ['negative skip', { skip: '-1' }],
    ['skip over 10000', { skip: '10001' }],
    ['fractional take', { take: '10.5' }],
    ['non-numeric take', { take: 'many' }],
  ])('rejects %s', (_label, query) => {
    expect(listContactMessagesQuerySchema.safeParse(query).success).toBe(false);
  });

  it.each(['NEW', 'READ', 'REPLIED'])('accepts the status filter %s', (status) => {
    expect(listContactMessagesQuerySchema.safeParse({ status }).success).toBe(true);
  });

  it('rejects an unknown status filter', () => {
    expect(listContactMessagesQuerySchema.safeParse({ status: 'SENT' }).success).toBe(false);
  });

  it('ignores unrelated query parameters (deliberately not strict)', () => {
    const parsed = listContactMessagesQuerySchema.parse({ take: '5', _: 'cache-buster' });
    expect(parsed.take).toBe(5);
  });
});

describe('updateMessageStatusSchema', () => {
  it.each(['READ', 'REPLIED'])('accepts %s as a patch target', (status) => {
    expect(updateMessageStatusSchema.parse({ status })).toEqual({ status });
  });

  it('rejects NEW as a patch target', () => {
    expect(updateMessageStatusSchema.safeParse({ status: 'NEW' }).success).toBe(false);
  });

  it('rejects unknown keys via .strict()', () => {
    const withReadAt = updateMessageStatusSchema.safeParse({ status: 'READ', readAt: null });
    expect(withReadAt.success).toBe(false);
    expect(updateMessageStatusSchema.safeParse({}).success).toBe(false);
  });
});

describe('messageIdSchema', () => {
  it('accepts a uuid and rejects a non-uuid', () => {
    expect(messageIdSchema.safeParse('2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c').success).toBe(true);
    expect(messageIdSchema.safeParse('not-a-uuid').success).toBe(false);
  });
});

describe('parseOrThrow', () => {
  const id = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
  const invalid = (): unknown => parseOrThrow(messageIdSchema, 'nope', 'messages.validation');

  it('returns the parsed value on success', () => {
    expect(parseOrThrow(messageIdSchema, id, 'tag')).toBe(id);
  });

  it('turns a zod failure into a 400 with the given tag', () => {
    expect(invalid).toThrow(BadRequestException);
    try {
      invalid();
    } catch (error) {
      const body = (error as BadRequestException).getResponse() as Record<string, unknown>;
      expect(body.tag).toBe('messages.validation');
    }
  });
});
