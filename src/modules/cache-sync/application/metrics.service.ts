import { Inject, Injectable } from '@nestjs/common';

import { CACHE_STORE, METRICS_REGISTRY, PROCESS_METRICS } from '../cache-sync.tokens';
import type { CacheStore, MetricSnapshot, MetricsRegistry, ProcessMetrics } from '../domain/ports';
import { formatPrometheusMetrics } from '../domain/prometheus-format';
import { APP_NAME, APP_VERSION } from './detailed-health.service';

const CACHE_NAMESPACE_LABELS = { namespace: 'content' } as const;

const HELP = {
  cacheEntries: 'Current number of cached entries in the namespace',
  cacheMaxEntries: 'Maximum number of entries the cache retains before eviction',
  cacheTtlSeconds: 'Time-to-live of a cache entry in seconds',
  cacheHits: 'Cache lookups that returned a live entry',
  cacheMisses: 'Cache lookups that found no live entry',
  cacheSets: 'Cache writes accepted under the current generation',
  cacheEvictions: 'Cache entries evicted because the cache was full',
  cacheExpirations: 'Cache entries dropped because their TTL had elapsed',
  cacheInvalidations: 'Cache namespace invalidations performed',
  processUptime: 'Process uptime in seconds',
  processMemory: 'Resident set size of the process in bytes',
  buildInfo: 'Build information; always 1 and carries name and version labels',
} as const;

/**
 * Renders the Prometheus scrape body: cache gauges/counters derived from the
 * current store state, process gauges, build info and every registry metric.
 * The cache and process series are computed per scrape rather than copied into
 * the registry, so a scrape has no side effects.
 */
@Injectable()
export class MetricsService {
  constructor(
    @Inject(METRICS_REGISTRY) private readonly registry: MetricsRegistry,
    @Inject(CACHE_STORE) private readonly cache: CacheStore,
    @Inject(PROCESS_METRICS) private readonly processMetrics: ProcessMetrics,
  ) {}

  render(): string {
    const stats = this.cache.stats('content');
    const gaugesAndCounters: MetricSnapshot[] = [
      {
        name: 'resume_api_cache_entries',
        help: HELP.cacheEntries,
        kind: 'gauge',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.entries,
      },
      {
        name: 'resume_api_cache_max_entries',
        help: HELP.cacheMaxEntries,
        kind: 'gauge',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.maxEntries,
      },
      {
        name: 'resume_api_cache_ttl_seconds',
        help: HELP.cacheTtlSeconds,
        kind: 'gauge',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.ttlMs / 1_000,
      },
      {
        name: 'resume_api_cache_hits_total',
        help: HELP.cacheHits,
        kind: 'counter',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.hits,
      },
      {
        name: 'resume_api_cache_misses_total',
        help: HELP.cacheMisses,
        kind: 'counter',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.misses,
      },
      {
        name: 'resume_api_cache_sets_total',
        help: HELP.cacheSets,
        kind: 'counter',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.sets,
      },
      {
        name: 'resume_api_cache_evictions_total',
        help: HELP.cacheEvictions,
        kind: 'counter',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.evictions,
      },
      {
        name: 'resume_api_cache_expirations_total',
        help: HELP.cacheExpirations,
        kind: 'counter',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.expirations,
      },
      {
        name: 'resume_api_cache_invalidations_total',
        help: HELP.cacheInvalidations,
        kind: 'counter',
        labels: CACHE_NAMESPACE_LABELS,
        value: stats.invalidations,
      },
      {
        name: 'resume_api_process_uptime_seconds',
        help: HELP.processUptime,
        kind: 'gauge',
        labels: {},
        value: this.processMetrics.uptimeSeconds(),
      },
      {
        name: 'resume_api_process_resident_memory_bytes',
        help: HELP.processMemory,
        kind: 'gauge',
        labels: {},
        value: this.processMetrics.residentMemoryBytes(),
      },
      {
        name: 'resume_api_build_info',
        help: HELP.buildInfo,
        kind: 'gauge',
        labels: { name: APP_NAME, version: APP_VERSION },
        value: 1,
      },
    ];

    return formatPrometheusMetrics([...gaugesAndCounters, ...this.registry.snapshot()]);
  }
}
