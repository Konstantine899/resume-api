import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { AuthRequest } from '../../auth/presentation/jwt-auth.guard';
import type { UserAccountsService, UserProfile } from '../application/user-accounts.service';
import { UsersController } from './users.controller';

const PROFILE: UserProfile = {
  id: 'u-1',
  email: 'owner@test.local',
  role: 'admin',
  theme: 'dark',
  language: 'ru',
};

function controllerWith(updatePreferences: ReturnType<typeof vi.fn>): UsersController {
  return new UsersController({ updatePreferences } as unknown as UserAccountsService);
}

/** Minimal `AuthRequest`: only the claims the controller reads are present. */
function requestFor(sub?: string): AuthRequest {
  return { user: sub === undefined ? undefined : { sub } } as unknown as AuthRequest;
}

async function captureRejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the controller to reject');
}

describe('UsersController.updatePreferences (users SPEC U6)', () => {
  it('returns the profile and passes the token subject to the service', async () => {
    const updatePreferences = vi.fn().mockResolvedValue(PROFILE);
    const controller = controllerWith(updatePreferences);

    await expect(
      controller.updatePreferences({ theme: 'dark' }, requestFor('u-1')),
    ).resolves.toEqual(PROFILE);

    // The account id comes from the verified claims, never from the body.
    expect(updatePreferences).toHaveBeenCalledOnce();
    expect(updatePreferences).toHaveBeenCalledWith('u-1', { theme: 'dark' });
  });

  it('maps a missing account (null) to 401', async () => {
    const updatePreferences = vi.fn().mockResolvedValue(null);
    const controller = controllerWith(updatePreferences);

    const error = await captureRejection(
      controller.updatePreferences({ theme: 'dark' }, requestFor('ghost')),
    );

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getStatus()).toBe(401);
    expect(updatePreferences).toHaveBeenCalledOnce();
  });

  it('defensively answers 401 when the request carries no claims', async () => {
    const updatePreferences = vi.fn().mockResolvedValue(PROFILE);
    const controller = controllerWith(updatePreferences);

    const error = await captureRejection(controller.updatePreferences({}, requestFor()));

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getStatus()).toBe(401);
    expect(updatePreferences).not.toHaveBeenCalled();
  });

  it('rejects an unknown body key before touching the service', async () => {
    const updatePreferences = vi.fn().mockResolvedValue(PROFILE);
    const controller = controllerWith(updatePreferences);

    const error = await captureRejection(
      controller.updatePreferences({ sub: 'other-user' }, requestFor('u-1')),
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getStatus()).toBe(400);
    expect(updatePreferences).not.toHaveBeenCalled();
  });
});
