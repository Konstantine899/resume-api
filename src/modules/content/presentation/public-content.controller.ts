import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { Public } from '../../auth/presentation/public.decorator';
import { CACHE_STORE } from '../../cache-sync/cache-sync.tokens';
import {
  PUBLIC_CONTENT_CACHE_KEYS,
  type PublicContentCacheKey,
} from '../../cache-sync/domain/cache-keys';
import type { CacheNamespace, CacheStore } from '../../cache-sync/domain/ports';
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
const CACHE_NAMESPACE: CacheNamespace = 'content';
const OK = 200;
const NO_CONTENT = 204;

/**
 * Cached response shape of an anonymous read. `body === null` is the `204`
 * sentinel for an unconfigured singleton; `lastModified` is the pre-formatted
 * `Last-Modified` header value or `null` when none applies.
 */
interface CachedPublicResponse {
  body: unknown | null;
  lastModified: string | null;
}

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

function cachedJson(body: unknown, updatedAt?: Date): CachedPublicResponse {
  return {
    body,
    lastModified: updatedAt === undefined ? null : updatedAt.toUTCString(),
  };
}

function cachedNoContent(): CachedPublicResponse {
  return { body: null, lastModified: null };
}

/** Writes a 204 with an empty body and no content type. */
function sendNoContent(res: Response): void {
  res.status(NO_CONTENT);
  res.end();
}

/**
 * Writes a cached (or freshly loaded) response. The handler owns the response
 * (`@Res()` without passthrough) so the `204` branch cannot be rewritten to
 * `200` by Nest's default status for `GET`.
 */
function sendCached(res: Response, cached: CachedPublicResponse): void {
  if (cached.body === null) {
    sendNoContent(res);
    return;
  }
  res.setHeader('Cache-Control', CACHE_CONTROL);
  if (cached.lastModified !== null) {
    res.setHeader('Last-Modified', cached.lastModified);
  }
  res.status(OK);
  res.json(cached.body);
}

/**
 * Unauthenticated read model for the portfolio frontend. Every handler is
 * individually `@Public()`; the class is deliberately not marked public so a
 * future handler cannot become anonymous by accident. Singletons that are not
 * configured answer `204` with an empty body; collections answer `200 []`.
 *
 * Responses are served from the process-local `CACHE_STORE` under fixed keys
 * (one per route, no request data) and a generation captured before the load,
 * so a write that invalidates mid-read can never re-populate stale content.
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
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
  ) {}

  @Public()
  @Get('about')
  @ApiOperation({ summary: 'Public about document' })
  @ApiOkResponse({ type: PublicAboutDto, description: 'About document (no timestamps)' })
  @ApiNoContentResponse({ description: 'About document not configured' })
  async about(@Res() res: Response): Promise<void> {
    await this.respond(res, PUBLIC_CONTENT_CACHE_KEYS.about, async () => {
      const result = await this.getAbout.execute();
      if (!result) {
        return cachedNoContent();
      }
      return cachedJson(mapAbout(result.toProps()), result.updatedAt);
    });
  }

  @Public()
  @Get('contact')
  @ApiOperation({ summary: 'Public contact document' })
  @ApiOkResponse({ type: PublicContactDto, description: 'Contact document (no timestamps)' })
  @ApiNoContentResponse({ description: 'Contact document not configured' })
  async contact(@Res() res: Response): Promise<void> {
    await this.respond(res, PUBLIC_CONTENT_CACHE_KEYS.contact, async () => {
      const result = await this.getContact.execute();
      if (!result) {
        return cachedNoContent();
      }
      return cachedJson(mapContact(result.toProps()), result.updatedAt);
    });
  }

  @Public()
  @Get('projects')
  @ApiOperation({ summary: 'Public project list' })
  @ApiOkResponse({ type: [PublicProjectDto], description: 'Projects (empty array when none)' })
  async projects(@Res() res: Response): Promise<void> {
    await this.respond(res, PUBLIC_CONTENT_CACHE_KEYS.projects, async () => {
      const items = await this.listProjects.execute();
      const props = items.map((item) => item.toProps());
      return cachedJson(mapProjects(props), maxUpdatedAt(props));
    });
  }

  @Public()
  @Get('skills')
  @ApiOperation({ summary: 'Public skill categories' })
  @ApiOkResponse({
    type: [PublicSkillCategoryDto],
    description: 'Skill categories (empty array when none)',
  })
  async skills(@Res() res: Response): Promise<void> {
    await this.respond(res, PUBLIC_CONTENT_CACHE_KEYS.skills, async () => {
      const items = await this.listSkillCategories.execute();
      const props = items.map((item) => item.toProps());
      return cachedJson(mapSkillCategories(props), maxUpdatedAt(props));
    });
  }

  @Public()
  @Get('jobs')
  @ApiOperation({ summary: 'Public job list' })
  @ApiOkResponse({ type: [PublicJobDto], description: 'Jobs (empty array when none)' })
  async jobs(@Res() res: Response): Promise<void> {
    await this.respond(res, PUBLIC_CONTENT_CACHE_KEYS.jobs, async () => {
      const items = await this.listJobs.execute();
      const props = items.map((item) => item.toProps());
      return cachedJson(mapJobs(props), maxUpdatedAt(props));
    });
  }

  @Public()
  @Get('technologies')
  @ApiOperation({ summary: 'Public technology list' })
  @ApiOkResponse({
    type: [PublicTechnologyDto],
    description: 'Technologies (empty array when none)',
  })
  async technologies(@Res() res: Response): Promise<void> {
    await this.respond(res, PUBLIC_CONTENT_CACHE_KEYS.technologies, async () => {
      const items = await this.listTechnologies.execute();
      const props = items.map((item) => item.toProps());
      return cachedJson(mapTechnologies(props), maxUpdatedAt(props));
    });
  }

  @Public()
  @Get('site-settings')
  @ApiOperation({ summary: 'Public site settings' })
  @ApiOkResponse({ type: PublicSiteSettingsDto, description: 'Site settings (no timestamps)' })
  @ApiNoContentResponse({ description: 'Site settings not configured' })
  async siteSettings(@Res() res: Response): Promise<void> {
    await this.respond(res, PUBLIC_CONTENT_CACHE_KEYS.siteSettings, async () => {
      const result = await this.getSiteSettings.execute();
      if (!result) {
        return cachedNoContent();
      }
      return cachedJson(mapSiteSettings(result.toProps()), result.updatedAt);
    });
  }

  /**
   * Cache-aside read: a hit skips the use case entirely; a miss loads, caches
   * under the generation captured before the load and then responds. A load
   * error propagates without caching anything.
   */
  private async respond(
    res: Response,
    key: PublicContentCacheKey,
    load: () => Promise<CachedPublicResponse>,
  ): Promise<void> {
    const generation = this.cache.generation(CACHE_NAMESPACE);
    const cached = this.cache.get<CachedPublicResponse>(CACHE_NAMESPACE, key);
    if (cached !== undefined) {
      sendCached(res, cached);
      return;
    }
    const fresh = await load();
    this.cache.set(CACHE_NAMESPACE, key, fresh, generation);
    sendCached(res, fresh);
  }
}
