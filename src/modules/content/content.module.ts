import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { CACHE_STORE } from '../cache-sync/cache-sync.tokens';
import { CacheSyncModule } from '../cache-sync/cache-sync.module';
import type { CacheStore } from '../cache-sync/domain/ports';
import {
  PrismaAboutRepository,
  PrismaContactRepository,
  PrismaJobRepository,
  PrismaProjectRepository,
  PrismaSkillCategoryRepository,
  PrismaTechnologyRepository,
  PrismaSiteSettingsRepository,
} from './infrastructure/prisma-content.repository';
import {
  ABOUT_REPOSITORY,
  CONTACT_REPOSITORY,
  CONTENT_CACHE_INVALIDATOR,
  CONTENT_TRANSACTION_RUNNER,
  JOB_REPOSITORY,
  PROJECT_REPOSITORY,
  SITE_SETTINGS_REPOSITORY,
  SKILL_CATEGORY_REPOSITORY,
  TECHNOLOGY_REPOSITORY,
} from './content.tokens';
import type { ContentCacheInvalidator } from './application/ports';
import { PrismaTransactionRunner } from './infrastructure/prisma-transaction.runner';
import { ContentPrismaClient } from './infrastructure/content-prisma-client';
import {
  CreateJobUseCase,
  CreateProjectUseCase,
  DeleteJobUseCase,
  DeleteProjectUseCase,
  DeleteSkillCategoryUseCase,
  DeleteTechnologyUseCase,
  DryRunContentImporter,
  GetAboutUseCase,
  GetContactUseCase,
  GetSiteSettingsUseCase,
  GetJobUseCase,
  GetProjectUseCase,
  ListJobsUseCase,
  ListProjectsUseCase,
  ListSkillCategoriesUseCase,
  ListTechnologiesUseCase,
  UpdateJobUseCase,
  UpdateProjectUseCase,
  UpsertAboutUseCase,
  UpsertContactUseCase,
  UpsertSiteSettingsUseCase,
  UpsertSkillCategoryUseCase,
  UpsertTechnologyUseCase,
} from './application/use-cases';
import {
  AboutController,
  ContactController,
  JobController,
  ProjectController,
  SkillController,
  TechnologyController,
} from './presentation/content.controller';
import { ContentImportController } from './presentation/import.controller';
import { PublicContentController } from './presentation/public-content.controller';
import { SiteSettingsController } from './presentation/site-settings.controller';

@Module({
  imports: [PrismaModule, AuthModule, CacheSyncModule],
  controllers: [
    AboutController,
    ContactController,
    ProjectController,
    SkillController,
    JobController,
    TechnologyController,
    ContentImportController,
    SiteSettingsController,
    PublicContentController,
  ],
  providers: [
    { provide: ABOUT_REPOSITORY, useClass: PrismaAboutRepository },
    { provide: CONTACT_REPOSITORY, useClass: PrismaContactRepository },
    { provide: PROJECT_REPOSITORY, useClass: PrismaProjectRepository },
    { provide: SKILL_CATEGORY_REPOSITORY, useClass: PrismaSkillCategoryRepository },
    { provide: JOB_REPOSITORY, useClass: PrismaJobRepository },
    { provide: TECHNOLOGY_REPOSITORY, useClass: PrismaTechnologyRepository },
    { provide: SITE_SETTINGS_REPOSITORY, useClass: PrismaSiteSettingsRepository },
    { provide: CONTENT_TRANSACTION_RUNNER, useClass: PrismaTransactionRunner },
    {
      // Cache-sync owns the store; content only asks for a namespace flush.
      provide: CONTENT_CACHE_INVALIDATOR,
      useFactory: (store: CacheStore): ContentCacheInvalidator => ({
        invalidateContent: () => store.invalidate('content'),
      }),
      inject: [CACHE_STORE],
    },
    ContentPrismaClient,
    GetAboutUseCase,
    UpsertAboutUseCase,
    UpsertSiteSettingsUseCase,
    GetContactUseCase,
    UpsertContactUseCase,
    ListProjectsUseCase,
    GetProjectUseCase,
    CreateProjectUseCase,
    UpdateProjectUseCase,
    DeleteProjectUseCase,
    ListSkillCategoriesUseCase,
    UpsertSkillCategoryUseCase,
    DeleteSkillCategoryUseCase,
    ListJobsUseCase,
    GetJobUseCase,
    GetSiteSettingsUseCase,
    CreateJobUseCase,
    UpdateJobUseCase,
    DeleteJobUseCase,
    ListTechnologiesUseCase,
    UpsertTechnologyUseCase,
    DeleteTechnologyUseCase,
    DryRunContentImporter,
    PrismaAboutRepository,
    PrismaContactRepository,
    PrismaProjectRepository,
    PrismaSkillCategoryRepository,
    PrismaJobRepository,
    PrismaTechnologyRepository,
    PrismaSiteSettingsRepository,
  ],
  exports: [DryRunContentImporter],
})
export class ContentModule {}
