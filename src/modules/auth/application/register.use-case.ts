import { Inject, Injectable } from '@nestjs/common';

import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from '../domain/constants';
import { DeviceId } from '../domain/device-id';
import { TokenFamily } from '../domain/token-family';
import type {
  AccessTokenIssuer,
  Clock,
  PasswordHasher,
  RefreshTokenCodec,
  SessionRepository,
} from '../domain/ports';
import { RefreshSession } from '../domain/refresh-session';
import { UserEmailConflictError } from '../../users/application/errors';
import { UserAccountsService } from '../../users/application/user-accounts.service';
import {
  ACCESS_TOKEN_ISSUER,
  CLOCK,
  PASSWORD_HASHER,
  SESSION_REPOSITORY,
  TOKEN_CODEC,
} from '../auth.tokens';
import { EmailAlreadyRegisteredError } from './errors';
import type { RegisterCommand, TokenPair, UserAccountsProvider } from './ports';

/**
 * POST /auth/register (SPEC C12).
 *
 * - hashes the password with the same argon2id profile as the seed path;
 * - creates a `role: user` account through the users facade;
 * - issues a brand-new refresh family with the same session/token mechanics
 *   as login (no device-family replacement: the account is new).
 */
@Injectable()
export class RegisterUseCase {
  constructor(
    @Inject(UserAccountsService) private readonly accounts: UserAccountsProvider,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(TOKEN_CODEC) private readonly tokens: RefreshTokenCodec,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(ACCESS_TOKEN_ISSUER) private readonly issuer: AccessTokenIssuer,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(command: RegisterCommand): Promise<TokenPair> {
    const now = this.clock.now();
    const passwordHash = await this.hasher.hash(command.password);

    let account: { userId: string; role: 'admin' | 'user' };
    try {
      account = await this.accounts.createRegisteredUser(command.email, passwordHash);
    } catch (error) {
      if (error instanceof UserEmailConflictError) {
        throw new EmailAlreadyRegisteredError('Email already registered');
      }
      throw error;
    }

    const deviceId = DeviceId.create(command.deviceId);
    const refreshToken = this.tokens.create();
    const session = RefreshSession.issue({
      familyId: TokenFamily.generate(),
      userId: account.userId,
      deviceId,
      tokenHash: this.tokens.hash(refreshToken),
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      createdAt: now,
    });
    await this.sessions.save(session);

    const accessToken = this.issuer.sign({ sub: account.userId, role: account.role });
    return { accessToken, refreshToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
  }
}
