import 'reflect-metadata';

import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import { RolesGuard } from '../../content/presentation/roles.guard';
import { AdminAccessGuard } from './admin-access.guard';
import { Authenticated, IS_AUTHENTICATED_KEY } from './authenticated.decorator';
import type { AccessTokenIssuer } from '../domain/ports';
import type { AccessTokenClaims } from '../domain/token-claims';
import { AUTH_REQUIRED, JwtAuthGuard } from './jwt-auth.guard';
import { IS_PUBLIC_KEY, Public } from './public.decorator';

/*
 * Real metadata carriers. The guard is fed a real `Reflector`, so metadata is
 * read exactly as Nest reads it at runtime (handler first, then class) —
 * stubbing `getAllAndOverride` would hide the handler-vs-class precedence.
 */
@Authenticated()
class AuthenticatedController {
  plain(): void {}

  @Public() publicHandler(): void {}
}

@Public()
class PublicController {
  plain(): void {}
}

/** Class is `@Public()`, but this one handler opts out via raw metadata. */
@Public()
class HandlerPrecedenceController {
  notPublicHandler(): void {}
}
Reflect.defineMetadata(
  IS_PUBLIC_KEY,
  false,
  HandlerPrecedenceController.prototype.notPublicHandler,
);

class HandlerAuthenticatedController {
  @Authenticated() handler(): void {}
}

/** Class opts in via `@Authenticated()`, this handler opts out via raw metadata. */
@Authenticated()
class HandlerAuthenticatedOptOutController {
  notAuthenticatedHandler(): void {}
}
Reflect.defineMetadata(
  IS_AUTHENTICATED_KEY,
  false,
  HandlerAuthenticatedOptOutController.prototype.notAuthenticatedHandler,
);

class PlainController {
  plain(): void {}
}

interface GuardStub {
  canActivate: ReturnType<typeof vi.fn>;
}

function contextFor(handler: () => void, controller: new () => unknown): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({}) }),
  } as unknown as ExecutionContext;
}

/** Context whose request carries an `Authorization` header (for `JwtAuthGuard`). */
function bearerContextFor(authorization: string): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers: { authorization } }) }),
  } as unknown as ExecutionContext;
}

function guardWith(jwt: GuardStub, roles: GuardStub = { canActivate: vi.fn() }): AdminAccessGuard {
  return new AdminAccessGuard(
    new Reflector(),
    jwt as unknown as JwtAuthGuard,
    roles as unknown as RolesGuard,
  );
}

async function captureRejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the guard to reject');
}

describe('AdminAccessGuard (default-deny)', () => {
  it('lets a handler-level @Public() on an @Authenticated() controller run without auth', async () => {
    const jwt = { canActivate: vi.fn() };
    const roles = { canActivate: vi.fn() };
    const guard = guardWith(jwt, roles);

    const context = contextFor(
      AuthenticatedController.prototype.publicHandler,
      AuthenticatedController,
    );

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(jwt.canActivate).not.toHaveBeenCalled();
    expect(roles.canActivate).not.toHaveBeenCalled();
  });

  it('honours a class-level @Public() controller', async () => {
    const jwt = { canActivate: vi.fn() };
    const guard = guardWith(jwt);

    await expect(
      guard.canActivate(contextFor(PublicController.prototype.plain, PublicController)),
    ).resolves.toBe(true);
    expect(jwt.canActivate).not.toHaveBeenCalled();
  });

  it('lets handler metadata override class metadata (class public, handler not)', async () => {
    const jwt = { canActivate: vi.fn(() => true) };
    const roles = {
      canActivate: vi.fn(() => {
        throw new ForbiddenException({ error: 'Forbidden' });
      }),
    };
    const guard = guardWith(jwt, roles);

    const context = contextFor(
      HandlerPrecedenceController.prototype.notPublicHandler,
      HandlerPrecedenceController,
    );

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
    expect(jwt.canActivate).toHaveBeenCalledOnce();
    expect(roles.canActivate).toHaveBeenCalledOnce();
  });

  it('requires a token on handlers without metadata (default deny)', async () => {
    const jwt = {
      canActivate: vi.fn(() => {
        throw new UnauthorizedException(AUTH_REQUIRED);
      }),
    };
    const roles = { canActivate: vi.fn() };
    const guard = guardWith(jwt, roles);

    await expect(
      guard.canActivate(contextFor(PlainController.prototype.plain, PlainController)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(roles.canActivate).not.toHaveBeenCalled();
  });

  it('propagates the 401 thrown by the JWT guard unchanged', async () => {
    const jwt = {
      canActivate: vi.fn(() => {
        throw new UnauthorizedException(AUTH_REQUIRED);
      }),
    };
    const roles = { canActivate: vi.fn() };
    const guard = guardWith(jwt, roles);

    const error = await captureRejection(
      guard.canActivate(contextFor(PlainController.prototype.plain, PlainController)),
    );

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual(AUTH_REQUIRED);
    expect(roles.canActivate).not.toHaveBeenCalled();
  });

  it('turns a JWT guard returning false into a 401, not a 403 or an allow', async () => {
    const jwt = { canActivate: vi.fn(() => false) };
    const roles = { canActivate: vi.fn() };
    const guard = guardWith(jwt, roles);

    const error = await captureRejection(
      guard.canActivate(contextFor(PlainController.prototype.plain, PlainController)),
    );

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual(AUTH_REQUIRED);
    expect(jwt.canActivate).toHaveBeenCalledOnce();
    expect(roles.canActivate).not.toHaveBeenCalled();
  });

  it('turns a JWT guard resolving to false into a 401', async () => {
    const jwt = { canActivate: vi.fn(() => Promise.resolve(false)) };
    const roles = { canActivate: vi.fn() };
    const guard = guardWith(jwt, roles);

    const error = await captureRejection(
      guard.canActivate(contextFor(PlainController.prototype.plain, PlainController)),
    );

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual(AUTH_REQUIRED);
    expect(jwt.canActivate).toHaveBeenCalledOnce();
    expect(roles.canActivate).not.toHaveBeenCalled();
  });

  it('propagates a rejected JWT guard promise as its 401 instead of falling through', async () => {
    const jwt = {
      canActivate: vi.fn(() => Promise.reject(new UnauthorizedException(AUTH_REQUIRED))),
    };
    const roles = { canActivate: vi.fn() };
    const guard = guardWith(jwt, roles);

    const error = await captureRejection(
      guard.canActivate(contextFor(PlainController.prototype.plain, PlainController)),
    );

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual(AUTH_REQUIRED);
    expect(roles.canActivate).not.toHaveBeenCalled();
  });

  it('honours class-level @Authenticated() for any valid role', async () => {
    const jwt = { canActivate: vi.fn(() => true) };
    const roles = { canActivate: vi.fn() };
    const guard = guardWith(jwt, roles);

    await expect(
      guard.canActivate(
        contextFor(AuthenticatedController.prototype.plain, AuthenticatedController),
      ),
    ).resolves.toBe(true);
    expect(jwt.canActivate).toHaveBeenCalledOnce();
    expect(roles.canActivate).not.toHaveBeenCalled();
  });

  it('honours handler-level @Authenticated() for any valid role', async () => {
    const jwt = { canActivate: vi.fn(() => true) };
    const roles = { canActivate: vi.fn() };
    const guard = guardWith(jwt, roles);

    const context = contextFor(
      HandlerAuthenticatedController.prototype.handler,
      HandlerAuthenticatedController,
    );

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(jwt.canActivate).toHaveBeenCalledOnce();
    expect(roles.canActivate).not.toHaveBeenCalled();
  });

  it('lets handler-level @Authenticated() opt-out override class-level opt-in', async () => {
    const jwt = { canActivate: vi.fn(() => true) };
    const roles = {
      canActivate: vi.fn(() => {
        throw new ForbiddenException({ error: 'Forbidden' });
      }),
    };
    const guard = guardWith(jwt, roles);

    const context = contextFor(
      HandlerAuthenticatedOptOutController.prototype.notAuthenticatedHandler,
      HandlerAuthenticatedOptOutController,
    );

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(ForbiddenException);
    expect(jwt.canActivate).toHaveBeenCalledOnce();
    expect(roles.canActivate).toHaveBeenCalledOnce();
  });

  it('rejects an authenticated non-admin token with the 403 from RolesGuard', async () => {
    const jwt = { canActivate: vi.fn(() => true) };
    const roles = {
      canActivate: vi.fn(() => {
        throw new ForbiddenException({ error: 'Forbidden' });
      }),
    };
    const guard = guardWith(jwt, roles);

    await expect(
      guard.canActivate(contextFor(PlainController.prototype.plain, PlainController)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(jwt.canActivate).toHaveBeenCalledOnce();
    expect(roles.canActivate).toHaveBeenCalledOnce();
  });

  it('allows an admin token through', async () => {
    const jwt = { canActivate: vi.fn(() => true) };
    const roles = { canActivate: vi.fn(() => true) };
    const guard = guardWith(jwt, roles);

    await expect(
      guard.canActivate(contextFor(PlainController.prototype.plain, PlainController)),
    ).resolves.toBe(true);
  });
});

describe('JwtAuthGuard token type check', () => {
  it('rejects a token whose `typ` is not `access` with the generic 401', () => {
    const claims = {
      sub: 'user-1',
      role: 'user',
      typ: 'refresh',
    } as unknown as AccessTokenClaims;
    const issuer = { verify: vi.fn(() => claims) } as unknown as AccessTokenIssuer;
    const guard = new JwtAuthGuard(issuer);

    const error = (() => {
      try {
        guard.canActivate(bearerContextFor('Bearer some.jwt.token'));
      } catch (thrown) {
        return thrown;
      }
      throw new Error('expected the guard to throw');
    })();

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toEqual(AUTH_REQUIRED);
  });
});
