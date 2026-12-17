import { describe, expect, it } from 'vitest';

import type { ProcessMetrics } from '../domain/ports';
import { InMemoryCacheStore } from '../infrastructure/in-memory-cache.store';
import { InMemoryMetricsRegistry } from '../infrastructure/in-memory-metrics.registry';
import { APP_VERSION } from './detailed-health.service';
import { MetricsService } from './metrics.service';

const processMetrics: ProcessMetrics = {
  uptimeSeconds: () => 123.5,
  residentMemoryBytes: () => 64 * 1024 * 1024,
};

function line(output: string, prefix: string): string | undefined {
  return output.split('\n').find((entry) => entry.startsWith(prefix));
}

describe('MetricsService', () => {
  it('renders build info, cache series with the content namespace and process gauges', () => {
    const cache = new InMemoryCacheStore({ ttlMs: 30_000, maxEntries: 64 });
    const registry = new InMemoryMetricsRegistry();
    const generation = cache.generation('content');
    cache.set('content', 'public:about', { ok: true }, generation);
    cache.get('content', 'public:about');
    cache.get('content', 'public:contact');
    cache.invalidate('content');
    const service = new MetricsService(registry, cache, processMetrics);

    const output = service.render();

    expect(line(output, 'resume_api_build_info')).toBe(
      `resume_api_build_info{name="resume-api",version="${APP_VERSION}"} 1`,
    );
    expect(line(output, 'resume_api_cache_entries')).toBe(
      'resume_api_cache_entries{namespace="content"} 0',
    );
    expect(line(output, 'resume_api_cache_max_entries')).toBe(
      'resume_api_cache_max_entries{namespace="content"} 64',
    );
    expect(line(output, 'resume_api_cache_ttl_seconds')).toBe(
      'resume_api_cache_ttl_seconds{namespace="content"} 30',
    );
    expect(line(output, 'resume_api_cache_hits_total')).toBe(
      'resume_api_cache_hits_total{namespace="content"} 1',
    );
    expect(line(output, 'resume_api_cache_misses_total')).toBe(
      'resume_api_cache_misses_total{namespace="content"} 1',
    );
    expect(line(output, 'resume_api_cache_sets_total')).toBe(
      'resume_api_cache_sets_total{namespace="content"} 1',
    );
    expect(line(output, 'resume_api_cache_evictions_total')).toBe(
      'resume_api_cache_evictions_total{namespace="content"} 0',
    );
    expect(line(output, 'resume_api_cache_expirations_total')).toBe(
      'resume_api_cache_expirations_total{namespace="content"} 0',
    );
    expect(line(output, 'resume_api_cache_invalidations_total')).toBe(
      'resume_api_cache_invalidations_total{namespace="content"} 1',
    );
    expect(line(output, 'resume_api_process_uptime_seconds')).toBe(
      'resume_api_process_uptime_seconds 123.5',
    );
    expect(line(output, 'resume_api_process_resident_memory_bytes')).toBe(
      `resume_api_process_resident_memory_bytes ${64 * 1024 * 1024}`,
    );
    expect(output.endsWith('\n')).toBe(true);
  });

  it('includes registry metrics such as the health check histogram', () => {
    const cache = new InMemoryCacheStore();
    const registry = new InMemoryMetricsRegistry();
    registry.observeHistogram(
      'resume_api_health_check_duration_seconds',
      'Duration of a dependency health probe in seconds, labelled by check',
      0.02,
      { check: 'database' },
    );
    const service = new MetricsService(registry, cache, processMetrics);

    const output = service.render();

    expect(output).toContain('# TYPE resume_api_health_check_duration_seconds histogram');
    expect(
      line(output, 'resume_api_health_check_duration_seconds_bucket{check="database",le="+Inf"}'),
    ).toBe('resume_api_health_check_duration_seconds_bucket{check="database",le="+Inf"} 1');
    expect(output).toContain('resume_api_health_check_duration_seconds_count{check="database"} 1');
  });

  it('contains no forbidden labels or secrets', () => {
    const service = new MetricsService(
      new InMemoryMetricsRegistry(),
      new InMemoryCacheStore(),
      processMetrics,
    );

    const output = service.render();

    expect(output).not.toMatch(/email|password|secret|cookie|token|postgres(?:ql)?:\/\//i);
    expect(output).not.toContain('@');
    expect(output).not.toContain('/srv/');
    expect(output.split('\n').every((entry) => !entry.includes('undefined'))).toBe(true);
  });
});
