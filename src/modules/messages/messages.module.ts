import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../content/presentation/roles.guard';
import {
  ListContactMessagesUseCase,
  SubmitContactMessageUseCase,
  UpdateContactMessageStatusUseCase,
} from './application/use-cases';
import { PrismaContactMessageRepository } from './infrastructure/prisma-contact-message.repository';
import { CONTACT_MESSAGE_REPOSITORY } from './messages.tokens';
import { MessagesController } from './presentation/messages.controller';
import { PublicMessagesController } from './presentation/public-messages.controller';

/**
 * Composition root of the messages context: the repository port is bound to
 * its Prisma adapter here. `PrismaModule` is global; `AuthModule` supplies
 * `JwtAuthGuard`, while `RolesGuard` is provided locally (as `MediaModule` does).
 */
@Module({
  imports: [AuthModule],
  controllers: [PublicMessagesController, MessagesController],
  providers: [
    { provide: CONTACT_MESSAGE_REPOSITORY, useClass: PrismaContactMessageRepository },
    SubmitContactMessageUseCase,
    ListContactMessagesUseCase,
    UpdateContactMessageStatusUseCase,
    RolesGuard,
  ],
})
export class MessagesModule {}
