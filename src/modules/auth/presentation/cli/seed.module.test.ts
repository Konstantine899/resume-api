import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AdminSeedService } from '../../application/admin-seed.service';
import { SeedModule } from './seed.module';

/**
 * The seed graph is booted with `NestFactory.createApplicationContext` — the
 * exact path `npm run seed:admin` takes — instead of `@nestjs/testing` (not a
 * dependency of this package) and with `abortOnError: false`, so a broken
 * graph is reported as a failed test rather than as a SIGABRT of the worker.
 *
 * No HTTP server, no lifecycle query: `PrismaService` opens its connection
 * lazily, and nothing in this graph implements `onModuleInit`.
 */
const ENV_KEYS = [
  'NODE_ENV',
  'DATABASE_URL',
  'JWT_SECRET',
  'ADMIN_EMAIL',
  'ADMIN_PASSWORD',
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

/**
 * Valid values for env validation; the URL targets an unroutable port so an
 * accidental eager connection can never reach the developer's dev Postgres.
 */
const TEST_ENV: Record<EnvKey, string> = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://seed:seed@127.0.0.1:64999/seed_module_unit_test',
  JWT_SECRET: 'seed-module-unit-test-secret-0123456789',
  ADMIN_EMAIL: 'seed-unit@example.test',
  ADMIN_PASSWORD: 'seed-unit-password',
};

describe('SeedModule — seed:admin must not abort at startup', () => {
  const savedEnv = new Map<EnvKey, string | undefined>();
  let context: INestApplicationContext | undefined;

  beforeAll(async () => {
    for (const key of ENV_KEYS) {
      savedEnv.set(key, process.env[key]);
      process.env[key] = TEST_ENV[key];
    }

    context = await NestFactory.createApplicationContext(SeedModule, {
      abortOnError: false,
      logger: false,
    });
  });

  afterAll(async () => {
    try {
      await context?.close();
      context = undefined;
    } finally {
      for (const key of ENV_KEYS) {
        const previous = savedEnv.get(key);
        if (previous === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = previous;
        }
      }
      savedEnv.clear();
    }
  });

  it('resolves AdminSeedService without the HTTP app (ThrottlerModule is in this graph)', () => {
    const seeder = context?.get(AdminSeedService);

    expect(seeder).toBeInstanceOf(AdminSeedService);
  });
});
