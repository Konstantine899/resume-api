import { Controller, Get, Inject, Res } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';

import { DetailedHealthService } from '../application/detailed-health.service';

/**
 * Admin-only operator view. No `@Public`/`@Authenticated` marker: the global
 * default-deny `AdminAccessGuard` requires an admin access token (401 without
 * one, 403 for a non-admin role), and the handler answers 200 with the report.
 */
@ApiTags('health')
@Controller('health')
export class DetailedHealthController {
  // Explicit tokens: the test runner does not emit `design:paramtypes`.
  constructor(
    @Inject(DetailedHealthService) private readonly detailedHealth: DetailedHealthService,
  ) {}

  @Get('detailed')
  @ApiOperation({ summary: 'Detailed health report for operators (admin only)' })
  @ApiOkResponse({ description: 'Dependency statuses, cache stats, uptime and app info' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  @ApiForbiddenResponse({ description: 'Authenticated but not an admin' })
  async detailed(@Res() res: Response): Promise<void> {
    const report = await this.detailedHealth.execute();
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(report);
  }
}
