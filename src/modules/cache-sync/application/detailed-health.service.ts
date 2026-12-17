import { Inject, Injectable } from '@nestjs/common';

import {
  CACHE_STORE,
  DATABASE_HEALTH_PROBE,
  METRICS_REGISTRY,
  PROCESS_METRICS,
  UPLOADS_HEALTH_PROBE,
} from '../cache-sync.tokens';
import type {
  CacheStore,
  DetailedHealthReport,
  HealthProbe,
  MetricsRegistry,
  ProbeResult,
  ProcessMetrics,
} from '../domain/ports';

/**
 * Keep in sync with `package.json` → `version` (mirrors `src/swagger.ts`; the
 * project has no `resolveJsonModule`, so the value is duplicated, not imported).
 */
export const APP_VERSION = '0.1.0';
export const APP_NAME = 'resume-api';

const HEALTH_CHECK_DURATION_NAME = 'resume_api_health_check_duration_seconds';
const HEALTH_CHECK_DURATION_HELP =
  'Duration of a dependency health probe in seconds, labelled by check';

type HealthCheckName = 'database' | 'uploads';

/**
 * Runs both dependency probes in parallel and composes the operator report.
 * The report carries only statuses and scalars: never paths, environment,
 * connection strings or exception text.
 */
@Injectable()
export class DetailedHealthService {
  constructor(
    @Inject(DATABASE_HEALTH_PROBE) private readonly databaseProbe: HealthProbe,
    @Inject(UPLOADS_HEALTH_PROBE) private readonly uploadsProbe: HealthProbe,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    @Inject(METRICS_REGISTRY) private readonly registry: MetricsRegistry,
    @Inject(PROCESS_METRICS) private readonly processMetrics: ProcessMetrics,
  ) {}

  async execute(): Promise<DetailedHealthReport> {
    const [database, uploads] = await Promise.all([
      this.measure('database', this.databaseProbe),
      this.measure('uploads', this.uploadsProbe),
    ]);

    const status = database.status === 'up' && uploads.status === 'up' ? 'ok' : 'error';
    return {
      status,
      checks: {
        database: database.status,
        uploads: uploads.status,
      },
      cache: this.cache.stats('content'),
      uptimeSeconds: this.processMetrics.uptimeSeconds(),
      app: {
        name: APP_NAME,
        version: APP_VERSION,
      },
    };
  }

  /**
   * A probe adapter is expected to catch its own errors, but a probe that
   * throws must still degrade to `down` — and its error text must never reach
   * the report or escape as an unhandled exception.
   */
  private async measure(check: HealthCheckName, probe: HealthProbe): Promise<ProbeResult> {
    const startedAt = Date.now();
    let result: ProbeResult;
    try {
      result = await probe.check();
    } catch {
      result = { status: 'down', durationMs: Date.now() - startedAt };
    }
    this.registry.observeHistogram(
      HEALTH_CHECK_DURATION_NAME,
      HEALTH_CHECK_DURATION_HELP,
      result.durationMs / 1_000,
      { check },
    );
    return result;
  }
}
