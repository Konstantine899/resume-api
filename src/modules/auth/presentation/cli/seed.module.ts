import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

import { GLOBAL_THROTTLER_OPTIONS } from '../../../../config/throttler';
import { AuthModule } from '../../auth.module';

/**
 * Minimal module graph for `npm run seed:admin`: the seed use-case plus its
 * users/Prisma dependencies, without booting the HTTP server.
 *
 * `ThrottlerModule` is imported here even though this context serves no HTTP
 * traffic: `AuthModule` instantiates `AuthController`'s
 * `RegisterIpThrottleGuard`, which injects the `THROTTLER:STORAGE` provider
 * that only `ThrottlerModule.forRoot(...)` creates. Without it,
 * `NestFactory.createApplicationContext` fails provider resolution and — with
 * the default `abortOnError: true` — aborts the process with SIGABRT. The
 * `forRoot` registration in `AppModule` lives in a different container (each
 * application context is its own graph), so this is not a duplicate global
 * module.
 */
@Module({
  imports: [ThrottlerModule.forRoot(GLOBAL_THROTTLER_OPTIONS), AuthModule],
})
export class SeedModule {}
