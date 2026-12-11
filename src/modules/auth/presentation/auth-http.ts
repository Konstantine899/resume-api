import { ConflictException, UnauthorizedException } from '@nestjs/common';

import {
  EmailAlreadyRegisteredError,
  InvalidCredentialsError,
  InvalidSessionError,
} from '../application/errors';
import type { TokenPair } from '../application/ports';

export const REFRESH_COOKIE_NAME = 'refresh_token';

/** Wire shape of login/refresh: the access token lives ONLY here (SPEC C1). */
export interface TokenPairResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export function toTokenPairResponse(pair: TokenPair): TokenPairResponse {
  return {
    accessToken: pair.accessToken,
    tokenType: 'Bearer',
    expiresIn: pair.expiresIn,
  };
}

/** Maps application errors to their generic HTTP shape (SPEC C2/C6/C7). */
export function mapAuthError(error: unknown): unknown {
  if (error instanceof InvalidCredentialsError) {
    return new UnauthorizedException({
      statusCode: 401,
      error: 'Unauthorized',
      tag: 'auth.invalid-credentials',
      message: 'Invalid credentials',
    });
  }
  if (error instanceof InvalidSessionError) {
    return new UnauthorizedException({
      statusCode: 401,
      error: 'Unauthorized',
      tag: 'auth.invalid-session',
      message: 'Invalid session',
    });
  }
  if (error instanceof EmailAlreadyRegisteredError) {
    return new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      message: 'Email already registered',
      tag: 'email-already-registered',
    });
  }
  return error;
}
