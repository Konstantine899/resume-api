import { BadRequestException, Body, Controller, Get, Put, UseGuards } from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { RolesGuard } from '../../auth/presentation/roles.guard';
import { siteSettingsUpsertSchema } from './content.schemas';
import { GetSiteSettingsUseCase, UpsertSiteSettingsUseCase } from '../application/use-cases';
import type { SiteSettingsUpsertCommand } from '../application/commands';

const GUARDS = [JwtAuthGuard, RolesGuard];

/**
 * Site settings document. Both reads and writes are admin-only: the global
 * default-deny guard covers `GET`, and `PUT` additionally carries the
 * route-level guards.
 */
@Controller('site/settings')
export class SiteSettingsController {
  constructor(
    private readonly getSiteSettings: GetSiteSettingsUseCase,
    private readonly upsertSiteSettings: UpsertSiteSettingsUseCase,
  ) {}

  @Get()
  async get(): Promise<{ resumeUrl: string | null }> {
    const result = await this.getSiteSettings.execute();
    return { resumeUrl: result?.resumeUrl ?? null };
  }

  @Put()
  @UseGuards(...GUARDS)
  async update(@Body() body: unknown): Promise<{ resumeUrl: string | null }> {
    const parsed = siteSettingsUpsertSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        tag: 'site-settings.validation',
        message: parsed.error?.message ?? 'invalid body',
      });
    }
    const cmd: SiteSettingsUpsertCommand = parsed.data;
    const result = await this.upsertSiteSettings.execute(cmd);
    return { resumeUrl: result.resumeUrl ?? null };
  }
}
