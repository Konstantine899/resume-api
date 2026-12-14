import 'reflect-metadata';

import { NotFoundException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { describe, expect, it } from 'vitest';

import type { AuthConfig } from '../config/auth-config';
import { AuthController } from './auth.controller';
import { RegisterIpThrottleGuard } from './register-ip-throttle.guard';
import { RegistrationGateGuard } from './registration-gate.guard';

function configWith(registrationEnabled: boolean): AuthConfig {
  return {
    frontendOrigin: 'http://localhost:5173',
    cookiePath: '/auth',
    jwtSecret: 'test-secret-not-for-production-0123456789',
    registrationEnabled,
  };
}

function fakeContext(overrides: { method?: string; path?: string } = {}): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        headers: {},
        ip: '127.0.0.1',
        method: overrides.method ?? 'POST',
        path: overrides.path ?? '/auth/register',
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('RegistrationGateGuard', () => {
  it('throws a route-miss-shaped 404 for the path the client actually used', () => {
    const guard: CanActivate = new RegistrationGateGuard(configWith(false));

    let thrown: unknown;
    try {
      guard.canActivate(fakeContext());
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(NotFoundException);
    const exception = thrown as NotFoundException;
    expect(exception.getStatus()).toBe(404);

    const body = exception.getResponse();
    expect(body).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Cannot POST /auth/register',
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toMatch(/registration|ALLOW_/i);
  });

  it('echoes the request method and path instead of a hardcoded route', () => {
    const guard: CanActivate = new RegistrationGateGuard(configWith(false));

    let thrown: unknown;
    try {
      guard.canActivate(fakeContext({ method: 'post', path: '/AUTH/register' }));
    } catch (error) {
      thrown = error;
    }

    const body = (thrown as NotFoundException).getResponse() as { message: string };
    expect(body.message).toBe('Cannot POST /AUTH/register');
  });

  it('strips the query string from the `url` fallback', () => {
    const guard: CanActivate = new RegistrationGateGuard(configWith(false));
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'POST', url: '/auth/register?x=1' }),
      }),
    } as unknown as ExecutionContext;

    let thrown: unknown;
    try {
      guard.canActivate(context);
    } catch (error) {
      thrown = error;
    }

    const body = (thrown as NotFoundException).getResponse() as { message: string };
    expect(body.message).toBe('Cannot POST /auth/register');
  });

  it('allows the request through when registration is enabled', () => {
    const guard: CanActivate = new RegistrationGateGuard(configWith(true));

    expect(guard.canActivate(fakeContext())).toBe(true);
  });

  it('runs before the per-route IP throttle guard', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      AuthController.prototype.register,
    ) as unknown[];

    expect(guards).toEqual([RegistrationGateGuard, RegisterIpThrottleGuard]);
  });
});
