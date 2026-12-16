import { Body, Controller, Inject, Patch, Req, UnauthorizedException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty, ApiResponse, ApiTags } from '@nestjs/swagger';

import { Authenticated } from '../../auth/presentation/authenticated.decorator';
import { AUTH_REQUIRED, type AuthRequest } from '../../auth/presentation/jwt-auth.guard';
import { UserAccountsService, type UserProfile } from '../application/user-accounts.service';
import { parsePreferencesOrThrow } from './users.schemas';

/**
 * Swagger-only response model of the self-service profile. Runtime validation
 * stays in zod (`users.schemas.ts`); this class exists so `/openapi.json`
 * describes the same five fields `GET /auth/me` returns.
 */
export class UserProfileDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ enum: ['admin', 'user'] })
  role!: UserProfile['role'];

  @ApiProperty({ enum: ['light', 'dark'] })
  theme!: UserProfile['theme'];

  @ApiProperty({ enum: ['en', 'ru'] })
  language!: UserProfile['language'];
}

/**
 * Users self-service surface (users SPEC U3/U6). Authentication is left to the
 * global default-deny `AdminAccessGuard`: `@Authenticated()` opts this handler
 * into "any valid role" without adding route-level `JwtAuthGuard` (which would
 * also need `AuthModule`, creating a module cycle).
 */
@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(@Inject(UserAccountsService) private readonly accounts: UserAccountsService) {}

  @Patch('me/preferences')
  @Authenticated()
  @ApiOperation({
    summary: "Update the caller's UI preferences (any authenticated role)",
    description:
      'Partial update: only the provided fields change. `{}` is a 200 no-op. ' +
      'Returns the same five-field profile as GET /auth/me.',
  })
  @ApiOkResponse({
    type: UserProfileDto,
    description: 'Full profile: id, email, role, theme, language',
  })
  @ApiResponse({
    status: 400,
    description: 'Unknown key or invalid value (RFC 7807, urn:resume-api:users.validation)',
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, expired or invalid access token (or the account no longer exists)',
  })
  async updatePreferences(@Body() body: unknown, @Req() req: AuthRequest): Promise<UserProfile> {
    if (!req.user) {
      // Defensive: AdminAccessGuard always attaches claims before this runs.
      throw new UnauthorizedException(AUTH_REQUIRED);
    }
    const parsed = parsePreferencesOrThrow(body);
    const profile = await this.accounts.updatePreferences(req.user.sub, parsed);
    if (!profile) {
      // A valid token whose account was deleted: force re-login (SPEC C16).
      throw new UnauthorizedException(AUTH_REQUIRED);
    }
    return profile;
  }
}
