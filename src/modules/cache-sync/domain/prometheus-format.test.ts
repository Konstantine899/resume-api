import { describe, expect, it } from 'vitest';

import type { MetricSnapshot } from './ports';
import { PROMETHEUS_CONTENT_TYPE, formatPrometheusMetrics } from './prometheus-format';

describe('formatPrometheusMetrics', () => {
  it('advertises the Prometheus text exposition content type', () => {
    expect(PROMETHEUS_CONTENT_TYPE).toBe('text/plain; version=0.0.4; charset=utf-8');
  });

  it('renders HELP/TYPE headers and a scalar series ending with a newline', () => {
    const metrics: MetricSnapshot[] = [
      {
        name: 'resume_api_build_info',
        help: 'Build information',
        kind: 'gauge',
        labels: { name: 'resume-api', version: '0.1.0' },
        value: 1,
      },
    ];

    expect(formatPrometheusMetrics(metrics)).toBe(
      [
        '# HELP resume_api_build_info Build information',
        '# TYPE resume_api_build_info gauge',
        'resume_api_build_info{name="resume-api",version="0.1.0"} 1',
        '',
      ].join('\n'),
    );
  });

  it('omits braces when a series has no labels', () => {
    const output = formatPrometheusMetrics([
      {
        name: 'resume_api_process_uptime_seconds',
        help: 'Uptime',
        kind: 'gauge',
        labels: {},
        value: 12.5,
      },
    ]);

    expect(output).toContain('resume_api_process_uptime_seconds 12.5\n');
  });

  it('escapes label values and help text', () => {
    const output = formatPrometheusMetrics([
      {
        name: 'weird_metric',
        help: 'line one\nline \\two',
        kind: 'gauge',
        labels: { path: 'a"b\\c\nd' },
        value: 2,
      },
    ]);

    expect(output).toContain('# HELP weird_metric line one\\nline \\\\two\n');
    expect(output).toContain('weird_metric{path="a\\"b\\\\c\\nd"} 2\n');
  });

  it('escapes carriage returns in label values and help text', () => {
    const output = formatPrometheusMetrics([
      {
        name: 'weird_metric',
        help: 'line one\rline two',
        kind: 'gauge',
        labels: { path: 'a\rb\nc' },
        value: 2,
      },
    ]);

    expect(output).toContain('# HELP weird_metric line one\\rline two\n');
    expect(output).toContain('weird_metric{path="a\\rb\\nc"} 2\n');

    const labelMatch = /weird_metric\{path="([^"]*)"\}/.exec(output);
    expect(labelMatch?.[1]).toBe('a\\rb\\nc');
    expect(labelMatch?.[1]).not.toMatch(/[\r\n]/);
  });

  it('renders histogram _bucket (with +Inf), _sum and _count', () => {
    const output = formatPrometheusMetrics([
      {
        name: 'resume_api_health_check_duration_seconds',
        help: 'Probe duration',
        kind: 'histogram',
        labels: { check: 'database' },
        buckets: [0.005, 0.5],
        counts: [1, 3],
        sum: 0.75,
        count: 4,
      },
    ]);

    expect(output).toBe(
      [
        '# HELP resume_api_health_check_duration_seconds Probe duration',
        '# TYPE resume_api_health_check_duration_seconds histogram',
        'resume_api_health_check_duration_seconds_bucket{check="database",le="0.005"} 1',
        'resume_api_health_check_duration_seconds_bucket{check="database",le="0.5"} 3',
        'resume_api_health_check_duration_seconds_bucket{check="database",le="+Inf"} 4',
        'resume_api_health_check_duration_seconds_sum{check="database"} 0.75',
        'resume_api_health_check_duration_seconds_count{check="database"} 4',
        '',
      ].join('\n'),
    );
  });

  it('renders a histogram without labels without braces', () => {
    const output = formatPrometheusMetrics([
      {
        name: 'h',
        help: 'H',
        kind: 'histogram',
        labels: {},
        buckets: [1],
        counts: [2],
        sum: 1.5,
        count: 3,
      },
    ]);

    expect(output).toContain('h_bucket{le="1"} 2\n');
    expect(output).toContain('h_bucket{le="+Inf"} 3\n');
    expect(output).toContain('h_sum 1.5\n');
    expect(output).toContain('h_count 3\n');
  });

  it('sorts series deterministically regardless of input order', () => {
    const a: MetricSnapshot = {
      name: 'a_total',
      help: 'A',
      kind: 'counter',
      labels: { route: '/b' },
      value: 1,
    };
    const b: MetricSnapshot = {
      name: 'a_total',
      help: 'A',
      kind: 'counter',
      labels: { route: '/a' },
      value: 2,
    };
    const z: MetricSnapshot = {
      name: 'z_gauge',
      help: 'Z',
      kind: 'gauge',
      labels: {},
      value: 3,
    };

    const forward = formatPrometheusMetrics([a, b, z]);
    const reversed = formatPrometheusMetrics([z, b, a]);

    expect(forward).toBe(reversed);
    expect(forward.indexOf('route="/a"')).toBeLessThan(forward.indexOf('route="/b"'));
    // HELP/TYPE emitted once for duplicate metric names.
    expect(forward.match(/# TYPE a_total counter/g)).toHaveLength(1);
  });

  it('returns an empty string for no metrics', () => {
    expect(formatPrometheusMetrics([])).toBe('');
  });
});
