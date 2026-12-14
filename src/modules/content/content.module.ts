import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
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
  CONTENT_TRANSACTION_RUNNER,
  JOB_REPOSITORY,
  PROJECT_REPOSITORY,
  SITE_SETTINGS_REPOSITORY,
  SKILL_CATEGORY_REPOSITORY,
  TECHNOLOGY_REPOSITORY,
} from './content.tokens';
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
import { RolesGuard } from './presentation/roles.guard';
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
  imports: [PrismaModule, AuthModule],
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
    RolesGuard,
    PrismaAboutRepository,
    PrismaContactRepository,
    PrismaProjectRepository,
    PrismaSkillCategoryRepository,
    PrismaJobRepository,
    PrismaTechnologyRepository,
    PrismaSiteSettingsRepository,
  ],
  exports: [DryRunContentImporter, RolesGuard],
})
export class ContentModule {}
