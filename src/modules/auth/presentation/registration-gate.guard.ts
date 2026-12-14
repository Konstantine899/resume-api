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
 * Accepted residuals (both documented in CONFIG.md):
 * - the content type differs from a genuine Express route miss: this response
 *   goes through `Rfc7807ExceptionFilter` and is `application/problem+json`,
 *   whereas an unmatched path is answered by Express `finalhandler` as an HTML
 *   page. Status and message text match; the bytes do not. A JSON catch-all is
 *   deliberately out of scope;
 * - the global throttler still matches the route, so a client can observe 429
 *   after the global limit.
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
    // `pathname` semantics like Express `finalhandler`: never echo a query string.
    const rawPath = request.path ?? request.url ?? '/auth/register';
    const path = rawPath.split('?', 1)[0] || '/auth/register';

    throw new NotFoundException({
      statusCode: 404,
      error: 'Not Found',
      message: `Cannot ${method} ${path}`,
    });
  }
}
