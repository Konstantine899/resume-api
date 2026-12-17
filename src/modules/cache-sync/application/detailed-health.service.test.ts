import { describe, expect, it, vi } from 'vitest';

import type {
  CacheStore,
  HealthProbe,
  MetricsRegistry,
  ProcessMetrics,
  ProbeResult,
} from '../domain/ports';
import { InMemoryCacheStore } from '../infrastructure/in-memory-cache.store';
import { InMemoryMetricsRegistry } from '../infrastructure/in-memory-metrics.registry';
import { APP_NAME, APP_VERSION, DetailedHealthService } from './detailed-health.service';

function probeReturning(result: ProbeResult): HealthProbe {
  return { check: vi.fn(async () => result) };
}

function probeThrowing(error: unknown): HealthProbe {
  return {
    check: vi.fn(async () => {
      throw error;
    }),
  };
}

const processMetrics: ProcessMetrics = {
  uptimeSeconds: () => 42.5,
  residentMemoryBytes: () => 1024,
};

function build(options: {
  database: HealthProbe;
  uploads: HealthProbe;
  cache?: CacheStore;
  registry?: MetricsRegistry;
}): {
  service: DetailedHealthService;
  registry: InMemoryMetricsRegistry;
  cache: CacheStore;
} {
  const registry = new InMemoryMetricsRegistry();
  const cache = options.cache ?? new InMemoryCacheStore();
  const service = new DetailedHealthService(
    options.database,
    options.uploads,
    cache,
    options.registry ?? registry,
    processMetrics,
  );
  return { service, registry, cache };
}

describe('DetailedHealthService', () => {
  it('reports ok when both probes are up and includes app/cache/uptime info', async () => {
    const database = probeReturning({ status: 'up', durationMs: 2 });
    const uploads = probeReturning({ status: 'up', durationMs: 5 });
    const { service, registry, cache } = build({ database, uploads });

    const report = await service.execute();

    expect(report).toEqual({
      status: 'ok',
      checks: { database: 'up', uploads: 'up' },
      cache: cache.stats('content'),
      uptimeSeconds: 42.5,
      app: { name: APP_NAME, version: APP_VERSION },
    });
    expect(report.app).toEqual({ name: 'resume-api', version: '0.1.0' });

    const histogram = registry
      .snapshot()
      .filter((metric) => metric.name === 'resume_api_health_check_duration_seconds');
    expect(histogram).toHaveLength(2);
    for (const metric of histogram) {
      expect(metric).toMatchObject({ kind: 'histogram', count: 1 });
    }
  });

  it('runs both probes in parallel', async () => {
    let releaseDatabase: () => void = () => undefined;
    const database: HealthProbe = {
      check: () =>
        new Promise<ProbeResult>((resolve) => {
          releaseDatabase = () => resolve({ status: 'up', durationMs: 1 });
        }),
    };
    const uploads = probeReturning({ status: 'up', durationMs: 1 });
    const { service } = build({ database, uploads });

    const pending = service.execute();
    await Promise.resolve();
    expect(uploads.check).toHaveBeenCalledTimes(1);
    releaseDatabase();
    await expect(pending).resolves.toMatchObject({ status: 'ok' });
  });

  it('reports error when the database probe is down', async () => {
    const database = probeReturning({ status: 'down', durationMs: 3 });
    const uploads = probeReturning({ status: 'up', durationMs: 1 });
    const { service } = build({ database, uploads });

    const report = await service.execute();

    expect(report.status).toBe('error');
    expect(report.checks).toEqual({ database: 'down', uploads: 'up' });
  });

  it('reports error when the uploads probe is down', async () => {
    const database = probeReturning({ status: 'up', durationMs: 1 });
    const uploads = probeReturning({ status: 'down', durationMs: 4 });
    const { service } = build({ database, uploads });

    const report = await service.execute();

    expect(report.status).toBe('error');
    expect(report.checks).toEqual({ database: 'up', uploads: 'down' });
  });

  it('degrades a throwing probe to down instead of failing the report', async () => {
    const database = probeThrowing(new Error('postgresql://user:secret@host/db'));
    const uploads = probeReturning({ status: 'up', durationMs: 1 });
    const { service } = build({ database, uploads });

    const report = await service.execute();

    expect(report.status).toBe('error');
    expect(report.checks).toEqual({ database: 'down', uploads: 'up' });
  });

  it('records a histogram observation per check with a fixed label', async () => {
    const database = probeReturning({ status: 'up', durationMs: 20 });
    const uploads = probeReturning({ status: 'up', durationMs: 40 });
    const registry = new InMemoryMetricsRegistry();
    const { service } = build({ database, uploads, registry });

    await service.execute();

    const series = registry
      .snapshot()
      .filter((metric) => metric.name === 'resume_api_health_check_duration_seconds');
    expect(series).toHaveLength(2);
    expect(series.map((metric) => metric.labels)).toEqual([
      { check: 'database' },
      { check: 'uploads' },
    ]);
    for (const metric of series) {
      expect(metric.kind === 'histogram' ? metric.count : 0).toBe(1);
    }
  });

  it('never leaks connection strings, secrets, paths or exception text into the report', async () => {
    const secretError = new Error(
      'connect failed for postgresql://user:secret@localhost:5432/resume /srv/uploads',
    );
    // A probe that (against its contract) tacks extra detail onto the result.
    const chattyProbe = {
      check: vi.fn(async () => ({
        status: 'down',
        durationMs: 1,
        detail: 'postgresql://user:secret@host/db /var/lib/uploads',
      })),
    } as unknown as HealthProbe;
    const { service } = build({
      database: probeThrowing(secretError),
      uploads: chattyProbe,
    });

    const serialized = JSON.stringify(await service.execute());

    expect(serialized).not.toContain('postgresql://');
    expect(serialized).not.toContain('secret');
    expect(serialized).not.toContain('/var/lib/uploads');
    expect(serialized).not.toContain('/srv/uploads');
    expect(serialized).not.toContain('connect failed');
  });
});
