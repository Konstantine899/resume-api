import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { assertE2EDatabase, prepareE2EEnv, restoreE2EEnv } from './e2e-helpers';

// This file must not depend on a developer `.env`: `config/env` imports
// `dotenv/config`, so `prepareE2EEnv()` → `parseEnv(process.env)` requires
// `ADMIN_EMAIL`, `ADMIN_PASSWORD` and a strong `JWT_SECRET`. The restore tests
// therefore stub every required key (and any `DATABASE_URL` they use as "before"
// value) with `vi.stubEnv`, so the outcome is the same on a bare CI checkout and
// on a machine with a populated `.env`. The guard tests never call
// `prepareE2EEnv()` at all — they pass explicit URLs, so an ambient `.env`
// cannot influence them either.

const ENV_KEY = 'DATABASE_URL';

// Keys that neither `.env`, CI nor the app config uses, so their "before" state
// is fully under the test's control — no real environment key is mutated.
const CUSTOM_SET_KEY = 'E2E_HELPERS_RESTORE_TEST_SET_KEY';
const CUSTOM_UNSET_KEY = 'E2E_HELPERS_RESTORE_TEST_UNSET_KEY';

const BEFORE_DATABASE_URL = 'postgresql://before:before@localhost:5432/before';

describe('assertE2EDatabase', () => {
  const originalEnvValue = process.env[ENV_KEY];

  afterEach(() => {
    if (originalEnvValue === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = originalEnvValue;
    }
  });

  it('accepts a test database on the test port 5433', () => {
    expect(() =>
      assertE2EDatabase('postgresql://postgres:postgres@localhost:5433/resume_api_test'),
    ).not.toThrow();
  });

  it('accepts a database whose name ends in _test on another port', () => {
    expect(() =>
      assertE2EDatabase('postgresql://postgres:postgres@localhost:5432/resume_api_test'),
    ).not.toThrow();
  });

  it('rejects a non-test database off port 5433 without printing credentials', () => {
    let message = '';
    try {
      assertE2EDatabase('postgresql://postgres:postgres@localhost:5432/resume_api');
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('localhost:5432/resume_api');
    expect(message).not.toContain('postgres:postgres');
  });

  it('rejects a malformed URL with a credential-free message', () => {
    let message = '';
    try {
      assertE2EDatabase('not-a-connection-url');
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('E2E safety');
    expect(message).not.toContain('postgres:postgres');
    expect(message).not.toContain('not-a-connection-url');
  });

  it('validates an explicit argument instead of re-reading process.env', () => {
    process.env[ENV_KEY] = 'postgresql://postgres:postgres@localhost:5433/resume_api_test';

    expect(() =>
      assertE2EDatabase('postgresql://postgres:postgres@localhost:5432/resume_api'),
    ).toThrow(/E2E safety/);
  });
});

describe('restoreE2EEnv', () => {
  beforeEach(() => {
    // Required by `parseEnv` with no defaults; stubbed so the suite is hermetic.
    vi.stubEnv('ADMIN_EMAIL', 'admin@example.test');
    vi.stubEnv('ADMIN_PASSWORD', 'unit-test-password-123');
    vi.stubEnv('JWT_SECRET', 'unit-test-jwt-secret-0123456789-abcdefghijklmnop');
    // `parseEnv` accepts only development/test/production; `test` keeps the suite
    // out of the production-only checks and out of a developer's NODE_ENV.
    vi.stubEnv('NODE_ENV', 'test');
  });

  afterEach(() => {
    restoreE2EEnv();
    delete process.env[CUSTOM_SET_KEY];
    delete process.env[CUSTOM_UNSET_KEY];
    // Puts back every ambient value the test stubbed over.
    vi.unstubAllEnvs();
  });

  it('restores overrides that previously held a value', () => {
    // Stubbed, so no dev-shaped URL is ever left in the ambient environment.
    vi.stubEnv(ENV_KEY, BEFORE_DATABASE_URL);
    process.env[CUSTOM_SET_KEY] = 'before-value';

    prepareE2EEnv({ [CUSTOM_SET_KEY]: 'during-value' });

    // The helper forces the test database and applies the override.
    expect(process.env[ENV_KEY]).not.toBe(BEFORE_DATABASE_URL);
    expect(process.env[CUSTOM_SET_KEY]).toBe('during-value');

    restoreE2EEnv();

    expect(process.env[ENV_KEY]).toBe(BEFORE_DATABASE_URL);
    expect(process.env[CUSTOM_SET_KEY]).toBe('before-value');
  });

  it('deletes keys that were undefined before the override', () => {
    // Both keys belong to the test: one holds a value, the other stays absent,
    // so the "previously undefined" path needs no real environment key.
    process.env[CUSTOM_SET_KEY] = 'before-value';
    delete process.env[CUSTOM_UNSET_KEY];

    prepareE2EEnv({
      [CUSTOM_SET_KEY]: 'during-set-value',
      [CUSTOM_UNSET_KEY]: 'during-unset-value',
    });

    expect(process.env[CUSTOM_SET_KEY]).toBe('during-set-value');
    expect(process.env[CUSTOM_UNSET_KEY]).toBe('during-unset-value');

    restoreE2EEnv();

    expect(process.env[CUSTOM_SET_KEY]).toBe('before-value');
    expect(CUSTOM_UNSET_KEY in process.env).toBe(false);
  });
});
