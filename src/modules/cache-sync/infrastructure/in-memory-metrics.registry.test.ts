import { describe, expect, it } from 'vitest';

import { HISTOGRAM_BUCKETS, InMemoryMetricsRegistry } from './in-memory-metrics.registry';

describe('InMemoryMetricsRegistry', () => {
  it('accumulates counters and replaces gauges per labelled series', () => {
    const registry = new InMemoryMetricsRegistry();

    registry.incrementCounter('resume_api_requests_total', 'Requests', 1, { route: '/a' });
    registry.incrementCounter('resume_api_requests_total', 'Requests', 2, { route: '/a' });
    registry.setGauge('resume_api_cache_entries', 'Entries', 5, { namespace: 'content' });

    expect(registry.snapshot()).toEqual([
      {
        name: 'resume_api_cache_entries',
        help: 'Entries',
        kind: 'gauge',
        labels: { namespace: 'content' },
        value: 5,
      },
      {
        name: 'resume_api_requests_total',
        help: 'Requests',
        kind: 'counter',
        labels: { route: '/a' },
        value: 3,
      },
    ]);
  });

  it('canonicalises label order so equal labels share one series', () => {
    const registry = new InMemoryMetricsRegistry();

    registry.incrementCounter('c', 'help', 1, { b: '2', a: '1' });
    registry.incrementCounter('c', 'help', 1, { a: '1', b: '2' });

    const snapshot = registry.snapshot();
    expect(snapshot).toHaveLength(1);
    expect(snapshot[0]?.labels).toEqual({ a: '1', b: '2' });
    expect(snapshot[0]).toMatchObject({ value: 2 });
  });

  it('keeps series separate when a label value contains delimiters', () => {
    const registry = new InMemoryMetricsRegistry();

    registry.incrementCounter('c', 'help', 1, { a: 'x,b=y' });
    registry.incrementCounter('c', 'help', 2, { a: 'x', b: 'y' });

    const snapshot = registry.snapshot();
    expect(snapshot).toHaveLength(2);
    expect(snapshot).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ labels: { a: 'x,b=y' }, value: 1 }),
        expect.objectContaining({ labels: { a: 'x', b: 'y' }, value: 2 }),
      ]),
    );
  });

  it('records histogram buckets, sum and count', () => {
    const registry = new InMemoryMetricsRegistry();

    registry.observeHistogram('latency_seconds', 'Latency', 0.004, { check: 'database' });
    registry.observeHistogram('latency_seconds', 'Latency', 0.3, { check: 'database' });
    registry.observeHistogram('latency_seconds', 'Latency', 9, { check: 'database' });

    const [metric] = registry.snapshot();
    expect(metric).toMatchObject({
      name: 'latency_seconds',
      kind: 'histogram',
      labels: { check: 'database' },
      buckets: HISTOGRAM_BUCKETS,
      count: 3,
    });
    expect(metric?.kind === 'histogram' ? metric.counts : []).toEqual(
      HISTOGRAM_BUCKETS.map((boundary) => {
        if (boundary >= 9) {
          return 3;
        }
        return boundary >= 0.3 ? 2 : 1;
      }),
    );
    expect(metric?.kind === 'histogram' ? metric.sum : 0).toBeCloseTo(9.304, 6);
  });

  it('produces deterministic, sorted snapshots', () => {
    const first = new InMemoryMetricsRegistry();
    first.incrementCounter('z_total', 'z', 1, { b: '2', a: '1' });
    first.incrementCounter('a_total', 'a', 1, { a: '2' });
    first.incrementCounter('a_total', 'a', 1, { a: '1' });
    first.setGauge('m_gauge', 'm', 3);

    const second = new InMemoryMetricsRegistry();
    second.setGauge('m_gauge', 'm', 3);
    second.incrementCounter('a_total', 'a', 1, { a: '1' });
    second.incrementCounter('a_total', 'a', 1, { a: '2' });
    second.incrementCounter('z_total', 'z', 1, { a: '1', b: '2' });

    expect(first.snapshot()).toEqual(second.snapshot());
    expect(first.snapshot().map((metric) => metric.name)).toEqual([
      'a_total',
      'a_total',
      'm_gauge',
      'z_total',
    ]);
  });

  it('returns copies that callers cannot mutate back into the registry', () => {
    const registry = new InMemoryMetricsRegistry();
    registry.setGauge('g', 'help', 1, { a: '1' });

    const snapshot = registry.snapshot();
    const metric = snapshot[0];
    if (metric && metric.kind !== 'histogram') {
      metric.value = 999;
    }

    expect(registry.snapshot()[0]).toMatchObject({ value: 1 });
  });
});
