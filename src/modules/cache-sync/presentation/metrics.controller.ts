import { Controller, Get, Inject, Res } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';

import { MetricsService } from '../application/metrics.service';
import { PROMETHEUS_CONTENT_TYPE } from '../domain/prometheus-format';

/**
 * Prometheus scrape endpoint, admin-only like `/health/detailed`: no
 * `@Public`/`@Authenticated` marker, so the global default-deny guard applies.
 */
@ApiTags('metrics')
@Controller('metrics')
export class MetricsController {
  // Explicit tokens: the test runner does not emit `design:paramtypes`.
  constructor(@Inject(MetricsService) private readonly metrics: MetricsService) {}

  @Get()
  @ApiOperation({ summary: 'Prometheus text exposition of runtime metrics (admin only)' })
  @ApiOkResponse({ description: 'Prometheus text format 0.0.4' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  @ApiForbiddenResponse({ description: 'Authenticated but not an admin' })
  render(@Res() res: Response): void {
    const body = this.metrics.render();
    res.setHeader('Content-Type', PROMETHEUS_CONTENT_TYPE);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(body);
  }
}
