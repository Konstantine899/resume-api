import { Inject, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ThrottlerException, getStorageToken } from '@nestjs/throttler';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { Request } from 'express';

/** Registration is additionally capped per IP, independent of the login key. */
export const REGISTER_IP_LIMIT = 10;
export const REGISTER_IP_WINDOW_MS = 60_000;

/**
 * IP-only bucket for POST /auth/register (SPEC C12): 10 attempts/minute.
 * It reuses the global throttler storage but a dedicated key, so it adds a
 * bucket for this route only and does not cap unrelated routes.
 */
@Injectable()
export class RegisterIpThrottleGuard implements CanActivate {
  constructor(@Inject(getStorageToken()) private readonly storage: ThrottlerStorage) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const ip = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
    const record = await this.storage.increment(
      `register-ip:${ip}`,
      REGISTER_IP_WINDOW_MS,
      REGISTER_IP_LIMIT,
      REGISTER_IP_WINDOW_MS,
      'register-ip',
    );
    if (record.isBlocked) {
      throw new ThrottlerException();
    }
    return true;
  }
}
