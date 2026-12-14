import { afterEach, describe, expect, it } from 'vitest';

import { assertE2EDatabase } from './e2e-helpers';

// These tests never touch a database and never call `prepareE2EEnv()`: they only
// exercise the URL guard with explicit arguments, so a developer `.env` that
// `dotenv/config` may have loaded cannot influence the outcome.

const ENV_KEY = 'DATABASE_URL';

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
