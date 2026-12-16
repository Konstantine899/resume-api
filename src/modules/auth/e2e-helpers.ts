/**
 * Shared bootstrapping for the auth e2e suites (test-only file: excluded
 * from `tsconfig.build.json`). Each suite creates its own Nest app, so the
 * in-memory throttler counters stay isolated per file.
 */
import { createHash } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import { parseEnv, type Env } from '../../config/env';
import { createApp } from '../../create-app';
import { PrismaService } from '../../prisma/prisma.service';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher';

/**
 * The test database (`docker compose` service `db-test`, port 5433). E2E must
 * never point at the development database, so this default is applied
 * unconditionally at the start of every suite.
 */
const DEFAULT_E2E_DATABASE_URL = 'postgresql://postgres:postgres@localhost:5433/resume_api_test';

/**
 * Original values of every environment key touched by `prepareE2EEnv`, captured
 * the first time each key is seen (including `undefined`). `restoreE2EEnv`
 * puts them back, deleting keys that were absent, so a suite never leaks its
 * test overrides into another suite or into a later run in the same process.
 */
const originalEnv = new Map<string, string | undefined>();

function snapshotEnvKey(key: string): void {
  if (!originalEnv.has(key)) {
    originalEnv.set(key, process.env[key]);
  }
}

/**
 * Restores the process environment to the snapshot taken by the first
 * `prepareE2EEnv` call, then clears the snapshot. Safe to call when nothing was
 * prepared (for example from a global `afterAll` in the e2e setup file).
 */
export function restoreE2EEnv(): void {
  for (const [key, value] of originalEnv) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  originalEnv.clear();
}

/**
 * Prepares the process environment for e2e. `config/env` imports
 * `dotenv/config`, so a developer `.env` may already have set `DATABASE_URL` to
 * the port-5432 dev database before this runs; the test URL is therefore
 * assigned unconditionally (overriding `.env`) so a later import order can
 * never redirect the suite to the dev database. Only the test process is
 * affected — no `.env` file or user config is edited.
 */
export function prepareE2EEnv(overrides: NodeJS.ProcessEnv = {}): Env {
  snapshotEnvKey('DATABASE_URL');
  snapshotEnvKey('JWT_SECRET');
  for (const key of Object.keys(overrides)) {
    snapshotEnvKey(key);
  }
  process.env['DATABASE_URL'] = process.env['E2E_DATABASE_URL'] ?? DEFAULT_E2E_DATABASE_URL;
  if (!process.env['JWT_SECRET']) {
    process.env['JWT_SECRET'] = 'e2e-only-secret-not-for-production-0123456789';
  }
  // Optional per-suite overrides (for example a feature flag) are merged
  // before validation, so a developer `.env` cannot flip them unexpectedly.
  Object.assign(process.env, overrides);
  return parseEnv(process.env);
}

/**
 * Guards a destructive suite against the dev database: the URL must target the
 * test port `5433` or a database name ending in `_test`. It validates the given
 * URL during the test process (defaulting to `process.env['DATABASE_URL']`), so
 * callers can pass the exact snapshot the app is constructed from. The error
 * names the target as `host:port/db` only — credentials are never printed.
 */
export function assertE2EDatabase(target: string | undefined = process.env['DATABASE_URL']): void {
  const raw = target ?? '';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('E2E safety: DATABASE_URL is not a valid connection URL');
  }
  const port = url.port;
  const database = url.pathname.replace(/^\//, '');
  if (port !== '5433' && !database.endsWith('_test')) {
    const safe = `${url.hostname}:${port || '(default)'}/${database}`;
    throw new Error(
      `E2E safety: refusing to run destructive tests against ${safe}. ` +
        'Use E2E_DATABASE_URL on port 5433 or a database name ending in "_test".',
    );
  }
}

export interface E2EContext {
  app: INestApplication;
  prisma: PrismaService;
}

export async function bootApp(env: Env): Promise<E2EContext> {
  const app = await createApp(env);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** Prisma role values used by the e2e fixtures. */
export type E2ERole = 'ADMIN' | 'USER';

export async function createE2EUser(
  prisma: PrismaService,
  email: string,
  password: string,
  /** Defaults to the historical admin fixture; pass `'USER'` for non-admin cases. */
  role: E2ERole = 'ADMIN',
): Promise<string> {
  const hasher = new Argon2PasswordHasher();
  const user = await prisma.user.create({
    data: { email, passwordHash: await hasher.hash(password), role },
  });
  return user.id;
}

export async function deleteE2EUser(prisma: PrismaService, email: string): Promise<void> {
  await prisma.user.deleteMany({ where: { email } });
}

/** Extracts the value of the refresh cookie from a `set-cookie` header entry. */
export function refreshCookieValue(setCookie: string | string[] | undefined): string {
  const header = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  const match = /^refresh_token=([^;]*)/.exec(header ?? '');
  if (!match) {
    // The header carries a live refresh token: describe its shape and size only,
    // never its value, so a failing assertion cannot leak a token into CI logs.
    const shape = Array.isArray(setCookie)
      ? `array of ${setCookie.length} entries`
      : setCookie === undefined
        ? 'absent'
        : `string of ${setCookie.length} chars`;
    throw new Error(`no refresh_token cookie in set-cookie header (${shape})`);
  }
  return match[1];
}

/** Storage form of a refresh token (SHA-256 hex) — lets tests assert rows. */
export function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

/** Decodes a JWT payload WITHOUT verification (assertions inspect claims only). */
export function decodeJwtClaims(token: string): Record<string, unknown> {
  const [, payload] = token.split('.');
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
}
