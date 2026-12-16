import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma/prisma.module';
import { UserAccountsService } from './application/user-accounts.service';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository';
import { UsersController } from './presentation/users.controller';
import { USER_REPOSITORY } from './users.tokens';

/**
 * Users context: owns the `User` aggregate (including the `admin` role) and
 * its storage. Exposes the application facade to auth and exactly one
 * self-service HTTP route, `PATCH /users/me/preferences` (SPEC users U3/U4/U6);
 * all account data routes stay in their own contexts.
 */
@Module({
  imports: [PrismaModule],
  controllers: [UsersController],
  providers: [UserAccountsService, { provide: USER_REPOSITORY, useClass: PrismaUserRepository }],
  exports: [UserAccountsService],
})
export class UsersModule {}
