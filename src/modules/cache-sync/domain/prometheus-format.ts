import type { HistogramMetricSnapshot, MetricSnapshot } from './ports';

/** Prometheus text exposition format 0.0.4. */
export const PROMETHEUS_CONTENT_TYPE = 'text/plain; version=0.0.4; charset=utf-8';

function escapeLabelValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/"/g, '\\"');
}

function escapeHelp(help: string): string {
  return help.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
}

function sortedLabelPairs(labels: Readonly<Record<string, string>>): Array<[string, string]> {
  return Object.keys(labels)
    .sort()
    .map((key) => [key, labels[key]] as [string, string]);
}

function renderLabels(pairs: Array<[string, string]>): string {
  if (pairs.length === 0) {
    return '';
  }
  const rendered = pairs.map(([key, value]) => `${key}="${escapeLabelValue(value)}"`).join(',');
  return `{${rendered}}`;
}

function renderHeader(metric: MetricSnapshot): string {
  return `# HELP ${metric.name} ${escapeHelp(metric.help)}\n# TYPE ${metric.name} ${metric.kind}\n`;
}

function renderHistogram(metric: HistogramMetricSnapshot): string {
  const base = sortedLabelPairs(metric.labels);
  const lines = metric.buckets.map((boundary, index) => {
    const pairs: Array<[string, string]> = [...base, ['le', String(boundary)]];
    return `${metric.name}_bucket${renderLabels(pairs)} ${metric.counts[index] ?? 0}`;
  });
  const infPairs: Array<[string, string]> = [...base, ['le', '+Inf']];
  lines.push(`${metric.name}_bucket${renderLabels(infPairs)} ${metric.count}`);
  lines.push(`${metric.name}_sum${renderLabels(base)} ${metric.sum}`);
  lines.push(`${metric.name}_count${renderLabels(base)} ${metric.count}`);
  return `${lines.join('\n')}\n`;
}

/**
 * Renders snapshots as Prometheus text. Output is deterministic: series are
 * sorted by name then canonical label string, so equal states produce
 * byte-identical scrapes. Histogram labels keep alphabetical order with `le`
 * appended last. Empty input renders an empty string (no stray newline).
 */
export function formatPrometheusMetrics(metrics: readonly MetricSnapshot[]): string {
  const ordered = [...metrics].sort((a, b) => {
    if (a.name !== b.name) {
      return a.name < b.name ? -1 : 1;
    }
    const aLabels = JSON.stringify(sortedLabelPairs(a.labels));
    const bLabels = JSON.stringify(sortedLabelPairs(b.labels));
    if (aLabels === bLabels) {
      return 0;
    }
    return aLabels < bLabels ? -1 : 1;
  });

  const lines: string[] = [];
  let lastHeaderName: string | null = null;
  for (const metric of ordered) {
    if (metric.name !== lastHeaderName) {
      lines.push(renderHeader(metric));
      lastHeaderName = metric.name;
    }
    if (metric.kind === 'histogram') {
      lines.push(renderHistogram(metric));
    } else {
      const labels = renderLabels(sortedLabelPairs(metric.labels));
      lines.push(`${metric.name}${labels} ${metric.value}\n`);
    }
  }
  return lines.join('');
}
