import 'dotenv/config';

import { isAbsolute } from 'node:path';

import { z } from 'zod';

/** Minimum entropy for JWT_SECRET, measured in UTF-8 bytes. */
const MIN_JWT_SECRET_BYTES = 32;

const POSTGRES_URL_PATTERN = /^postgres(ql)?:\/\/\S+$/;

const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);
const FALSE_VALUES = new Set(['0', 'false', 'no', 'off']);

/**
 * Normalizes a loose boolean flag into the enum the schema accepts, so a typo
 * still fails validation instead of silently disabling Swagger.
 */
function normalizeBooleanFlag(value: string | undefined): string {
  if (value === undefined || value.trim() === '') {
    return 'false';
  }

  const normalized = value.trim().toLowerCase();
  if (TRUE_VALUES.has(normalized)) {
    return 'true';
  }
  if (FALSE_VALUES.has(normalized)) {
    return 'false';
  }
  return normalized;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL must not be empty')
      .refine((value) => POSTGRES_URL_PATTERN.test(value), {
        message: 'DATABASE_URL must be a postgresql:// connection string',
      }),
    JWT_SECRET: z.string().superRefine((value, ctx) => {
      const bytes = Buffer.byteLength(value, 'utf8');
      if (bytes < MIN_JWT_SECRET_BYTES) {
        ctx.addIssue({
          code: 'custom',
          message:
            `JWT_SECRET must be at least ${MIN_JWT_SECRET_BYTES} bytes (got ${bytes}). ` +
            "Generate one with: node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\"",
        });
      }
    }),
    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    // Public registration switch for POST /auth/register. Off by default: the
    // disabled route answers a route-miss-shaped 404 — same status, same
    // `Cannot <METHOD> <path>` message form, `application/problem+json` with
    // the same fields as a genuine route miss (see CONFIG.md).
    ALLOW_REGISTRATION: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    // Admin seed (`npm run seed:admin`): the only way to create an *admin*
    // account. Public registration itself is governed by ALLOW_REGISTRATION
    // (off by default → POST /auth/register answers 404).
    ADMIN_EMAIL: z.email(),
    ADMIN_PASSWORD: z.string().min(12, 'ADMIN_PASSWORD must be at least 12 characters'),
    // CORS allowlist: exactly the frontend origin, with credentials.
    FRONTEND_ORIGIN: z.url().default('http://localhost:5173'),
    // Refresh-cookie Path. '/auth' covers /auth/refresh + /auth/logout; behind
    // the vite '/api' proxy set '/api/auth' — the browser matches the cookie
    // path against the URL it requested, before proxying.
    COOKIE_PATH: z.string().startsWith('/', 'COOKIE_PATH must start with "/"').default('/auth'),
    // Media root (plan WU-1): relative in dev/test, absolute in production so
    // a container never writes into an accidental working directory.
    UPLOADS_DIR: z.string().min(1, 'UPLOADS_DIR must not be empty').default('uploads'),
    SHARED_ASSETS_DIR: z
      .string()
      .min(1, 'SHARED_ASSETS_DIR must not be empty')
      .default('shared-assets'),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production' && !isAbsolute(value.UPLOADS_DIR)) {
      ctx.addIssue({
        code: 'custom',
        path: ['UPLOADS_DIR'],
        message: 'UPLOADS_DIR must be an absolute path in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(public readonly issues: readonly string[]) {
    super(
      ['Invalid environment configuration:', ...issues.map((issue) => `  - ${issue}`)].join('\n'),
    );
    this.name = 'EnvValidationError';
  }
}

/**
 * Pure validation: parses and checks the given environment source.
 * Throws `EnvValidationError` — no side effects, so it is unit-testable.
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const normalized: NodeJS.ProcessEnv = {
    ...source,
    SWAGGER_ENABLED: normalizeBooleanFlag(source.SWAGGER_ENABLED),
    ALLOW_REGISTRATION: normalizeBooleanFlag(source.ALLOW_REGISTRATION),
  };

  const result = envSchema.safeParse(normalized);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`,
    );
    throw new EnvValidationError(issues);
  }

  return result.data;
}

/**
 * Startup gate: invalid configuration must crash the process instead of
 * letting the app run with a weak secret or an unusable database URL.
 */
export function validateEnv(source: NodeJS.ProcessEnv = process.env): Env {
  try {
    return parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(`\n[resume-api] Refusing to start.\n${error.message}\n`);
    } else {
      console.error('\n[resume-api] Refusing to start: environment check failed.', error);
    }
    process.exit(1);
  }
}
