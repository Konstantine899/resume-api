import type {
  HistogramMetricSnapshot,
  MetricLabels,
  MetricSnapshot,
  MetricsRegistry,
  ScalarMetricSnapshot,
} from '../domain/ports';

/** Fixed latency buckets, in seconds: 5 ms … 2.5 s. */
export const HISTOGRAM_BUCKETS: readonly number[] = [
  0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5,
];

interface ScalarState {
  name: string;
  help: string;
  kind: 'counter' | 'gauge';
  labels: Record<string, string>;
  value: number;
}

interface HistogramState {
  name: string;
  help: string;
  labels: Record<string, string>;
  /** Cumulative observation counts, one per bucket boundary. */
  counts: number[];
  sum: number;
  count: number;
}

function canonicalLabels(labels: MetricLabels | undefined): Record<string, string> {
  const sorted: Record<string, string> = {};
  if (!labels) {
    return sorted;
  }
  for (const key of Object.keys(labels).sort()) {
    sorted[key] = labels[key];
  }
  return sorted;
}

function seriesKey(kind: string, name: string, labels: Record<string, string>): string {
  // JSON keeps label values that contain `,` or `=` distinct; keys are already
  // canonicalised (sorted) by `canonicalLabels`.
  return `${kind}\u0000${name}\u0000${JSON.stringify(labels)}`;
}

function compareSnapshots(a: MetricSnapshot, b: MetricSnapshot): number {
  if (a.name !== b.name) {
    return a.name < b.name ? -1 : 1;
  }
  const aLabels = JSON.stringify(a.labels);
  const bLabels = JSON.stringify(b.labels);
  if (aLabels === bLabels) {
    return 0;
  }
  return aLabels < bLabels ? -1 : 1;
}

/**
 * In-process counter/gauge/histogram registry. Label keys are sorted on entry,
 * and `snapshot()` sorts series by name then canonical labels, so two equal
 * states always render byte-identical Prometheus output.
 */
export class InMemoryMetricsRegistry implements MetricsRegistry {
  private readonly scalars = new Map<string, ScalarState>();
  private readonly histograms = new Map<string, HistogramState>();

  incrementCounter(name: string, help: string, amount = 1, labels?: MetricLabels): void {
    const canonical = canonicalLabels(labels);
    const key = seriesKey('counter', name, canonical);
    const existing = this.scalars.get(key);
    if (existing) {
      existing.value += amount;
      return;
    }
    this.scalars.set(key, { name, help, kind: 'counter', labels: canonical, value: amount });
  }

  setGauge(name: string, help: string, value: number, labels?: MetricLabels): void {
    const canonical = canonicalLabels(labels);
    const key = seriesKey('gauge', name, canonical);
    const existing = this.scalars.get(key);
    if (existing) {
      existing.value = value;
      return;
    }
    this.scalars.set(key, { name, help, kind: 'gauge', labels: canonical, value });
  }

  observeHistogram(name: string, help: string, value: number, labels?: MetricLabels): void {
    const canonical = canonicalLabels(labels);
    const key = seriesKey('histogram', name, canonical);
    let state = this.histograms.get(key);
    if (!state) {
      state = {
        name,
        help,
        labels: canonical,
        counts: HISTOGRAM_BUCKETS.map(() => 0),
        sum: 0,
        count: 0,
      };
      this.histograms.set(key, state);
    }
    // Each observation increments every boundary it falls into, so `counts`
    // stays cumulative by construction.
    for (let index = 0; index < HISTOGRAM_BUCKETS.length; index += 1) {
      if (value <= HISTOGRAM_BUCKETS[index]) {
        state.counts[index] += 1;
      }
    }
    state.sum += value;
    state.count += 1;
  }

  snapshot(): MetricSnapshot[] {
    const scalars: ScalarMetricSnapshot[] = [];
    for (const state of this.scalars.values()) {
      scalars.push({
        name: state.name,
        help: state.help,
        kind: state.kind,
        labels: { ...state.labels },
        value: state.value,
      });
    }
    const histograms: HistogramMetricSnapshot[] = [];
    for (const state of this.histograms.values()) {
      histograms.push({
        name: state.name,
        help: state.help,
        kind: 'histogram',
        labels: { ...state.labels },
        buckets: HISTOGRAM_BUCKETS,
        counts: [...state.counts],
        sum: state.sum,
        count: state.count,
      });
    }
    return [...scalars, ...histograms].sort(compareSnapshots);
  }
}
