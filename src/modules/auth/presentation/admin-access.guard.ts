import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { CanActivate, ExecutionContext } from '@nestjs/common';

import { RolesGuard } from '../../content/presentation/roles.guard';
import { IS_AUTHENTICATED_KEY } from './authenticated.decorator';
import { AUTH_REQUIRED, JwtAuthGuard } from './jwt-auth.guard';
import { IS_PUBLIC_KEY } from './public.decorator';

/**
 * Global default-deny access guard. Public handlers bypass authentication
 * entirely; every other route must present a valid access token, and unless
 * explicitly marked `@Authenticated()` it must also carry the admin role.
 * It reuses `JwtAuthGuard` for token parsing and `RolesGuard` for the role
 * check so their behaviour stays identical to the route-level guards.
 */
@Injectable()
export class AdminAccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtAuthGuard) private readonly jwtAuthGuard: JwtAuthGuard,
    @Inject(RolesGuard) private readonly rolesGuard: RolesGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    // 401 for missing / expired / tampered tokens; populates req.user.
    // The JWT guard signals success by returning `true`; a thrown (or
    // rejected) 401 propagates unchanged. Any other result is treated as
    // "not authenticated" so a `false`/`undefined` (or future async) guard
    // cannot fall through to RolesGuard, which would turn a 401 into a 403.
    const authenticated = await this.jwtAuthGuard.canActivate(context);
    if (authenticated !== true) {
      throw new UnauthorizedException(AUTH_REQUIRED);
    }

    if (this.reflector.getAllAndOverride<boolean>(IS_AUTHENTICATED_KEY, targets)) {
      return true;
    }

    // 403 for non-admin roles on everything else.
    return this.rolesGuard.canActivate(context);
  }
}
