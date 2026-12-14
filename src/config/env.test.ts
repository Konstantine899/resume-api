import { resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { EnvValidationError, parseEnv, validateEnv } from './env';

const VALID_SOURCE: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  PORT: '4000',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5433/resume_api_test',
  JWT_SECRET: 'a'.repeat(48),
  SWAGGER_ENABLED: 'false',
  ADMIN_EMAIL: 'admin@example.test',
  ADMIN_PASSWORD: 'correct-horse-battery',
  FRONTEND_ORIGIN: 'http://localhost:5173',
  COOKIE_PATH: '/auth',
};

describe('parseEnv', () => {
  it('accepts a complete, valid environment', () => {
    expect(parseEnv(VALID_SOURCE)).toEqual({
      NODE_ENV: 'test',
      PORT: 4000,
      DATABASE_URL: VALID_SOURCE.DATABASE_URL,
      JWT_SECRET: 'a'.repeat(48),
      SWAGGER_ENABLED: false,
      ALLOW_REGISTRATION: false,
      ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'correct-horse-battery',
      FRONTEND_ORIGIN: 'http://localhost:5173',
      COOKIE_PATH: '/auth',
      UPLOADS_DIR: 'uploads',
      SHARED_ASSETS_DIR: 'shared-assets',
    });
  });

  it('requires an absolute UPLOADS_DIR in production', () => {
    expect(() =>
      parseEnv({ ...VALID_SOURCE, NODE_ENV: 'production', UPLOADS_DIR: 'uploads' }),
    ).toThrow(/UPLOADS_DIR must be an absolute path in production/);
    expect(() =>
      parseEnv({ ...VALID_SOURCE, NODE_ENV: 'production', UPLOADS_DIR: resolve('uploads') }),
    ).not.toThrow();
  });

  it('rejects a JWT_SECRET shorter than 32 bytes', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, JWT_SECRET: 'too-short' })).toThrow(
      /JWT_SECRET must be at least 32 bytes \(got 9\)/,
    );
  });

  it('rejects a missing JWT_SECRET', () => {
    const source = { ...VALID_SOURCE };
    delete source.JWT_SECRET;
    expect(() => parseEnv(source)).toThrow(/JWT_SECRET/);
  });

  it('measures JWT_SECRET entropy in bytes, not characters', () => {
    // 20 Cyrillic characters = 40 UTF-8 bytes -> long enough.
    const cyrillic = 'секрет'.padEnd(20, 'я');
    expect(() => parseEnv({ ...VALID_SOURCE, JWT_SECRET: cyrillic })).not.toThrow();
    // 10 Cyrillic characters = 20 UTF-8 bytes -> too short.
    expect(() => parseEnv({ ...VALID_SOURCE, JWT_SECRET: 'секретный' })).toThrow(
      /JWT_SECRET must be at least 32 bytes/,
    );
  });

  it('rejects an invalid PORT, NODE_ENV and DATABASE_URL', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, PORT: 'not-a-number' })).toThrow(/PORT/);
    expect(() => parseEnv({ ...VALID_SOURCE, PORT: '70000' })).toThrow(/PORT/);
    expect(() => parseEnv({ ...VALID_SOURCE, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
    expect(() => parseEnv({ ...VALID_SOURCE, DATABASE_URL: 'sqlite://nope' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects an unparsable SWAGGER_ENABLED flag', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, SWAGGER_ENABLED: 'maybe' })).toThrow(
      /SWAGGER_ENABLED/,
    );
  });

  it('normalizes ALLOW_REGISTRATION true spellings', () => {
    for (const value of ['1', 'true', 'yes', 'on', 'TRUE', ' On ']) {
      expect(parseEnv({ ...VALID_SOURCE, ALLOW_REGISTRATION: value }).ALLOW_REGISTRATION).toBe(
        true,
      );
    }
  });

  it('normalizes ALLOW_REGISTRATION false spellings', () => {
    for (const value of ['0', 'false', 'no', 'off', 'FALSE']) {
      expect(parseEnv({ ...VALID_SOURCE, ALLOW_REGISTRATION: value }).ALLOW_REGISTRATION).toBe(
        false,
      );
    }
  });

  it('defaults ALLOW_REGISTRATION to false when missing or empty', () => {
    const missing = { ...VALID_SOURCE };
    delete missing.ALLOW_REGISTRATION;
    expect(parseEnv(missing).ALLOW_REGISTRATION).toBe(false);
    expect(parseEnv({ ...VALID_SOURCE, ALLOW_REGISTRATION: '' }).ALLOW_REGISTRATION).toBe(false);
  });

  it('rejects an unparsable ALLOW_REGISTRATION flag', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, ALLOW_REGISTRATION: 'maybe' })).toThrow(
      /ALLOW_REGISTRATION/,
    );
  });

  it('defaults PORT, NODE_ENV, SWAGGER_ENABLED, ALLOW_REGISTRATION, FRONTEND_ORIGIN, COOKIE_PATH and UPLOADS_DIR', () => {
    const env = parseEnv({
      DATABASE_URL: VALID_SOURCE.DATABASE_URL,
      JWT_SECRET: 'a'.repeat(48),
      ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'correct-horse-battery',
    });
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.SWAGGER_ENABLED).toBe(false);
    expect(env.ALLOW_REGISTRATION).toBe(false);
    expect(env.FRONTEND_ORIGIN).toBe('http://localhost:5173');
    expect(env.COOKIE_PATH).toBe('/auth');
    expect(env.UPLOADS_DIR).toBe('uploads');
  });

  it('rejects a missing or invalid ADMIN_EMAIL and a short ADMIN_PASSWORD', () => {
    const missing = { ...VALID_SOURCE };
    delete missing.ADMIN_EMAIL;
    expect(() => parseEnv(missing)).toThrow(/ADMIN_EMAIL/);
    expect(() => parseEnv({ ...VALID_SOURCE, ADMIN_EMAIL: 'not-an-email' })).toThrow(/ADMIN_EMAIL/);
    expect(() => parseEnv({ ...VALID_SOURCE, ADMIN_PASSWORD: 'short' })).toThrow(
      /ADMIN_PASSWORD must be at least 12 characters/,
    );
  });

  it('rejects an invalid FRONTEND_ORIGIN and a COOKIE_PATH without a leading slash', () => {
    expect(() => parseEnv({ ...VALID_SOURCE, FRONTEND_ORIGIN: 'not-a-url' })).toThrow(
      /FRONTEND_ORIGIN/,
    );
    expect(() => parseEnv({ ...VALID_SOURCE, COOKIE_PATH: 'auth' })).toThrow(/COOKIE_PATH/);
  });

  it('formats every failing field in the error message', () => {
    try {
      parseEnv({ ...VALID_SOURCE, JWT_SECRET: 'short', NODE_ENV: 'nope' });
      expect.unreachable('parseEnv should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).message).toMatch(/NODE_ENV/);
      expect((error as EnvValidationError).message).toMatch(/JWT_SECRET/);
    }
  });
});

describe('validateEnv', () => {
  it('exits with code 1 when the environment is invalid', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    validateEnv({ ...VALID_SOURCE, JWT_SECRET: 'short' });

    expect(exit).toHaveBeenCalledWith(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('JWT_SECRET'));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Refusing to start'));

    exit.mockRestore();
    error.mockRestore();
  });

  it('returns the parsed environment when everything is valid', () => {
    expect(validateEnv(VALID_SOURCE).PORT).toBe(4000);
  });
});
