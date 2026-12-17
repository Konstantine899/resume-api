import { Module } from '@nestjs/common';

import { PrismaModule } from '../../prisma/prisma.module';
import { MediaModule } from '../media/media.module';
import { DetailedHealthService } from './application/detailed-health.service';
import { MetricsService } from './application/metrics.service';
import {
  CACHE_STORE,
  DATABASE_HEALTH_PROBE,
  METRICS_REGISTRY,
  PROCESS_METRICS,
  UPLOADS_HEALTH_PROBE,
} from './cache-sync.tokens';
import type { CacheStore } from './domain/ports';
import { InMemoryCacheStore } from './infrastructure/in-memory-cache.store';
import { InMemoryMetricsRegistry } from './infrastructure/in-memory-metrics.registry';
import { NodeProcessMetrics } from './infrastructure/node-process.metrics';
import { PrismaHealthProbe } from './infrastructure/prisma-health.probe';
import { UploadsHealthProbe } from './infrastructure/uploads-health.probe';
import { DetailedHealthController } from './presentation/detailed-health.controller';
import { MetricsController } from './presentation/metrics.controller';

const CACHE_TTL_MS = 30_000;
const CACHE_MAX_ENTRIES = 64;

/**
 * Composition root of cache-sync: the process-local cache, the metrics
 * registry, dependency health probes and the admin-only detailed/metering
 * endpoints. `MediaModule` is imported for `MEDIA_STORAGE` (the uploads probe).
 */
@Module({
  imports: [PrismaModule, MediaModule],
  controllers: [DetailedHealthController, MetricsController],
  providers: [
    {
      provide: CACHE_STORE,
      useFactory: (): CacheStore =>
        new InMemoryCacheStore({ ttlMs: CACHE_TTL_MS, maxEntries: CACHE_MAX_ENTRIES }),
    },
    { provide: METRICS_REGISTRY, useClass: InMemoryMetricsRegistry },
    { provide: PROCESS_METRICS, useClass: NodeProcessMetrics },
    { provide: DATABASE_HEALTH_PROBE, useClass: PrismaHealthProbe },
    { provide: UPLOADS_HEALTH_PROBE, useClass: UploadsHealthProbe },
    DetailedHealthService,
    MetricsService,
  ],
  exports: [CACHE_STORE, METRICS_REGISTRY],
})
export class CacheSyncModule {}
