import { Controller, Get, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { Public } from '../../auth/presentation/public.decorator';
import {
  GetAboutUseCase,
  GetContactUseCase,
  GetSiteSettingsUseCase,
  ListJobsUseCase,
  ListProjectsUseCase,
  ListSkillCategoriesUseCase,
  ListTechnologiesUseCase,
} from '../application/use-cases';
import {
  PublicAboutDto,
  PublicContactDto,
  PublicJobDto,
  PublicProjectDto,
  PublicSiteSettingsDto,
  PublicSkillCategoryDto,
  PublicTechnologyDto,
} from './public-content.dto';
import {
  mapAbout,
  mapContact,
  mapJobs,
  mapProjects,
  mapSiteSettings,
  mapSkillCategories,
  mapTechnologies,
} from './public-content.mapper';

const CACHE_CONTROL = 'public, max-age=0, must-revalidate';
const OK = 200;
const NO_CONTENT = 204;

function maxUpdatedAt(items: { updatedAt: Date }[]): Date | undefined {
  if (items.length === 0) {
    return undefined;
  }
  let max = items[0].updatedAt;
  for (const item of items) {
    if (item.updatedAt.getTime() > max.getTime()) {
      max = item.updatedAt;
    }
  }
  return max;
}

/**
 * Writes a 200 JSON response with the public cache headers. The handler owns
 * the response (`@Res()` without passthrough) so the 204 branch cannot be
 * rewritten to 200 by Nest's default status for `GET`.
 */
function sendJson(res: Response, body: unknown, updatedAt?: Date): void {
  res.setHeader('Cache-Control', CACHE_CONTROL);
  if (updatedAt !== undefined) {
    res.setHeader('Last-Modified', updatedAt.toUTCString());
  }
  res.status(OK);
  res.json(body);
}

/** Writes a 204 with an empty body and no content type. */
function sendNoContent(res: Response): void {
  res.status(NO_CONTENT);
  res.end();
}

/**
 * Unauthenticated read model for the portfolio frontend. Every handler is
 * individually `@Public()`; the class is deliberately not marked public so a
 * future handler cannot become anonymous by accident. Singletons that are not
 * configured answer `204` with an empty body; collections answer `200 []`.
 */
@ApiTags('public')
@Controller('public')
export class PublicContentController {
  constructor(
    private readonly getAbout: GetAboutUseCase,
    private readonly getContact: GetContactUseCase,
    private readonly listProjects: ListProjectsUseCase,
    private readonly listSkillCategories: ListSkillCategoriesUseCase,
    private readonly listJobs: ListJobsUseCase,
    private readonly listTechnologies: ListTechnologiesUseCase,
    private readonly getSiteSettings: GetSiteSettingsUseCase,
  ) {}

  @Public()
  @Get('about')
  @ApiOperation({ summary: 'Public about document' })
  @ApiOkResponse({ type: PublicAboutDto, description: 'About document (no timestamps)' })
  @ApiNoContentResponse({ description: 'About document not configured' })
  async about(@Res() res: Response): Promise<void> {
    const result = await this.getAbout.execute();
    if (!result) {
      sendNoContent(res);
      return;
    }
    sendJson(res, mapAbout(result.toProps()), result.updatedAt);
  }

  @Public()
  @Get('contact')
  @ApiOperation({ summary: 'Public contact document' })
  @ApiOkResponse({ type: PublicContactDto, description: 'Contact document (no timestamps)' })
  @ApiNoContentResponse({ description: 'Contact document not configured' })
  async contact(@Res() res: Response): Promise<void> {
    const result = await this.getContact.execute();
    if (!result) {
      sendNoContent(res);
      return;
    }
    sendJson(res, mapContact(result.toProps()), result.updatedAt);
  }

  @Public()
  @Get('projects')
  @ApiOperation({ summary: 'Public project list' })
  @ApiOkResponse({ type: [PublicProjectDto], description: 'Projects (empty array when none)' })
  async projects(@Res() res: Response): Promise<void> {
    const items = await this.listProjects.execute();
    const props = items.map((item) => item.toProps());
    sendJson(res, mapProjects(props), maxUpdatedAt(props));
  }

  @Public()
  @Get('skills')
  @ApiOperation({ summary: 'Public skill categories' })
  @ApiOkResponse({
    type: [PublicSkillCategoryDto],
    description: 'Skill categories (empty array when none)',
  })
  async skills(@Res() res: Response): Promise<void> {
    const items = await this.listSkillCategories.execute();
    const props = items.map((item) => item.toProps());
    sendJson(res, mapSkillCategories(props), maxUpdatedAt(props));
  }

  @Public()
  @Get('jobs')
  @ApiOperation({ summary: 'Public job list' })
  @ApiOkResponse({ type: [PublicJobDto], description: 'Jobs (empty array when none)' })
  async jobs(@Res() res: Response): Promise<void> {
    const items = await this.listJobs.execute();
    const props = items.map((item) => item.toProps());
    sendJson(res, mapJobs(props), maxUpdatedAt(props));
  }

  @Public()
  @Get('technologies')
  @ApiOperation({ summary: 'Public technology list' })
  @ApiOkResponse({
    type: [PublicTechnologyDto],
    description: 'Technologies (empty array when none)',
  })
  async technologies(@Res() res: Response): Promise<void> {
    const items = await this.listTechnologies.execute();
    const props = items.map((item) => item.toProps());
    sendJson(res, mapTechnologies(props), maxUpdatedAt(props));
  }

  @Public()
  @Get('site-settings')
  @ApiOperation({ summary: 'Public site settings' })
  @ApiOkResponse({ type: PublicSiteSettingsDto, description: 'Site settings (no timestamps)' })
  @ApiNoContentResponse({ description: 'Site settings not configured' })
  async siteSettings(@Res() res: Response): Promise<void> {
    const result = await this.getSiteSettings.execute();
    if (!result) {
      sendNoContent(res);
      return;
    }
    sendJson(res, mapSiteSettings(result.toProps()), result.updatedAt);
  }
}
