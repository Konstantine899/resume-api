import type { ThrottlerModuleOptions } from '@nestjs/throttler';

/**
 * Global rate-limit policy shared by the HTTP application and the seed CLI
 * context.
 *
 * `AuthController` registers `RegisterIpThrottleGuard`, which injects the
 * `THROTTLER:STORAGE` provider. Only `ThrottlerModule.forRoot(...)` creates
 * that provider, so every Nest application context that instantiates the auth
 * graph (the HTTP app via `AppModule` and `npm run seed:admin` via
 * `SeedModule`) must import the module with these exact options.
 */
export const GLOBAL_THROTTLER_OPTIONS: ThrottlerModuleOptions = {
  throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
};
