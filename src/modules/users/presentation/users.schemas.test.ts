import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import {
  USERS_VALIDATION_TAG,
  parsePreferencesOrThrow,
  updateUserPreferencesSchema,
} from './users.schemas';

describe('updateUserPreferencesSchema', () => {
  it('accepts an empty object (a 200 no-op)', () => {
    expect(updateUserPreferencesSchema.parse({})).toEqual({});
  });

  it.each([{ theme: 'dark' }, { theme: 'light' }, { language: 'ru' }, { language: 'en' }])(
    'accepts the partial body %j',
    (body) => {
      expect(updateUserPreferencesSchema.parse(body)).toEqual(body);
    },
  );

  it('accepts both fields together', () => {
    expect(updateUserPreferencesSchema.parse({ theme: 'dark', language: 'ru' })).toEqual({
      theme: 'dark',
      language: 'ru',
    });
  });

  it.each([
    { theme: 'dark', role: 'admin' },
    { theme: 'dark', Language: 'ru' },
  ])('rejects the unknown key in %j via .strict()', (body) => {
    expect(updateUserPreferencesSchema.safeParse(body).success).toBe(false);
  });

  it.each([{ theme: 'system' }, { language: 'de' }, { theme: 1 }, { language: null }])(
    'rejects the invalid value %j',
    (body) => {
      expect(updateUserPreferencesSchema.safeParse(body).success).toBe(false);
    },
  );

  it.each(['dark', 42, null, true, ['dark']])('rejects the non-object %j', (body) => {
    expect(updateUserPreferencesSchema.safeParse(body).success).toBe(false);
  });
});

describe('parsePreferencesOrThrow', () => {
  it('returns the parsed body on success', () => {
    expect(parsePreferencesOrThrow({ theme: 'dark' })).toEqual({ theme: 'dark' });
    expect(parsePreferencesOrThrow({})).toEqual({});
  });

  it('turns a zod failure into a tagged 400 (users.validation)', () => {
    const invalid = (): unknown => parsePreferencesOrThrow({ theme: 'system' });

    expect(invalid).toThrow(BadRequestException);
    try {
      invalid();
    } catch (error) {
      const body = (error as BadRequestException).getResponse() as Record<string, unknown>;
      expect(body.tag).toBe(USERS_VALIDATION_TAG);
      expect(body.tag).toBe('users.validation');
      // The explicit `error` keeps the title stable; the filter would otherwise
      // fall back to the status phrase ("Bad Request") for a 400.
      expect(body.error).toBe('Bad Request');
      expect(typeof body.message).toBe('string');
    }
  });
});
