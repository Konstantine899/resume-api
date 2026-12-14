import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';

import { AUTH_CONFIG, type AuthConfig } from '../auth.tokens';

/** The slice of the Express request the gate needs; keeps this file framework-thin. */
interface GateRequest {
  method?: string;
  path?: string;
  url?: string;
}

/**
 * Gate for POST /auth/register while ALLOW_REGISTRATION is off.
 *
 * The check lives in a guard rather than the controller body because Nest
 * resolves method-level guards in order, so this one runs BEFORE
 * `RegisterIpThrottleGuard` and before the handler validates the body. That is
 * what the disabled route actually guarantees:
 *
 * - the status is 404 and the message text uses Express/Nest's own wording,
 *   `Cannot <METHOD> <path>` for the path the client asked for;
 * - the body never names the flag, answers no `Set-Cookie`, and is never the
 *   400 body-schema rejection (the handler never runs);
 * - the per-route `RegisterIpThrottleGuard` does not run, so a disabled route
 *   consumes no per-route throttle bucket.
 *
 * Accepted residuals (documented in CONFIG.md):
 * - the global throttler still matches the route, so a client can observe 429
 *   after the global limit;
 * - the 404 message drops the query string, whereas Nest's own not-found
 *   handler echoes `originalUrl`: `POST /auth/register?x=1` answers
 *   `Cannot POST /auth/register`. That is deliberate — client-supplied query
 *   data is never reflected back.
 *
 * Apart from that, for a query-less request this 404 and a genuine route miss
 * (`POST /auth/register-nope`) are the same shape — same status, same
 * `Cannot <METHOD> <path>` message, same `application/problem+json` content
 * type, both rendered by `Rfc7807ExceptionFilter`.
 */
@Injectable()
export class RegistrationGateGuard implements CanActivate {
  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.config.registrationEnabled) {
      return true;
    }

    const request = context.switchToHttp().getRequest<GateRequest>();
    const method = typeof request.method === 'string' ? request.method.toUpperCase() : 'POST';
    // Query string deliberately dropped: unlike Nest's not-found handler, which
    // echoes `originalUrl`, client-supplied query data is never reflected back.
    const rawPath = request.path ?? request.url ?? '/auth/register';
    const path = rawPath.split('?', 1)[0] || '/auth/register';

    throw new NotFoundException({
      statusCode: 404,
      error: 'Not Found',
      message: `Cannot ${method} ${path}`,
    });
  }
}
