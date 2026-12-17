import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, Reflector } from '@nestjs/core';
import {
  ThrottlerGuard,
  ThrottlerModule,
  getOptionsToken,
  getStorageToken,
} from '@nestjs/throttler';
import type { ThrottlerModuleOptions, ThrottlerStorage } from '@nestjs/throttler';

import { GLOBAL_THROTTLER_OPTIONS } from './config/throttler';
import { HealthModule } from './health/health.module';
import { Rfc7807ExceptionFilter } from './rfc7807-exception.filter';
import { AdminAccessGuard } from './modules/auth/presentation/admin-access.guard';
import { AuthModule } from './modules/auth/auth.module';
import { ContentModule } from './modules/content/content.module';
import { AssetsModule } from './modules/assets/assets.module';
import { CacheSyncModule } from './modules/cache-sync/cache-sync.module';
import { MediaModule } from './modules/media/media.module';
import { MessagesModule } from './modules/messages/messages.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ThrottlerModule.forRoot(GLOBAL_THROTTLER_OPTIONS),
    PrismaModule,
    AuthModule,
    AssetsModule,
    ContentModule,
    MediaModule,
    MessagesModule,
    HealthModule,
    CacheSyncModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: Rfc7807ExceptionFilter },
    {
      provide: APP_GUARD,
      useFactory: (
        options: ThrottlerModuleOptions,
        storage: ThrottlerStorage,
        reflector: Reflector,
      ) => new ThrottlerGuard(options, storage, reflector),
      inject: [getOptionsToken(), getStorageToken(), Reflector],
    },
    // Default-deny access guard: runs after throttling, so public routes are
    // still rate-limited before any authentication work happens.
    { provide: APP_GUARD, useClass: AdminAccessGuard },
  ],
})
export class AppModule {}
